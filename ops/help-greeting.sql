-- Dec 24, 2026 (Ms. Orr): help replies open "Hi Ms. Manning,". The greeting used is kept, so the next reply to the same person fills it in.
alter table public.help_requests add column if not exists greeting text check (greeting is null or length(greeting) <= 80);
update public.help_requests set greeting = 'Ms. Manning' where email ilike 'vanessamanning65@%' and greeting is null;
notify pgrst, 'reload schema';
select 'help-greeting ok' as result, (select count(*) from public.help_requests where greeting is not null) as saved;
