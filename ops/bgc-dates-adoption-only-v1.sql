-- Dec 26, 2026 (Haddie, through Ms. Orr)
-- 1. Background checks run long ago can be recorded. The page refused any submission date more than 120 days back, so checks run in
--    January 2026 could not be entered. It now takes any date in the last 5 years, and still refuses a date after today.
-- 2. Staff can mark an applicant "Adoption only". type_by_staff means staff chose it, so it counts over the family's application answer.
begin;
alter table public.applicants add column if not exists type_by_staff boolean not null default false;
do $$ declare f regprocedure; d text; n text; begin
  foreach f in array array['public.ap_bgc_requested(uuid,text,boolean,date,text[])','public.ap_person_checks(uuid,boolean,date,text[])','public.hp_checks(uuid,boolean,date,text[])']::regprocedure[] loop
    d := pg_get_functiondef(f); n := replace(replace(d, '- 120', '- 1830'), 'more than 120 days ago', 'more than 5 years ago');
    if n = d and d !~ '- 1830' then raise exception 'Nothing was changed. % does not have the date limit expected.', f; end if;
    execute n;
  end loop; end $$;
commit;
notify pgrst, 'reload schema';
select 'ok' as done, (select string_agg(p.proname||':'||(pg_get_functiondef(p.oid) ~ '- 1830')||':'||has_function_privilege('anon',p.oid,'execute'), ' ') from pg_proc p where p.proname in ('ap_bgc_requested','ap_person_checks','hp_checks')) as checked;
