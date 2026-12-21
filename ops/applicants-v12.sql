-- Dec 21, 2026 (Ms. Orr): a home cannot be marked Verified until every required item is approved, including items nobody started.
-- 1. ap_verify_gaps checks the whole checklist, not only the items that have been opened. Keep this list in step with apply/ap-items.js.
-- 2. The old override accepted any note of 10 letters, and the page's own "Verified <date>" note counted. An exception now has to be
--    made on purpose, with a reason, by leadership (Ms. Orr or Mr. Orr), and it stays in the family's history.
-- Run after applicants-v11.sql.
create or replace function public.ap_verify_gaps(p_id uuid) returns text language plpgsql stable security definer set search_path = public as $$
declare d jsonb; na text[]; miss text[] := '{}'; k text[]; r record; binti boolean; need boolean;
begin
  if auth.uid() is not null and not public.ap_staff() then return null; end if;
  na := public.ap_na_items(p_id);
  select coalesce((select data from public.applicant_items where applicant_id = p_id and item = 'application'), '{}'::jsonb)
      || coalesce((select data from public.applicant_items where applicant_id = p_id and item = 'household_today'), '{}'::jsonb) into d;
  binti := exists (select 1 from public.applicant_items where applicant_id = p_id and data->>'carried_over' = 'Binti');
  foreach k slice 1 in array array[
    ['esign','Consent to sign electronically'],['application','Application'],['household_today','Your household today'],['bgc','Background check consent and release of information'],
    ['hmbgc','Background checks for household members and regular visitors'],['finance','Financial statement'],['up_id','Photo ID'],['up_ssn','Social Security card'],['up_birth','Birth certificate'],
    ['up_income','Proof of income'],['up_vehicle','Auto insurance and registration'],['up_driving','Driving records'],['up_relationship','Marriage and divorce papers'],['up_education','Diploma or transcript'],
    ['up_physical','Physician''s statement'],['up_affidavit','Notarized affidavit'],['up_pets','Pet vaccination records'],['up_home_ins','Homeowner''s or renter''s insurance'],['up_floorplan','Floor plan'],
    ['up_photos','Home photos'],['up_family_photo','Family photo'],['up_fire','Fire inspection'],['homecheck','Home readiness checklist'],['lead_walk1','Initial walk-through'],['up_cpr','CPR and First Aid'],
    ['lead_training','Pre-service training complete'],['questionnaire','Home study questionnaire'],['plan','Household plan'],['references','References'],['household_q','Household member questionnaires'],
    ['adult_q','Adult children questionnaires'],['lead_bgc','Background checks cleared'],['lead_refs','References received'],['lead_homestudy','Home study interviews and home assessment'],
    ['agreements','Caregiver agreements'],['dd','Reimbursement: direct deposit'],['lead_final','Final walk-through']] loop
    if k[1] = any(na) then continue; end if;
    select status into r from public.applicant_items where applicant_id = p_id and item = k[1];
    if r.status = 'approved' then continue; end if;
    need := case k[1]
      when 'household_today' then binti
      when 'hmbgc' then exists (select 1 from public.ap_check_people(p_id))
      when 'up_vehicle' then coalesce(nullif((select data->>'hhVehiclesGate' from public.applicant_items where applicant_id = p_id and item = 'plan'),''), nullif(d->>'hhVehiclesGate',''), 'Yes') = 'Yes'
      when 'up_relationship' then coalesce(d->>'hhMarital','') in ('Married','Divorced','Widowed','Separated') or d->>'cg1PrevMarried' = 'Yes' or (d->>'cg2PrevMarried' = 'Yes' and coalesce(d->>'hhSecond','Yes') = 'Yes')
      when 'references' then not ((select count(*) from public.applicant_invites where applicant_id = p_id and kind = 'reference' and status = 'completed' and related = 'family') >= 1
                              and (select count(*) from public.applicant_invites where applicant_id = p_id and kind = 'reference' and status = 'completed' and related = 'community') >= 2)
      when 'household_q' then exists (select 1 from jsonb_array_elements(case when d->>'hhOthersGate' = 'Yes' and jsonb_typeof(d->'hhMembers') = 'array' then d->'hhMembers' else '[]'::jsonb end) x
          where nullif(btrim(x->>'name'),'') is not null and (coalesce(x->>'dob','') !~ '^\d{4}-\d{2}-\d{2}$' or left(x->>'dob',10) <= to_char(current_date - interval '3 years', 'YYYY-MM-DD'))
            and not exists (select 1 from public.applicant_invites v where v.applicant_id = p_id and v.kind = 'household' and v.status = 'completed' and lower(btrim(v.name)) = lower(btrim(x->>'name'))))
      when 'adult_q' then exists (select 1 from jsonb_array_elements(case when d->>'hhAdultKidsGate' = 'Yes' and jsonb_typeof(d->'hhAdultKids') = 'array' then d->'hhAdultKids' else '[]'::jsonb end) x
          where nullif(btrim(x->>'name'),'') is not null and coalesce(x->>'contact','') !~ '^No'
            and not exists (select 1 from public.applicant_invites v where v.applicant_id = p_id and v.kind = 'adult_child' and v.status = 'completed' and lower(btrim(v.name)) = lower(btrim(x->>'name'))))
      else true end;
    -- an item that was opened and sent back still counts, even if the family's answers no longer call for it
    if need or (r.status in ('draft','returned','signing','submitted') and k[1] not in ('household_today','hmbgc')) then miss := miss || k[2]; end if;
  end loop;
  for r in select label from public.home_expirations where applicant_id = p_id and renewed_by is null and expires_on < current_date and not (coalesce(item,'') = any(na)) loop
    miss := miss || ('Expired: ' || r.label);
  end loop;
  return nullif(array_to_string(miss, '; '), '');
end $$;
revoke execute on function public.ap_verify_gaps(uuid) from public, anon;
grant execute on function public.ap_verify_gaps(uuid) to authenticated;

create or replace function public.ap_verify_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare g text;
begin
  if new.stage = 'verified' and old.stage <> 'verified' and coalesce(current_setting('bh.verify_override', true), '') <> 'yes' then
    g := public.ap_verify_gaps(new.id);
    if g is not null then raise exception 'This family is not ready to verify. Still needed: %', g; end if;
  end if;
  return new;
end $$;

create or replace function public.ap_set_stage(p_id uuid, p_stage text, p_note text)
returns public.applicants language plpgsql security definer set search_path = public as $$
declare a public.applicants; old text; nm text := nullif(trim(coalesce(p_note,'')),'');
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can change a stage.'; end if;
  if p_stage not in ('inquiry','application','walkthrough','training','homestudy','final','verified','withdrawn','denied') then raise exception 'Unknown stage'; end if;
  if p_stage in ('withdrawn','denied') and (nm is null or length(nm) < 4) then raise exception 'Give the reason.'; end if;
  select * into a from public.applicants where id = p_id;
  if a.id is null then raise exception 'Applicant not found.'; end if;
  old := a.stage;
  if old = p_stage then return a; end if;
  perform set_config('bh.verify_override', '', true);
  if p_stage = 'verified' and nm like 'Exception: %' then
    if not coalesce(public.bh_is_lead(), false) then raise exception 'Ms. Orr or Mr. Orr needs to approve an exception.'; end if;
    if length(nm) < 21 then raise exception 'Give the reason for the exception.'; end if;
    nm := left(nm || ' (Still needed at the time: ' || coalesce(public.ap_verify_gaps(p_id), 'nothing') || ')', 500);
    perform set_config('bh.verify_override', 'yes', true);
  end if;
  update public.applicants set stage = p_stage, stage_since = now(), last_activity = now(), stalled_alerted_at = null, updated_at = now()
   where id = p_id returning * into a;
  perform set_config('bh.verify_override', '', true);
  insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note) values (p_id, old, p_stage, nm);
  if p_stage in ('withdrawn','denied','verified') or old in ('withdrawn','denied','verified') then
    perform set_config('bh.standing_note', left(coalesce(nm, case when p_stage = 'verified' then 'Verified' else 'Application reopened' end), 300), true);
    update public.approved_people set standing = case p_stage when 'withdrawn' then 'Withdrawn' when 'denied' then 'Withdrawn' when 'verified' then 'Active' else 'Applicant' end
     where access = 'caregiver' and email in (a.email, coalesce(a.email2, a.email));
  end if;
  return a;
end $$;
revoke execute on function public.ap_set_stage(uuid,text,text) from public, anon;
grant execute on function public.ap_set_stage(uuid,text,text) to authenticated;
notify pgrst, 'reload schema';
select 'applicants-v12 ok' as done, (select count(*) from public.applicants where stage = 'verified') as verified_so_far;
