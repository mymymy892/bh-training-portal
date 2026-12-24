-- First Aid and CPR requests on the Staff Dashboard (Ms. Orr, Dec 23, 2026). The email to Haddie stays; this keeps the request on her
-- Needs attention list until a class date is entered and, after the class, until the training record is in. Leadership sees it as Haddie's.
-- A request is recorded by the same reminder_log row the email function already writes (kind 'cpr'), so that function did not change.
create table if not exists public.cpr_requests (
  id bigint generated always as identity primary key,
  email text not null, name text not null default '', home text not null default '',
  requested_at timestamptz not null default now(),
  scheduled_at timestamptz, scheduled_by text, scheduled_on timestamptz,
  closed_at timestamptz, closed_by text, closed_note text,
  history jsonb not null default '[]');
create index if not exists cpr_requests_email on public.cpr_requests (lower(email));
alter table public.cpr_requests enable row level security;
revoke all on public.cpr_requests from public, anon, authenticated;

-- the date of a CPR training record made for this person on or after the day they asked (null = still open)
create or replace function public.cpr_done_on(p_email text, p_name text, p_at timestamptz) returns date language sql stable security definer set search_path = public as $$
  select min(d) from (
    select (c.completed_at at time zone 'America/Chicago')::date d from public.completions c join public.profiles p on p.id = c.user_id
      where c.course_code = 'CPR' and not coalesce(c.voided,false) and (lower(p.email) = lower(p_email) or (p_name <> '' and lower(btrim(p.full_name)) = lower(btrim(p_name))))
    union all
    select l.completed_on from public.legacy_training l where l.course_code = 'CPR' and not coalesce(l.voided,false) and p_name <> '' and lower(btrim(l.person_name)) = lower(btrim(p_name))
  ) x where d >= (p_at at time zone 'America/Chicago')::date $$;

create or replace function public.cpr_from_log() returns trigger language plpgsql security definer set search_path = public as $$
declare a record; n text; h text; o bigint; begin
  if new.kind <> 'cpr' then return null; end if;
  begin
    select full_name, home_label into a from public.approved_people where lower(email) = lower(new.email) limit 1;
    select coalesce(nullif(btrim(p.full_name),''), a.full_name, new.email), coalesce(nullif(btrim(p.home_label),''), a.home_label, '') into n, h
      from (select 1) z left join public.profiles p on lower(p.email) = lower(new.email) limit 1;
    select r.id into o from public.cpr_requests r where lower(r.email) = lower(new.email) and r.closed_at is null and public.cpr_done_on(r.email, r.name, r.requested_at) is null order by r.id desc limit 1;
    if o is not null then
      update public.cpr_requests set history = history || jsonb_build_object('at', new.at, 'by', n, 'what', 'asked again') where id = o;
    else
      insert into public.cpr_requests(email, name, home, requested_at) values (new.email, n, h, coalesce(new.at, now()));
    end if;
  exception when others then raise warning 'cpr_from_log: %', sqlerrm; end;
  return null; end $$;
drop trigger if exists cpr_from_log on public.reminder_log;
create trigger cpr_from_log after insert on public.reminder_log for each row when (new.kind = 'cpr') execute function public.cpr_from_log();

create or replace function public.cpr_view() returns jsonb language plpgsql stable security definer set search_path = public as $$ begin
  if not coalesce(public.has_perm('record_trainings') or public.has_perm('manage_families'), false) then raise exception 'Not allowed'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('done_on', public.cpr_done_on(r.email, r.name, r.requested_at),
      'person_id', (select p.id from public.profiles p where lower(p.email) = lower(r.email) limit 1)) order by r.requested_at), '[]') from public.cpr_requests r); end $$;

create or replace function public.cpr_who() returns text language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(btrim(full_name),'') from public.profiles where id = auth.uid()), 'Staff') $$;

-- enter or change the class date and time (always Central time)
create or replace function public.cpr_schedule(p_id bigint, p_date date, p_time time) returns void language plpgsql security definer set search_path = public as $$
declare t timestamptz; n int; begin
  if not coalesce(public.has_perm('record_trainings') or public.has_perm('manage_families'), false) then raise exception 'Not allowed'; end if;
  if p_date is null or p_time is null then raise exception 'Enter the date and the time.'; end if;
  if p_date < current_date - 60 or p_date > current_date + 366 then raise exception 'Please check the date.'; end if;
  t := (p_date + p_time) at time zone 'America/Chicago';
  update public.cpr_requests set history = history || jsonb_build_object('at', now(), 'by', public.cpr_who(), 'what', case when scheduled_at is null then 'scheduled' else 'changed the date' end, 'from', scheduled_at, 'to', t),
    scheduled_at = t, scheduled_by = public.cpr_who(), scheduled_on = now() where id = p_id and closed_at is null;
  get diagnostics n = row_count; if n = 0 then raise exception 'This request is already closed. Refresh the page.'; end if; end $$;

-- take a request off the list without a class (a reason is required), or put it back
create or replace function public.cpr_close(p_id bigint, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare n int; begin
  if not coalesce(public.has_perm('record_trainings') or public.has_perm('manage_families'), false) then raise exception 'Not allowed'; end if;
  if length(btrim(coalesce(p_note,''))) < 3 then raise exception 'Please say why it is no longer needed.'; end if;
  update public.cpr_requests set closed_at = now(), closed_by = public.cpr_who(), closed_note = left(btrim(p_note),500),
    history = history || jsonb_build_object('at', now(), 'by', public.cpr_who(), 'what', 'no longer needed', 'note', left(btrim(p_note),500)) where id = p_id and closed_at is null;
  get diagnostics n = row_count; if n = 0 then raise exception 'This request is already closed. Refresh the page.'; end if; end $$;
create or replace function public.cpr_reopen(p_id bigint) returns void language plpgsql security definer set search_path = public as $$ begin
  if not coalesce(public.has_perm('record_trainings') or public.has_perm('manage_families'), false) then raise exception 'Not allowed'; end if;
  update public.cpr_requests set closed_at = null, closed_by = null, closed_note = null, history = history || jsonb_build_object('at', now(), 'by', public.cpr_who(), 'what', 'put back on the list') where id = p_id and closed_at is not null; end $$;

revoke all on function public.cpr_done_on(text,text,timestamptz), public.cpr_from_log(), public.cpr_who(), public.cpr_view(), public.cpr_schedule(bigint,date,time), public.cpr_close(bigint,text), public.cpr_reopen(bigint) from public, anon, authenticated;
grant execute on function public.cpr_view(), public.cpr_schedule(bigint,date,time), public.cpr_close(bigint,text), public.cpr_reopen(bigint) to authenticated;

-- requests already made before this page existed
insert into public.cpr_requests(email, name, home, requested_at)
  select l.email, coalesce(nullif(btrim(p.full_name),''), a.full_name, l.email), coalesce(nullif(btrim(p.home_label),''), a.home_label, ''), min(l.at)
  from public.reminder_log l left join public.profiles p on lower(p.email) = lower(l.email) left join public.approved_people a on lower(a.email) = lower(l.email)
  where l.kind = 'cpr' and not exists (select 1 from public.cpr_requests r where lower(r.email) = lower(l.email)) group by 1,2,3;
