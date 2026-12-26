-- Dec 26, 2026 (Ms. Orr): how many kinship children each kinship applicant is caring for or would take, for census planning.
-- Staff enter it on the family's page. When it is blank, the page uses the family's own application answer.
alter table public.applicants add column if not exists kin_kids smallint check (kin_kids between 0 and 20);
notify pgrst, 'reload schema';
select 'ok' as done;
