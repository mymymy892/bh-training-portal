-- Dec 21, 2026 (Ms. Orr): verified families add a frequent visitor, babysitter, respite care provider, backup caregiver or household member
-- on their portal home page, and that person gets the same background check form applicants' visitors use (apply/respond.html).
-- Not approved until staff record that the results came back eligible. The family sees where it stands, never the person's answers.
-- Run after applicants-v15.sql and settings-v2.sql.
begin;
create table if not exists public.home_people (
  id uuid primary key default gen_random_uuid(),
  home_label text not null,
  name text not null check (length(name) between 3 and 120),
  dob date not null,
  role text not null check (role in ('Frequent visitor','Babysitter','Respite care provider','Backup caregiver','Household member')),
  relation text check (length(relation) <= 120),
  often text check (length(often) <= 200),
  starts_on date,
  email text check (email is null or email ~ '^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]{2,}$'),
  phone text check (length(phone) <= 40),
  token text not null unique default encode(extensions.gen_random_bytes(24),'hex'),
  needs_form boolean not null default true,       -- a household member under 14 is listed, with no form
  status text not null default 'new' check (status in ('new','sent','opened','completed')),
  data jsonb,                                      -- who signed, when, and the file paths; never the answers
  added_at timestamptz not null default now(), added_by text, added_name text, by_staff boolean not null default false,
  sent_at timestamptz, opened_at timestamptz, completed_at timestamptz, reminded_at timestamptz, send_count int not null default 0,
  expires_at timestamptz not null default now() + interval '120 days',
  member_alerted_at timestamptz,
  bgc_alerted_at timestamptz, bgc_requested_at timestamptz, bgc_requested_on date, bgc_requested_name text, bgc_req_files text[] not null default '{}',
  cleared_on date, denied_on date, decided_at timestamptz, decided_name text, decided_note text check (length(decided_note) <= 500),
  ended_at timestamptz, ended_name text, ended_note text check (length(ended_note) <= 300),
  check (cleared_on is null or denied_on is null)
);
create index if not exists home_people_home on public.home_people (home_label) where ended_at is null;
create unique index if not exists home_people_one on public.home_people (home_label, lower(name)) where ended_at is null;
alter table public.home_people enable row level security;
drop policy if exists home_people_staff on public.home_people;
create policy home_people_staff on public.home_people for select to authenticated using ((select public.can_area('view','families')));
revoke all on public.home_people from anon, authenticated;
-- staff read everything except the private link itself
grant select (id,home_label,name,dob,role,relation,often,starts_on,email,phone,needs_form,status,data,added_at,added_by,added_name,by_staff,sent_at,opened_at,completed_at,reminded_at,send_count,expires_at,member_alerted_at,
  bgc_alerted_at,bgc_requested_at,bgc_requested_on,bgc_requested_name,bgc_req_files,cleared_on,denied_on,decided_at,decided_name,decided_note,ended_at,ended_name,ended_note) on public.home_people to authenticated;
grant all on public.home_people to service_role;
drop trigger if exists zz_audit on public.home_people;
create trigger zz_audit after insert or update or delete on public.home_people for each row execute function public.audit_row();

create or replace function public.hp_today() returns date language sql stable as $$ select (now() at time zone 'America/Chicago')::date $$;
create or replace function public.hp_home_ok(p_home text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.approved_people where home_label = p_home and active and access = 'caregiver' and coalesce(standing,'Active') not in ('Applicant','Withdrawn','Closed')) $$;
revoke all on function public.hp_home_ok(text) from public, anon, authenticated;
-- the row, if the person signed in is staff or a caregiver in that home
create or replace function public.hp_mine(p_id uuid) returns public.home_people language plpgsql stable security definer set search_path = public as $$
declare r public.home_people;
begin
  select * into r from public.home_people where id = p_id and ended_at is null;
  if r.id is null or not (public.can_area('edit','families') is true or (r.home_label = public.my_home() and public.hp_home_ok(r.home_label))) then raise exception 'That person was not found.'; end if;
  return r;
end $$;
revoke all on function public.hp_mine(uuid) from public, anon, authenticated;

-- the family's own list (null when the home is not verified, so the card does not show)
create or replace function public.hp_my() returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.my_home() is null or not public.hp_home_ok(public.my_home()) then null else coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'role',role,'relation',relation,'often',often,'email',email,
     'adult', dob <= (public.hp_today() - interval '18 years')::date, 'needs_form',needs_form,'status',status,'sent_at',sent_at,'completed_at',completed_at,'expired',expires_at < now(),'submitted',bgc_requested_at is not null,'cleared_on',cleared_on,'denied',denied_on is not null) order by added_at)
     from public.home_people where home_label = public.my_home() and ended_at is null), '[]'::jsonb) end $$;
revoke all on function public.hp_my() from public, anon;
grant execute on function public.hp_my() to authenticated;

create or replace function public.hp_add(p jsonb, p_home text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare h text; st boolean := p_home is not null; nm text := btrim(regexp_replace(coalesce(p->>'name',''),'\s+',' ','g')); d date; ro text := p->>'role'; em text := nullif(lower(btrim(coalesce(p->>'email',''))),''); t date := public.hp_today();
  a14 boolean; a18 boolean; cl date; nid uuid;
begin
  if st then
    if public.can_area('edit','families') is not true then raise exception 'Only Benevolent House staff can do this.'; end if;
    h := p_home;
  else h := public.my_home(); end if;
  if h is null or not public.hp_home_ok(h) then raise exception 'This is for verified homes. Please call Benevolent House at (214) 774-4871.'; end if;
  if length(nm) < 3 or position(' ' in nm) = 0 then raise exception 'Enter their full legal name.'; end if;
  if ro is null or ro not in ('Frequent visitor','Babysitter','Respite care provider','Backup caregiver','Household member') then raise exception 'Choose what best describes them.'; end if;
  begin d := (p->>'dob')::date; exception when others then d := null; end;
  if d is null or d > t or d < date '1900-01-01' then raise exception 'Check their date of birth.'; end if;
  a14 := d <= (t - interval '14 years')::date; a18 := d <= (t - interval '18 years')::date;
  if ro in ('Babysitter','Respite care provider','Backup caregiver') and not a18 then raise exception 'A % must be at least 18.', lower(ro); end if;
  if ro = 'Frequent visitor' and not a14 then raise exception 'Only visitors who are 14 or older need to be listed.'; end if;
  if em is not null and em !~ '^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]{2,}$' then raise exception 'Check their email address.'; end if;
  if em is not null and exists (select 1 from public.approved_people where home_label = h and lower(email) = em) then raise exception 'Please use the other person''s own email address.'; end if;
  if exists (select 1 from public.home_people where home_label = h and lower(name) = lower(nm) and ended_at is null) then raise exception 'That person is already on the list.'; end if;
  if (select count(*) from public.home_people where home_label = h and ended_at is null) >= 40 then raise exception 'That list is full. Please call us at (214) 774-4871.'; end if;
  if st and nullif(p->>'cleared_on','') is not null then
    cl := (p->>'cleared_on')::date; if cl > t then raise exception 'The approval date is after today. Check the date.'; end if;
  end if;
  insert into public.home_people (home_label,name,dob,role,relation,often,starts_on,email,phone,needs_form,added_by,added_name,by_staff,cleared_on,decided_at,decided_name,decided_note)
  values (h, nm, d, ro, nullif(left(btrim(coalesce(p->>'relation','')),120),''), nullif(left(btrim(coalesce(p->>'often','')),200),''), nullif(p->>'starts_on','')::date, em, nullif(left(btrim(coalesce(p->>'phone','')),40),''), a14 and cl is null,
    lower(auth.email()), coalesce((select full_name from public.approved_people where lower(email) = lower(auth.email()) limit 1), auth.email()), st,
    cl, case when cl is not null then now() end, case when cl is not null then public.ap_reviewer_name(auth.uid()) end, case when cl is not null then 'Approved before being added to the portal' end)
  returning id into nid;
  return nid;
end $$;
revoke all on function public.hp_add(jsonb,text) from public, anon;
grant execute on function public.hp_add(jsonb,text) to authenticated;

-- fill the form out together on this device, or for a teen whose parent signs
create or replace function public.hp_link(p_id uuid) returns text language plpgsql security definer set search_path = public as $$
declare r public.home_people := public.hp_mine(p_id);
begin
  if not r.needs_form or r.status = 'completed' then raise exception 'Their form is already done.'; end if;
  update public.home_people set expires_at = greatest(expires_at, now() + interval '7 days') where id = r.id;
  return r.token;
end $$;
revoke all on function public.hp_link(uuid) from public, anon;
grant execute on function public.hp_link(uuid) to authenticated;

create or replace function public.hp_email(p_id uuid, p_email text) returns void language plpgsql security definer set search_path = public as $$
declare r public.home_people := public.hp_mine(p_id); em text := nullif(lower(btrim(coalesce(p_email,''))),'');
begin
  if r.status = 'completed' or not r.needs_form then raise exception 'Their form is already done.'; end if;
  if r.dob > (public.hp_today() - interval '18 years')::date then raise exception 'A parent signs for anyone under 18. Please fill out their form together.'; end if;
  if em is null or em !~ '^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]{2,}$' then raise exception 'Please enter a valid email address.'; end if;
  if exists (select 1 from public.approved_people where home_label = r.home_label and lower(email) = em) then raise exception 'Please use the other person''s own email address.'; end if;
  -- a different address gets a new link, so one sent to the wrong person stops working
  update public.home_people set email = em, expires_at = now() + interval '120 days',
    token = case when email is distinct from em and sent_at is not null then encode(extensions.gen_random_bytes(24),'hex') else token end,
    sent_at = case when email is distinct from em then null else sent_at end, reminded_at = case when email is distinct from em then null else reminded_at end where id = r.id;
end $$;
revoke all on function public.hp_email(uuid,text) from public, anon;
grant execute on function public.hp_email(uuid,text) to authenticated;

create or replace function public.hp_end(p_id uuid, p_why text default null) returns void language plpgsql security definer set search_path = public as $$
declare r public.home_people := public.hp_mine(p_id);
begin
  update public.home_people set ended_at = now(), ended_name = coalesce((select full_name from public.approved_people where lower(email) = lower(auth.email()) limit 1), auth.email()), ended_note = nullif(left(btrim(coalesce(p_why,'')),300),'') where id = r.id;
end $$;
revoke all on function public.hp_end(uuid,text) from public, anon;
grant execute on function public.hp_end(uuid,text) to authenticated;

-- the person with the private link, no sign-in
create or replace function public.hp_open(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.home_people; n text[];
begin
  if p_token is null or p_token !~ '^[0-9a-f]{48}$' then return null; end if;
  select * into r from public.home_people where token = p_token;
  if r.id is null or r.ended_at is not null or r.expires_at < now() or not r.needs_form then return null; end if;
  if r.status in ('new','sent') then update public.home_people set status = 'opened', opened_at = now() where id = r.id; end if;
  n := public.hp_names(r.home_label);
  return jsonb_build_object('kind','bgc_person','home',true,'name',r.name,'relation',r.role,'minor',r.dob > (public.hp_today() - interval '18 years')::date,'done',r.status = 'completed','name1',n[1],'name2',n[2]);
end $$;
create or replace function public.hp_names(p_home text) returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(full_name order by id_), '{}') from (select full_name, min(email) as id_ from public.approved_people where home_label = p_home and active and access = 'caregiver' and nullif(btrim(full_name),'') is not null group by full_name order by 2 limit 2) z $$;
revoke all on function public.hp_names(text) from public, anon, authenticated;
grant execute on function public.hp_names(text) to service_role;
revoke all on function public.hp_open(text) from public;
grant execute on function public.hp_open(text) to anon, authenticated;

create or replace function public.hp_done(p_token text, p_path text, p_data jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare r public.home_people; f text;
begin
  select * into r from public.home_people where token = p_token for update;
  if r.id is null or r.ended_at is not null or r.expires_at < now() or not r.needs_form then raise exception 'This link is no longer active. Please call Benevolent House at (214) 774-4871.'; end if;
  if r.status = 'completed' then raise exception 'This form was already sent. Thank you!'; end if;
  foreach f in array array[p_path, coalesce(p_data->>'id_file',p_path), coalesce(p_data->>'ss_file',p_path)] loop
    if f not like 'staff/home/' || r.id::text || '/%' then raise exception 'Wrong folder'; end if; end loop;
  update public.home_people set status = 'completed', completed_at = now(), data = p_data || jsonb_build_object('file', p_path) where id = r.id;
  return r.id;
end $$;
revoke all on function public.hp_done(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.hp_done(text,text,jsonb) to service_role;

create or replace function public.hp_checks(p_id uuid, p_undo boolean default false, p_on date default null, p_files text[] default '{}') returns void language plpgsql security definer set search_path = public as $$
declare r public.home_people; f text; t date := public.hp_today();
begin
  if public.can_area('edit','families') is not true then raise exception 'Only Benevolent House staff can record this.'; end if;
  select * into r from public.home_people where id = p_id and status = 'completed' and ended_at is null for update;
  if r.id is null then raise exception 'That form has not been sent yet.'; end if;
  if p_undo then
    if r.cleared_on is not null or r.denied_on is not null then raise exception 'Undo the result first.'; end if;
    update public.home_people set bgc_requested_at = null, bgc_requested_on = null, bgc_requested_name = null, bgc_req_files = '{}' where id = r.id; return;
  end if;
  if r.bgc_requested_at is not null then raise exception 'That is already recorded.'; end if;
  if p_on is null or p_on > t or p_on < t - 120 then raise exception 'Check the date the checks were submitted.'; end if;
  if coalesce(cardinality(p_files),0) = 0 then raise exception 'Upload the copy of the submission.'; end if;
  foreach f in array p_files loop
    if f not like 'staff/home/' || r.id::text || '/%' or not exists (select 1 from storage.objects where bucket_id = 'applicants' and name = f) then raise exception 'Upload the file again.'; end if; end loop;
  update public.home_people set bgc_requested_at = now(), bgc_requested_on = p_on, bgc_requested_name = public.ap_reviewer_name(auth.uid()), bgc_req_files = p_files where id = r.id;
end $$;
revoke all on function public.hp_checks(uuid,boolean,date,text[]) from public, anon;
grant execute on function public.hp_checks(uuid,boolean,date,text[]) to authenticated;

create or replace function public.hp_decide(p_id uuid, p_what text, p_on date default null, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare r public.home_people; t date := public.hp_today();
begin
  if public.can_area('edit','families') is not true then raise exception 'Only Benevolent House staff can record this.'; end if;
  select * into r from public.home_people where id = p_id and ended_at is null for update;
  if r.id is null then raise exception 'That person was not found.'; end if;
  if p_what = 'undo' then update public.home_people set cleared_on = null, denied_on = null, decided_at = null, decided_name = null, decided_note = null where id = r.id; return; end if;
  if p_what not in ('cleared','denied') then raise exception 'Unknown result'; end if;
  if r.cleared_on is not null or r.denied_on is not null then raise exception 'A result is already recorded. Undo it first.'; end if;
  if p_what = 'cleared' and r.bgc_requested_at is null then raise exception 'Record that the checks were submitted first.'; end if;
  if p_on is null or p_on > t or (r.bgc_requested_on is not null and p_on < r.bgc_requested_on) then raise exception 'Check the date of the results.'; end if;
  update public.home_people set cleared_on = case when p_what = 'cleared' then p_on end, denied_on = case when p_what = 'denied' then p_on end, decided_at = now(), decided_name = public.ap_reviewer_name(auth.uid()), decided_note = nullif(left(btrim(coalesce(p_note,'')),500),'') where id = r.id;
end $$;
revoke all on function public.hp_decide(uuid,text,date,text) from public, anon;
grant execute on function public.hp_decide(uuid,text,date,text) to authenticated;

-- something on a finished form needs to be corrected: the first copy stays on file and the person starts a new form
create or replace function public.hp_redo(p_id uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare r public.home_people; nid uuid;
begin
  if public.can_area('edit','families') is not true then raise exception 'Only Benevolent House staff can do this.'; end if;
  select * into r from public.home_people where id = p_id and status = 'completed' and ended_at is null and cleared_on is null and denied_on is null for update;
  if r.id is null then raise exception 'That form cannot be sent again.'; end if;
  update public.home_people set ended_at = now(), ended_name = public.ap_reviewer_name(auth.uid()), ended_note = 'A new form was requested' where id = r.id;
  insert into public.home_people (home_label,name,dob,role,relation,often,starts_on,email,phone,added_by,added_name,by_staff,member_alerted_at)
  values (r.home_label,r.name,r.dob,r.role,r.relation,r.often,r.starts_on,r.email,r.phone,lower(auth.email()),public.ap_reviewer_name(auth.uid()),true,now()) returning id into nid;
  return nid;
end $$;
revoke all on function public.hp_redo(uuid) from public, anon;
grant execute on function public.hp_redo(uuid) to authenticated;
commit;
notify pgrst, 'reload schema';
select 'home-people-v1 ok' as done, (select count(distinct home_label) from public.approved_people a where public.hp_home_ok(a.home_label)) as homes_that_see_it,
  has_column_privilege('authenticated','public.home_people','token','select') as staff_page_sees_link, has_function_privilege('authenticated','public.hp_done(text,text,jsonb)','execute') as family_can_finish, has_function_privilege('anon','public.hp_add(jsonb,text)','execute') as stranger_can_add;
