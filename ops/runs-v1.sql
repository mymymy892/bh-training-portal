-- What runs on its own (Ms. Orr, Dec 23, 2026). One person only: Ms. Orr. Mr. Orr and other leadership do not see it.
-- Two kinds: the portal's own jobs (pg_cron, read live) and the scheduled tasks, whose status is sent here once a day by auto_sync.
create table if not exists public.auto_tasks (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{3,80}$'), name text not null, area text not null default 'Other', what text not null default '',
  schedule text not null default '', needs_computer boolean not null default false, needs text not null default '', enabled boolean not null default true,
  last_run_at timestamptz, last_status text not null default '', next_run_at timestamptz, trouble text not null default '',
  first_seen timestamptz not null default now(), seen_at timestamptz not null default now(), note text not null default '');
create table if not exists public.auto_sync_log (at timestamptz primary key default now(), n int not null, trouble int not null default 0);
alter table public.auto_tasks enable row level security; alter table public.auto_sync_log enable row level security;
revoke all on public.auto_tasks, public.auto_sync_log from public, anon, authenticated;
create or replace function public.bh_is_owner() returns boolean language sql stable security definer set search_path = public as $$
  select lower(coalesce(auth.email(),'')) = 'torr@benevolenthouse.org' and public.bh_is_lead() $$;
create or replace function public.auto_sync(p_key text, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0; t0 timestamptz := now(); gone int; bad int; begin
  if not coalesce(public.pw_key_ok(p_key), false) then raise exception 'Not allowed'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 200 then raise exception 'rows: 1 to 200'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.auto_tasks as a (id,name,area,what,schedule,needs_computer,needs,enabled,last_run_at,last_status,next_run_at,trouble,seen_at)
    values (r->>'id', left(r->>'name',160), left(coalesce(nullif(r->>'area',''),'Other'),60), left(coalesce(r->>'what',''),400), left(coalesce(r->>'schedule',''),120),
      coalesce((r->>'needs_computer')::boolean,false), left(coalesce(r->>'needs',''),200), coalesce((r->>'enabled')::boolean,true),
      nullif(r->>'last_run_at','')::timestamptz, left(coalesce(r->>'last_status',''),40), nullif(r->>'next_run_at','')::timestamptz, left(coalesce(r->>'trouble',''),300), t0)
    on conflict (id) do update set name=excluded.name, area=case when a.area in ('','Other') then excluded.area else a.area end,
      what=case when excluded.what='' then a.what else excluded.what end, schedule=excluded.schedule, needs_computer=excluded.needs_computer,
      needs=case when excluded.needs='' then a.needs else excluded.needs end, enabled=excluded.enabled, last_run_at=excluded.last_run_at,
      last_status=excluded.last_status, next_run_at=excluded.next_run_at, trouble=excluded.trouble, seen_at=t0;
    n := n + 1; end loop;
  select count(*) into gone from public.auto_tasks where seen_at < t0 and enabled;
  -- a short list is treated as a failed read: nothing is marked as missing
  if gone <= greatest(3, n / 5) then update public.auto_tasks set enabled = false, trouble = 'No longer on the list of scheduled tasks. It was turned off or deleted.' where seen_at < t0 and enabled; end if;
  select count(*) into bad from public.auto_tasks where trouble <> '' and seen_at = t0;
  insert into public.auto_sync_log(at,n,trouble) values (t0,n,bad); return jsonb_build_object('saved',n,'not_seen',gone,'trouble',bad); end $$;
create or replace function public.auto_view() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.bh_is_owner() then raise exception 'Not allowed'; end if;
  return jsonb_build_object('now', now(),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(t) order by t.area, t.name),'[]') from public.auto_tasks t),
    'synced', (select to_jsonb(l) from public.auto_sync_log l order by at desc limit 1),
    'jobs', (select coalesce(jsonb_agg(jsonb_build_object('id',j.jobid,'name',j.jobname,'schedule',j.schedule,'active',j.active,'last',d.start_time,'status',d.status) order by j.jobid),'[]')
      from cron.job j left join lateral (select start_time, status from cron.job_run_details x where x.jobid = j.jobid order by x.runid desc limit 1) d on true)); end $$;
revoke all on function public.bh_is_owner(), public.auto_sync(text,jsonb), public.auto_view() from public, anon, authenticated;
grant execute on function public.bh_is_owner(), public.auto_view() to authenticated;
grant execute on function public.auto_sync(text,jsonb) to anon;
