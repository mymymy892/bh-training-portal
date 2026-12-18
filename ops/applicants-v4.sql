-- Applicant portal v4 (Dec 18, 2026): the 3-month timeline.
-- Families are asked to finish within 3 months. Check-in at 3 months, a reminder 30 days before the 6-month close date,
-- and the application closes at 6 months unless staff extend it. Families are welcome to apply again.
alter table public.applicants add column if not exists timeline_start date not null default ((now() at time zone 'America/Chicago')::date);
alter table public.applicants add column if not exists timeline_extended_to date;
alter table public.applicants add column if not exists timeline_checkin_at timestamptz;
alter table public.applicants add column if not exists timeline_warned_for date;
alter table public.applicants add column if not exists greeting text check (greeting is null or length(greeting) <= 120);
update public.applicants set timeline_start = (created_at at time zone 'America/Chicago')::date where timeline_start <> (created_at at time zone 'America/Chicago')::date and created_at < now() - interval '1 minute';

create or replace function public.ap_close_date(a public.applicants) returns date language sql stable as $$
  select coalesce(a.timeline_extended_to, a.timeline_start + 180) $$;

drop function if exists public.ap_me();
create or replace function public.ap_me() returns table(id uuid, email text, email2 text, name1 text, name2 text, home_label text,
  phone text, county text, stage text, stage_since timestamptz, timeline_start date, close_date date)
language sql stable security definer set search_path = public as $$
  select a.id, a.email, a.email2, a.name1, a.name2, a.home_label, a.phone, a.county, a.stage, a.stage_since, a.timeline_start, public.ap_close_date(a)
    from public.applicants a where a.id = public.ap_my_id() $$;
revoke execute on function public.ap_me() from public, anon;
grant execute on function public.ap_me() to authenticated;

-- staff: give a family more time (30 days past the later of today or the current close date)
create or replace function public.ap_extend(p_id uuid, p_days int, p_note text)
returns date language plpgsql security definer set search_path = public as $$
declare a public.applicants; d date; nm text := nullif(trim(coalesce(p_note,'')),'');
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can extend an application.'; end if;
  if p_days not between 7 and 90 then raise exception 'Choose 7 to 90 days.'; end if;
  if nm is null or length(nm) < 4 then raise exception 'Give the reason.'; end if;
  select * into a from public.applicants where id = p_id;
  if a.id is null then raise exception 'Applicant not found.'; end if;
  d := greatest(public.ap_close_date(a), (now() at time zone 'America/Chicago')::date) + p_days;
  update public.applicants set timeline_extended_to = d, updated_at = now() where id = p_id;
  insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note) values (p_id, a.stage, a.stage, 'Extended to ' || to_char(d,'FMMonth FMDD, YYYY') || ': ' || nm);
  return d;
end $$;
revoke execute on function public.ap_extend(uuid, int, text) from public, anon;
grant execute on function public.ap_extend(uuid, int, text) to authenticated;

-- the daily scheduler (service role only) closes an application that reached its close date
create or replace function public.ap_timeline_close(p_id uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare a public.applicants;
begin
  select * into a from public.applicants where id = p_id for update;
  if a.id is null or a.stage not in ('inquiry','application','walkthrough','training','homestudy','final') then return false; end if;
  if public.ap_close_date(a) > (now() at time zone 'America/Chicago')::date then return false; end if;
  update public.applicants set stage = 'withdrawn', stage_since = now(), updated_at = now() where id = p_id;
  insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note) values (p_id, a.stage, 'withdrawn', 'Closed automatically at 6 months; welcome to apply again');
  perform set_config('bh.standing_note', 'Application closed at 6 months', true);
  update public.approved_people set standing = 'Withdrawn' where access = 'caregiver' and email in (a.email, coalesce(a.email2, a.email));
  return true;
end $$;
revoke execute on function public.ap_timeline_close(uuid) from public, anon, authenticated;
grant execute on function public.ap_timeline_close(uuid) to service_role;

notify pgrst, 'reload schema';
