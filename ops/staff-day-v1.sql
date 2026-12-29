-- Haddie's Day (Ms. Orr, December 29, 2026): a copy of a staff member's work calendar, so the portal can show the day with its note and Zoom links.
-- Only that person and Ms. Orr can read it (her answer, December 29, 2026). It is written only by the server from the calendar copy. A private appointment is saved as "Busy", with no title, place or link.
begin;
create table if not exists public.staff_calendar (
  owner_email text not null, event_id text not null, title text not null default '' check (length(title) <= 300), start_at timestamptz not null, end_at timestamptz not null, all_day boolean not null default false,
  day_from date, day_to date, busy boolean not null default true, private boolean not null default false, location text check (length(location) <= 300), zoom text check (length(zoom) <= 600),
  primary key (owner_email, event_id), check (not private or (title = 'Busy' and location is null and zoom is null)), check (not all_day or (day_from is not null and day_to is not null)));
create table if not exists public.staff_calendar_sync (owner_email text primary key, at timestamptz not null default now(), n int not null default 0, copy_at timestamptz);
create index if not exists staff_calendar_at on public.staff_calendar (owner_email, start_at);
alter table public.staff_calendar enable row level security; alter table public.staff_calendar_sync enable row level security;
revoke all on public.staff_calendar, public.staff_calendar_sync from public, anon, authenticated; grant select on public.staff_calendar, public.staff_calendar_sync to authenticated; grant all on public.staff_calendar, public.staff_calendar_sync to service_role;
drop policy if exists sc_read on public.staff_calendar; create policy sc_read on public.staff_calendar for select to authenticated using (lower((select auth.email())) = 'torr@benevolenthouse.org' or lower(owner_email) = lower((select auth.email())));
drop policy if exists scs_read on public.staff_calendar_sync; create policy scs_read on public.staff_calendar_sync for select to authenticated using (lower((select auth.email())) = 'torr@benevolenthouse.org' or lower(owner_email) = lower((select auth.email())));
-- one full copy replaces the last one, all at once, so a cancelled meeting leaves too
create or replace function public.staff_calendar_put(p_owner text, p_rows jsonb, p_at timestamptz) returns int language plpgsql security definer set search_path = public as $$
declare n int; begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then raise exception 'rows'; end if;
  if exists (select 1 from public.staff_calendar_sync where owner_email = lower(p_owner) and copy_at >= p_at) then return -1; end if; -- an older copy never replaces a newer one
  delete from public.staff_calendar where owner_email = lower(p_owner);
  insert into public.staff_calendar (owner_email,event_id,title,start_at,end_at,all_day,day_from,day_to,busy,private,location,zoom)
    select lower(p_owner), left(r->>'event_id',400), left(case when (r->>'private')::boolean then 'Busy' else coalesce(r->>'title','') end,300), (r->>'start_at')::timestamptz, (r->>'end_at')::timestamptz, coalesce((r->>'all_day')::boolean,false), (r->>'day_from')::date, (r->>'day_to')::date,
      coalesce((r->>'busy')::boolean,true), coalesce((r->>'private')::boolean,false), case when (r->>'private')::boolean then null else left(nullif(r->>'location',''),300) end, case when (r->>'private')::boolean then null else left(nullif(r->>'zoom',''),600) end
    from jsonb_array_elements(p_rows) r on conflict do nothing;
  get diagnostics n = row_count; insert into public.staff_calendar_sync values (lower(p_owner), now(), n, p_at) on conflict (owner_email) do update set at = now(), n = excluded.n, copy_at = excluded.copy_at; return n; end $$;
revoke all on function public.staff_calendar_put(text,jsonb,timestamptz) from public, anon, authenticated; grant execute on function public.staff_calendar_put(text,jsonb,timestamptz) to service_role;
commit; notify pgrst, 'reload schema';
select has_table_privilege('anon','public.staff_calendar','select') as anon_can, has_function_privilege('authenticated','public.staff_calendar_put(text,jsonb,timestamptz)','execute') as staff_can_write;
