-- Dec 20, 2026 (Ms. Orr): new hires could not complete their first sign-in.
-- New hires are on the approved list with access 'onboarding' (onboarding-v1.sql), and handle_new_user / sync_approved
-- copy that access into profiles.role. The profiles role rule only allowed caregiver, staff and leadership, so creating
-- the profile failed and the sign-in code was reported as incorrect (seen with Naysa Watson).
-- 'onboarding' grants nothing extra: staff and leadership access is checked by name everywhere (bh_is_staff, bh_is_lead,
-- has_perm, my_role checks), so a hire still sees only her own onboarding and staff trainings.
-- Applied in the Supabase SQL editor on Dec 20, 2026. Safe to run again.

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('caregiver','staff','leadership','onboarding'));
