-- Form 2759 signed on screen (Dec 6, 2026).
-- 1) Families can save a signed Form 2759 (source 'esign', 0 hours). Before this, the database refused it.
-- 2) Haddie Mashburn countersigns the certificate part ("Issued by") from the staff dashboard.

alter table public.completions drop constraint completions_source_check;
alter table public.completions add constraint completions_source_check
  check (source = any (array['portal','live','upload','backfill','esign']));
alter table public.completions drop constraint completions_hours_range;
alter table public.completions add constraint completions_hours_range
  check ((hours > 0 and hours <= 12) or (source = 'esign' and hours = 0));

drop policy completions_insert_own on public.completions;
create policy completions_insert_own on public.completions for insert to authenticated with check (
  ((user_id = auth.uid()) and ((select public.my_role()) <> 'none') and (source = any (array['portal','live','upload'])) and verified_by is null)
  or ((user_id = auth.uid()) and ((select public.my_role()) <> 'none') and source = 'esign' and course_code = 'F2759' and verified_by is null)
  or ((select public.has_perm('record_trainings')) and user_id <> auth.uid() and (source = any (array['live','upload'])))
);

create or replace function public.cosign_2759(p_id uuid, p_file text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.completions; nm text;
begin
  select full_name into nm from public.profiles where id = auth.uid();
  if not public.has_perm('record_trainings') or lower(trim(coalesce(nm,''))) <> 'haddie mashburn' then
    raise exception 'Only Haddie Mashburn can sign Form 2759 certificates.'; end if;
  select * into r from public.completions where id = p_id for update;
  if r.id is null or r.course_code <> 'F2759' or r.source <> 'esign' or coalesce(r.voided,false) then raise exception 'Not a signed Form 2759.'; end if;
  if r.answers ? 'cosigned_at' then raise exception 'Already signed.'; end if;
  if p_file !~ ('^' || r.user_id::text || '/F2759-[0-9]+\.pdf$')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'certificates' and o.name = p_file) then
    raise exception 'Upload the signed form first.'; end if;
  update public.completions set file_path = p_file,
    answers = coalesce(answers,'{}'::jsonb) || jsonb_build_object('cosigned_by', nm, 'cosigned_at', now(), 'family_file', r.file_path)
  where id = p_id;
end $$;
revoke all on function public.cosign_2759(uuid, text) from public, anon;
grant execute on function public.cosign_2759(uuid, text) to authenticated;
