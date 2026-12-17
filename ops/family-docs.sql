-- Dec 17, 2026 (Ms. Orr): each family's dashboard shows their home's document due dates (insurance, pet vaccinations,
-- licenses, inspections, fire extinguisher) next to their trainings. The Trackers stay the source: a nightly task copies
-- the dates here with ops/docs_sync.py, through the paperwork-writer "docs_sync" action. Families see only their own home.
create table if not exists public.family_docs (
  rkey text primary key,              -- the same key the reminder emails use, so both always agree
  home_key text not null,             -- the home's last name, letters only (e.g. ford, dasilva)
  home text not null,
  item text not null,
  due date not null,
  received_on date,                   -- the family uploaded it; waiting for Benevolent House to update the Trackers
  upload_url text not null,
  synced_at timestamptz not null default now()
);
create index if not exists family_docs_home on public.family_docs (home_key, due);
alter table public.family_docs enable row level security;

create or replace function public.my_home_key() returns text language sql stable security definer set search_path = public as $$
  select regexp_replace(lower(split_part(split_part(coalesce(public.my_home(),''), ',', 1), '-', 1)), '[^a-z]', '', 'g') $$;

drop policy if exists family_docs_read on public.family_docs;
create policy family_docs_read on public.family_docs for select to authenticated
  using (home_key = (select public.my_home_key()) or (select public.has_perm('manage_families')));
revoke all on public.family_docs from anon, authenticated;
grant select on public.family_docs to authenticated;
grant select, insert, update, delete on public.family_docs to service_role;

-- when the copy last ran, so the dashboard can say how current it is
create table if not exists public.family_docs_sync (id int primary key default 1 check (id = 1), synced_at timestamptz, rows int);
alter table public.family_docs_sync enable row level security;
drop policy if exists family_docs_sync_read on public.family_docs_sync;
create policy family_docs_sync_read on public.family_docs_sync for select to authenticated using (true);
grant select on public.family_docs_sync to authenticated;
grant select, insert, update, delete on public.family_docs_sync to service_role;

select 'family-docs ok' as done;
