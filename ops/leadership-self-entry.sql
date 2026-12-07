-- Dec 7, 2026: leadership (Ms. Orr, Mr. Orr) can record and correct their own trainings,
-- for example an office training taken together. Other staff still cannot enter or edit their own.
-- Every entry and change stays in the Activity trail.

drop policy completions_insert_own on public.completions;
create policy completions_insert_own on public.completions for insert to authenticated with check (
  ((user_id = auth.uid()) and ((select public.my_role()) <> 'none') and (source = any (array['portal','live','upload'])) and verified_by is null)
  or ((user_id = auth.uid()) and ((select public.my_role()) <> 'none') and source = 'esign' and course_code = 'F2759' and verified_by is null)
  or ((select public.has_perm('record_trainings')) and (user_id <> auth.uid() or (select public.my_role()) = 'leadership') and (source = any (array['live','upload'])))
);

drop policy completions_staff_update on public.completions;
create policy completions_staff_update on public.completions for update to authenticated
  using ((select public.has_perm('record_trainings')) and (user_id <> auth.uid() or (select public.my_role()) = 'leadership'))
  with check ((select public.has_perm('record_trainings')) and (user_id <> auth.uid() or (select public.my_role()) = 'leadership'));

drop policy legacy_staff_insert on public.legacy_training;
create policy legacy_staff_insert on public.legacy_training for insert to authenticated with check (
  (select public.has_perm('record_trainings')) and source = 'staff entry' and recorded_by = auth.uid()
  and ((select public.my_role()) = 'leadership' or public.bh_norm(person_name) <> coalesce((select public.bh_norm(a.full_name) from public.profiles p join public.approved_people a on a.email = lower(p.email) where p.id = auth.uid()), ''))
);

drop policy legacy_staff_update on public.legacy_training;
create policy legacy_staff_update on public.legacy_training for update to authenticated
  using ((select public.has_perm('record_trainings')) and ((select public.my_role()) = 'leadership' or public.bh_norm(person_name) <> coalesce((select public.bh_norm(a.full_name) from public.profiles p join public.approved_people a on a.email = lower(p.email) where p.id = auth.uid()), '')))
  with check ((select public.has_perm('record_trainings')) and ((select public.my_role()) = 'leadership' or public.bh_norm(person_name) <> coalesce((select public.bh_norm(a.full_name) from public.profiles p join public.approved_people a on a.email = lower(p.email) where p.id = auth.uid()), '')));
