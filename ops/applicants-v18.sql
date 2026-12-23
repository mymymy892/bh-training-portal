-- Dec 23, 2026 (Ms. Orr): a family moved over from Binti does not see its application until Benevolent House sends the invitation,
-- even when the caregivers can already sign in for trainings.
create or replace function public.ap_my_id() returns uuid language sql stable security definer set search_path = public as $$
  select id from public.applicants where (email = lower(coalesce(auth.email(),'')) or email2 = lower(coalesce(auth.email(),'')))
     and not (source ~* '^\s*binti\s*$' and welcome_sent_at is null) limit 1 $$;
