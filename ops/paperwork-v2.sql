-- Dec 9, 2026: Paperwork v2. Ms. Orr approved a scheduled writer with its own key. The writer can only: see documents that are
-- waiting, draft answers on forms nobody has started, hand in a written document for approval, and file approved documents in Drive.
-- It cannot approve, sign, or change anything else. Also: email notices, off until leadership turns them on.
alter table public.paperwork add column if not exists docx_path text;       -- Word copy of the written document
alter table public.paperwork add column if not exists doc jsonb;            -- the written document's content
alter table public.paperwork add column if not exists drafted_at timestamptz;  -- answers drafted from the file
alter table public.paperwork add column if not exists draft_note text;
-- The case manager reads a written document and confirms it before leadership sees it, so her signature and date are true.
alter table public.paperwork add column if not exists confirmed_at timestamptz;
alter table public.paperwork add column if not exists confirmed_by uuid;
alter table public.paperwork add column if not exists confirmed_name text;
-- "This is a mistake": staff say why, leadership decides. It never removes the item by itself.
alter table public.paperwork add column if not exists flag_why text;
alter table public.paperwork add column if not exists flag_note text;
alter table public.paperwork add column if not exists flag_date date;
alter table public.paperwork add column if not exists flag_at timestamptz;
alter table public.paperwork add column if not exists flag_by uuid;
alter table public.paperwork add column if not exists flag_name text;
alter table public.paperwork add column if not exists flag_answer text;   -- leadership's reply when it stays due
alter table public.paperwork add column if not exists draft_rev int;      -- rev right after answers were drafted
alter table public.paperwork add column if not exists filed_at timestamptz; -- Word and PDF copies saved in Google Drive
alter table public.paperwork add column if not exists filed_where text;

create table if not exists public.paperwork_keys (id int primary key, key_hash text not null, active boolean not null default true, created_at timestamptz not null default now(), last_used timestamptz, uses bigint not null default 0);
create table if not exists public.paperwork_settings (id int primary key check (id = 1), notices_on boolean not null default false, changed_at timestamptz, changed_by uuid);
insert into public.paperwork_settings(id) values (1) on conflict do nothing;
create table if not exists public.paperwork_notices (
  paperwork_id bigint not null references public.paperwork(id) on delete cascade, what text not null, stage text not null, due date not null default '2000-01-01',
  sent_at timestamptz not null default now(), primary key (paperwork_id, what, stage, due));
-- supporting documents that are not in Google Drive
create table if not exists public.paperwork_files (id bigint generated always as identity primary key, paperwork_id bigint not null references public.paperwork(id) on delete cascade, path text not null unique, name text not null,
  added_at timestamptz not null default now(), added_by uuid, added_name text, removed_at timestamptz, removed_name text);
create index if not exists paperwork_files_pw on public.paperwork_files(paperwork_id);
alter table public.paperwork_files enable row level security;
revoke all on public.paperwork_files from anon, authenticated;
drop policy if exists paperwork_files_staff on public.paperwork_files;
create policy paperwork_files_staff on public.paperwork_files for select to authenticated using ((select public.has_perm('manage_families')));
grant select on public.paperwork_files to authenticated;
drop trigger if exists zz_audit on public.paperwork_files;
create trigger zz_audit after insert or update or delete on public.paperwork_files for each row execute function public.audit_row();
alter table public.paperwork_keys enable row level security;
alter table public.paperwork_settings enable row level security;
alter table public.paperwork_notices enable row level security;
revoke all on public.paperwork_keys, public.paperwork_settings, public.paperwork_notices from anon, authenticated;
drop policy if exists paperwork_settings_read on public.paperwork_settings;
create policy paperwork_settings_read on public.paperwork_settings for select to authenticated using ((select public.has_perm('manage_families')));
grant select on public.paperwork_settings to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('paperwork','paperwork',false,15728640,
  array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/msword','image/jpeg','image/png','image/heic','image/webp'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists paperwork_files_add on storage.objects;
create policy paperwork_files_add on storage.objects for insert to authenticated with check (bucket_id = 'paperwork' and (select public.has_perm('manage_families'))
  and name ~ ('^sup/' || (select auth.uid())::text || '/PW[0-9]+-[0-9]+-[0-9]+[.](pdf|docx|doc|jpg|jpeg|png|heic|webp)$'));
drop policy if exists paperwork_files_read on storage.objects;
create policy paperwork_files_read on storage.objects for select to authenticated using (bucket_id = 'paperwork' and (select public.has_perm('manage_families')));

create or replace function public.pw_notices_set(p_on boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  update public.paperwork_settings set notices_on = p_on, changed_at = now(), changed_by = auth.uid() where id = 1;
end $$;

-- A written document sent back by leadership goes back to the writer with the note. Anything else goes back to staff.
create or replace function public.pw_review(p_id bigint, p_rev int, p_ok boolean, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if not p_ok and coalesce(btrim(p_note),'') = '' then raise exception 'Add a note saying what to change.'; end if;
  perform public.pw_lock(p_id, p_rev);
  if p_ok and exists (select 1 from public.paperwork where id = p_id and doc is not null and not uploaded and confirmed_at is null) then raise exception 'The case manager reads and confirms this one first.'; end if;
  if p_ok and exists (select 1 from public.paperwork where id = p_id and doc is not null and not uploaded and confirmed_by = auth.uid()) then raise exception 'You confirmed this one as the preparer, so the other leader approves it.'; end if;
  update public.paperwork set confirmed_at = case when p_ok then confirmed_at end, confirmed_by = case when p_ok then confirmed_by end, confirmed_name = case when p_ok then confirmed_name end,
    status = case when p_ok and uploaded then 'on_file' when p_ok then 'approved' when doc is not null and not uploaded then 'writing' else 'changes' end,
    file_path = case when not p_ok and doc is not null and not uploaded then null else file_path end,
    review_note = case when p_ok then null else left(btrim(p_note),1000) end,
    approved_at = case when p_ok then now() end, approved_by = case when p_ok then auth.uid() end, approved_name = case when p_ok then public.pw_me() end
   where id = p_id and status = 'submitted';
  if not found then raise exception 'This document is not waiting for approval.'; end if;
end $$;

create or replace function public.pw_confirm(p_id bigint, p_rev int, p_ok boolean, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if not p_ok and coalesce(btrim(p_note),'') = '' then raise exception 'Add a note saying what to change.'; end if;
  perform public.pw_lock(p_id, p_rev);
  update public.paperwork set confirmed_at = case when p_ok then now() end, confirmed_by = case when p_ok then auth.uid() end, confirmed_name = case when p_ok then public.pw_me() end,
    status = case when p_ok then status else 'writing' end, file_path = case when p_ok then file_path end, review_note = case when p_ok then null else left(btrim(p_note),1000) end
   where id = p_id and status = 'submitted' and doc is not null and not uploaded and confirmed_at is null;
  if not found then raise exception 'This document is not waiting to be read.'; end if;
end $$;

-- Staff: "This is a mistake". Reminders pause and leadership decides.
create or replace function public.pw_flag(p_id bigint, p_rev int, p_why text, p_note text, p_date date) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_why not in ('The home is still active','The home is inactive, not closed','The home closed on a different date','The child is still in this home','The child left on a different date','The child moved to another Benevolent House home','Something else') then raise exception 'Choose what is wrong.'; end if;
  if length(btrim(coalesce(p_note,''))) < 15 then raise exception 'Please explain in a full sentence.'; end if;
  if p_why like '%different date' and (p_date is null or p_date > public.pw_today()) then raise exception 'Enter the correct date.'; end if;
  perform public.pw_lock(p_id, p_rev);
  update public.paperwork set flag_why = p_why, flag_note = left(btrim(p_note),1000), flag_date = case when p_why like '%different date' then p_date end, flag_at = now(), flag_by = auth.uid(), flag_name = public.pw_me(), flag_answer = null
   where id = p_id and status in ('needs_info','changes','writing') and flag_at is null;
  if not found then raise exception 'That step does not apply to this document.'; end if;
end $$;
-- Leadership: agree (not needed) or keep it due. Either way the reason stays on record.
create or replace function public.pw_flag_decide(p_id bigint, p_rev int, p_agree boolean, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare w public.paperwork;
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  w := public.pw_lock(p_id, p_rev);
  if w.flag_at is null or w.status in ('approved','on_file','cancelled') then raise exception 'There is nothing to decide here.'; end if;
  if p_agree then
    update public.paperwork set status = 'cancelled', closed_note = left('Opened in error. ' || w.flag_why || ': ' || w.flag_note || coalesce(' (' || w.flag_name || ')',''),500), closed_at = now(), closed_by = auth.uid(), flag_at = null where id = p_id;
  else
    update public.paperwork set flag_at = null, flag_answer = left(coalesce(nullif(btrim(p_note),''),'This is still needed.'),1000) where id = p_id;
  end if;
end $$;
-- Staff: supporting documents. Adding one to a form nobody has started lets its answers be drafted again with the new information.
create or replace function public.pw_file_add(p_id bigint, p_path text, p_name text) returns int language plpgsql security definer set search_path = public as $$
declare w public.paperwork;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  select * into w from public.paperwork where id = p_id for update;
  if not found or w.status in ('approved','on_file','cancelled') then raise exception 'This document is finished. Leadership can reopen it.'; end if;
  if p_path is null or p_path !~ ('^sup/' || auth.uid()::text || '/PW' || p_id || '-[0-9]+-[0-9]+[.][a-z]+$') or not exists (select 1 from storage.objects where bucket_id = 'paperwork' and name = p_path) then raise exception 'Upload the file first.'; end if;
  if (select count(*) from public.paperwork_files where paperwork_id = p_id and removed_at is null) >= 40 then raise exception 'That is the most files one document can hold.'; end if;
  insert into public.paperwork_files(paperwork_id, path, name, added_by, added_name) values (p_id, p_path, left(coalesce(nullif(btrim(p_name),''),'Document'),200), auth.uid(), public.pw_me());
  if w.status = 'needs_info' and w.saved_at is null and w.drafted_at is not null then update public.paperwork set drafted_at = null, draft_rev = null where id = p_id; return w.rev + 1; end if;
  return w.rev;
end $$;
create or replace function public.pw_file_remove(p_file bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  update public.paperwork_files f set removed_at = now(), removed_name = public.pw_me() from public.paperwork w where f.id = p_file and f.removed_at is null and w.id = f.paperwork_id and w.status not in ('approved','on_file','cancelled');
  if not found then raise exception 'That file cannot be removed.'; end if;
end $$;

-- Save: as before, plus two fixes. Answers drafted while she had the form open do not block her save, and
-- editing answers that were already sent takes the document out of the writer's hands until she sends it again.
create or replace function public.pw_save(p_id bigint, p_rev int, p_data jsonb, p_submit boolean) returns int language plpgsql security definer set search_path = public as $$
declare w public.paperwork; ns text;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  select * into w from public.paperwork where id = p_id for update;
  if not found then raise exception 'Not found'; end if;
  if w.rev is distinct from p_rev and not (w.saved_at is null and w.draft_rev = w.rev and p_rev = w.rev - 1) then raise exception 'Someone else changed this document. Copy anything you just typed, then open it again.'; end if;
  if w.status in ('approved','on_file','cancelled') then raise exception 'This document is finished. Leadership can reopen it.'; end if;
  if w.flag_at is not null then raise exception 'This was marked as a mistake and is waiting for Ms. Orr or Mr. Orr to decide.'; end if;
  if jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 120000 then raise exception 'Could not save that form.'; end if;
  if w.status = 'submitted' then raise exception 'This document is waiting for approval. Leadership can send it back for changes.'; end if;
  ns := case when not p_submit then case when w.status = 'writing' then 'changes' else w.status end when w.kind in ('plan72','admission','addendum') then 'writing' else 'submitted' end;
  update public.paperwork set data = p_data, saved_at = now(), saved_by = auth.uid(), status = ns, uploaded = false,
    ccr_due = case when kind <> 'addendum' then ccr_due when p_data->>'ccr' = 'No' and length(btrim(coalesce(p_data->>'ccr_x',''))) >= 10 then null else public.pw_bizadd(event_date, 2) end,
    first_submitted_at = case when p_submit then coalesce(first_submitted_at, now()) else first_submitted_at end,
    submitted_at = case when p_submit then now() else submitted_at end,
    submitted_by = case when p_submit then auth.uid() else submitted_by end,
    submitted_name = case when p_submit then public.pw_me() else submitted_name end
   where id = p_id;
  return w.rev + 1;
end $$;

-- Keeps every version honest: confirmations, Drive copies and hand-attached files never outlive what they belong to.
create or replace function public.pw_bump() returns trigger language plpgsql set search_path = public as $$
begin new.rev := old.rev + 1;
  if new.doc is not null and not new.uploaded and new.status = 'submitted' and old.status = 'submitted' and (new.event_date, new.home_label) is distinct from (old.event_date, old.home_label) then
    new.status := 'writing'; new.review_note := 'The date or the home was corrected in the portal. Update the document to match.'; end if;
  if old.status in ('approved','on_file') and new.status not in ('approved','on_file') then new.filed_at := null; end if;
  if new.file_path is distinct from old.file_path and new.file_path is not null and new.file_path !~ '^PW[0-9]+-[0-9]+\.pdf$' then new.doc := null; new.docx_path := null; new.confirmed_at := null; new.confirmed_by := null; new.confirmed_name := null; end if;
  if new.status = 'writing' and old.status <> 'writing' then new.file_path := null; end if;
  if new.status not in ('submitted','approved','on_file') then new.confirmed_at := null; new.confirmed_by := null; new.confirmed_name := null; end if;
  if new.status in ('submitted','approved','on_file','cancelled') then new.flag_at := null; end if;
  return new; end $$;
-- A new round (sent back, rewritten, resubmitted, kept due) gets its own notices.
create or replace function public.pw_round() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.paperwork_notices where paperwork_id = new.id and (what in ('read','review','write') or (what = 'info' and new.status = 'changes'))  and new.status is distinct from old.status;
  if new.flag_at is distinct from old.flag_at then delete from public.paperwork_notices where paperwork_id = new.id and what = 'flag'; end if;
  return null; end $$;
drop trigger if exists pw_round on public.paperwork;
create trigger pw_round after update on public.paperwork for each row execute function public.pw_round();

-- A placement corrected after its documents were approved: say so on them.
create or replace function public.pw_on_placement_fix() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.paperwork set alert = 'The placement date or home was changed after this document was finished.' where placement_id = new.id and kind in ('plan72','admission') and status in ('approved','on_file') and alert is null;
  return null; end $$;
drop trigger if exists pw_on_placement_fix on public.placements;
create trigger pw_on_placement_fix after update on public.placements for each row when ((new.placement_date, new.home_label) is distinct from (old.placement_date, old.home_label)) execute function public.pw_on_placement_fix();

-- Ms. Orr, Dec 9, 2026: placement information is due the next day, and the admission assessment is written from that same information.
create or replace function public.pw_info(p_kind text, p_date date) returns date language sql immutable set search_path = public as $$
  select case when p_kind in ('plan72','admission') then p_date + 1 else least(public.pw_bizadd(p_date, 3), public.pw_final(p_kind, p_date, false)) end $$;
update public.paperwork set info_due = event_date + 1 where kind in ('plan72','admission') and status = 'needs_info' and info_due <> event_date + 1;
create or replace function public.pw_on_plan72() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.paperwork set data = new.data, status = 'writing', first_submitted_at = coalesce(first_submitted_at, now()), submitted_at = new.submitted_at, submitted_by = new.submitted_by, submitted_name = new.submitted_name
    , review_note = case when doc is not null then 'The placement information was corrected. Update the document to match.' end
   where kind = 'admission' and placement_id = new.placement_id and saved_at is null and not uploaded and status in ('needs_info','writing','submitted') and (doc is not null or file_path is null);
  update public.paperwork set alert = 'The placement information was changed after this document was finished.' where kind = 'admission' and placement_id = new.placement_id and status = 'approved' and alert is null;
  return null;
end $$;
drop trigger if exists pw_on_plan72 on public.paperwork;
create trigger pw_on_plan72 after update on public.paperwork for each row
  when (new.kind = 'plan72' and new.status = 'writing' and (old.status in ('needs_info','changes') or new.data is distinct from old.data) and new.data ? 'time') execute function public.pw_on_plan72();

-- Writer: checks the key (only its fingerprint is stored here).
create or replace function public.pw_key_ok(p_key text) returns boolean language plpgsql security definer set search_path = public, extensions as $$
begin
  if length(coalesce(p_key,'')) < 40 then return false; end if;
  update public.paperwork_keys set last_used = now(), uses = uses + 1 where active and key_hash = encode(digest(p_key,'sha256'),'hex');
  return found;
end $$;
-- Writer: drafts answers only on a form no one has started.
create or replace function public.pw_w_draft(p_id bigint, p_rev int, p_data jsonb, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 120000 then raise exception 'bad data'; end if;
  -- files and the certificate come only from staff
  select coalesce(jsonb_object_agg(k, v),'{}') into p_data from jsonb_each(p_data) e(k,v) where k <> 'cert' and k not like 'f\_%';
  update public.paperwork set data = p_data, drafted_at = now(), draft_rev = rev + 1, draft_note = left(p_note,1000) where id = p_id and rev = p_rev and status = 'needs_info' and saved_at is null and flag_at is null;
  if not found then raise exception 'changed'; end if;
end $$;
-- Writer: hands in a written document. It always waits for leadership.
create or replace function public.pw_w_document(p_id bigint, p_rev int, p_pdf text, p_docx text, p_doc jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_pdf !~ ('^PW' || p_id || '-[0-9]+\.pdf$') or p_docx !~ ('^PW' || p_id || '-[0-9]+\.docx$') or p_doc is null then raise exception 'bad file'; end if;
  update public.paperwork set file_path = p_pdf, docx_path = p_docx, doc = p_doc, status = 'submitted', confirmed_at = null, confirmed_by = null, confirmed_name = null where id = p_id and rev = p_rev and status = 'writing' and flag_at is null and kind in ('plan72','admission','addendum');
  if not found then raise exception 'changed'; end if;
end $$;
create or replace function public.pw_w_filed(p_id bigint, p_rev int, p_where text) returns void language plpgsql security definer set search_path = public as $$
begin
  update public.paperwork set filed_at = now(), filed_where = left(p_where,500) where id = p_id and rev = p_rev and status in ('approved','on_file') and filed_at is null;
  if not found then raise exception 'changed'; end if;
end $$;

do $$ declare f record; begin
  for f in select oid::regprocedure n, proname from pg_proc where pronamespace = 'public'::regnamespace and proname like 'pw\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.n);
    if f.proname in ('pw_sync','pw_new','pw_save','pw_attach','pw_review','pw_lead','pw_on_file','pw_mark','pw_confirm','pw_flag','pw_flag_decide','pw_file_add','pw_file_remove','pw_notices_set') then execute format('grant execute on function %s to authenticated', f.n); end if;
    if f.proname in ('pw_key_ok','pw_w_draft','pw_w_document','pw_w_filed') then execute format('grant execute on function %s to service_role', f.n); end if;
  end loop; end $$;
revoke insert, update, delete, truncate on public.paperwork, public.paperwork_keys, public.paperwork_settings from service_role;
revoke select on public.paperwork_keys from service_role;
grant select on public.paperwork, public.paperwork_settings to service_role;
grant select, insert, delete on public.paperwork_notices to service_role;
revoke insert, update, delete, truncate on public.paperwork_files from service_role;
grant select on public.paperwork_files, public.placements, public.placement_records, public.approved_people, public.family_profiles, public.cert_assets to service_role;
