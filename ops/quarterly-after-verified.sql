-- Dec 23, 2026 (Ms. Orr): applicants are not asked for the quarterly TST-FC session or the quarterly well-being check-in until they are verified.
-- Returns true for a caregiver who is still an applicant. The page only uses it to leave those two items out; the status itself is never shown.
create or replace function public.quarterly_hold() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select coalesce(m.standing, a.standing) = 'Applicant' from public.approved_people a
    left join public.approved_people m on m.email = a.alias_of
   where a.active and a.access = 'caregiver' and lower(a.email) = lower(coalesce(auth.email(), '')) limit 1), false) $$;
revoke execute on function public.quarterly_hold() from public, anon;
grant execute on function public.quarterly_hold() to authenticated;
notify pgrst, 'reload schema';
