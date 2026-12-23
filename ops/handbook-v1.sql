-- Handbook and Days Off (Dec 23, 2026): one staff page with the days the office is closed and the Employee Handbook.
-- The 12 handbook holidays and the noon closings on December 23 and 31 are figured in handbook/holidays.js.
-- This table holds only what leadership adds or changes for one date: 'closed' all day, 'half' closes at noon, 'open' regular hours.
-- Staff read; only leadership changes, and every change is in the audit log. Families cannot see either table.

create table if not exists public.office_days (
  day date primary key,
  hours text not null default 'closed' check (hours in ('closed','half','open')),
  label text not null check (length(trim(label)) between 2 and 80),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create table if not exists public.staff_docs (
  key text primary key check (key ~ '^[a-z0-9_-]{3,40}$'),
  title text not null,
  effective text,
  body jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.office_days enable row level security;
alter table public.staff_docs enable row level security;

-- Staff, leadership, and a new hire whose onboarding is open.
create or replace function public.bh_reads_handbook() returns boolean language sql stable security definer set search_path = public as $$
  select public.bh_is_staff() or exists (select 1 from public.onboarding_hires h where h.email = public.ob_me() and h.status = 'onboarding') $$;
revoke execute on function public.bh_reads_handbook() from public, anon;
grant execute on function public.bh_reads_handbook() to authenticated;

drop policy if exists od_read on public.office_days;
create policy od_read on public.office_days for select to authenticated using ((select public.bh_reads_handbook()));
drop policy if exists sd_read on public.staff_docs;
create policy sd_read on public.staff_docs for select to authenticated using ((select public.bh_reads_handbook()));
revoke all on public.office_days, public.staff_docs from anon, authenticated;
grant select on public.office_days, public.staff_docs to authenticated;

create or replace function public.office_day_set(p_day date, p_hours text, p_label text)
returns public.office_days language plpgsql security definer set search_path = public as $$
declare r public.office_days;
begin
  if not public.bh_is_lead() then raise exception 'Only leadership can change office days.'; end if;
  if p_day is null or coalesce(p_hours,'') not in ('closed','half','open') then raise exception 'Choose a date and hours.'; end if;
  if extract(isodow from p_day) > 5 then raise exception 'That day is a weekend. The office is already closed.'; end if;
  if length(trim(coalesce(p_label,''))) < 2 then raise exception 'Add a name for the day.'; end if;
  insert into public.office_days(day, hours, label, updated_at, updated_by) values (p_day, p_hours, trim(p_label), now(), auth.uid())
  on conflict (day) do update set hours = excluded.hours, label = excluded.label, updated_at = now(), updated_by = auth.uid()
  returning * into r;
  return r;
end $$;
create or replace function public.office_day_clear(p_day date) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bh_is_lead() then raise exception 'Only leadership can change office days.'; end if;
  delete from public.office_days where day = p_day;
  if not found then raise exception 'That day was not found.'; end if;
end $$;
revoke execute on function public.office_day_set(date,text,text), public.office_day_clear(date) from public, anon;
grant execute on function public.office_day_set(date,text,text), public.office_day_clear(date) to authenticated;

drop trigger if exists zz_audit on public.office_days;
create trigger zz_audit after insert or update or delete on public.office_days for each row execute function public.audit_row();

-- Current staff may open the handbook PDF that new hires already read (files named handbook only; other new-hire files stay private).
drop policy if exists ob_docs_staff on storage.objects;
create policy ob_docs_staff on storage.objects for select to authenticated
  using (bucket_id = 'onboarding' and name like '\_docs/handbook%' and (select public.bh_is_staff()));
