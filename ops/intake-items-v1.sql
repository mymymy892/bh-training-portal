-- Dec 18, 2026: Social Security card, birth certificate, family photo and homeowner's or renter's insurance;
-- "did not finish high school" (Benevolent House test) and "no home insurance" choices.
create or replace function public.ap_family_items() returns text[] language sql immutable as $$
  select array['esign','application','household_today','bgc','hmbgc','finance','up_id','up_ssn','up_birth','up_income','up_vehicle','up_driving','up_relationship','up_education',
               'up_physical','up_tb','up_affidavit','up_pets','up_home_ins','up_floorplan','up_photos','up_family_photo','up_fire','homecheck','up_cpr','questionnaire','plan','references',
               'agreements','dd'] $$;
create or replace function public.ap_not_applicable(p_item text, p_note text)
returns public.applicant_items language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id(); a public.applicants; r public.applicant_items;
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  select * into a from public.applicants where id = me;
  if a.stage in ('verified','withdrawn','denied') then raise exception 'This application is closed. Please call Benevolent House at (214) 774-4871.'; end if;
  if p_item not in ('up_pets','up_fire','up_education','up_home_ins') then raise exception 'This item is needed for every family.'; end if;
  if not exists (select 1 from public.applicant_items where applicant_id = me and item = 'esign' and status in ('submitted','approved')) then
    raise exception 'Please agree to sign electronically first.'; end if;
  select * into r from public.applicant_items where applicant_id = me and item = p_item;
  if r.status = 'approved' then raise exception 'This item is already approved.'; end if;
  insert into public.applicant_items(applicant_id, item, status, data, submitted_at, submitted_by, updated_at)
  values (me, p_item, 'submitted', jsonb_build_object('not_applicable', true, 'note', left(coalesce(p_note,''),300)), now(), lower(auth.email()), now())
  on conflict (applicant_id, item) do update set status = 'submitted', data = excluded.data, files = '{}', submitted_at = now(),
     submitted_by = excluded.submitted_by, reviewed_at = null, reviewed_by = null, review_note = null, updated_at = now()
  returning * into r;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = me;
  return r;
end $$;
create or replace function public.ap_set_expirations(p_item text, p_rows jsonb) returns int language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id(); r jsonb; n int := 0;
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  if p_item not in ('up_cpr','up_vehicle','up_pets','up_id','up_home_ins') then raise exception 'Unknown item'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 20 then raise exception 'Too many dates'; end if;
  delete from public.home_expirations where applicant_id = me and item = p_item and home_label is null;
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.home_expirations(applicant_id, item, label, expires_on) values (me, p_item, left(r->>'label',200), (r->>'expires')::date);
    n := n + 1;
  end loop;
  return n;
end $$;
create or replace function public.ap_carry_exp(p_id uuid, p_item text, p_rows jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0;
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  if p_item not in ('up_cpr','up_vehicle','up_pets','up_id','up_home_ins') then raise exception 'Unknown item'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_rows,'[]'::jsonb)) loop
    if nullif(trim(r->>'label'),'') is null or (r->>'expires') is null then continue; end if;
    if (r->>'expires')::date < current_date - 3650 or (r->>'expires')::date > current_date + 3650 then raise exception 'Check the date for %', r->>'label'; end if;
    insert into public.home_expirations(applicant_id, item, label, expires_on) values (p_id, p_item, left(r->>'label',200), (r->>'expires')::date);
    n := n + 1;
  end loop;
  return n;
end $$;
notify pgrst, 'reload schema';
