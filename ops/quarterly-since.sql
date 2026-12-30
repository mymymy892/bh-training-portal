-- Dec 30, 2026 (Ms. Orr): the day the quarterly items began for the person signed in, so a January item never done stays due in February.
-- Caregivers: the day their home became active. Staff: the day they joined the portal. The page uses it only to work out a due date.
create or replace function public.quarterly_since() returns date language sql stable security definer set search_path = public as $$
  select case when a.access = 'caregiver' then coalesce(m.standing_since, a.standing_since, date '2026-01-01')
              else (select p.created_at::date from public.profiles p where p.id = auth.uid()) end
    from public.approved_people a left join public.approved_people m on m.email = a.alias_of
   where a.active and lower(a.email) = lower(coalesce(auth.email(), '')) limit 1 $$;
revoke execute on function public.quarterly_since() from public, anon;
grant execute on function public.quarterly_since() to authenticated;
notify pgrst, 'reload schema';
