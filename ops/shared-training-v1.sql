-- Jan 1, 2027 (Ms. Orr): two caregivers who share one email each keep their own trainings, quiz results and certificates.
-- The second caregiver gets a training record of their own. Its address ends in @shared.benevolenthouse.org, which has no mailbox: it only names the record.
-- shares_email says whose sign-in opens it. Mail for that record goes to the shared email (SHARE v1 in each mail function).
-- No training record changes. No one is emailed.
begin;
alter table public.approved_people add column if not exists shares_email text;
alter table public.approved_people add column if not exists shared_uid uuid;  -- trainings waiting to move to this person's own sign-in (see shared_to_own)
alter table public.approved_people drop constraint if exists approved_people_shares_ok;
alter table public.approved_people add constraint approved_people_shares_ok check (
  (shares_email is null) = (email not like '%@shared.benevolenthouse.org')
  and (shares_email is null or (access = 'caregiver' and alias_of is null and coalesce(array_length(permissions,1),0) = 0 and shares_email = lower(shares_email))));
create unique index if not exists approved_people_one_share on public.approved_people (shares_email) where shares_email is not null and active;

-- internal: the record for the person who shares p_main's email, made if it is not there yet
create or replace function public.shared_make(p_main text, p_name text) returns text language plpgsql security definer set search_path = public as $$
declare m public.approved_people; e text; n text := btrim(regexp_replace(coalesce(p_name,''), '\s+', ' ', 'g'));
begin
  select * into m from public.approved_people where email = lower(btrim(p_main)) and active and access = 'caregiver' and alias_of is null and shares_email is null;
  if m.email is null or coalesce(m.caregiver_type,'') = 'Contracted Provider' then return null; end if;
  select email into e from public.approved_people where shares_email = m.email order by active desc limit 1;
  if e is not null then
    update public.approved_people set active = true, full_name = case when array_length(string_to_array(n,' '),1) >= 2 then n else full_name end where email = e and (not active or (n <> '' and full_name is distinct from n));
    if array_length(string_to_array(n,' '),1) >= 2 then update public.profiles set full_name = left(n,120) where lower(email) = e and full_name is distinct from left(n,120); end if;
    return e; end if;
  if coalesce(array_length(string_to_array(n,' '),1),0) < 2 or lower(n) = lower(btrim(coalesce(m.full_name,''))) then return null; end if;
  -- already on the list for this home under an address of their own
  if exists (select 1 from public.approved_people where active and home_label = m.home_label and lower(btrim(full_name)) = lower(n)) then return null; end if;
  e := substr(replace(gen_random_uuid()::text,'-',''),1,12) || '@shared.benevolenthouse.org';
  insert into public.approved_people(email, full_name, home_label, caregiver_type, access, active, standing, standing_since, kinship, adoption_motivated, preservice_on_file, shares_email)
  values (e, left(n,120), m.home_label, m.caregiver_type, 'caregiver', true, m.standing, m.standing_since, m.kinship, m.adoption_motivated, m.preservice_on_file, m.email);
  return e;
end $$;
revoke all on function public.shared_make(text, text) from public, anon, authenticated;

-- internal: the second caregiver gets an email of their own. The portal never changes a sign-in's email, so their records wait under the new
-- address (staff see them as before) and move to their own sign-in the first time they use it.
create or replace function public.shared_to_own(p_shared text, p_new text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid; n text := lower(btrim(p_new));
begin
  if n like '%@shared.benevolenthouse.org' or n !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Enter a valid email'; end if;
  if exists (select 1 from public.approved_people where email = n) or exists (select 1 from public.profiles where lower(email) = n) then raise exception 'That email is already in use in the portal.'; end if;
  select id into u from public.profiles where lower(email) = p_shared limit 1;
  update public.approved_people set email = n, shares_email = null, shared_uid = u where email = p_shared;
  update public.standing_history set email = n where email = p_shared;
  if u is not null then update public.profiles set email = n where id = u; end if;
end $$;
create or replace function public.shared_arrive() returns trigger language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  select shared_uid into u from public.approved_people where email = lower(new.email) and shared_uid is not null and shared_uid <> new.id;
  if u is null then return null; end if;
  update public.completions set user_id = new.id where user_id = u;
  update public.course_progress set user_id = new.id where user_id = u;
  update public.profiles set email = coalesce((select lower(email) from auth.users where id = u), 'moved') where id = u;
  update public.approved_people set shared_uid = null where email = lower(new.email);
  return null;
end $$;
drop trigger if exists shared_arrive on public.profiles;
create trigger shared_arrive after insert on public.profiles for each row execute function public.shared_arrive();
revoke all on function public.shared_arrive() from public, anon, authenticated;
revoke all on function public.shared_to_own(text, text) from public, anon, authenticated;

-- an applicant couple: the record follows the application
create or replace function public.shared_from_applicant() returns trigger language plpgsql security definer set search_path = public as $$
declare e text;
begin
  select email into e from public.approved_people where shares_email = new.email limit 1;
  if new.email2 is not null then
    if e is not null and not exists (select 1 from public.approved_people where email = new.email2) and not exists (select 1 from public.profiles where lower(email) = new.email2) then perform public.shared_to_own(e, new.email2);
    elsif e is not null then update public.approved_people set active = false where email = e; end if;
  elsif coalesce(new.name2,'') <> '' and new.stage not in ('withdrawn','denied') then perform public.shared_make(new.email, new.name2); end if;
  return null;
end $$;
drop trigger if exists shared_from_applicant on public.applicants;
create trigger shared_from_applicant after insert or update of name2, email2 on public.applicants for each row execute function public.shared_from_applicant();

-- the second record keeps the same home, status and access as the caregiver whose email it uses
create or replace function public.shared_follow() returns trigger language plpgsql security definer set search_path = public as $$
declare n2 text;
begin
  if new.shares_email is not null or new.access <> 'caregiver' or new.alias_of is not null then return null; end if;
  if tg_op = 'INSERT' then
    select name2 into n2 from public.applicants where email = new.email and email2 is null and coalesce(name2,'') <> '' and stage not in ('withdrawn','denied') limit 1;
    if n2 is not null then perform public.shared_make(new.email, n2); end if;
    return null; end if;
  update public.approved_people s set shares_email = new.email, home_label = new.home_label, standing = new.standing, standing_since = new.standing_since, kinship = new.kinship, adoption_motivated = new.adoption_motivated,
      active = case when old.active and not new.active then false when new.active and not old.active then true else s.active end
   where s.shares_email = old.email
     and (s.shares_email, s.home_label, s.standing, s.standing_since, s.kinship, s.adoption_motivated) is distinct from (new.email, new.home_label, new.standing, new.standing_since, new.kinship, new.adoption_motivated)
      or (s.shares_email = old.email and old.active is distinct from new.active);
  return null;
end $$;
drop trigger if exists shared_follow on public.approved_people;
create trigger shared_follow after insert or update on public.approved_people for each row execute function public.shared_follow();

-- who can train on this sign-in: the names for the "Who is training?" bar. Empty unless two people share it.
create or replace function public.shared_people() returns table(who text, full_name text, is_me boolean, email text) language sql stable security definer set search_path = public as $$
  with me as (select * from public.approved_people where email = lower(coalesce(auth.email(),'')) and active and access = 'caregiver' and alias_of is null),
       m as (select a.* from public.approved_people a, me where a.email = coalesce(me.shares_email, me.email) and a.active),
       s as (select a.* from public.approved_people a, m where a.shares_email = m.email and a.active)
  select 'main', coalesce(nullif(btrim(m.full_name),''), m.email), m.email = me.email, m.email from m, me where exists (select 1 from s)
  union all select 'second', s.full_name, s.email = me.email, m.email from s, m, me $$;
revoke all on function public.shared_people() from public, anon; grant execute on function public.shared_people() to authenticated;

-- staff: a verified home where two caregivers share one email, or the second one now has an email of their own
create or replace function public.shared_staff_add(p_main text, p_name text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.has_perm('manage_families'), false) then raise exception 'Not allowed'; end if;
  if coalesce(array_length(regexp_split_to_array(btrim(coalesce(p_name,'')), '\s+'),1),0) < 2 then raise exception 'Enter their full name.'; end if;
  if public.shared_make(p_main, p_name) is null then raise exception 'That person could not be added. Check that they are not already listed in this home.'; end if;
end $$;
create or replace function public.shared_staff_own_email(p_shared text, p_new text) returns void language plpgsql security definer set search_path = public as $$
declare m text;
begin
  if not coalesce(public.has_perm('manage_families'), false) then raise exception 'Not allowed'; end if;
  select shares_email into m from public.approved_people where email = p_shared;
  if m is null then raise exception 'That person does not share an email.'; end if;
  if exists (select 1 from public.applicants where email = m and email2 is null and stage not in ('verified','withdrawn','denied')) then
    update public.applicants set email2 = lower(btrim(p_new)) where email = m;  -- the application follows, and the record moves with it
    if exists (select 1 from public.approved_people where email = p_shared) then raise exception 'That email is already in use in the portal.'; end if;
  else perform public.shared_to_own(p_shared, p_new); end if;
end $$;
revoke all on function public.shared_staff_add(text, text), public.shared_staff_own_email(text, text) from public, anon;
grant execute on function public.shared_staff_add(text, text), public.shared_staff_own_email(text, text) to authenticated;

-- couples already in the pipeline with no second email
select public.shared_make(a.email, a.name2) from public.applicants a where a.email2 is null and coalesce(a.name2,'') <> '' and a.stage not in ('verified','withdrawn','denied');
commit;
notify pgrst, 'reload schema';
select 'shared-training-v1 ok' as done, count(*) as second_records from public.approved_people where shares_email is not null;
