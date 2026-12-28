-- Dec 28, 2026 (Ms. Orr, for Ms. Mashburn): a signed paper Form 2759 carries 0 training hours, and the database only allowed 0 hours for on-screen signatures.
alter table public.completions drop constraint completions_hours_range;
alter table public.completions add constraint completions_hours_range
  check ((hours > 0 and hours <= 12) or (hours = 0 and (source = 'esign' or (source = 'upload' and course_code = 'F2759'))));
