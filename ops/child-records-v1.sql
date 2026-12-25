-- Dec 25, 2026 (Ms. Orr): families send a child's medical, dental and therapy paperwork in the portal instead of emailing it.
-- One row per appointment. Staff open it, confirm it, and the child's health record (placement_records) updates with it, or it is sent back.
create table if not exists public.child_records (
  id bigint generated always as identity primary key,
  placement_id bigint not null references public.placements(id) on delete cascade,
  home_label text not null,
  kind text not null check (kind in ('medical','sick','dental','therapy','medication','evaluation','specialist','immunization','other')),
  other_kind text check (length(other_kind) <= 80),   -- what it was, when the family chose Other
  visit_date date not null,
  note text check (length(note) <= 500),
  files text[] not null check (cardinality(files) between 1 and 6),
  names text[] not null default '{}',
  status text not null default 'submitted' check (status in ('submitted','accepted','returned')),
  submitted_by uuid default auth.uid(),
  submitted_name text,
  submitted_at timestamptz not null default now(),
  rec_key text,
  next_due date,
  reviewed_by uuid,
  reviewed_name text,
  reviewed_at timestamptz,
  reason text check (length(reason) <= 500),
  replaces bigint references public.child_records(id) on delete set null,   -- the returned item this one answers
  send_key uuid
);
create index if not exists child_records_pl on public.child_records (placement_id, visit_date desc);
create index if not exists child_records_open on public.child_records (status);
create unique index if not exists child_records_key on public.child_records (send_key);
-- who added it: the family, or Benevolent House staff on the child's page
alter table public.child_records add column if not exists source text not null default 'family' check (source in ('family','staff'));
alter table public.child_records enable row level security;
revoke all on public.child_records from anon, authenticated;
grant select on public.child_records to authenticated;
grant all on public.child_records to service_role;
drop policy if exists child_records_read on public.child_records;
create policy child_records_read on public.child_records for select to authenticated using ((select public.can_area('view','children')));
drop trigger if exists zz_audit on public.child_records;
create trigger zz_audit after insert or update or delete on public.child_records for each row execute function public.audit_row();

-- These files get their own private storage, so only the family's own home and staff who can see Children can open them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('child-records','child-records',false,15728640, array['application/pdf','image/jpeg','image/png','image/heic','image/heif','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists cr_file_add on storage.objects;
create policy cr_file_add on storage.objects for insert to authenticated
  with check (bucket_id = 'child-records' and (storage.foldername(name))[1] = (select public.fam_folder()));
-- staff files go in their own folder, never a family's
drop policy if exists cr_file_staff_add on storage.objects;
create policy cr_file_staff_add on storage.objects for insert to authenticated
  with check (bucket_id = 'child-records' and (storage.foldername(name))[1] = 'staff' and (select public.can_area('edit','children')));
drop policy if exists cr_file_read on storage.objects;
create policy cr_file_read on storage.objects for select to authenticated
  using (bucket_id = 'child-records' and ((storage.foldername(name))[1] = (select public.fam_folder()) or (select public.can_area('view','children'))));
create or replace function public.cr_files_ok(p text[], folder text) returns boolean language sql stable security definer set search_path = public as $$
  select cardinality(p) between 1 and 6 and folder is not null and not exists (select 1 from unnest(p) f where split_part(f,'/',1) <> folder
    or not exists (select 1 from storage.objects o where o.bucket_id = 'child-records' and o.name = f)) $$;

-- the children in this family's home today, each with its next checkups and what the family has sent. A child who has left is not shown.
create or replace function public.cr_mine() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'child', p.child_name,
    'medical_due', (select rec_date from public.placement_records where placement_id = p.id and rec_key = 'med_annual_due'),
    'dental_due', (select rec_date from public.placement_records where placement_id = p.id and rec_key = 'dental_due'),
    'sent', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'other', c.other_kind, 'visit', c.visit_date, 'status', c.status, 'at', c.submitted_at, 'reason', c.reason,
        'resent', c.status = 'returned' and exists (select 1 from public.child_records n where n.replaces = c.id), 'n', cardinality(c.files)) order by c.visit_date desc, c.id desc), '[]'::jsonb)
      from public.child_records c where c.placement_id = p.id and c.home_label = p.home_label and c.source = 'family')) order by p.child_name), '[]'::jsonb)
  from public.placements p where p.discharge_date is null and public.pl_is_my_home(p.home_label) $$;

create or replace function public.cr_send(p_placement bigint, p_kind text, p_visit date, p_files text[], p_names text[], p_note text, p_other text default null, p_replaces bigint default null, p_key uuid default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare p public.placements; nid bigint; rid bigint; t date := (now() at time zone 'America/Chicago')::date;
begin
  select * into p from public.placements where id = p_placement and discharge_date is null;
  if p.id is null or not public.pl_is_my_home(p.home_label) then raise exception 'This child was not found in your home. Please refresh the page.'; end if;
  if p_kind is null or p_kind not in ('medical','sick','dental','therapy','medication','evaluation','specialist','immunization','other') then raise exception 'Choose the type of appointment.'; end if;
  if p_kind = 'other' and length(btrim(coalesce(p_other,''))) < 3 then raise exception 'Tell us what kind of appointment it was.'; end if;
  if p_visit is null then raise exception 'Enter the date of the appointment.'; end if;
  if p_visit > t then raise exception 'That date has not happened yet. Please check it.'; end if;
  if p_visit < p.placement_date - 30 then raise exception 'That date is before this child came to your home. Please check it.'; end if;
  if not public.cr_files_ok(p_files, public.fam_folder()) then raise exception 'Upload the file first.'; end if;
  -- each send carries a one-time code, so a retry on a slow connection stays one record and different paperwork is never dropped
  if p_key is not null then
    perform pg_advisory_xact_lock(hashtext(p_key::text));
    select id into nid from public.child_records where send_key = p_key and submitted_by = auth.uid();
    if nid is not null then return nid; end if;
  end if;
  -- which returned item this answers: the one the family opened, or one for the very same appointment
  select id into rid from public.child_records r where r.placement_id = p.id and r.status = 'returned'
    and not exists (select 1 from public.child_records n where n.replaces = r.id)
    and (r.id = p_replaces or (p_replaces is null and r.kind = p_kind and r.visit_date = p_visit and lower(coalesce(r.other_kind,'')) = lower(case when p_kind = 'other' then btrim(p_other) else '' end)))
    order by r.id desc limit 1;
  insert into public.child_records(placement_id, home_label, kind, other_kind, visit_date, note, files, names, submitted_name, replaces, send_key)
  values (p.id, p.home_label, p_kind, case when p_kind = 'other' then left(btrim(p_other),80) end, p_visit, nullif(btrim(p_note),''), p_files, coalesce(p_names,'{}'), public.doc_me(), rid, p_key) returning id into nid;
  return nid;
end $$;

-- staff: put it on file (and update the matching health date) or send it back with a reason
create or replace function public.cr_review(p_id bigint, p_ok boolean, p_key text, p_next date, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.child_records; k text := nullif(p_key,''); due text; pair text; cur date; o public.placement_records; r record;
begin
  if not public.can_area('edit','children') then raise exception 'Only Benevolent House staff can do this.'; end if;
  select * into c from public.child_records where id = p_id for update;
  if c.id is null or c.status <> 'submitted' then raise exception 'This was already reviewed. Please refresh the page.'; end if;
  if not p_ok then
    if length(btrim(coalesce(p_reason,''))) < 5 then raise exception 'Tell the family what needs to change.'; end if;
    update public.child_records set status = 'returned', reason = btrim(p_reason), reviewed_by = auth.uid(), reviewed_name = public.doc_me(), reviewed_at = now() where id = p_id;
    return;
  end if;
  if k is not null and k not in ('med_3day','med_30day','med_annual','dental_initial','dental_6mo','tb_test','cans_eci','psych_eval','immunizations') then raise exception 'Unknown record'; end if;
  due := case when k in ('med_3day','med_30day','med_annual') then 'med_annual_due' when k in ('dental_initial','dental_6mo') then 'dental_due' end;
  if p_next is not null and (due is null or p_next <= c.visit_date or p_next > c.visit_date + 800) then raise exception 'Check the next due date.'; end if;
  pair := case k when 'med_3day' then 'med_3day_avs' when 'med_30day' then 'med_30day_avs' when 'med_annual' then 'med_annual_avs' when 'dental_initial' then 'dental_initial_ledger' when 'dental_6mo' then 'dental_6mo_ledger' end;
  if k is not null then
    select rec_date into cur from public.placement_records where placement_id = c.placement_id and rec_key = k;
    -- an older visit sent late never replaces a newer date
    if k <> 'immunizations' and cur is not null and cur > c.visit_date then raise exception 'A newer visit is already on file (%). Choose "Keep it on file only".', to_char(cur,'MM/DD/YYYY'); end if;
    -- nor does it move the next due date when a later checkup is already on file
    if due is not null and exists (select 1 from public.placement_records where placement_id = c.placement_id and rec_date > c.visit_date
        and rec_key = any(case when due = 'dental_due' then array['dental_initial','dental_6mo'] else array['med_3day','med_30day','med_annual'] end)) then due := null; end if;
    -- an old visit whose next date has already passed never pulls a later due date backward
    if due is not null and p_next < (now() at time zone 'America/Chicago')::date and exists (select 1 from public.placement_records where placement_id = c.placement_id and rec_key = due and rec_date > p_next) then due := null; end if;
    for r in select * from (values (k, case when k <> 'immunizations' then c.visit_date end, case when k = 'immunizations' then 'Yes' end), (pair, null::date, 'Yes'), (due, p_next, null::text)) v(key, d, t) where v.key is not null and (v.d is not null or v.t is not null) loop
      select * into o from public.placement_records where placement_id = c.placement_id and rec_key = r.key;
      -- immunizations already marked verified keep their own wording and date
      continue when r.key = 'immunizations' and (coalesce(o.rec_text,'') <> '' or o.rec_date is not null) and coalesce(o.rec_text,'') !~* '^(no|requested|requesting|pending)';
      insert into public.placement_records_log(placement_id, rec_key, old_date, old_text, new_date, new_text, note)
      values (c.placement_id, r.key, o.rec_date, o.rec_text, r.d, r.t, case c.source when 'staff' then 'Staff upload #' else 'Family upload #' end||c.id);
      insert into public.placement_records(placement_id, rec_key, rec_date, rec_text, source, entered_at, entered_by)
      values (c.placement_id, r.key, r.d, r.t, 'portal', now(), auth.uid())
      on conflict (placement_id, rec_key) do update set rec_date = excluded.rec_date, rec_text = excluded.rec_text, source = 'portal', entered_at = now(), entered_by = auth.uid();
    end loop;
  end if;
  update public.child_records set status = 'accepted', rec_key = k, next_due = case when due is not null then p_next end, reason = null, reviewed_by = auth.uid(), reviewed_name = public.doc_me(), reviewed_at = now() where id = p_id;
end $$;

-- staff: add paperwork they were handed and put it on file in one step. If the date cannot be saved, nothing is saved.
create or replace function public.cr_staff_add(p_placement bigint, p_kind text, p_visit date, p_files text[], p_names text[], p_note text, p_other text, p_rec text, p_next date, p_key uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.placements; o public.child_records; nid bigint; rid bigint; t date := (now() at time zone 'America/Chicago')::date;
begin
  if not public.can_area('edit','children') then raise exception 'Only Benevolent House staff can do this.'; end if;
  select * into p from public.placements where id = p_placement;
  if p.id is null then raise exception 'This child was not found. Please refresh the page.'; end if;
  if p_kind is null or p_kind not in ('medical','sick','dental','therapy','medication','evaluation','specialist','immunization','other') then raise exception 'Choose what kind of paperwork it is.'; end if;
  if p_kind = 'other' and length(btrim(coalesce(p_other,''))) < 3 then raise exception 'Type what it is.'; end if;
  if p_visit is null then raise exception 'Enter the date of the appointment.'; end if;
  if p_visit > t then raise exception 'That date has not happened yet. Please check it.'; end if;
  if p_visit < date '2000-01-01' then raise exception 'Please check the year.'; end if;
  if p_key is null then raise exception 'Please refresh the page and try again.'; end if;
  if not public.cr_files_ok(p_files, 'staff') then raise exception 'Upload the file first.'; end if;
  perform pg_advisory_xact_lock(hashtext(p_key::text));
  select * into o from public.child_records where send_key = p_key and submitted_by = auth.uid();
  if o.id is not null then
    -- the first try did save: never report a later change to the form as saved
    if o.rec_key is distinct from nullif(p_rec,'') or o.note is distinct from nullif(btrim(p_note),'') or (o.next_due is not null and o.next_due is distinct from p_next) then
      raise exception 'This was already saved on the first try, without your last change. Choose Cancel to see what is on file.'; end if;
    nid := o.id;
  else
  -- if the family was asked to send this same appointment again, that request is answered
  select id into rid from public.child_records r where r.placement_id = p.id and r.status = 'returned' and r.kind = p_kind and r.visit_date = p_visit
    and lower(coalesce(r.other_kind,'')) = lower(case when p_kind = 'other' then btrim(p_other) else '' end)
    and not exists (select 1 from public.child_records n where n.replaces = r.id) order by r.id desc limit 1;
  insert into public.child_records(placement_id, home_label, kind, other_kind, visit_date, note, files, names, submitted_name, replaces, send_key, source)
  values (p.id, p.home_label, p_kind, case when p_kind = 'other' then left(btrim(p_other),80) end, p_visit, nullif(btrim(p_note),''), p_files, coalesce(p_names,'{}'), public.doc_me(), rid, p_key, 'staff') returning id into nid;
  perform public.cr_review(nid, true, p_rec, p_next, null);
  end if;
  return jsonb_build_object('id', nid, 'updated', exists (select 1 from public.placement_records_log where placement_id = p.id and note = 'Staff upload #'||nid),
    'next_due', (select next_due from public.child_records where id = nid));
end $$;
revoke execute on function public.cr_staff_add(bigint,text,date,text[],text[],text,text,text,date,uuid) from public, anon;
grant execute on function public.cr_staff_add(bigint,text,date,text[],text[],text,text,text,date,uuid) to authenticated;

revoke execute on function public.cr_files_ok(text[],text) from public, anon, authenticated;
revoke execute on function public.cr_mine(), public.cr_send(bigint,text,date,text[],text[],text,text,bigint,uuid), public.cr_review(bigint,boolean,text,date,text) from public, anon;
grant execute on function public.cr_mine(), public.cr_send(bigint,text,date,text[],text[],text,text,bigint,uuid), public.cr_review(bigint,boolean,text,date,text) to authenticated;
notify pgrst, 'reload schema';
select 'child-records ok' as done;
