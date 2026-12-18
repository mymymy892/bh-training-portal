-- Dec 18, 2026 (Ms. Orr): keeping families moving without anyone remembering to follow up.
-- 1. A pause is at most 30 days, once per application. The 6-month close date moves by the length of the pause
--    (so the 90-day target becomes up to 120). Anyone who needs longer withdraws and applies again later.
-- 2. A family can withdraw themselves from the portal, with an optional reason. Ms. Orr hears about it.
-- 3. Columns the daily email run uses: friendly nudges when a family goes quiet, a note each time they reach a new step,
--    and a welcome-back email when a pause ends.

alter table public.applicants add column if not exists paused_count int not null default 0;
alter table public.applicants add column if not exists nudge_count int not null default 0;
alter table public.applicants add column if not exists nudged_at timestamptz;
alter table public.applicants add column if not exists stage_notified text;
update public.applicants set stage_notified = stage where stage_notified is null;

create or replace function public.ap_finish(p_choice text, p_note text, p_date date)
returns public.applicants language plpgsql security definer set search_path = public as $$
declare a public.applicants; nm text := nullif(trim(coalesce(p_note,'')),''); msg text; d int;
begin
  select * into a from public.applicants where id = public.ap_my_id() for update;
  if not found then raise exception 'Please sign in with the email on your application.'; end if;
  if a.stage in ('verified','withdrawn','denied') then raise exception 'This application is closed. Please call Benevolent House at (214) 774-4871.'; end if;
  if p_choice not in ('ready','change','pause','not_until') then raise exception 'Please choose one answer.'; end if;
  if p_choice = 'change' and (nm is null or length(nm) < 5) then raise exception 'Please tell us what changed.'; end if;
  if p_choice = 'not_until' and (p_date is null or p_date <= current_date or p_date > current_date + 365) then
    raise exception 'Please pick a date within the next year.'; end if;
  if p_choice = 'pause' then
    if a.paused_until is not null then raise exception 'Your application is already paused.'; end if;
    if a.paused_count >= 1 then raise exception 'An application can be paused one time. If you need more time, you can withdraw now and apply again when the time is right, or call us at (214) 774-4871.'; end if;
    if p_date is null or p_date <= current_date or p_date > current_date + 30 then raise exception 'A pause can be up to 30 days. Please pick a date within the next 30 days.'; end if;
    d := p_date - current_date;
    update public.applicants set finish_choice = 'pause', finish_note = nm, finish_date = p_date, paused_until = p_date, paused_count = paused_count + 1,
      timeline_extended_to = public.ap_close_date(a) + d, last_activity = now()
    where id = a.id returning * into a;
    msg := 'Paused their application for ' || d || ' days, until ' || to_char(p_date, 'FMMonth FMDD, YYYY') || coalesce('. Note: ' || nm, '.');
  elsif p_choice = 'change' then
    update public.applicants set finish_choice = 'change', finish_note = nm, finish_date = null, last_activity = now()
    where id = a.id returning * into a;
    msg := 'Told us something changed: ' || nm;
  else
    update public.applicants set finish_choice = p_choice, finish_note = nm, finish_date = case when p_choice = 'not_until' then p_date end,
      paused_until = null, finished_at = coalesce(finished_at, now()), homestudy_status = coalesce(homestudy_status, 'writing'),
      homestudy_at = coalesce(homestudy_at, now()), last_activity = now()
    where id = a.id returning * into a;
    msg := 'Finished their checklist.' || case when p_choice = 'not_until' then ' Not ready for a child until ' || to_char(p_date, 'FMMonth FMDD, YYYY') || '.' else '' end
      || coalesce(' Note: ' || nm, '');
  end if;
  insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note) values (a.id, a.stage, a.stage, left(msg, 500));
  insert into public.help_requests(email, name, home_label, page, message, via)
  values (lower(auth.email()), coalesce(a.name1, a.home_label), a.home_label, '/apply/ (family update)', left(msg, 3000), 'portal');
  return a;
end $$;
revoke execute on function public.ap_finish(text,text,date) from public, anon;
grant execute on function public.ap_finish(text,text,date) to authenticated;

-- starting again early keeps the extra days they were given
create or replace function public.ap_resume() returns void language plpgsql security definer set search_path = public as $$
declare a public.applicants;
begin
  select * into a from public.applicants where id = public.ap_my_id();
  if not found or a.paused_until is null then return; end if;
  update public.applicants set paused_until = null, finish_choice = null, last_activity = now() where id = a.id;
  insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note) values (a.id, a.stage, a.stage, 'Started again after a pause.');
end $$;
revoke execute on function public.ap_resume() from public, anon;
grant execute on function public.ap_resume() to authenticated;

-- the family withdraws themselves; the door stays open
create or replace function public.ap_withdraw(p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare a public.applicants; nm text := nullif(trim(coalesce(p_reason,'')),''); msg text;
begin
  select * into a from public.applicants where id = public.ap_my_id() for update;
  if not found then raise exception 'Please sign in with the email on your application.'; end if;
  if a.stage in ('verified','withdrawn','denied') then raise exception 'This application is already closed.'; end if;
  msg := 'The family withdrew their application' || coalesce(': ' || nm, '.');
  update public.applicants set stage = 'withdrawn', stage_since = now(), last_activity = now(), paused_until = null, updated_at = now() where id = a.id;
  insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note) values (a.id, a.stage, 'withdrawn', left(msg, 500));
  perform set_config('bh.standing_note', left(msg, 300), true);
  update public.approved_people set standing = 'Withdrawn' where access = 'caregiver' and email in (a.email, coalesce(a.email2, a.email));
  insert into public.help_requests(email, name, home_label, page, message, via)
  values (lower(auth.email()), coalesce(a.name1, a.home_label), a.home_label, '/apply/ (family update)', left(msg, 3000), 'portal');
end $$;
revoke execute on function public.ap_withdraw(text) from public, anon;
grant execute on function public.ap_withdraw(text) to authenticated;

drop function if exists public.ap_me();
create or replace function public.ap_me() returns table(id uuid, email text, email2 text, name1 text, name2 text, home_label text,
  phone text, county text, stage text, stage_since timestamptz, timeline_start date, close_date date,
  finished_at timestamptz, finish_choice text, finish_date date, paused_until date, homestudy_status text, homestudy_at timestamptz, paused_count int)
language sql stable security definer set search_path = public as $$
  select a.id, a.email, a.email2, a.name1, a.name2, a.home_label, a.phone, a.county, a.stage, a.stage_since, a.timeline_start, public.ap_close_date(a),
         a.finished_at, a.finish_choice, a.finish_date, a.paused_until, a.homestudy_status, a.homestudy_at, a.paused_count
    from public.applicants a where a.id = public.ap_my_id() $$;
revoke execute on function public.ap_me() from public, anon;
grant execute on function public.ap_me() to authenticated;

notify pgrst, 'reload schema';
