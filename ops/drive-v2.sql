-- Dec 20, 2026 (Ms. Orr): applicant families get a Drive folder under Prospective Homes, and approved applicant documents
-- are saved there automatically. When the family is verified, their folder is moved to Active Homes as usual.
-- 1. The portal's Drive list also covers the Prospective Homes folder (root "homes_prospective").
-- 2. Each applicant item records when its files were saved to the family's Drive folder. If the family changes the item
--    later (it is returned and sent again), the record is cleared so the new version is saved after it is approved again.
-- Run once in the Supabase SQL editor. Adds columns and widens two checks; nothing is removed.

alter table public.drive_items drop constraint if exists drive_items_root_check;
alter table public.drive_items add constraint drive_items_root_check
  check (root in ('active_clients','discharged_clients','homes_active','homes_inactive','homes_closed','homes_prospective'));

create or replace function public.drive_sync(p_key text, p_root text, p_run uuid, p_rows jsonb, p_final boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int := 0; have int; got int; gone int := 0;
begin
  if not exists (select 1 from public.drive_sync_keys where active and key_hash = encode(sha256(convert_to(coalesce(p_key,''),'UTF8')),'hex')) then
    raise exception 'Not allowed';
  end if;
  if p_root not in ('active_clients','discharged_clients','homes_active','homes_inactive','homes_closed','homes_prospective') then raise exception 'Unknown root'; end if;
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

alter table public.applicant_items add column if not exists filed_at timestamptz;
alter table public.applicant_items add column if not exists filed_where text check (filed_where is null or length(filed_where) <= 500);

-- a new version of an item (sent again, new files, or no longer approved) is saved to Drive again once it is approved
create or replace function public.ap_unfile() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status is distinct from 'approved' or new.files is distinct from old.files or new.data is distinct from old.data
     or new.reviewed_at is distinct from old.reviewed_at then
    if tg_op = 'UPDATE' and old.filed_at is not null and new.filed_at is not distinct from old.filed_at then
      new.filed_at := null; new.filed_where := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists ap_unfile on public.applicant_items;
create trigger ap_unfile before update on public.applicant_items for each row execute function public.ap_unfile();

select 'drive-v2 ok' as done,
  (select count(*) from public.applicant_items i join public.applicants a on a.id = i.applicant_id
    where i.status = 'approved' and cardinality(i.files) > 0 and a.stage not in ('withdrawn','denied')) as approved_items_to_save;
