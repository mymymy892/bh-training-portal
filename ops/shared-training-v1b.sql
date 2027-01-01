-- Jan 1, 2027: a corrected name on the application also corrects the name on the second caregiver's training record. Same as in shared-training-v1.sql.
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
select 'shared-training-v1b ok' as done, pg_get_functiondef('public.shared_make(text,text)'::regprocedure) like '%update public.profiles%' as names_follow;
