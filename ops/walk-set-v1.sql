-- Dec 31, 2026 (Haddie, through Ms. Orr): "Scheduled" and "Already done" on a walk-through line of Needs attention.
-- Staff record the time the visit is set for, or the day it was done, even when it is not one of the times the family offered.
-- The check-in rule (ap_checkin_visit_guard) still applies, and every change stays in the history with who made it.
begin;
create or replace function public.ap_visit_set(p_applicant uuid, p_kind text, p_at timestamptz, p_note text default null)
returns public.applicant_visits language plpgsql security definer set search_path = public as $$
declare v public.applicant_visits; nm text := nullif(btrim(coalesce(p_note,'')),''); w text;
begin
  if not public.can_area('edit','applicants') then raise exception 'Your account cannot change walk-throughs.'; end if;
  if p_kind is null or p_kind not in ('walk1','final') then raise exception 'Unknown visit'; end if;
  if p_at is null or p_at < now() - interval '365 days' or p_at > now() + interval '365 days' then raise exception 'Choose a date within one year of today.'; end if;
  if length(nm) > 1000 then raise exception 'That note is too long. Please keep it under 1,000 characters.'; end if;
  if not exists (select 1 from public.applicants where id = p_applicant) then raise exception 'That family was not found.'; end if;
  w := case when p_at > now() then 'confirmed' else 'held' end;
  insert into public.applicant_visits as x (applicant_id, kind, status, options, confirmed_at, note, history)
  values (p_applicant, p_kind, 'confirmed', '[]', p_at, nm, jsonb_build_array(jsonb_build_object('by','staff','name',public.ap_reviewer_name(auth.uid()),'at',now(),w,p_at,'note',nm)))
  on conflict (applicant_id, kind) do update set status = 'confirmed', confirmed_at = p_at, note = nm, updated_at = now(),
    history = x.history || jsonb_build_object('by','staff','name',public.ap_reviewer_name(auth.uid()),'at',now(),w,p_at,'note',nm)
  returning * into v;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = p_applicant;
  return v;
end $$;
revoke all on function public.ap_visit_set(uuid,text,timestamptz,text) from public, anon;
grant execute on function public.ap_visit_set(uuid,text,timestamptz,text) to authenticated;
commit;
notify pgrst, 'reload schema';
select has_function_privilege('anon','public.ap_visit_set(uuid,text,timestamptz,text)','execute') as anon_can,
 has_function_privilege('authenticated','public.ap_visit_set(uuid,text,timestamptz,text)','execute') as staff_can;
