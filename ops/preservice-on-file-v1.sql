-- Dec 19, 2026 (Ms. Orr): every family and staff member on the roster today completed pre-service before the portal,
-- so the one-time pre-service trainings are not shown to them as due. Applicants and new hires still take them in the portal.
alter table public.approved_people add column if not exists preservice_on_file boolean not null default false;

update public.approved_people p set preservice_on_file = true
 where coalesce(p.standing, 'Active') not in ('Applicant', 'Withdrawn')
   and coalesce(p.caregiver_type, '') not in ('Contracted Provider', 'Contracted Billing')
   and not exists (select 1 from public.onboarding_hires h where lower(h.email) = lower(p.email) and h.status = 'onboarding');

create or replace function public.preservice_on_file() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(bool_or(preservice_on_file), false) from public.approved_people
   where active and lower(email) = lower(coalesce(auth.email(), '')) $$;
revoke execute on function public.preservice_on_file() from public, anon;
grant execute on function public.preservice_on_file() to authenticated;
notify pgrst, 'reload schema';

select count(*) filter (where preservice_on_file) on_file, count(*) filter (where not preservice_on_file) still_take_preservice from public.approved_people where active;
