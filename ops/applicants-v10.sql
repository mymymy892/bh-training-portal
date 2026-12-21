-- Dec 21, 2026 (Ms. Orr): the family file page.
-- 1. "Not applicable" with a required reason, for a whole item or for one person on the household background check form.
--    Nothing is deleted: the mark is undone, never erased, so who marked it, why and when always stays on record.
--    Items every family must have cannot be marked. Families are only told which items are not needed, never the reason.
-- 2. A label for each person on the household form: household member, regular visitor, or babysitter or backup caregiver.
-- 3. Staff documents (kinship assessment, prior agency files, other documents). Families can never read these.
-- 4. Prior agencies and the records requests sent to them (sent by apply-mail, mode "agency_request").
-- Run once after applicants-v9.sql. Adds tables, functions and one column; nothing is removed.

alter table public.applicants add column if not exists transferring boolean not null default false;

create table if not exists public.applicant_na (
  id bigint generated always as identity primary key,
  applicant_id uuid not null references public.applicants(id) on delete cascade,
  item text not null check (item ~ '^[a-z0-9_]{2,40}$'),
  person text not null default '' check (length(person) <= 160),
  was text not null default '',       -- for a person: member or visitor, and date of birth, when marked. If either changes, the mark no longer counts.
  reason text not null check (length(reason) between 4 and 500),
  marked_at timestamptz not null default now(),
  marked_name text,
  undone_at timestamptz,
  undone_name text
);
create unique index if not exists applicant_na_active on public.applicant_na (applicant_id, item, lower(person), was) where undone_at is null;

create table if not exists public.applicant_people (
  id bigint generated always as identity primary key,
  applicant_id uuid not null references public.applicants(id) on delete cascade,
  person text not null check (length(person) between 1 and 160),
  was text not null default '',
  label text not null check (label in ('Household member','Regular visitor','Babysitter or backup caregiver')),
  set_at timestamptz not null default now(),
  set_name text
);
create unique index if not exists applicant_people_one on public.applicant_people (applicant_id, lower(person), was);

create table if not exists public.applicant_agencies (
  id bigint generated always as identity primary key,
  applicant_id uuid not null references public.applicants(id) on delete cascade,
  name text not null check (length(name) between 2 and 160),
  contact_name text check (contact_name is null or length(contact_name) <= 120),
  contact_email text check (contact_email is null or contact_email ~ '^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]{2,}$'),
  arrived text[] not null default '{}',
  added_name text,
  created_at timestamptz not null default now()
);
create unique index if not exists applicant_agencies_one on public.applicant_agencies (applicant_id, lower(name));

-- one row per request; only the email function writes the sent fields
create table if not exists public.applicant_agency_requests (
  id bigint generated always as identity primary key,
  agency_id bigint not null references public.applicant_agencies(id) on delete cascade,
  applicant_id uuid not null references public.applicants(id) on delete cascade,
  kind text not null check (kind in ('transfer','background')),
  sent_at timestamptz not null default now(),
  sent_name text,
  sent_to text[] not null default '{}',
  got_request_on date not null,       -- the day the agency received our request; records are due by the 10th day after
  reminders int not null default 0,
  reminded_at timestamptz,
  received_on date,
  received_name text
);
create unique index if not exists applicant_agency_requests_one on public.applicant_agency_requests (agency_id, kind);

create table if not exists public.applicant_docs (
  id bigint generated always as identity primary key,
  applicant_id uuid not null references public.applicants(id) on delete cascade,
  kind text not null check (kind in ('kinship','agency','other')),
  agency_id bigint references public.applicant_agencies(id) on delete set null,
  title text not null check (length(title) between 2 and 160),
  received_on date not null,
  note text check (note is null or length(note) <= 500),
  files text[] not null check (cardinality(files) > 0),
  uploaded_at timestamptz not null default now(),
  uploaded_name text,
  removed_at timestamptz,
  removed_name text,
  removed_why text,
  filed_at timestamptz,
  filed_where text
);
create index if not exists applicant_docs_a on public.applicant_docs (applicant_id) where removed_at is null;

-- staff may read; every change goes through the functions below
do $$ declare t text; begin
  foreach t in array array['applicant_na','applicant_people','applicant_agencies','applicant_agency_requests','applicant_docs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_staff', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.ap_staff()))', t || '_staff', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop trigger if exists zz_audit on public.%I', t);
    execute format('create trigger zz_audit after insert or update or delete on public.%I for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- the people on the household background check form: household members and regular visitors who are 14, or turn 14 within 45 days
create or replace function public.ap_check_people(p_id uuid) returns table(person text, was text) language sql stable security definer set search_path = public as $$
  with m as (
    select coalesce((select data from public.applicant_items where applicant_id = p_id and item = 'application'), '{}'::jsonb)
        || coalesce((select data from public.applicant_items where applicant_id = p_id and item = 'household_today'), '{}'::jsonb) as d),
  r as (
    select x, 'member' as k from m, jsonb_array_elements(case when d->>'hhOthersGate' = 'Yes' and jsonb_typeof(d->'hhMembers') = 'array' then d->'hhMembers' else '[]'::jsonb end) x
    union all
    select x, 'visitor' from m, jsonb_array_elements(case when d->>'hhVisitorsGate' = 'Yes' and jsonb_typeof(d->'hhVisitors') = 'array' then d->'hhVisitors' else '[]'::jsonb end) x)
  select btrim(x->>'name'), k || '|' || coalesce(x->>'dob','') from r
   where nullif(btrim(x->>'name'),'') is not null and coalesce(x->>'relation','') <> 'Foster child'
     and (coalesce(x->>'dob','') !~ '^\d{4}-\d{2}-\d{2}$' or left(x->>'dob',10) <= to_char(current_date + 45 - interval '14 years', 'YYYY-MM-DD')) $$;
revoke all on function public.ap_check_people(uuid) from public, anon, authenticated;

-- items that are fully not applicable for a family (the household form counts once every person on it is marked)
create or replace function public.ap_na_items(p_id uuid) returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(i), '{}') from (
    select item as i from public.applicant_na where applicant_id = p_id and person = '' and undone_at is null
    union
    select 'hmbgc' where exists (select 1 from public.ap_check_people(p_id))
      and not exists (select 1 from public.ap_check_people(p_id) n where not exists (
        select 1 from public.applicant_na x where x.applicant_id = p_id and x.item = 'hmbgc' and x.undone_at is null and lower(x.person) = lower(n.person) and x.was = n.was))) z $$;
revoke all on function public.ap_na_items(uuid) from public, anon, authenticated;
grant execute on function public.ap_na_items(uuid) to service_role;

create or replace function public.ap_na(p_id uuid, p_item text, p_person text, p_reason text, p_undo boolean default false, p_was text default '')
returns void language plpgsql security definer set search_path = public as $$
declare who text := public.ap_reviewer_name(auth.uid()); pn text := btrim(coalesce(p_person,'')); ws text := coalesce(p_was,''); rs text := btrim(coalesce(p_reason,''));
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  if not exists (select 1 from public.applicants where id = p_id) then raise exception 'Applicant not found.'; end if;
  if p_undo then
    update public.applicant_na set undone_at = now(), undone_name = who
     where applicant_id = p_id and item = p_item and lower(person) = lower(pn) and was = ws and undone_at is null;
    if not found then raise exception 'That was already undone.'; end if;
    return;
  end if;
  if p_item = 'hmbgc' then
    if pn = '' then raise exception 'Mark each person on this form separately.'; end if;
    if not exists (select 1 from public.ap_check_people(p_id) n where lower(n.person) = lower(pn) and n.was = ws) then raise exception 'That person is not on the application.'; end if;
  elsif p_item in ('up_vehicle','up_driving','up_relationship','up_education','up_pets','up_family_photo','household_q','adult_q','dd') then
    pn := ''; ws := '';
  else raise exception 'This item is needed for every family.'; end if;
  if p_item = 'hmbgc' and not (split_part(rs, ':', 1) = any(case when ws like 'member|%' then array['No longer lives in the home','Listed by mistake'] else array['No longer visits regularly','Does not visit regularly','Listed by mistake'] end)) then
    raise exception 'Choose why this person does not need a background check.'; end if;
  if length(rs) < 4 then raise exception 'Add a short reason.'; end if;
  insert into public.applicant_na (applicant_id, item, person, was, reason, marked_name) values (p_id, p_item, pn, ws, left(rs,500), who);
exception when unique_violation then raise exception 'That is already marked not applicable.';
end $$;
revoke all on function public.ap_na(uuid,text,text,text,boolean,text) from public, anon;
grant execute on function public.ap_na(uuid,text,text,text,boolean,text) to authenticated;

-- what the signed-in family (or staff previewing a family) does not need to do. The reason is never included.
create or replace function public.ap_my_na(p_id uuid default null) returns table(item text, person text, was text) language sql stable security definer set search_path = public as $$
  select n.item, n.person, n.was from public.applicant_na n
   where n.undone_at is null and n.applicant_id = case when p_id is not null and public.ap_staff() then p_id else public.ap_my_id() end $$;
revoke all on function public.ap_my_na(uuid) from public, anon;
grant execute on function public.ap_my_na(uuid) to authenticated;

create or replace function public.ap_person_label(p_id uuid, p_person text, p_label text, p_was text default '') returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  if not exists (select 1 from public.ap_check_people(p_id) n where lower(n.person) = lower(btrim(p_person)) and n.was = coalesce(p_was,'')) then raise exception 'That person is not on the application.'; end if;
  insert into public.applicant_people (applicant_id, person, was, label, set_name) values (p_id, btrim(p_person), coalesce(p_was,''), p_label, public.ap_reviewer_name(auth.uid()))
  on conflict (applicant_id, lower(person), was) do update set label = excluded.label, set_at = now(), set_name = excluded.set_name;
end $$;
revoke all on function public.ap_person_label(uuid,text,text,text) from public, anon;
grant execute on function public.ap_person_label(uuid,text,text,text) to authenticated;

create or replace function public.ap_agency_save(p_id uuid, p_name text, p_contact text, p_email text, p_arrived text[] default null, p_agency bigint default null)
returns public.applicant_agencies language plpgsql security definer set search_path = public as $$
declare r public.applicant_agencies; em text := nullif(lower(btrim(coalesce(p_email,''))),''); s text;
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  if length(btrim(coalesce(p_name,''))) < 2 then raise exception 'Add the agency''s name.'; end if;
  if em is not null and em !~ '^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]{2,}$' then raise exception 'Please check the email address.'; end if;
  foreach s in array coalesce(p_arrived,'{}') loop
    if s not in ('home_study','summary','deficiencies','violations') then raise exception 'Unknown record'; end if;
  end loop;
  if p_agency is not null then
    update public.applicant_agencies set name = left(btrim(p_name),160), contact_name = nullif(left(btrim(coalesce(p_contact,'')),120),''), contact_email = em, arrived = coalesce(p_arrived, arrived)
     where id = p_agency and applicant_id = p_id returning * into r;
    if r.id is null then raise exception 'Agency not found.'; end if;
    return r;
  end if;
  insert into public.applicant_agencies (applicant_id, name, contact_name, contact_email, arrived, added_name)
  values (p_id, left(btrim(p_name),160), nullif(left(btrim(coalesce(p_contact,'')),120),''), em, coalesce(p_arrived,'{}'), public.ap_reviewer_name(auth.uid()))
  returning * into r;
  return r;
exception when unique_violation then raise exception 'That agency is already on the list. Use Edit on its row.';
end $$;
revoke all on function public.ap_agency_save(uuid,text,text,text,text[],bigint) from public, anon;
grant execute on function public.ap_agency_save(uuid,text,text,text,text[],bigint) to authenticated;

-- an agency added by mistake comes off only while nothing was sent to it and nothing is filed under it (the change log keeps it)
create or replace function public.ap_agency_remove(p_agency bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  if exists (select 1 from public.applicant_agency_requests where agency_id = p_agency) or exists (select 1 from public.applicant_docs where agency_id = p_agency) then
    raise exception 'This agency already has a request or a document, so it stays on record.'; end if;
  delete from public.applicant_agencies where id = p_agency;
end $$;
revoke all on function public.ap_agency_remove(bigint) from public, anon;
grant execute on function public.ap_agency_remove(bigint) to authenticated;

-- the two dates staff keep on a request: when the agency got it, and when the records came back
create or replace function public.ap_agency_dates(p_req bigint, p_got date, p_received date) returns void language plpgsql security definer set search_path = public as $$
declare r public.applicant_agency_requests; today date := (now() at time zone 'America/Chicago')::date;
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  select * into r from public.applicant_agency_requests where id = p_req;
  if r.id is null then raise exception 'That request was not found.'; end if;
  if p_got is null or p_got < (r.sent_at at time zone 'America/Chicago')::date or p_got > today then raise exception 'The day the agency received it must be from the day it was sent up to today.'; end if;
  if p_received is not null and (p_received < (r.sent_at at time zone 'America/Chicago')::date or p_received > today) then raise exception 'The records date must be from the day it was sent up to today.'; end if;
  update public.applicant_agency_requests set got_request_on = p_got, received_on = p_received,
     received_name = case when p_received is null then null when received_on is distinct from p_received then public.ap_reviewer_name(auth.uid()) else received_name end
   where id = p_req;
end $$;
revoke all on function public.ap_agency_dates(bigint,date,date) from public, anon;
grant execute on function public.ap_agency_dates(bigint,date,date) to authenticated;

create or replace function public.ap_doc_add(p_id uuid, p_kind text, p_agency bigint, p_title text, p_received date, p_note text, p_files text[])
returns bigint language plpgsql security definer set search_path = public as $$
declare f text; n bigint;
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  if p_kind not in ('kinship','agency','other') then raise exception 'Unknown document type'; end if;
  if p_kind = 'agency' and not exists (select 1 from public.applicant_agencies where id = p_agency and applicant_id = p_id) then raise exception 'Choose the agency.'; end if;
  if length(btrim(coalesce(p_title,''))) < 2 then raise exception 'Say what the document is.'; end if;
  if p_received is null or p_received > (now() at time zone 'America/Chicago')::date then raise exception 'Check the date received.'; end if;
  if coalesce(cardinality(p_files),0) = 0 then raise exception 'Choose a file.'; end if;
  foreach f in array p_files loop
    if f not like 'staff/' || p_id::text || '/%' or not exists (select 1 from storage.objects where bucket_id = 'applicants' and name = f) then raise exception 'Upload the file again.'; end if;
  end loop;
  insert into public.applicant_docs (applicant_id, kind, agency_id, title, received_on, note, files, uploaded_name)
  values (p_id, p_kind, case when p_kind = 'agency' then p_agency end, left(btrim(p_title),160), p_received, nullif(left(btrim(coalesce(p_note,'')),500),''), p_files, public.ap_reviewer_name(auth.uid()))
  returning id into n;
  return n;
end $$;
revoke all on function public.ap_doc_add(uuid,text,bigint,text,date,text,text[]) from public, anon;
grant execute on function public.ap_doc_add(uuid,text,bigint,text,date,text,text[]) to authenticated;

-- a document added by mistake comes off the page; the file and the record of who took it off are kept
create or replace function public.ap_doc_remove(p_doc bigint, p_why text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  if length(btrim(coalesce(p_why,''))) < 4 then raise exception 'Add a short reason.'; end if;
  update public.applicant_docs set removed_at = now(), removed_name = public.ap_reviewer_name(auth.uid()), removed_why = left(btrim(p_why),300) where id = p_doc and removed_at is null;
  if not found then raise exception 'That document was not found.'; end if;
end $$;
revoke all on function public.ap_doc_remove(bigint,text) from public, anon;
grant execute on function public.ap_doc_remove(bigint,text) to authenticated;

-- the ready-to-verify check no longer waits on an item that does not apply
create or replace function public.ap_verify_gaps(p_id uuid) returns text language sql stable security definer set search_path = public as $$
  select case when auth.uid() is not null and not public.ap_staff() then null else nullif(concat_ws('; ',
    (select 'household member and visitor background check form not sent' where exists (select 1 from public.ap_check_people(p_id))
      and not ('hmbgc' = any(public.ap_na_items(p_id))) and not exists (select 1 from public.applicant_items where applicant_id = p_id and item = 'hmbgc')),
    (select 'not approved yet: ' || string_agg(replace(replace(item,'up_',''),'_',' '), ', ') from public.applicant_items
      where applicant_id = p_id and status in ('draft','returned','signing','submitted') and item not like 'lead_%' and not (item = any(public.ap_na_items(p_id)))),
    (select 'expired: ' || string_agg(label, ', ') from public.home_expirations
      where applicant_id = p_id and renewed_by is null and expires_on < current_date and not (coalesce(item,'') = any(public.ap_na_items(p_id))))), '') end $$;
revoke execute on function public.ap_verify_gaps(uuid) from public, anon;
grant execute on function public.ap_verify_gaps(uuid) to authenticated;

notify pgrst, 'reload schema';
select 'applicants-v10 ok' as done;
