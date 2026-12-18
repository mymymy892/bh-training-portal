-- Dec 18, 2026: "Done in Binti" carries expiration dates over, and Binti families confirm their household today.
create or replace function public.ap_carry_exp(p_id uuid, p_item text, p_rows jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0;
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  if p_item not in ('up_cpr','up_vehicle','up_pets','up_id') then raise exception 'Unknown item'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_rows,'[]'::jsonb)) loop
    if nullif(trim(r->>'label'),'') is null or (r->>'expires') is null then continue; end if;
    if (r->>'expires')::date < current_date - 3650 or (r->>'expires')::date > current_date + 3650 then raise exception 'Check the date for %', r->>'label'; end if;
    insert into public.home_expirations(applicant_id, item, label, expires_on) values (p_id, p_item, left(r->>'label',200), (r->>'expires')::date);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.ap_carry_exp(uuid,text,jsonb) from public, anon;
grant execute on function public.ap_carry_exp(uuid,text,jsonb) to authenticated;
-- a Binti family should not get the 3-month check-in the morning after their welcome email
update public.applicants set timeline_checkin_at = coalesce(timeline_checkin_at, now()) where source ilike 'binti' and timeline_start < current_date - 80;
notify pgrst, 'reload schema';
create or replace function public.ap_family_items() returns text[] language sql immutable as $$
  select array['esign','application','household_today','bgc','hmbgc','finance','up_id','up_income','up_vehicle','up_driving','up_relationship','up_education',
               'up_physical','up_tb','up_affidavit','up_pets','up_floorplan','up_photos','up_fire','homecheck','up_cpr','questionnaire','plan','references',
               'agreements','dd'] $$;
notify pgrst, 'reload schema';
