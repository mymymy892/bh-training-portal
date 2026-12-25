-- Weekly check-in in the portal (Ms. Orr, Dec 24, 2026). Five questions, due Friday at 2:00 PM. It replaces the 176-question Jotform.
-- The first one is for the week of January 4, 2027. The portal fills in children, homes, past due items and level of care reviews itself.
create table if not exists public.checkins (
  week date primary key check (extract(isodow from week) = 1),
  due_at timestamptz not null, answers jsonb not null default '{}'::jsonb,
  saved_at timestamptz, saved_by uuid, submitted_at timestamptz, submitted_by uuid, submitted_name text,
  snapshot jsonb, reply text, replied_at timestamptz, replied_name text, mail jsonb not null default '{}'::jsonb);
alter table public.checkins enable row level security;
revoke all on public.checkins from public, anon, authenticated;
grant select, update on public.checkins to service_role;
drop trigger if exists zz_audit on public.checkins;
create trigger zz_audit after insert or update or delete on public.checkins for each row execute function public.audit_row('answers','saved_at','saved_by','mail','snapshot');

-- the last open day of that work week, Friday or earlier; noon when the office closes at noon
create or replace function public.checkin_due(p_week date) returns timestamptz language plpgsql stable set search_path = public as $$
declare d date := p_week + 4; closed date[] := array['2027-01-01','2027-05-31','2027-07-05','2027-09-06','2027-11-25','2027-11-26','2027-12-24','2027-12-31']::date[];
begin
  while d = any(closed) and d > p_week loop d := d - 1; end loop;
  return (d + case when to_char(d,'MM-DD') in ('12-23','12-31') then time '12:00' else time '14:00' end) at time zone 'America/Chicago';
end $$;
create or replace function public.checkin_week() returns date language sql stable set search_path = public as $$
  select greatest(date_trunc('week', (now() at time zone 'America/Chicago'))::date, date '2027-01-04') $$;

create or replace function public.checkin_facts() returns jsonb language sql stable security definer set search_path = public as $$
  with t as (select (now() at time zone 'America/Chicago')::date as d),
  kids as (select p.id, p.child_name, p.home_label, p.dfps_id from public.placements p, t where p.discharge_date is null and p.placement_date <= t.d)
  select jsonb_build_object(
    'kids', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', child_name, 'home', home_label) order by child_name) from kids), '[]'::jsonb),
    'homes', coalesce((select jsonb_agg(h order by h) from (select distinct home_label h from public.approved_people where active and home_label is not null and coalesce(standing,'Active') in ('Active','Inactive') and access = 'caregiver') x), '[]'::jsonb),
    'papers', coalesce((select jsonb_agg(jsonb_build_object('key', 'paper:'||w.id, 'kind', w.kind, 'home', w.home_label, 'child', pl.child_name, 'due', w.final_due) order by w.final_due)
       from public.paperwork w left join public.placements pl on pl.id = w.placement_id, t
       where w.status in ('needs_info','writing','changes') and w.final_due < t.d and not w.ended), '[]'::jsonb),
    'levels', coalesce((select jsonb_agg(jsonb_build_object('key', 'loc:'||a.id, 'child', k.child_name, 'home', k.home_label, 'level', a.level, 'until', a.eff_to) order by a.eff_to)
       from (select distinct on (dfps_id) * from kids where dfps_id is not null order by dfps_id, id desc) k
       join lateral (select * from public.child_authorizations x where x.dfps_id = k.dfps_id and x.voided_at is null order by (x.eff_to is null) desc, x.eff_to desc, x.id desc limit 1) a on true, t
       where a.eff_to is not null and a.eff_to <= t.d + 45), '[]'::jsonb)) $$;
revoke all on function public.checkin_facts(), public.checkin_due(date), public.checkin_week() from public, anon, authenticated;

create or replace function public.checkin_get(p_week date default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare w date := coalesce(p_week, public.checkin_week()); r public.checkins; pv public.checkins;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_week is null then insert into public.checkins(week, due_at) values (w, public.checkin_due(w)) on conflict do nothing; end if;
  select * into r from public.checkins where week = w; if not found then raise exception 'There is no check-in for that week.'; end if;
  select * into pv from public.checkins where week < w and submitted_at is not null order by week desc limit 1;
  return jsonb_build_object('now', now(), 'current', w = public.checkin_week(), 'row', to_jsonb(r) - 'mail', 'facts', case when r.submitted_at is null then public.checkin_facts() else r.snapshot end,
    'prev', case when pv.week is not null then to_jsonb(pv) - 'mail' - 'snapshot' end,
    'past', coalesce((select jsonb_agg(jsonb_build_object('week', week, 'due_at', due_at, 'submitted_at', submitted_at, 'replied_at', replied_at) order by week desc) from (select * from public.checkins order by week desc limit 60) x), '[]'::jsonb));
end $$;

create or replace function public.checkin_save(p_week date, p_answers jsonb, p_submit boolean default false, p_facts jsonb default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.checkins; q text; x jsonb;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if jsonb_typeof(p_answers) <> 'object' or length(p_answers::text) > 60000 then raise exception 'That is too much text to save.'; end if;
  select * into r from public.checkins where week = p_week for update;
  if not found then raise exception 'There is no check-in for that week.'; end if;
  if r.submitted_at is not null then raise exception 'This check-in was already sent.'; end if;
  if p_submit then
    foreach q in array array['moves','families','levels','needs'] loop
      if coalesce(jsonb_array_length(p_answers->q),0) = 0 and coalesce((p_answers->>(q||'_none'))::boolean,false) is not true then raise exception 'Answer every question first.'; end if;
    end loop;
    for x in select * from jsonb_array_elements(coalesce(p_answers->'late','[]'::jsonb)) loop
      if nullif(x->>'date','') is null or length(btrim(coalesce(x->>'why',''))) < 3 then raise exception 'Each past due item needs a new date and a reason.'; end if;
    end loop;
  end if;
  update public.checkins set answers = p_answers, saved_at = now(), saved_by = auth.uid(),
    submitted_at = case when p_submit then now() end, submitted_by = case when p_submit then auth.uid() end,
    submitted_name = case when p_submit then (select full_name from public.profiles where id = auth.uid()) end,
    snapshot = case when p_submit then public.checkin_facts() || jsonb_build_object('late', coalesce(p_facts,'[]'::jsonb)) end where week = p_week;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.checkin_reply(p_week date, p_text text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if length(btrim(coalesce(p_text,''))) < 2 then raise exception 'Write your answer first.'; end if;
  update public.checkins set reply = left(btrim(p_text),4000), replied_at = now(), replied_name = (select full_name from public.profiles where id = auth.uid()), mail = mail - 'reply' where week = p_week and submitted_at is not null;
  if not found then raise exception 'That check-in has not been sent yet.'; end if;
end $$;

-- the small line on the Today page
create or replace function public.checkin_status() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare w date := public.checkin_week(); r public.checkins; d timestamptz := public.checkin_due(w); lead boolean := public.bh_is_lead(); l public.checkins;
begin
  if not public.has_perm('manage_families') then return '{}'::jsonb; end if;
  select * into r from public.checkins where week = w;
  select * into l from public.checkins where submitted_at is not null order by week desc limit 1;
  return jsonb_build_object('week', w, 'due_at', d, 'started', (now() at time zone 'America/Chicago')::date >= w, 'sent', r.submitted_at is not null, 'late', now() > d and r.submitted_at is null, 'lead', lead,
    'needs_answer', case when lead and l.week is not null and l.replied_at is null and jsonb_array_length(coalesce(l.answers->'needs','[]'::jsonb)) > 0 then l.week end,
    'answered', case when not lead and l.replied_at > now() - interval '5 days' then l.week end);
end $$;

-- hourly on weekdays: which emails are due now. Each is handed out once.
create or replace function public.checkin_notices() returns jsonb language plpgsql security definer set search_path = public as $$
declare w date := date_trunc('week', (now() at time zone 'America/Chicago'))::date; c timestamp := now() at time zone 'America/Chicago'; r public.checkins; out jsonb := '[]'::jsonb; n int;
begin
  if w >= date '2027-01-04' then insert into public.checkins(week, due_at) values (w, public.checkin_due(w)) on conflict do nothing; end if;
  for r in select * from public.checkins where week >= w - 7 order by week for update loop
    if r.submitted_at is null then
      if c::date = (r.due_at at time zone 'America/Chicago')::date and c::time >= time '08:00' and now() < r.due_at and not r.mail ? 'open' then
        update public.checkins set mail = mail || jsonb_build_object('open', now()) where week = r.week; out := out || jsonb_build_object('kind','open','week',r.week,'due_at',r.due_at); end if;
      if now() >= r.due_at + interval '1 hour' and c::date = (r.due_at at time zone 'America/Chicago')::date and not r.mail ? 'late' then
        update public.checkins set mail = mail || jsonb_build_object('late', now()) where week = r.week; out := out || jsonb_build_object('kind','late','week',r.week,'due_at',r.due_at); end if;
      if c::date > (r.due_at at time zone 'America/Chicago')::date and extract(isodow from c) < 6 and c::time >= time '08:00' and not r.mail ? 'missed' then
        update public.checkins set mail = mail || jsonb_build_object('missed', now()) where week = r.week; out := out || jsonb_build_object('kind','missed','week',r.week,'due_at',r.due_at); end if;
    else
      if not r.mail ? 'sent' then n := jsonb_array_length(coalesce(r.answers->'needs','[]'::jsonb));
        update public.checkins set mail = mail || jsonb_build_object('sent', now()) where week = r.week; out := out || jsonb_build_object('kind','sent','week',r.week,'due_at',r.due_at,'needs',n,'late_items',jsonb_array_length(coalesce(r.answers->'late','[]'::jsonb)),'on_time',r.submitted_at <= r.due_at,
          'moves',jsonb_array_length(coalesce(r.answers->'moves','[]'::jsonb)),'families',jsonb_array_length(coalesce(r.answers->'families','[]'::jsonb))); end if;
      if r.replied_at is not null and not r.mail ? 'reply' then
        update public.checkins set mail = mail || jsonb_build_object('reply', now()) where week = r.week; out := out || jsonb_build_object('kind','reply','week',r.week,'due_at',r.due_at); end if;
    end if;
  end loop;
  return out;
end $$;
revoke all on function public.checkin_get(date), public.checkin_save(date,jsonb,boolean,jsonb), public.checkin_reply(date,text), public.checkin_status(), public.checkin_notices() from public, anon, authenticated;
grant execute on function public.checkin_get(date), public.checkin_save(date,jsonb,boolean,jsonb), public.checkin_reply(date,text), public.checkin_status() to authenticated;
grant execute on function public.checkin_notices() to service_role;
select 'checkin ok' as done;

-- hourly on weekdays (8:12 AM to 6:12 PM Central); copies how the applicant check already calls the email function
select cron.schedule('weekly check-in emails', '12 13-23 * * 1-5', replace(command, 'mode=stalled', 'mode=checkin')) from cron.job where jobname = 'applicant stalled check' and command like '%mode=stalled%';
select 'checkin and schedule ok' as done;
