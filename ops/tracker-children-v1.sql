-- Dec 25, 2026 (Ms. Orr): a child's medical and dental paperwork put on file in the portal also updates the Medical Audit Tracker.
-- The same small script that updates trainings (ops/tracker-sync.gs.txt) asks this for what is new and reports back with tracker_ack.
-- Refs are k:<child record id>. Only the newest visit of each kind, only children in care, and only until the Trackers are done.
create or replace function public.tracker_feed_children(p_key text) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.tracker_key_ok(p_key) then raise exception 'Not allowed'; end if;
  -- a "change by hand" note goes away once a newer visit replaced it or the child left care
  delete from public.tracker_log t using public.child_records c join public.placements p on p.id = c.placement_id
    where t.status = 'check' and t.ref = 'k:'||c.id and (p.discharge_date is not null or exists (select 1 from public.child_records n
      where n.placement_id = c.placement_id and n.rec_key = c.rec_key and n.status = 'accepted' and (n.visit_date, n.id) > (c.visit_date, c.id)));
  -- names: every child in care, so the script never mistakes one twin for the other
  return jsonb_build_object('names', (select coalesce(jsonb_agg(child_name), '[]'::jsonb) from public.placements where discharge_date is null), 'items', (select coalesce(jsonb_agg(jsonb_build_object('ref','k:'||u.id,'n',u.child_name,'dob',u.child_dob,'key',u.rec_key,'visit',u.visit_date,'next',u.next_due) order by u.visit_date, u.id), '[]'::jsonb) from (select * from
    (select distinct on (c.placement_id, c.rec_key) c.id, c.rec_key, c.visit_date, c.next_due, p.child_name, p.child_dob
      from public.child_records c join public.placements p on p.id = c.placement_id
      where c.status = 'accepted' and c.rec_key is not null and p.discharge_date is null order by c.placement_id, c.rec_key, c.visit_date desc, c.id desc) u
    where not exists (select 1 from public.tracker_log t where t.ref = 'k:'||u.id and t.status <> 'check')
    order by exists (select 1 from public.tracker_log t where t.ref = 'k:'||u.id), u.visit_date, u.id limit 60) u));
end $$;
revoke execute on function public.tracker_feed_children(text) from public, anon, authenticated;
grant execute on function public.tracker_feed_children(text) to anon;
-- staff who see Children can see whether the Trackers were updated for them
drop policy if exists tracker_log_children on public.tracker_log;
create policy tracker_log_children on public.tracker_log for select to authenticated using (ref like 'k:%' and (select public.can_area('view','children')));
-- the older rule let staff who only see trainings read these notes, which can quote a health cell
drop policy if exists tracker_log_read on public.tracker_log;
create policy tracker_log_read on public.tracker_log for select to authenticated using (ref not like 'k:%' and ((select public.has_perm('view_training')) or (select public.ap_staff())));
create or replace function public.tracker_status() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.has_perm('view_training') or public.ap_staff() or public.can_area('view','children')) then return null; end if;
  return (select jsonb_build_object('ran_at', ran_at, 'problem', problem) from public.tracker_sync where id = 1);
end $$;
revoke execute on function public.tracker_status() from public, anon;
grant execute on function public.tracker_status() to authenticated;
notify pgrst, 'reload schema';
select 'tracker-children ok' as done;
