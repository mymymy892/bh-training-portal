-- Visit notes in the portal (Ms. Orr, Dec 23, 2026): every monthly and 7-day visit note, who has it and when it is due, for staff and leadership.
-- The case note system sends the list here at each of its checks (ops/builder/visit_sync.py). Approvals still happen in Paperwork; they show here live.
create table if not exists public.visit_notes (
  visit_id text primary key, kind text not null check (kind in ('monthly','seven')), child text not null default '', placement_id bigint, home text not null default '',
  visit_at timestamptz not null, visit_on date not null, due_on date not null, state text not null check (state in ('upcoming','waiting','signoff','writing','approved')),
  started boolean not null default false, entry_id text, received_at timestamptz, synced_at timestamptz not null default now());
create table if not exists public.visit_note_sync (id int primary key default 1 check (id = 1), at timestamptz not null default now(), month text not null default '', missing jsonb not null default '[]');
alter table public.visit_notes enable row level security; alter table public.visit_note_sync enable row level security;
revoke all on public.visit_notes, public.visit_note_sync from public, anon, authenticated;
-- (not "stable": checking the key also records its use, which a read-only call refuses)
-- what the case note system needs from the portal to work out the list
create or replace function public.visit_feed(p_key text) returns jsonb language plpgsql security definer set search_path = public as $$ begin
  if not coalesce(public.pw_key_ok(p_key), false) then raise exception 'Not allowed'; end if;
  return jsonb_build_object('placements',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'child',child_name,'home',home_label,'placed',placement_date,'left',discharge_date)),'[]') from public.placements where discharge_date is null or discharge_date > current_date - 90),
    'notes',(select coalesce(jsonb_agg(jsonb_build_object('visit_id',visit_id,'draft',draft,'decision',decision)),'[]') from public.case_notes)); end $$;
create or replace function public.visit_sync(p_key text, p_rows jsonb, p_missing jsonb, p_month text) returns jsonb language plpgsql security definer set search_path = public as $$
declare n int; begin
  if not coalesce(public.pw_key_ok(p_key), false) then raise exception 'Not allowed'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 1500 then raise exception 'rows: 1 to 1500'; end if;
  delete from public.visit_notes where true;
  insert into public.visit_notes(visit_id,kind,child,placement_id,home,visit_at,visit_on,due_on,state,started,entry_id,received_at)
    select left(r->>'visit_id',80), r->>'kind', left(r->>'child',120), nullif(r->>'placement_id','')::bigint, left(r->>'home',120), (r->>'visit_at')::timestamptz, (r->>'visit_on')::date, (r->>'due_on')::date,
      r->>'state', coalesce((r->>'started')::boolean,false), case when r->>'entry_id' ~ '^[0-9]{6,30}$' then r->>'entry_id' end, nullif(r->>'received_at','')::timestamptz from jsonb_array_elements(p_rows) r;
  get diagnostics n = row_count;
  insert into public.visit_note_sync(id,at,month,missing) values (1,now(),left(p_month,7),coalesce(p_missing,'[]')) on conflict (id) do update set at = excluded.at, month = excluded.month, missing = excluded.missing;
  return jsonb_build_object('saved', n); end $$;
-- the list for the dashboard. A draft waiting for approval, or a decision just made, shows right away without waiting for the next check.
create or replace function public.visit_view() returns jsonb language plpgsql stable security definer set search_path = public as $$ begin
  if not public.sp_can(false) then raise exception 'Not allowed'; end if;
  return jsonb_build_object('synced',(select to_jsonb(s) - 'id' from public.visit_note_sync s),
    'rows',(select coalesce(jsonb_agg(to_jsonb(v) - 'synced_at' || jsonb_build_object('state', case when v.state in ('writing','signoff') and c.decision is null and c.done_at is null and c.visit_id is not null then 'approval'
        when c.decision = 'Approve' then 'approved' when c.decision is not null and c.done_at is null then 'changes' else v.state end, 'case_manager', p.case_manager) order by v.visit_at, v.home, v.child),'[]')
      from public.visit_notes v left join public.placements p on p.id = v.placement_id
      left join lateral (select * from public.case_notes c where c.visit_id = v.visit_id order by draft desc limit 1) c on true)); end $$;
revoke all on function public.visit_feed(text), public.visit_sync(text,jsonb,jsonb,text), public.visit_view() from public, anon, authenticated;
grant execute on function public.visit_feed(text), public.visit_sync(text,jsonb,jsonb,text) to anon;
grant execute on function public.visit_view() to authenticated;
