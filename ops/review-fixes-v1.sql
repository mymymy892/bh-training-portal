-- Dec 18, 2026: fixes from the two independent reviews of the applicant portal.
-- 1. A second caregiver added in the application gets their own sign-in automatically.
-- 2. A family sees its verification certificate only once the home is verified.
-- 3. "Ready to verify" check: moving a family to Verified with unfinished or expired items needs a typed reason.

-- 1. second caregiver sign-in
create or replace function public.ap_cg2_signin() returns trigger language plpgsql security definer set search_path = public as $$
declare a public.applicants; e text; nm text;
begin
  if new.item <> 'application' then return new; end if;
  e := lower(trim(coalesce(new.data->>'cg2Email','')));
  if e = '' or e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return new; end if;
  select * into a from public.applicants where id = new.applicant_id;
  if a.id is null or a.email2 is not null or e = a.email then return new; end if;
  if exists (select 1 from public.applicants where id <> a.id and (email = e or email2 = e)) then return new; end if;
  nm := nullif(trim(coalesce(new.data->>'cg2Name','')),'');
  update public.applicants set email2 = e, name2 = coalesce(name2, nm), has_second = true where id = a.id;
  if exists (select 1 from public.approved_people where email = e) then
    update public.approved_people set active = true, home_label = a.home_label, standing = 'Applicant' where email = e and access = 'caregiver';
  else
    insert into public.approved_people(email, full_name, home_label, caregiver_type, access, active, standing, kinship, adoption_motivated)
    select e, coalesce(nm, e), a.home_label, ap.caregiver_type, 'caregiver', true, 'Applicant', a.kinship, a.adoption_motivated
      from public.approved_people ap where ap.email = a.email limit 1;
  end if;
  insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note) values (a.id, a.stage, a.stage, 'Second caregiver sign-in turned on for ' || e);
  return new;
end $$;
drop trigger if exists ap_cg2_signin on public.applicant_items;
create trigger ap_cg2_signin after insert or update of data on public.applicant_items for each row execute function public.ap_cg2_signin();

-- 2. the certificate shows only for a verified home
create or replace function public.cert_mine() returns jsonb language sql stable security definer set search_path = public as $$
  select case when c.id is null then null else jsonb_build_object(
    'family_name', c.family_name, 'address', c.address, 'home_type', c.home_type, 'capacity', c.capacity,
    'ages_gender', c.ages_gender, 'services', c.services, 'verification_dates', c.verification_dates, 'issued_on', c.issued_on,
    'sig', (select data from public.cert_assets where key = 'sig_torr')) end
  from (select 1) x left join lateral (
    select h.* from public.home_certificates h
     where h.status = 'current'
       and ((h.home_label = public.my_home() and exists (select 1 from public.approved_people p where lower(p.email) = lower(coalesce(auth.email(),'')) and p.active and coalesce(p.standing,'Active') not in ('Applicant','Withdrawn')))
            or (h.applicant_id = public.ap_my_id() and exists (select 1 from public.applicants v where v.id = h.applicant_id and v.stage = 'verified')))
     order by h.id desc limit 1) c on true $$;
revoke execute on function public.cert_mine() from public, anon;
grant execute on function public.cert_mine() to authenticated;

-- 3. ready-to-verify check, as a guard in front of the existing stage change
create or replace function public.ap_verify_gaps(p_id uuid) returns text language sql stable security definer set search_path = public as $$
  select nullif(concat_ws('; ',
    (select 'not approved yet: ' || string_agg(replace(replace(item,'up_',''),'_',' '), ', ') from public.applicant_items
      where applicant_id = p_id and status in ('draft','returned','signing','submitted') and item not like 'lead_%'),
    (select 'expired: ' || string_agg(label, ', ') from public.home_expirations
      where applicant_id = p_id and renewed_by is null and expires_on < current_date)), '') $$;
revoke execute on function public.ap_verify_gaps(uuid) from public, anon;
grant execute on function public.ap_verify_gaps(uuid) to authenticated;

create or replace function public.ap_verify_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare g text; nm text;
begin
  if new.stage = 'verified' and old.stage <> 'verified' then
    g := public.ap_verify_gaps(new.id);
    if g is not null then
      if coalesce(current_setting('bh.verify_override', true), '') <> 'yes' then
        raise exception 'This family is not ready to verify (%). To verify anyway, type the reason in the note.', g;
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists ap_verify_guard on public.applicants;
create trigger ap_verify_guard before update of stage on public.applicants for each row execute function public.ap_verify_guard();

-- the staff stage change sets the override when a reason of 10+ characters is typed for Verified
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
  if p_stage = 'verified' and nm is not null and length(nm) >= 10 then perform set_config('bh.verify_override', 'yes', true); end if;
  update public.applicants set stage = p_stage, stage_since = now(), last_activity = now(), stalled_alerted_at = null, updated_at = now()
   where id = p_id returning * into a;
  insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note) values (p_id, old, p_stage, nm);
  if p_stage in ('withdrawn','denied','verified') or old in ('withdrawn','denied','verified') then
    perform set_config('bh.standing_note', coalesce(nm, case when p_stage = 'verified' then 'Verified' else 'Application reopened' end), true);
    update public.approved_people set standing = case p_stage when 'withdrawn' then 'Withdrawn' when 'denied' then 'Withdrawn' when 'verified' then 'Active' else 'Applicant' end
     where access = 'caregiver' and email in (a.email, coalesce(a.email2, a.email));
  end if;
  return a;
end $$;

notify pgrst, 'reload schema';
