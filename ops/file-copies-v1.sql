-- Dec 25, 2026 (Ms. Orr): the portal keeps its own copy of every child and family file, so nothing is lost if someone deletes or
-- overwrites it in Google Drive, and staff who only use the portal never need Google.
-- The Google script (ops/child-drive.gs.txt) copies new and changed files here. Nobody can delete or replace a copy from the portal.
-- Older versions are kept. A file that disappears from Drive stays here and is marked, and Ms. Orr is told.
create table if not exists public.file_copies (
  id bigint generated always as identity primary key,
  item_id text not null, version timestamptz not null,          -- the Google Drive file and when it was last changed there
  title text not null, mime text, root text not null, top_id text not null, top_title text not null default '', folder_path text not null default '',
  path text not null, size bigint not null, copied_at timestamptz not null default now(),
  current boolean not null default true,
  gone_at timestamptz, gone_ok_at timestamptz, gone_note text, gone_by text, alerted_at timestamptz,
  unique (item_id, version)
);
create index if not exists file_copies_top on public.file_copies (top_id) where current;
create index if not exists file_copies_gone on public.file_copies (gone_at) where gone_at is not null;
create table if not exists public.file_copy_tries (item_id text primary key, tries int not null default 1, note text, at timestamptz not null default now());
-- documents staff add in the portal (or put back). The script saves them in Google Drive too.
create table if not exists public.file_adds (
  id bigint generated always as identity primary key,
  root text not null, top_id text not null, top_title text not null, folder_path text not null default '', title text not null check (length(title) between 3 and 220),
  mime text, path text not null, size bigint not null,
  status text not null default 'waiting' check (status in ('waiting','saved','check')), note text, drive_id text,
  restore_of bigint references public.file_copies(id), added_by uuid, added_name text, added_at timestamptz not null default now(), saved_at timestamptz, send_key uuid unique
);
create index if not exists file_adds_top on public.file_adds (top_id);
alter table public.file_copies enable row level security; alter table public.file_copy_tries enable row level security; alter table public.file_adds enable row level security;
revoke all on public.file_copies, public.file_copy_tries, public.file_adds from anon, authenticated;
grant select on public.file_copies, public.file_adds to authenticated;
grant all on public.file_copies, public.file_copy_tries, public.file_adds to service_role;
drop policy if exists file_copies_read on public.file_copies;
create policy file_copies_read on public.file_copies for select to authenticated using ((root like 'homes%' and (select public.can_area('view','families'))) or (root like '%clients' and (select public.can_area('view','children'))));
drop policy if exists file_adds_read on public.file_adds;
create policy file_adds_read on public.file_adds for select to authenticated using ((root like 'homes%' and (select public.can_area('view','families'))) or (root like '%clients' and (select public.can_area('view','children'))));
drop trigger if exists zz_audit on public.file_adds;
create trigger zz_audit after insert on public.file_adds for each row execute function public.audit_row();

insert into storage.buckets (id, name, public, file_size_limit) values ('file-copies','file-copies',false,52428800) on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
-- clients/... and homes/... are the copies; new-clients/... and new-homes/... are what staff add
drop policy if exists fc_read on storage.objects;
create policy fc_read on storage.objects for select to authenticated using (bucket_id = 'file-copies' and (
  ((storage.foldername(name))[1] in ('homes','new-homes') and (select public.can_area('view','families'))) or ((storage.foldername(name))[1] in ('clients','new-clients') and (select public.can_area('view','children')))));
drop policy if exists fc_add on storage.objects;
create policy fc_add on storage.objects for insert to authenticated with check (bucket_id = 'file-copies' and (
  ((storage.foldername(name))[1] = 'new-homes' and (select public.can_area('edit','families'))) or ((storage.foldername(name))[1] = 'new-clients' and (select public.can_area('edit','children')))));

-- keep names and folders current, and notice what is no longer in Drive
create or replace function public.copy_sweep() returns void language plpgsql security definer set search_path = public as $$
declare seen timestamptz;
begin
  update public.file_copies c set title = d.title, root = d.root, top_id = d.top_id, top_title = d.top_title, folder_path = d.folder_path from public.drive_items d
    where c.current and d.id = c.item_id and (c.title, c.root, c.top_id, c.top_title, c.folder_path) is distinct from (d.title, d.root, d.top_id, d.top_title, d.folder_path);
  update public.file_copies c set gone_at = null, gone_ok_at = null, gone_note = null, gone_by = null, alerted_at = null where c.gone_at is not null and exists (select 1 from public.drive_items d where d.id = c.item_id);
  -- only judged after every folder has been read again, never in the middle of a refresh
  if exists (select 1 from public.drive_sync_runs where (finished_at is null and started_at > now() - interval '2 hours') or finished_at > now() - interval '20 minutes') then return; end if;
  if (select count(distinct root) from public.drive_sync_runs where finished_at is not null) < 6 then return; end if;
  select min(m) into seen from (select max(finished_at) m from public.drive_sync_runs where finished_at is not null group by root) x;
  update public.file_copies c set gone_at = now() where c.current and c.gone_at is null and c.copied_at < seen - interval '6 hours' and not exists (select 1 from public.drive_items d where d.id = c.item_id);
  -- deleted and saved again under the same name is an ordinary replacement
  update public.file_copies c set gone_ok_at = now(), gone_note = 'Replaced by a newer file with the same name' where c.gone_at is not null and c.gone_ok_at is null
    and exists (select 1 from public.drive_items d where d.top_id = c.top_id and lower(d.title) = lower(c.title) and not d.is_folder);
end $$;

-- what still needs a copy: children in care first, then active families, then everyone else. Over 45 MB is left out (Google will not hand it to the script).
create or replace function public.copy_next(p_key text, p_n int, p_part int default 0, p_of int default 1) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.child_drive_key_ok(p_key) then return null; end if;
  if p_part = 0 then perform public.copy_sweep(); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'size',size,'mime',mime,'path',path) order by o, m desc, id), '[]'::jsonb) from (
    select d.id, d.size, d.mime, coalesce(d.modified_at, d.created_at) m, array_position(array['active_clients','homes_active','homes_prospective','discharged_clients','homes_inactive','homes_closed'], d.root) o,
      case when d.root like 'homes%' then 'homes/' else 'clients/' end||d.id||'/'||(extract(epoch from coalesce(d.modified_at, d.created_at, timestamptz '2000-01-01'))*1000)::bigint||coalesce('.'||lower(substring(d.title from '\.([A-Za-z0-9]{1,5})$')), '') path
    from public.drive_items d
    where not d.is_folder and d.size between 1 and 47185920 and d.mime not like 'application/vnd.google-apps%'
      and (p_of <= 1 or abs(hashtext(d.id)) % p_of = p_part)
      and not exists (select 1 from public.file_copies c where c.item_id = d.id and c.version = coalesce(d.modified_at, d.created_at, timestamptz '2000-01-01'))
      and not exists (select 1 from public.file_copy_tries t where t.item_id = d.id and (t.at > now() - interval '2 minutes' or (t.tries >= 3 and t.at > now() - interval '1 day')))
    order by o, m desc, d.id limit least(greatest(coalesce(p_n,10),1),40)) x);
end $$;

-- the script's report. A copy only counts if the file really is in storage and is the size Google said.
create or replace function public.copy_done(p_key text, p_rows jsonb) returns int language plpgsql security definer set search_path = public as $$
declare x jsonb; d public.drive_items; s bigint; n int := 0; v timestamptz;
begin
  if not public.child_drive_key_ok(p_key) then raise exception 'Not allowed'; end if;
  if jsonb_typeof(coalesce(p_rows,'[]'::jsonb)) <> 'array' or jsonb_array_length(p_rows) > 60 then raise exception 'Bad rows'; end if;
  for x in select * from jsonb_array_elements(p_rows) loop
    select * into d from public.drive_items where id = x->>'id'; continue when d.id is null;
    select (metadata->>'size')::bigint into s from storage.objects where bucket_id = 'file-copies' and name = x->>'path';
    if coalesce((x->>'ok')::boolean,false) and s > 0 and s = (x->>'size')::bigint and split_part(x->>'path','/',2) = d.id
      and split_part(split_part(x->>'path','/',3),'.',1) = (extract(epoch from coalesce(d.modified_at, d.created_at, timestamptz '2000-01-01'))*1000)::bigint::text then
      v := coalesce(d.modified_at, d.created_at, timestamptz '2000-01-01');
      update public.file_copies set current = false where item_id = d.id and current;
      insert into public.file_copies(item_id, version, title, mime, root, top_id, top_title, folder_path, path, size) values (d.id, v, d.title, d.mime, d.root, d.top_id, d.top_title, d.folder_path, x->>'path', s)
        on conflict (item_id, version) do update set current = true, path = excluded.path, size = excluded.size, copied_at = now();
      delete from public.file_copy_tries where item_id = d.id; n := n + 1;
    else
      insert into public.file_copy_tries(item_id, note) values (d.id, left(coalesce(x->>'note','The copy did not arrive completely.'),300)) on conflict (item_id) do update set tries = case when file_copy_tries.at < now() - interval '1 day' then 1 else file_copy_tries.tries + 1 end, note = excluded.note, at = now();
    end if;
  end loop;
  return n;
end $$;

-- staff add a document to a child's or family's file
create or replace function public.file_add(p_top text, p_folder text, p_title text, p_path text, p_key uuid) returns bigint language plpgsql security definer set search_path = public as $$
declare t public.drive_items; k text; o record; ext text; ti text; nid bigint;
begin
  select * into t from public.drive_items where id = p_top and is_top;
  if t.id is null then raise exception 'This file folder was not found. Please refresh the page.'; end if;
  k := case when t.root like 'homes%' then 'families' else 'children' end;
  if not public.can_area('edit', k) then raise exception 'You do not have permission to add documents here.'; end if;
  if p_key is null then raise exception 'Please refresh the page and try again.'; end if;
  perform pg_advisory_xact_lock(hashtext(p_key::text));
  select id into nid from public.file_adds where send_key = p_key and added_by = auth.uid(); if nid is not null then return nid; end if;
  select name, (metadata->>'size')::bigint size, metadata->>'mimetype' mime into o from storage.objects where bucket_id = 'file-copies' and name = p_path and split_part(p_path,'/',1) = case k when 'families' then 'new-homes' else 'new-clients' end;
  if o.name is null then raise exception 'Upload the file first.'; end if;
  ext := lower(substring(p_path from '\.([A-Za-z0-9]{1,5})$'));
  if ext is null or ext not in ('pdf','jpg','jpeg','png','heic','heif','webp','doc','docx','xls','xlsx') then raise exception 'That kind of file cannot be added.'; end if;
  ti := btrim(regexp_replace(regexp_replace(coalesce(p_title,''), '[\\/:*?"<>|[:cntrl:]]+', ' ', 'g'), '\s+', ' ', 'g'));
  ti := left(regexp_replace(ti, '\.'||ext||'$', '', 'i'), 200);
  if length(ti) < 3 then raise exception 'Give the document a name.'; end if;
  insert into public.file_adds(root, top_id, top_title, folder_path, title, mime, path, size, added_by, added_name, send_key)
  values (t.root, t.id, t.top_title, left(btrim(coalesce(p_folder,'')),300), ti||'.'||ext, o.mime, p_path, coalesce(o.size,0), auth.uid(), public.doc_me(), p_key) returning id into nid;
  return nid;
end $$;

-- the script: documents waiting to be saved in Drive, the stored path of one, and the report back
create or replace function public.file_adds_next(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.child_drive_key_ok(p_key) then raise exception 'Not allowed'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]'::jsonb) from (select a.id, a.top_id, a.folder_path, a.title, a.size from public.file_adds a where a.status <> 'saved' order by a.status = 'check', a.id limit 15) x);
end $$;
create or replace function public.file_add_path(p_key text, p_id bigint) returns text language plpgsql stable security definer set search_path = public as $$
begin if not public.child_drive_key_ok(p_key) then return null; end if; return (select path from public.file_adds where id = p_id and status <> 'saved'); end $$;
create or replace function public.file_adds_done(p_key text, p_id bigint, p_ok boolean, p_drive text, p_parent text, p_modified timestamptz, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare a public.file_adds; m timestamptz := coalesce(p_modified, now()); tp public.drive_items;
begin
  if not public.child_drive_key_ok(p_key) then raise exception 'Not allowed'; end if;
  select * into a from public.file_adds where id = p_id and status <> 'saved' for update; if a.id is null then return; end if;
  if not coalesce(p_ok,false) or coalesce(p_drive,'') !~ '^[A-Za-z0-9_-]{10,80}$' then update public.file_adds set status = 'check', note = left(coalesce(p_note,'It will try again.'),300) where id = p_id; return; end if;
  select * into tp from public.drive_items where id = a.top_id;
  insert into public.drive_items(id, title, mime, parent_id, root, top_id, top_title, folder_path, is_folder, modified_at, created_at, size)
    values (p_drive, a.title, a.mime, p_parent, coalesce(tp.root,a.root), a.top_id, coalesce(tp.top_title,a.top_title), a.folder_path, false, m, m, a.size) on conflict (id) do nothing;
  update public.file_copies set current = false where item_id = p_drive and current;
  insert into public.file_copies(item_id, version, title, mime, root, top_id, top_title, folder_path, path, size) values (p_drive, m, a.title, a.mime, coalesce(tp.root,a.root), a.top_id, coalesce(tp.top_title,a.top_title), a.folder_path, a.path, a.size) on conflict (item_id, version) do update set current = true;
  update public.file_adds set status = 'saved', note = null, drive_id = p_drive, saved_at = now() where id = p_id;
  if a.restore_of is not null then update public.file_copies set gone_ok_at = now(), gone_note = 'Put back in Google Drive', gone_by = a.added_name where id = a.restore_of; end if;
end $$;

-- leadership only: a file missing from Drive was removed on purpose, or put the portal's copy back
create or replace function public.copy_gone_ok(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.bh_is_lead(),false) then raise exception 'Only Ms. Orr or Mr. Orr can do this.'; end if;
  update public.file_copies set gone_ok_at = now(), gone_note = 'Removed on purpose', gone_by = public.doc_me() where id = p_id and gone_at is not null and gone_ok_at is null;
end $$;
create or replace function public.copy_restore(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare c public.file_copies;
begin
  if not coalesce(public.bh_is_lead(),false) then raise exception 'Only Ms. Orr or Mr. Orr can do this.'; end if;
  select * into c from public.file_copies where id = p_id and gone_at is not null and gone_ok_at is null for update;
  if c.id is null then raise exception 'This was already taken care of. Please refresh the page.'; end if;
  if exists (select 1 from public.file_adds where restore_of = p_id and status <> 'saved') then return; end if;
  insert into public.file_adds(root, top_id, top_title, folder_path, title, mime, path, size, restore_of, added_by, added_name) values (c.root, c.top_id, c.top_title, c.folder_path, c.title, c.mime, c.path, c.size, c.id, auth.uid(), public.doc_me());
end $$;
-- one email a day at most. Marks them as told only when the function says the email went out.
create or replace function public.copy_alert(p_key text, p_sent boolean) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.child_drive_key_ok(p_key) then return null; end if;
  if p_sent then update public.file_copies set alerted_at = now() where gone_at is not null and gone_ok_at is null and alerted_at is null; return null; end if;
  if exists (select 1 from public.file_copies where alerted_at > now() - interval '20 hours') then return null; end if;
  return (select case when count(*) = 0 then null else jsonb_build_object('n', count(*), 'people', count(distinct top_id)) end from public.file_copies where gone_at is not null and gone_ok_at is null and alerted_at is null);
end $$;
create or replace function public.copy_progress() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.bh_is_lead(),false) then return null; end if;
  return (select jsonb_build_object('files', count(*), 'copied', count(c.item_id), 'big', count(*) filter (where c.item_id is null and (d.size > 47185920)), 'failed', (select count(*) from public.file_copy_tries where tries >= 3))
    from public.drive_items d left join (select distinct item_id from public.file_copies where current) c on c.item_id = d.id where not d.is_folder);
end $$;
do $$ declare f text; begin
  foreach f in array array['copy_sweep()','copy_next(text,int,int,int)','copy_done(text,jsonb)','file_add(text,text,text,text,uuid)','file_adds_next(text)','file_add_path(text,bigint)','file_adds_done(text,bigint,boolean,text,text,timestamptz,text)','copy_gone_ok(bigint)','copy_restore(bigint)','copy_alert(text,boolean)','copy_progress()'] loop
    execute 'revoke execute on function public.'||f||' from public, anon, authenticated'; end loop; end $$;
grant execute on function public.copy_done(text,jsonb), public.file_adds_next(text), public.file_adds_done(text,bigint,boolean,text,text,timestamptz,text) to anon;
grant execute on function public.copy_next(text,int,int,int), public.file_add_path(text,bigint), public.copy_alert(text,boolean) to service_role;
grant execute on function public.file_add(text,text,text,text,uuid), public.copy_gone_ok(bigint), public.copy_restore(bigint), public.copy_progress() to authenticated;

-- the "Can open Google Drive" switch in Settings. Leadership always can. Off for everyone else until turned on.
do $$ declare d text; n text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conname = 'approved_permissions_known';
  if d is not null and d !~ 'google_drive' then
    n := replace(d, '''onboarding''::text', '''onboarding''::text, ''google_drive''::text');
    if n = d then raise exception 'constraint not changed'; end if;
    execute 'alter table public.approved_people drop constraint approved_permissions_known';
    execute 'alter table public.approved_people add constraint approved_permissions_known '||n;
  end if;
  select pg_get_functiondef('public.settings_perm(text,text,boolean)'::regprocedure) into d;
  if d !~ 'google_drive' then n := replace(d, '''onboarding''', '''onboarding'',''google_drive'''); if n = d then raise exception 'switch not changed'; end if; execute n; end if;
end $$;
notify pgrst, 'reload schema';
select 'file-copies ok' as done;
