-- Dec 17, 2026 (Ms. Orr): Child File and Family File.
-- Google Drive stays the filing cabinet and the place documents are edited. The portal keeps a list of what is in each
-- child's and each family's Drive folder (name, folder, date), so staff can find and open a document from the child's or
-- family's page. Nothing here copies, moves or changes a Drive file. A scheduled task refreshes the list every day.
-- Run once in the Supabase SQL editor. Adds new tables and functions only.

create table if not exists public.drive_items (
  id text primary key,                 -- the Google Drive file or folder ID
  title text not null,
  mime text,
  parent_id text,
  root text not null check (root in ('active_clients','discharged_clients','homes_active','homes_inactive','homes_closed')),
  top_id text not null,                -- the child's or family's own folder
  top_title text not null,             -- e.g. "Lee, Salem" or "Burt, Jeremy & Joy"
  folder_path text not null default '',-- folders between the child's or family's folder and the file, e.g. "2026 Post-Placement Visits"
  is_folder boolean not null default false,
  is_top boolean generated always as (id = top_id) stored,
  modified_at timestamptz,
  created_at timestamptz,
  size bigint,
  run_id uuid,
  synced_at timestamptz not null default now()
);
create index if not exists drive_items_top on public.drive_items (top_id);
create index if not exists drive_items_root_top on public.drive_items (root) where is_top;

-- When a child's or family's Drive folder name does not match the portal, staff choose the folder once.
create table if not exists public.drive_links (
  kind text not null check (kind in ('child','home')),
  subject text not null check (length(subject) between 1 and 200),  -- the child's name as the portal lists it, or the home label
  top_id text not null,
  set_by uuid default auth.uid(),
  set_at timestamptz not null default now(),
  primary key (kind, subject)
);

create table if not exists public.drive_sync_runs (
  run_id uuid not null,
  root text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  rows_in int not null default 0,
  prev_count int,                      -- items on file for this folder when the run started
  removed int,
  primary key (run_id, root)
);
create table if not exists public.drive_sync_keys (id int primary key, key_hash text not null, active boolean not null default true, created_at timestamptz not null default now());

alter table public.drive_items enable row level security;
alter table public.drive_links enable row level security;
alter table public.drive_sync_runs enable row level security;
alter table public.drive_sync_keys enable row level security;

drop policy if exists drive_items_read on public.drive_items;
create policy drive_items_read on public.drive_items for select to authenticated using ((select public.has_perm('manage_families')));
drop policy if exists drive_links_read on public.drive_links;
create policy drive_links_read on public.drive_links for select to authenticated using ((select public.has_perm('manage_families')));
drop policy if exists drive_links_write on public.drive_links;
create policy drive_links_write on public.drive_links for insert to authenticated with check ((select public.has_perm('manage_families')));
drop policy if exists drive_links_change on public.drive_links;
create policy drive_links_change on public.drive_links for update to authenticated using ((select public.has_perm('manage_families'))) with check ((select public.has_perm('manage_families')));
drop policy if exists drive_links_remove on public.drive_links;
create policy drive_links_remove on public.drive_links for delete to authenticated using ((select public.has_perm('manage_families')));
drop policy if exists drive_sync_runs_read on public.drive_sync_runs;
create policy drive_sync_runs_read on public.drive_sync_runs for select to authenticated using ((select public.has_perm('manage_families')));

revoke all on public.drive_items, public.drive_links, public.drive_sync_runs, public.drive_sync_keys from anon;
revoke all on public.drive_sync_keys from authenticated;
grant select on public.drive_items, public.drive_sync_runs to authenticated;
grant select, insert, update, delete on public.drive_links to authenticated;

drop trigger if exists zz_audit on public.drive_links;
create trigger zz_audit after insert or update or delete on public.drive_links for each row execute function public.audit_row();

-- The daily refresh. Needs the sync key (only its fingerprint is stored). Rows come in batches; the last batch of a run
-- (p_final) removes items no longer in Drive, unless the run found far fewer items than are on file (a guard against a
-- partial read wiping the list).
create or replace function public.drive_sync(p_key text, p_root text, p_run uuid, p_rows jsonb, p_final boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int := 0; have int; got int; gone int := 0;
begin
  if not exists (select 1 from public.drive_sync_keys where active and key_hash = encode(sha256(convert_to(coalesce(p_key,''),'UTF8')),'hex')) then
    raise exception 'Not allowed';
  end if;
  if p_root not in ('active_clients','discharged_clients','homes_active','homes_inactive','homes_closed') then raise exception 'Unknown root'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'Send up to 2000 rows at a time'; end if;
  insert into public.drive_sync_runs (run_id, root, prev_count) values (p_run, p_root, (select count(*) from public.drive_items where root = p_root)) on conflict do nothing;
  insert into public.drive_items (id, title, mime, parent_id, root, top_id, top_title, folder_path, is_folder, modified_at, created_at, size, run_id, synced_at)
  select r->>'id', left(coalesce(r->>'title',''),500), r->>'mime', r->>'parent_id', p_root, r->>'top_id', left(coalesce(r->>'top_title',''),200),
         left(coalesce(r->>'folder_path',''),500), coalesce((r->>'is_folder')::boolean,false),
         nullif(r->>'modified_at','')::timestamptz, nullif(r->>'created_at','')::timestamptz, nullif(r->>'size','')::bigint, p_run, now()
    from jsonb_array_elements(p_rows) r
   where coalesce(r->>'id','') ~ '^[A-Za-z0-9_-]{10,80}$' and coalesce(r->>'top_id','') ~ '^[A-Za-z0-9_-]{10,80}$'
  on conflict (id) do update set title = excluded.title, mime = excluded.mime, parent_id = excluded.parent_id, root = excluded.root,
     top_id = excluded.top_id, top_title = excluded.top_title, folder_path = excluded.folder_path, is_folder = excluded.is_folder,
     modified_at = excluded.modified_at, created_at = excluded.created_at, size = excluded.size, run_id = excluded.run_id, synced_at = now();
  get diagnostics n = row_count;
  update public.drive_sync_runs set rows_in = rows_in + n where run_id = p_run and root = p_root;
  if p_final then
    select rows_in, prev_count into got, have from public.drive_sync_runs where run_id = p_run and root = p_root;
    if got >= 0.8 * coalesce(have,0) or coalesce(have,0) < 50 then
      delete from public.drive_items where root = p_root and run_id is distinct from p_run;
      get diagnostics gone = row_count;
    end if;
    update public.drive_sync_runs set finished_at = now(), removed = gone where run_id = p_run and root = p_root;
  end if;
  return jsonb_build_object('saved', n, 'removed', gone);
end $$;
revoke all on function public.drive_sync(text,text,uuid,jsonb,boolean) from public;
grant execute on function public.drive_sync(text,text,uuid,jsonb,boolean) to anon, authenticated;

select 'files-v1 ok' as done;
