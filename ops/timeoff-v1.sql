-- Time Off (Dec 2026): staff request vacation, sick, bereavement, jury duty or unpaid time in the portal,
-- leadership approves, and the portal keeps each person's totals. Replaces the paper Time Off Request Form.
-- Rules come from the Employee Handbook (Effective December 2026): vacation by years of service, earned monthly,
-- first-year vacation usable after 90 days; 40 hours of sick leave each calendar year, prorated in the first year;
-- bereavement up to 3 days; jury duty paid up to 10 days a year. Full-time employees only for paid leave.

create table if not exists public.staff_employment (
  email text primary key check (email = lower(email)),
  full_name text,
  start_date date,                       -- official first day worked; time off is figured from this
  full_time boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

create table if not exists public.time_off (
  id bigint generated always as identity primary key,
  email text not null check (email = lower(email)),
  kind text not null check (kind in ('vacation','sick','bereavement','jury','unpaid')),
  first_day date not null,
  last_day date not null check (last_day >= first_day),
  hours numeric(6,2) not null check (hours > 0 and hours <= 480),
  note text check (length(note) <= 1000),
  status text not null default 'pending' check (status in ('pending','approved','denied','cancelled')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid,
  decision_note text check (length(decision_note) <= 1000)
);
create index if not exists time_off_email on public.time_off(email, first_day);

alter table public.staff_employment enable row level security;
alter table public.time_off enable row level security;

drop policy if exists se_lead on public.staff_employment;
create policy se_lead on public.staff_employment for all to authenticated
  using ((select public.bh_is_lead())) with check ((select public.bh_is_lead()));
drop policy if exists se_self on public.staff_employment;
create policy se_self on public.staff_employment for select to authenticated using (email = (select public.ob_me()));

drop policy if exists to_lead on public.time_off;
create policy to_lead on public.time_off for select to authenticated using ((select public.bh_is_lead()));
drop policy if exists to_self on public.time_off;
create policy to_self on public.time_off for select to authenticated using (email = (select public.ob_me()));

grant select, insert, update on public.staff_employment to authenticated;
grant select on public.time_off to authenticated;
revoke all on public.staff_employment, public.time_off from anon;

-- Staff ask for time off. Only staff and leadership with portal access may ask.
create or replace function public.to_request(p_kind text, p_first date, p_last date, p_hours numeric, p_note text)
returns public.time_off language plpgsql security definer set search_path = public as $$
declare me text := public.ob_me(); r public.time_off;
begin
  if not exists (select 1 from public.approved_people a where lower(a.email) = me and a.active and a.access in ('staff','leadership')) then
    raise exception 'Only Benevolent House staff can request time off.'; end if;
  if p_last < p_first then raise exception 'The last day is before the first day.'; end if;
  if p_first < current_date - 30 then raise exception 'For time off more than 30 days ago, please talk with Ms. Orr or Mr. Orr.'; end if;
  insert into public.time_off(email, kind, first_day, last_day, hours, note)
  values (me, p_kind, p_first, p_last, p_hours, nullif(trim(coalesce(p_note,'')),'')) returning * into r;
  return r;
end $$;

-- Staff cancel their own request before it is used (pending, or approved and not yet started).
create or replace function public.to_cancel(p_id bigint)
returns public.time_off language plpgsql security definer set search_path = public as $$
declare me text := public.ob_me(); r public.time_off;
begin
  update public.time_off set status = 'cancelled'
   where id = p_id and email = me and (status = 'pending' or (status = 'approved' and first_day > current_date))
  returning * into r;
  if r.id is null then raise exception 'This request cannot be cancelled. Please talk with Ms. Orr or Mr. Orr.'; end if;
  return r;
end $$;

-- Leadership approves or denies (or cancels an approved request).
create or replace function public.to_decide(p_id bigint, p_status text, p_note text)
returns public.time_off language plpgsql security definer set search_path = public as $$
declare r public.time_off;
begin
  if not public.bh_is_lead() then raise exception 'Only leadership can approve time off.'; end if;
  if p_status not in ('approved','denied','cancelled') then raise exception 'Unknown decision'; end if;
  update public.time_off set status = p_status, decided_at = now(), decided_by = auth.uid(),
         decision_note = nullif(trim(coalesce(p_note,'')),'')
   where id = p_id returning * into r;
  if r.id is null then raise exception 'Request not found.'; end if;
  return r;
end $$;

-- Leadership records time off for someone (for example sick leave called in by phone).
create or replace function public.to_record(p_email text, p_kind text, p_first date, p_last date, p_hours numeric, p_note text)
returns public.time_off language plpgsql security definer set search_path = public as $$
declare r public.time_off;
begin
  if not public.bh_is_lead() then raise exception 'Only leadership can record time off.'; end if;
  if p_last < p_first then raise exception 'The last day is before the first day.'; end if;
  insert into public.time_off(email, kind, first_day, last_day, hours, note, status, decided_at, decided_by)
  values (lower(p_email), p_kind, p_first, p_last, p_hours, nullif(trim(coalesce(p_note,'')),''), 'approved', now(), auth.uid())
  returning * into r;
  return r;
end $$;

revoke execute on function public.to_request(text,date,date,numeric,text), public.to_cancel(bigint),
  public.to_decide(bigint,text,text), public.to_record(text,text,date,date,numeric,text) from public, anon;
grant execute on function public.to_request(text,date,date,numeric,text), public.to_cancel(bigint),
  public.to_decide(bigint,text,text), public.to_record(text,text,date,date,numeric,text) to authenticated;

-- Known start dates (Ms. Orr and Mr. Orr always use 09/16/2016).
insert into public.staff_employment(email, full_name, start_date) values
  ('torr@benevolenthouse.org','Tanya Orr','2016-09-16'),
  ('corr@benevolenthouse.org','Christopher Orr','2016-09-16')
on conflict (email) do nothing;
