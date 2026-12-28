-- Dec 28, 2026 (Ms. Orr): families moved from Binti get the same time as new families, counted from their invitation:
-- a 3-month goal, closing at 6 months (it was 90 days for both). Runs once per family: only dates still at exactly 90 days change.
with u as (
  update public.applicants a set timeline_extended_to = a.timeline_extended_to + 90, updated_at = now()
  where a.source ~* '^\s*binti\s*$' and a.welcome_sent_at is not null
    and a.stage in ('inquiry','application','walkthrough','training','homestudy','final')
    and a.timeline_extended_to = (a.welcome_sent_at at time zone 'America/Chicago')::date + 90
  returning a.id, a.stage, a.timeline_extended_to
), l as (
  insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note)
  select id, stage, stage, 'Requested by administrator: time to finish changed to 6 months from the invitation, closing ' || to_char(timeline_extended_to,'FMMonth FMDD, YYYY') from u returning 1
)
select timeline_extended_to as closes, timeline_extended_to - 90 as goal, count(*) as families, (select count(*) from l) as logged from u group by 1,2 order by 1;
