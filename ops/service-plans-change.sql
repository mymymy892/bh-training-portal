-- Dec 28, 2026 (Ms. Orr): "Something needs to change" on an approved service plan. The case manager types the correction; it waits on Ms. Orr or Mr. Orr,
-- who sends it for the rewrite in one click or leaves the plan as it is. Nothing goes to the team while a change is waiting. Every step is kept in the activity trail.
alter table public.service_plans add column if not exists change_note text, add column if not exists change_name text, add column if not exists change_at timestamptz;
grant select (change_note, change_name, change_at) on public.service_plans to authenticated;
create or replace function public.sp_change(p_id bigint, p_rev int, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare w public.service_plans; begin
  w := public.sp_lock(p_id, false);
  if w.status <> 'ready' or w.rev <> p_rev then raise exception 'This plan changed. Reload it first.'; end if;
  if p_note is not null and length(btrim(p_note)) < 5 then raise exception 'Say what needs to change.'; end if;
  update public.service_plans set change_note = left(btrim(p_note),6000), change_name = case when p_note is null then null else public.pw_me() end,
    change_at = case when p_note is null then null else now() end, updated_at = now() where id = p_id; end $$;
revoke all on function public.sp_change(bigint, int, text) from public, anon; grant execute on function public.sp_change(bigint, int, text) to authenticated;
-- approving or sending for the rewrite closes the request
create or replace function public.sp_change_done() returns trigger language plpgsql set search_path = public as $$ begin
  if new.status is distinct from old.status then new.change_note := null; new.change_name := null; new.change_at := null; end if; return new; end $$;
drop trigger if exists sp_change_done on public.service_plans; create trigger sp_change_done before update on public.service_plans for each row execute function public.sp_change_done();
