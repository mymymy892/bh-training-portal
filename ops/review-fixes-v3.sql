-- Dec 18, 2026: birthdays, reapplying, and the withdrawal confirmation.
-- 1. Household members turning 14 or 18: flagged once, 45 days ahead (the daily email run does the work).
create table if not exists public.applicant_birthday_flags (
  applicant_id uuid not null references public.applicants(id) on delete cascade,
  person text not null,
  milestone int not null check (milestone in (14, 18)),
  birthday date not null,
  flagged_at timestamptz not null default now(),
  primary key (applicant_id, person, milestone)
);
alter table public.applicant_birthday_flags enable row level security;
drop policy if exists abf_staff on public.applicant_birthday_flags;
create policy abf_staff on public.applicant_birthday_flags for select to authenticated using ((select public.ap_staff()));
grant select on public.applicant_birthday_flags to authenticated;
grant all on public.applicant_birthday_flags to service_role;

-- 2. Reopening a withdrawn or denied application starts a fresh timeline, so the next morning's run does not close it again.
create or replace function public.ap_reopen_reset() returns trigger language plpgsql as $$
begin
  if old.stage in ('withdrawn','denied') and new.stage not in ('withdrawn','denied','verified') then
    new.timeline_start := current_date; new.timeline_extended_to := null; new.timeline_checkin_at := null; new.timeline_warned_for := null;
    new.finished_at := null; new.finish_choice := null; new.finish_note := null; new.finish_date := null;
    new.paused_until := null; new.paused_count := 0; new.nudge_count := 0; new.nudged_at := null; new.homestudy_status := null;
  end if;
  return new;
end $$;
drop trigger if exists ap_reopen_reset on public.applicants;
create trigger ap_reopen_reset before update of stage on public.applicants for each row execute function public.ap_reopen_reset();
notify pgrst, 'reload schema';
