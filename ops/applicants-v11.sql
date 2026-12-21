-- Dec 21, 2026 (Ms. Orr): families say what each person who does not live with them is: frequent visitor, babysitter,
-- respite care provider or backup caregiver. Staff can correct it. Run after applicants-v10.sql.
alter table public.applicant_people drop constraint if exists applicant_people_label_check;
alter table public.applicant_people add constraint applicant_people_label_check check (label in ('Household member','Frequent visitor','Babysitter','Respite care provider','Backup caregiver'));
select 'applicants-v11 ok' as done, (select count(*) from public.applicant_people) as labels_so_far;
