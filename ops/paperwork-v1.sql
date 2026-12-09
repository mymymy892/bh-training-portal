-- Dec 9, 2026: Paperwork. An event in the portal opens the document it requires, with its due dates:
--   home closed          -> closing summary    (26 TAC 749.937(d): 20 days; kinship homes 749.4513(d))
--   home transfers       -> transfer summary   (26 TAC 749.937(c): 10 days after the written request)
--   child discharged     -> discharge summary  (26 TAC 749.1251(d): to the receiving caregiver within 15 days)
--   new placement        -> 72-hour plan (Benevolent House) and admission assessment (26 TAC 749.1205: 15 days; kinship homes 749.4449: 40 days)
--   staff add an addendum -> home study addendum (26 TAC 749.905, 749.1101)
-- Benevolent House rule: the information is entered within 3 business days of the event (1 for the 72-hour plan).
-- Every date and name on a saved step is set by the database, so nothing can be back-dated.
-- Adds new objects and two triggers; changes no existing table or function.

create or replace function public.pw_bizadd(d date, n int) returns date language plpgsql immutable set search_path = public as $$
declare x date := d; k int := 0;
begin
  if n > 30 then raise exception 'Too many days'; end if;
  while k < n loop x := x + 1; if extract(isodow from x) < 6 then k := k + 1; end if; end loop;
  return x;
end $$;

create table if not exists public.paperwork (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('closing','transfer','discharge','plan72','admission','addendum')),
  home_label text not null,
  placement_id bigint references public.placements(id) on delete restrict,
  event_date date not null,
  info_due date not null,        -- Benevolent House: information entered by
  final_due date,                -- the standard's deadline for the finished document
  ccr_due date,                  -- report the change to Child Care Regulation (749.933: two business days)
  status text not null default 'needs_info' check (status in ('needs_info','writing','submitted','changes','approved','on_file','cancelled')),
  data jsonb not null default '{}'::jsonb,
  file_path text,                -- finished document, for the kinds written outside the form
  opened_at timestamptz not null default now(),
  opened_by uuid default auth.uid(),
  saved_at timestamptz, saved_by uuid,
  submitted_at timestamptz, submitted_by uuid, submitted_name text,
  first_submitted_at timestamptz,
  approved_at timestamptz, approved_by uuid, approved_name text,
  review_note text,
  provided_on date, provided_to text, provided_entered_at timestamptz, provided_entered_by uuid,
  ccr_on date, ccr_entered_at timestamptz, ccr_entered_by uuid,
  closed_note text, closed_at timestamptz, closed_by uuid,
  rev int not null default 0,              -- goes up on every change, so nobody saves over or approves something they have not seen
  uploaded boolean not null default false, -- completed on paper and uploaded
  by_system boolean not null default false,-- closed by the portal because the event was undone or replaced
  ended boolean not null default false,    -- the home reopened after this closing
  alert text,                              -- the event changed after the document was finished
  check ((kind in ('discharge','plan72','admission')) = (placement_id is not null))
);
create unique index if not exists paperwork_one_per_child on public.paperwork(kind, placement_id) where placement_id is not null;
create unique index if not exists paperwork_one_per_closing on public.paperwork(kind, home_label, event_date) where kind in ('closing','transfer') and status <> 'cancelled';
create index if not exists paperwork_home on public.paperwork(home_label);

alter table public.paperwork enable row level security;
drop policy if exists paperwork_staff on public.paperwork;
create policy paperwork_staff on public.paperwork for select to authenticated using ((select public.has_perm('manage_families')));
revoke all on public.paperwork from anon, authenticated;
grant select on public.paperwork to authenticated;
drop trigger if exists zz_audit on public.paperwork;
create trigger zz_audit after insert or update or delete on public.paperwork for each row execute function public.audit_row();

create or replace function public.pw_today() returns date language sql stable set search_path = public as $$
  select (now() at time zone 'America/Chicago')::date $$;

create or replace function public.pw_bump() returns trigger language plpgsql set search_path = public as $$
begin new.rev := old.rev + 1; return new; end $$;
drop trigger if exists pw_bump on public.paperwork;
create trigger pw_bump before update on public.paperwork for each row execute function public.pw_bump();

-- Internal: the due dates for one kind of document.
create or replace function public.pw_final(p_kind text, p_date date, p_kin boolean) returns date language sql immutable set search_path = public as $$
  select case p_kind when 'closing' then p_date + 20 when 'transfer' then p_date + 10 when 'discharge' then p_date + 15
    when 'admission' then p_date + case when p_kin then 40 else 15 end when 'plan72' then p_date + 3 when 'addendum' then p_date + 15 end $$;
create or replace function public.pw_info(p_kind text, p_date date) returns date language sql immutable set search_path = public as $$
  select least(public.pw_bizadd(p_date, case when p_kind = 'plan72' then 1 else 3 end), public.pw_final(p_kind, p_date, false)) $$;

create or replace function public.pw_open(p_kind text, p_home text, p_placement bigint, p_date date) returns bigint
language plpgsql security definer set search_path = public as $$
declare nid bigint; kin boolean := coalesce((select kinship_home from public.placements where id = p_placement), false);
begin
  insert into public.paperwork(kind, home_label, placement_id, event_date, info_due, final_due, ccr_due)
  values (p_kind, p_home, p_placement, p_date, public.pw_info(p_kind, p_date), public.pw_final(p_kind, p_date, kin),
          case when p_kind in ('closing','addendum') then public.pw_bizadd(p_date, 2) end)
  on conflict do nothing returning id into nid;
  return nid;
end $$;

-- Internal: bring a child's documents in line with the placement as it is now (new, corrected or undone).
create or replace function public.pw_child(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare p public.placements; w public.paperwork;
begin
  select * into p from public.placements where id = p_id; if not found then return; end if;
  if p.source = 'portal' then
    if p.discharge_date is null then
      perform public.pw_open('plan72', p.home_label, p.id, p.placement_date);
      perform public.pw_open('admission', p.home_label, p.id, p.placement_date);
    end if;
    update public.paperwork set home_label = p.home_label, event_date = p.placement_date, info_due = public.pw_info(kind, p.placement_date),
           final_due = public.pw_final(kind, p.placement_date, coalesce(p.kinship_home,false))
     where placement_id = p.id and kind in ('plan72','admission') and status not in ('approved','on_file','cancelled')
       and (home_label, event_date, final_due) is distinct from (p.home_label, p.placement_date, public.pw_final(kind, p.placement_date, coalesce(p.kinship_home,false)));
  end if;
  select * into w from public.paperwork where placement_id = p.id and kind = 'discharge';
  if p.discharge_date is null then
    if w.id is null then return; end if;
    if w.status in ('approved','on_file') then
      update public.paperwork set alert = 'The discharge was removed after this document was finished.' where id = w.id and alert is null;
    elsif w.status <> 'cancelled' then
      update public.paperwork set status = 'cancelled', by_system = true, closed_note = 'The discharge was removed', closed_at = now(), closed_by = auth.uid() where id = w.id;
    end if;
  elsif p.discharge_date >= date '2026-11-01' then
    if w.id is null then perform public.pw_open('discharge', p.home_label, p.id, p.discharge_date);
    elsif w.status in ('approved','on_file') then
      if w.event_date <> p.discharge_date then
        update public.paperwork set alert = 'The discharge date was changed to ' || to_char(p.discharge_date,'MM/DD/YYYY') || ' after this document was finished.' where id = w.id and alert is null; end if;
    elsif w.event_date <> p.discharge_date or w.home_label <> p.home_label or (w.status = 'cancelled' and w.by_system) then
      update public.paperwork set home_label = p.home_label, event_date = p.discharge_date, info_due = public.pw_info('discharge', p.discharge_date), final_due = public.pw_final('discharge', p.discharge_date, false),
        status = case when status in ('cancelled','submitted') then 'needs_info' else status end, by_system = false, closed_note = null, closed_at = null, closed_by = null where id = w.id;
    end if;
  end if;
end $$;

-- Internal: bring a home's closing summary in line with its status as it is now (closed, date corrected, reopened).
create or replace function public.pw_home(p_home text) returns void language plpgsql security definer set search_path = public as $$
declare d date; still int; w public.paperwork;
begin
  if coalesce(p_home,'') = '' then return; end if;
  select count(*) filter (where coalesce(standing,'Active') not in ('Closed','Withdrawn')), max(standing_since) filter (where standing = 'Closed') into still, d
    from public.approved_people where home_label = p_home and access = 'caregiver' and alias_of is null and coalesce(caregiver_type,'') <> 'Contracted Provider';
  if still > 0 or d is null then      -- the home is open (or reopened)
    update public.paperwork set status = 'cancelled', by_system = true, closed_note = 'The home was reopened', closed_at = now(), closed_by = auth.uid()
     where kind = 'closing' and home_label = p_home and status not in ('approved','on_file','cancelled');
    update public.paperwork set ended = true where kind = 'closing' and home_label = p_home and not ended;
    return;
  end if;
  if d < date '2026-11-01' then return; end if;
  -- a transfer summary takes the place of the closing summary, and carries the report to Child Care Regulation
  if exists (select 1 from public.paperwork where kind = 'transfer' and home_label = p_home and status <> 'cancelled' and event_date between d - 60 and d + 10) then
    update public.paperwork set ccr_due = public.pw_bizadd(d, 2) where kind = 'transfer' and home_label = p_home and status <> 'cancelled' and event_date between d - 60 and d + 10 and ccr_due is null;
    return;
  end if;
  select * into w from public.paperwork where kind = 'closing' and home_label = p_home and status not in ('approved','on_file','cancelled') order by id desc limit 1;
  if w.id is not null then
    if w.event_date <> d then update public.paperwork set event_date = d, info_due = public.pw_info('closing', d), final_due = public.pw_final('closing', d, false), ccr_due = public.pw_bizadd(d, 2),
      status = case when status = 'submitted' then 'needs_info' else status end where id = w.id; end if;
    return;
  end if;
  select * into w from public.paperwork where kind = 'closing' and home_label = p_home and status in ('approved','on_file') and not ended order by id desc limit 1;
  if w.id is not null then
    if w.event_date <> d then update public.paperwork set alert = 'The closing date was changed to ' || to_char(d,'MM/DD/YYYY') || ' after this document was finished.' where id = w.id and alert is null; end if;
    return;
  end if;
  select * into w from public.paperwork where kind = 'closing' and home_label = p_home and status = 'cancelled' and event_date = d order by id desc limit 1;
  if w.id is not null then
    if w.by_system or w.ended then update public.paperwork set status = 'needs_info', by_system = false, ended = false, closed_note = null, closed_at = null, closed_by = null where id = w.id; end if;
    return;      -- leadership marked this closing as not needed
  end if;
  perform public.pw_open('closing', p_home, null, d);
end $$;

-- The two triggers. A problem here never blocks the change being saved; pw_sync picks it up.
create or replace function public.pw_on_standing() returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.access = 'caregiver' and (new.standing, new.standing_since) is distinct from (old.standing, old.standing_since)
       and ((new.standing = 'Closed' and old.standing in ('Active','Inactive','Closed')) or old.standing = 'Closed') then
      perform public.pw_home(new.home_label);
    end if;
  exception when others then raise warning 'pw_on_standing: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists pw_on_standing on public.approved_people;
create trigger pw_on_standing after update of standing, standing_since on public.approved_people for each row execute function public.pw_on_standing();

create or replace function public.pw_on_placement() returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if tg_op = 'INSERT' or (new.placement_date, new.discharge_date, new.home_label, new.kinship_home) is distinct from (old.placement_date, old.discharge_date, old.home_label, old.kinship_home) then
      perform public.pw_child(new.id);
    end if;
  exception when others then raise warning 'pw_on_placement: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists pw_on_placement on public.placements;
create trigger pw_on_placement after insert or update on public.placements for each row execute function public.pw_on_placement();

-- Safety net, run each time the Paperwork page opens: anything an event since November 1, 2026 should have opened.
create or replace function public.pw_sync() returns int language plpgsql security definer set search_path = public as $$
declare r record; b bigint; a bigint;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  select count(*) into b from public.paperwork;
  for r in select p.id from public.placements p where (p.discharge_date >= date '2026-11-01' and not exists (select 1 from public.paperwork w where w.kind = 'discharge' and w.placement_id = p.id))
            or (p.source = 'portal' and p.discharge_date is null and not exists (select 1 from public.paperwork w where w.kind = 'admission' and w.placement_id = p.id)) loop
    perform public.pw_child(r.id);
  end loop;
  for r in select distinct home_label from public.approved_people a where a.access = 'caregiver' and a.alias_of is null and a.standing = 'Closed' and a.standing_since >= date '2026-11-01'
            and exists (select 1 from public.standing_history h where h.home_label = a.home_label and h.new_standing = 'Closed' and h.old_standing in ('Active','Inactive')) loop
    perform public.pw_home(r.home_label);
  end loop;
  select count(*) into a from public.paperwork;
  return (a - b)::int;
end $$;

-- Staff start an addendum or a transfer summary (the two events the portal cannot see on its own).
create or replace function public.pw_new(p_kind text, p_home text, p_date date) returns bigint language plpgsql security definer set search_path = public as $$
declare nid bigint;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_kind not in ('addendum','transfer') then raise exception 'Unknown document'; end if;
  if p_date is null or p_date > public.pw_today() then raise exception 'Add the date (not a future date).'; end if;
  if not exists (select 1 from public.approved_people where home_label = p_home and access = 'caregiver') then raise exception 'Choose a home.'; end if;
  nid := public.pw_open(p_kind, p_home, null, p_date);
  if nid is null then raise exception 'That document is already open for this home and date.'; end if;
  if p_kind = 'transfer' then
    update public.paperwork t set ccr_due = k.ccr_due, ccr_on = k.ccr_on, ccr_entered_at = k.ccr_entered_at, ccr_entered_by = k.ccr_entered_by
      from public.paperwork k where t.id = nid and k.kind = 'closing' and k.home_label = p_home and k.status in ('needs_info','changes') and k.event_date between p_date - 10 and p_date + 60;
    update public.paperwork set status = 'cancelled', by_system = true, closed_note = 'Replaced by the transfer summary', closed_at = now(), closed_by = auth.uid()
     where kind = 'closing' and home_label = p_home and status in ('needs_info','changes') and event_date between p_date - 10 and p_date + 60;
    perform public.pw_home(p_home);
  end if;
  return nid;
end $$;

create or replace function public.pw_me() returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(a.full_name),''), nullif(btrim(p.full_name),''), p.email) from public.profiles p left join public.approved_people a on a.email = lower(p.email) where p.id = auth.uid() $$;

-- Internal: the file must be one this person just uploaded for this document.
create or replace function public.pw_file_ok(p_id bigint, p_file text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(p_file ~ ('^' || auth.uid()::text || '/PW' || p_id || '-[0-9]+\.(pdf|jpg|jpeg|png|heic|webp)$'), false)
     and exists (select 1 from storage.objects where bucket_id = 'certificates' and name = p_file) $$;
create or replace function public.pw_lock(p_id bigint, p_rev int) returns public.paperwork language plpgsql security definer set search_path = public as $$
declare w public.paperwork;
begin
  select * into w from public.paperwork where id = p_id for update;
  if not found then raise exception 'Not found'; end if;
  if w.rev is distinct from p_rev then raise exception 'Someone else changed this document. Copy anything you just typed, then open it again.'; end if;
  return w;
end $$;

-- Save the form. p_submit sends it on: to Ms. Orr or Mr. Orr for approval, or to be written (72-hour plan, admission assessment, addendum).
create or replace function public.pw_save(p_id bigint, p_rev int, p_data jsonb, p_submit boolean) returns int language plpgsql security definer set search_path = public as $$
declare w public.paperwork; ns text;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  w := public.pw_lock(p_id, p_rev);
  if w.status in ('approved','on_file','cancelled') then raise exception 'This document is finished. Leadership can reopen it.'; end if;
  if jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 120000 then raise exception 'Could not save that form.'; end if;
  if w.status = 'submitted' then raise exception 'This document is waiting for approval. Leadership can send it back for changes.'; end if;
  ns := case when not p_submit then w.status when w.kind in ('plan72','admission','addendum') then 'writing' else 'submitted' end;
  update public.paperwork set data = p_data, saved_at = now(), saved_by = auth.uid(), status = ns, uploaded = false,
    ccr_due = case when kind <> 'addendum' then ccr_due when p_data->>'ccr' = 'No' and length(btrim(coalesce(p_data->>'ccr_x',''))) >= 10 then null else public.pw_bizadd(event_date, 2) end,
    first_submitted_at = case when p_submit then coalesce(first_submitted_at, now()) else first_submitted_at end,
    submitted_at = case when p_submit then now() else submitted_at end,
    submitted_by = case when p_submit then auth.uid() else submitted_by end,
    submitted_name = case when p_submit then public.pw_me() else submitted_name end
   where id = p_id;
  return w.rev + 1;
end $$;

-- Attach the finished written document (72-hour plan, admission assessment, addendum). It then waits for approval.
create or replace function public.pw_attach(p_id bigint, p_rev int, p_file text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  perform public.pw_lock(p_id, p_rev);
  if not public.pw_file_ok(p_id, p_file) then raise exception 'Upload the file first.'; end if;
  update public.paperwork set file_path = p_file, status = 'submitted', saved_at = now(), saved_by = auth.uid()
   where id = p_id and kind in ('plan72','admission','addendum') and status in ('writing','submitted','changes');
  if not found then raise exception 'Enter the information first.'; end if;
end $$;

-- Leadership: approve, or send back with a note.
create or replace function public.pw_review(p_id bigint, p_rev int, p_ok boolean, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if not p_ok and coalesce(btrim(p_note),'') = '' then raise exception 'Add a note saying what to change.'; end if;
  perform public.pw_lock(p_id, p_rev);
  update public.paperwork set status = case when not p_ok then 'changes' when uploaded then 'on_file' else 'approved' end,
    review_note = case when p_ok then null else left(btrim(p_note),1000) end,
    approved_at = case when p_ok then now() end, approved_by = case when p_ok then auth.uid() end, approved_name = case when p_ok then public.pw_me() end
   where id = p_id and status = 'submitted';
  if not found then raise exception 'This document is not waiting for approval.'; end if;
end $$;

-- Leadership: reopen a finished document, or mark one as not needed. A reason is always kept.
create or replace function public.pw_lead(p_id bigint, p_what text, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_note),'') = '' then raise exception 'Add the reason.'; end if;
  if p_what = 'reopen' then
    update public.paperwork set status = 'changes', review_note = left(btrim(p_note),1000), approved_at = null, approved_by = null, approved_name = null, closed_at = null, closed_by = null, closed_note = null, by_system = false, alert = null,
      provided_on = null, provided_to = null, provided_entered_at = null, provided_entered_by = null
     where id = p_id and status in ('approved','on_file','cancelled');
  elsif p_what = 'cancel' then
    update public.paperwork set status = 'cancelled', closed_note = left(btrim(p_note),500), closed_at = now(), closed_by = auth.uid()
     where id = p_id and status not in ('approved','cancelled');
  else raise exception 'Unknown step'; end if;
  if not found then raise exception 'That step does not apply to this document.'; end if;
  -- cancelling a transfer brings back the closing summary it replaced
  if p_what = 'cancel' then perform public.pw_home(home_label) from public.paperwork where id = p_id and kind = 'transfer'; end if;
end $$;

-- Staff: the document was already completed outside the portal. The signed copy is uploaded and leadership approves it.
create or replace function public.pw_on_file(p_id bigint, p_rev int, p_file text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  perform public.pw_lock(p_id, p_rev);
  if not public.pw_file_ok(p_id, p_file) then raise exception 'Upload the completed document first.'; end if;
  update public.paperwork set status = 'submitted', uploaded = true, file_path = p_file, saved_at = now(), saved_by = auth.uid(),
    first_submitted_at = coalesce(first_submitted_at, now()), submitted_at = now(), submitted_by = auth.uid(), submitted_name = public.pw_me()
   where id = p_id and status in ('needs_info','changes','writing');
  if not found then raise exception 'That step does not apply to this document.'; end if;
end $$;

-- Staff: record when the document was given to the receiving caregiver or agency, or when the change was reported to Child Care Regulation.
create or replace function public.pw_mark(p_id bigint, p_what text, p_date date, p_to text) returns void language plpgsql security definer set search_path = public as $$
declare w public.paperwork;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  select * into w from public.paperwork where id = p_id for update;
  if not found or w.status = 'cancelled' then raise exception 'Not found'; end if;
  if p_date is null or p_date > public.pw_today() or p_date < w.event_date then raise exception 'Check the date. It cannot be in the future or before the event.'; end if;
  if p_what = 'provided' then
    if w.kind <> 'plan72' and w.status not in ('approved','on_file') then raise exception 'The document must be approved first.'; end if;
    if w.kind <> 'plan72' and w.status = 'approved' and p_date < (w.approved_at at time zone 'America/Chicago')::date then raise exception 'It cannot be given out before the day it was approved.'; end if;
    if coalesce(btrim(p_to),'') = '' then raise exception 'Add who received it.'; end if;
    update public.paperwork set provided_on = p_date, provided_to = left(btrim(p_to),200), provided_entered_at = now(), provided_entered_by = auth.uid() where id = p_id;
  elsif p_what = 'ccr' then
    update public.paperwork set ccr_on = p_date, ccr_entered_at = now(), ccr_entered_by = auth.uid() where id = p_id and ccr_due is not null;
    if not found then raise exception 'No report is needed for this document.'; end if;
  else raise exception 'Unknown step'; end if;
end $$;

do $$ declare f record; begin
  for f in select oid::regprocedure n, proname from pg_proc where pronamespace = 'public'::regnamespace and proname like 'pw\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.n);
    if f.proname in ('pw_sync','pw_new','pw_save','pw_attach','pw_review','pw_lead','pw_on_file','pw_mark') then execute format('grant execute on function %s to authenticated', f.n); end if;
  end loop; end $$;
