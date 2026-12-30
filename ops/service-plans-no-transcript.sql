-- Dec 30, 2026 (Ms. Orr): the case manager can say there is no Otter transcript, right on her page, so the plan is not held up waiting for one.
-- Her answer is kept in the page (data.no_tr = 'yes' or 'no'). Leadership can still add a transcript later, and that always wins.
create or replace function public.sp_save(p_id bigint, p_rev int, p_data jsonb, p_meeting date, p_submit boolean) returns int language plpgsql security definer set search_path = public as $$
declare w public.service_plans; begin
  w := public.sp_lock(p_id, false);
  if w.status not in ('open','transcript','extra','questions') then raise exception 'This plan is already being written. Ask Ms. Orr to send it back if something changed.'; end if;
  if w.rev <> p_rev then raise exception 'Someone else saved this page. Reload it to see the latest.'; end if;
  if jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 200000 then raise exception 'The page could not be saved.'; end if;
  if p_meeting is null or p_meeting > (now() at time zone 'America/Chicago')::date + 120 then raise exception 'Check the meeting date.'; end if;
  if p_submit and p_meeting > (now() at time zone 'America/Chicago')::date then raise exception 'The meeting has not happened yet. Save it, and send it after the meeting.'; end if;
  w.data := p_data; w.meeting_on := p_meeting;
  -- only when she sends the page, and only if leadership has not already answered
  if p_submit and w.tr_state is null and p_data->>'no_tr' = 'yes' then w.tr_state := 'none'; w.tr_at := now(); w.tr_by := auth.uid(); end if;
  if p_submit then w.submitted_at := now(); w.submitted_by := auth.uid(); w.submitted_name := public.pw_me(); w.status := public.sp_next(w); end if;
  update public.service_plans set data = w.data, meeting_on = w.meeting_on, tr_state = w.tr_state, tr_at = w.tr_at, tr_by = w.tr_by, submitted_at = w.submitted_at, submitted_by = w.submitted_by, submitted_name = w.submitted_name, status = w.status, rev = rev + 1, updated_at = now() where id = p_id;
  if p_submit then perform public.pl_rec_set(w.placement_id, 'isp'||w.cycle||'_meeting', w.meeting_on, null, null); end if;
  return w.rev + 1; end $$;
revoke all on function public.sp_save(bigint,int,jsonb,date,boolean) from public, anon; grant execute on function public.sp_save(bigint,int,jsonb,date,boolean) to authenticated;
select 'service-plans-no-transcript ok' as done;
