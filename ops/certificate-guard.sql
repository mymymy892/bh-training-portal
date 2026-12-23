-- Dec 23, 2026 (Ms. Orr): a caregiver cannot record a DFPS training without its certificate. Staff entries are not affected.
drop policy completions_insert_own on public.completions;
create policy completions_insert_own on public.completions for insert to authenticated with check (
  ((user_id = auth.uid()) and ((select public.my_role()) <> 'none') and (source = any (array['portal','live','upload'])) and verified_by is null
     and (not (course_code = 'MC' or course_code like 'DFPS-%') or (source = 'upload' and file_path is not null)))
  or ((user_id = auth.uid()) and ((select public.my_role()) <> 'none') and source = 'esign' and course_code = any (array['F2759','ITP']) and verified_by is null)
  or ((select public.has_perm('record_trainings')) and (user_id <> auth.uid() or (select public.my_role()) = 'leadership') and (source = any (array['live','upload'])))
);
