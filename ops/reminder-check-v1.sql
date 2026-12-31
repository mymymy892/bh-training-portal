-- Family reminder check (Ms. Orr, Dec 31, 2026). Every Friday the reminder system sends here the list of family reminders going out on Tuesday.
-- The case manager supervisor answers in the portal ("Dates are correct" or "I made changes"), and Ms. Orr sees the answer and the time.
-- It replaces the Jotform page behind the Friday email. The Tuesday emails still go out either way, using the dates in the Trackers.
begin;
create table if not exists public.reminder_checks (
  tuesday date primary key check (extract(isodow from tuesday) = 2),
  items jsonb not null default '[]'::jsonb, problems jsonb not null default '[]'::jsonb, posted_at timestamptz not null default now(),
  answer text check (answer in ('correct','changed')), note text check (length(note) <= 2000),
  answered_at timestamptz, answered_by uuid, answered_name text);
alter table public.reminder_checks enable row level security;
revoke all on public.reminder_checks from public, anon, authenticated;

-- the reminder system only: saves Tuesday's list. Sending it again replaces the list and keeps an answer already given.
create or replace function public.reminder_check_post(p_key text, p_tuesday date, p_items jsonb, p_problems jsonb default '[]'::jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.pw_key_ok(p_key), false) then raise exception 'Not allowed'; end if;
  if p_tuesday is null or extract(isodow from p_tuesday) <> 2 or p_tuesday not between current_date - 7 and current_date + 8 then raise exception 'That is not this week''s or next week''s Tuesday.'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 1000 or jsonb_typeof(coalesce(p_problems,'[]'::jsonb)) <> 'array' then raise exception 'bad list'; end if;
  insert into public.reminder_checks as r (tuesday, items, problems) values (p_tuesday, p_items, coalesce(p_problems,'[]'::jsonb))
  on conflict (tuesday) do update set items = excluded.items, problems = excluded.problems, posted_at = now();
  return jsonb_build_object('saved', jsonb_array_length(p_items));
end $$;
-- the reminder system only: was it answered? Read on Tuesday for the closing report.
create or replace function public.reminder_check_answer(p_key text, p_tuesday date) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.pw_key_ok(p_key), false) then raise exception 'Not allowed'; end if;
  return coalesce((select jsonb_build_object('posted', true, 'answer', answer, 'note', note, 'answered_at', answered_at, 'by', answered_name) from public.reminder_checks where tuesday = p_tuesday), jsonb_build_object('posted', false));
end $$;
-- staff: this week's list and the answers from the last eight weeks
create or replace function public.reminder_check_view() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.has_perm('manage_families'), false) then raise exception 'Not allowed'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) - 'answered_by' order by x.tuesday desc) from (select * from public.reminder_checks order by tuesday desc limit 8) x), '[]'::jsonb);
end $$;
create or replace function public.reminder_check_save(p_tuesday date, p_answer text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t text := nullif(btrim(coalesce(p_note,'')),'');
begin
  if not coalesce(public.has_perm('manage_families'), false) then raise exception 'Not allowed'; end if;
  if p_answer is null or p_answer not in ('correct','changed') then raise exception 'Choose an answer.'; end if;
  if p_answer = 'changed' and length(coalesce(t,'')) < 3 then raise exception 'Write which families and items you corrected.'; end if;
  if length(t) > 2000 then raise exception 'That is too long. Please keep it under 2,000 characters.'; end if;
  if now() >= (p_tuesday + time '09:00') at time zone 'America/Chicago' then raise exception 'These reminders already went out Tuesday morning.'; end if;
  update public.reminder_checks set answer = p_answer, note = t, answered_at = now(), answered_by = auth.uid(), answered_name = public.rf_name() where tuesday = p_tuesday and answer is null;
  if not found then raise exception 'This was already answered. Refresh the page to see it.'; end if;
end $$;
revoke all on function public.reminder_check_post(text,date,jsonb,jsonb), public.reminder_check_answer(text,date), public.reminder_check_view(), public.reminder_check_save(date,text,text) from public, anon, authenticated;
grant execute on function public.reminder_check_post(text,date,jsonb,jsonb), public.reminder_check_answer(text,date) to anon;
grant execute on function public.reminder_check_view(), public.reminder_check_save(date,text,text) to authenticated;
drop trigger if exists zz_audit on public.reminder_checks;
create trigger zz_audit after insert or update or delete on public.reminder_checks for each row execute function public.audit_row('items','problems');
commit;
notify pgrst, 'reload schema';
select has_function_privilege('anon','public.reminder_check_view()','execute') as anon_can_read, has_function_privilege('authenticated','public.reminder_check_save(date,text,text)','execute') as staff_can;
