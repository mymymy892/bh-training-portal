-- Dec 21, 2026 (Ms. Orr), step 2 of moving home documents into the portal.
-- Families upload a renewed document on their own page. Staff open it, confirm the new date, or send it back.
-- Until the Trackers are retired, staff also change the date there; the portal shows any item where the two do not match.
-- Notes: staff can explain an item (for example a rental car) and attach the emails or photos behind it.
alter table public.home_doc_dates add column if not exists reminders date[] not null default '{}';       -- every reminder for this due date
alter table public.home_doc_dates add column if not exists reminders_past date[] not null default '{}';  -- reminders from before the last renewal
alter table public.home_doc_dates add column if not exists ikey text generated always as (split_part(rkey,'|',1)||'|'||split_part(rkey,'|',2)||'|'||split_part(rkey,'|',3)) stored;
alter table public.family_docs add column if not exists ikey text generated always as (split_part(rkey,'|',1)||'|'||split_part(rkey,'|',2)||'|'||split_part(rkey,'|',3)) stored;
alter table public.family_docs add column if not exists h text generated always as (md5(rkey)) stored;   -- short code used in links, so no names are in a web address

create table if not exists public.doc_uploads (
  id bigint generated always as identity primary key,
  home_key text not null,
  home_label text,
  ikey text not null,                 -- the item, the same for every renewal (home, whose, what)
  item text not null,
  old_due date,                       -- the date this upload renews
  files text[] not null check (cardinality(files) between 1 and 6),
  names text[] not null default '{}',
  new_due date,
  note text check (length(note) <= 500),
  source text not null check (source in ('family','staff')),
  status text not null default 'submitted' check (status in ('submitted','accepted','returned','replaced')),
  submitted_by uuid default auth.uid(),
  submitted_name text,
  submitted_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_name text,
  reviewed_at timestamptz,
  reason text check (length(reason) <= 500)
);
create index if not exists doc_uploads_item on public.doc_uploads (ikey, id desc);
create index if not exists doc_uploads_open on public.doc_uploads (status);
create table if not exists public.doc_notes (
  id bigint generated always as identity primary key,
  home_key text not null,
  ikey text not null,
  item text not null,
  kind text not null check (kind in ('note','hold','confirmed')),   -- hold: known, waiting on something. confirmed: the date is right as entered
  body text not null check (length(btrim(body)) between 3 and 1500),
  for_due date,
  files text[] not null default '{}' check (cardinality(files) <= 6),
  names text[] not null default '{}',
  created_by uuid default auth.uid(),
  created_name text,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_name text
);
create index if not exists doc_notes_item on public.doc_notes (ikey, id desc);
alter table public.doc_uploads enable row level security;
alter table public.doc_notes enable row level security;
revoke all on public.doc_uploads, public.doc_notes from anon, authenticated;
grant select on public.doc_uploads, public.doc_notes to authenticated;
grant all on public.doc_uploads, public.doc_notes to service_role;
drop policy if exists doc_uploads_read on public.doc_uploads;
create policy doc_uploads_read on public.doc_uploads for select to authenticated using ((select public.ap_staff()));
drop policy if exists doc_notes_read on public.doc_notes;
create policy doc_notes_read on public.doc_notes for select to authenticated using ((select public.ap_staff()));
drop trigger if exists zz_audit on public.doc_uploads;
create trigger zz_audit after insert or update or delete on public.doc_uploads for each row execute function public.audit_row();
drop trigger if exists zz_audit on public.doc_notes;
create trigger zz_audit after insert or update or delete on public.doc_notes for each row execute function public.audit_row();

-- staff files (added for a family, or attached to a note) sit in their own folder, which families cannot open
drop policy if exists fd_add_staff on storage.objects;
create policy fd_add_staff on storage.objects for insert to authenticated
  with check (bucket_id = 'family-docs' and (storage.foldername(name))[1] = 'staff-files' and (select public.ap_staff()));

create or replace function public.doc_me() returns text language sql stable security definer set search_path = public as $$
  select coalesce((select full_name from public.profiles where id = auth.uid()), auth.email()) $$;
create or replace function public.doc_files_ok(p text[], folder text) returns boolean language sql stable security definer set search_path = public as $$
  select cardinality(p) between 1 and 6 and folder is not null and not exists (select 1 from unnest(p) f where split_part(f,'/',1) <> folder
    or not exists (select 1 from storage.objects o where o.bucket_id = 'family-docs' and o.name = f)) $$;
create or replace function public.doc_due_ok(d date) returns void language plpgsql as $$
declare t date := (now() at time zone 'America/Chicago')::date;
begin
  if d is null then raise exception 'Enter the new date.'; end if;
  if d < t then raise exception 'That date has already passed. Please check it.'; end if;
  if d > t + 5500 then raise exception 'That date is more than 15 years away. Please check it.'; end if;
end $$;

-- a family sends a renewed document for one of its own home's items
create or replace function public.doc_send(p_h text, p_files text[], p_names text[], p_new_due date, p_note text) returns bigint language plpgsql security definer set search_path = public as $$
declare f public.family_docs; nid bigint;
begin
  select * into f from public.family_docs where h = p_h and home_key = public.my_home_key();
  if f.rkey is null then raise exception 'This item was not found. Please refresh the page.'; end if;
  if not public.doc_files_ok(p_files, public.fam_folder()) then raise exception 'Upload the file first.'; end if;
  if p_new_due is not null then perform public.doc_due_ok(p_new_due); end if;
  update public.doc_uploads set status = 'replaced' where ikey = f.ikey and status in ('submitted','returned');
  insert into public.doc_uploads(home_key, home_label, ikey, item, old_due, files, names, new_due, note, source, submitted_name)
  values (f.home_key, public.my_home(), f.ikey, f.item, f.due, p_files, coalesce(p_names,'{}'), p_new_due, nullif(btrim(p_note),''), 'family', public.doc_me()) returning id into nid;
  return nid;
end $$;
-- what the family sees about its own uploads
create or replace function public.doc_mine() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('ikey', x.ikey, 'old_due', x.old_due, 'status', x.status, 'new_due', x.new_due, 'at', x.submitted_at, 'reason', x.reason)), '[]'::jsonb)
  from (select distinct on (ikey) * from public.doc_uploads where home_key = public.my_home_key() and status <> 'replaced'
    and not (status = 'accepted' and old_due is not null and new_due is not null and date_trunc('month', new_due) <= date_trunc('month', old_due)) order by ikey, id desc) x $$;
-- staff add a document the family sent another way (text, email, in person); it goes on file right away
create or replace function public.doc_add(p_ikey text, p_files text[], p_names text[], p_new_due date, p_note text) returns bigint language plpgsql security definer set search_path = public as $$
declare d public.home_doc_dates; nid bigint; hl text;
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  select * into d from public.home_doc_dates where ikey = p_ikey order by due desc nulls last limit 1;
  if d.rkey is null then raise exception 'Item not found.'; end if;
  if not public.doc_files_ok(p_files, 'staff-files') then raise exception 'Upload the file first.'; end if;
  perform public.doc_due_ok(p_new_due);
  select home_label into hl from public.approved_people where active and access = 'caregiver' and regexp_replace(lower(split_part(split_part(coalesce(home_label,''),',',1),'-',1)),'[^a-z]','','g') = d.home_key limit 1;
  update public.doc_uploads set status = 'replaced' where ikey = p_ikey and status in ('submitted','returned');
  insert into public.doc_uploads(home_key, home_label, ikey, item, old_due, files, names, new_due, note, source, status, submitted_name, reviewed_by, reviewed_name, reviewed_at)
  values (d.home_key, hl, d.ikey, d.item, d.due, p_files, coalesce(p_names,'{}'), p_new_due, nullif(btrim(p_note),''), 'staff', 'accepted', public.doc_me(), auth.uid(), public.doc_me(), now()) returning id into nid;
  return nid;
end $$;
create or replace function public.doc_review(p_id bigint, p_ok boolean, p_new_due date, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare u public.doc_uploads;
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  select * into u from public.doc_uploads where id = p_id for update;
  if u.id is null or u.status <> 'submitted' then raise exception 'This was already reviewed. Please refresh the page.'; end if;
  if p_ok then perform public.doc_due_ok(p_new_due);
  elsif length(btrim(coalesce(p_reason,''))) < 5 then raise exception 'Tell the family what needs to change.'; end if;
  update public.doc_uploads set status = case when p_ok then 'accepted' else 'returned' end, new_due = case when p_ok then p_new_due else new_due end,
    reason = case when p_ok then null else btrim(p_reason) end, reviewed_by = auth.uid(), reviewed_name = public.doc_me(), reviewed_at = now() where id = p_id;
end $$;
create or replace function public.doc_note(p_ikey text, p_kind text, p_body text, p_files text[], p_names text[]) returns bigint language plpgsql security definer set search_path = public as $$
declare d public.home_doc_dates; nid bigint;
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  select * into d from public.home_doc_dates where ikey = p_ikey order by due desc nulls last limit 1;
  if d.rkey is null then raise exception 'Item not found.'; end if;
  if coalesce(cardinality(p_files),0) > 0 and not public.doc_files_ok(p_files, 'staff-files') then raise exception 'Upload the file first.'; end if;
  insert into public.doc_notes(home_key, ikey, item, kind, body, for_due, files, names, created_name)
  values (d.home_key, d.ikey, d.item, p_kind, btrim(p_body), d.due, coalesce(p_files,'{}'), coalesce(p_names,'{}'), public.doc_me()) returning id into nid;
  return nid;
end $$;
-- a note is never erased: ending it keeps it in the item's history
create or replace function public.doc_note_end(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  update public.doc_notes set ended_at = now(), ended_name = public.doc_me() where id = p_id and ended_at is null;
end $$;
-- codes only (no names), so the reminder emails stop asking for an item the family already sent
create or replace function public.doc_upload_marks() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(md5(ikey||'|'||old_due::text), (submitted_at at time zone 'America/Chicago')::date), '{}'::jsonb)
  from (select ikey, old_due, max(submitted_at) submitted_at from public.doc_uploads where old_due is not null and status in ('submitted','accepted')
    and (status = 'submitted' or new_due is null or date_trunc('month', new_due) > date_trunc('month', old_due)) group by 1,2) x $$;

revoke execute on function public.doc_me(), public.doc_files_ok(text[],text), public.doc_due_ok(date), public.doc_send(text,text[],text[],date,text), public.doc_mine(), public.doc_add(text,text[],text[],date,text),
  public.doc_review(bigint,boolean,date,text), public.doc_note(text,text,text,text[],text[]), public.doc_note_end(bigint) from public, anon;
revoke execute on function public.doc_me(), public.doc_files_ok(text[],text), public.doc_due_ok(date) from authenticated;
grant execute on function public.doc_send(text,text[],text[],date,text), public.doc_mine(), public.doc_add(text,text[],text[],date,text), public.doc_review(bigint,boolean,date,text), public.doc_note(text,text,text,text[],text[]), public.doc_note_end(bigint) to authenticated;
revoke execute on function public.doc_upload_marks() from public;
grant execute on function public.doc_upload_marks() to anon, authenticated, service_role;
notify pgrst, 'reload schema';
select 'doc-uploads ok' as done;
