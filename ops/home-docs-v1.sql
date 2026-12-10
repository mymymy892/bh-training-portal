-- Dec 9, 2026: Home documents checklist (the Binti document checklists, moved into the portal).
-- Staff choose what each home still owes; families upload those items from their own portal page;
-- staff review each upload and put it on file (with an expiration date when the document expires).
-- The item list itself lives in docs-catalog.js. Trainings are not part of this list: the portal tracks them.

create table if not exists public.home_docs (
  id bigint generated always as identity primary key,
  home_label text not null,
  item_code text not null check (item_code ~ '^[A-Z0-9-]{2,30}$'),
  person text not null default '' check (length(person) <= 120),   -- whose document, or which one (for example Upstairs)
  who text not null default 'family' check (who in ('family','staff')),
  status text not null default 'needed' check (status in ('needed','submitted','on_file','waived')),
  note text check (length(note) <= 400),            -- staff note the family sees, e.g. "Please sign a new one with your new address"
  file_path text,
  file_name text check (length(file_name) <= 200),
  expires_on date,
  prior jsonb not null default '[]'::jsonb,          -- earlier files for this item, newest last
  requested_at timestamptz not null default now(),
  requested_by uuid default auth.uid(),
  submitted_at timestamptz,
  submitted_by uuid,
  reviewed_at timestamptz,
  reviewed_by uuid,
  updated_at timestamptz not null default now(),
  unique (home_label, item_code, person),
  -- Benevolent House's own items can never be shown to a family
  constraint home_docs_staff_items check ((item_code in ('HOME-STUDY','ENV-HEALTH','HOME-INSP','VERIF-CERT','SERVICE-CALL','REFERENCE','BG-REQUEST','BG-ELIG','BG-CLEAR','BG-RECHECK','REEVAL','FIRE-EVAL','QLOG-1','QLOG-2','QLOG-3','QLOG-4')) = (who = 'staff'))
);
create index if not exists home_docs_home on public.home_docs (home_label);
create index if not exists home_docs_status on public.home_docs (status);

alter table public.home_docs enable row level security;
drop policy if exists home_docs_read on public.home_docs;
create policy home_docs_read on public.home_docs for select to authenticated
  using ((select public.has_perm('view_training')) or (select public.has_perm('manage_families')));
drop policy if exists home_docs_insert on public.home_docs;
create policy home_docs_insert on public.home_docs for insert to authenticated
  with check ((select public.has_perm('manage_families')));
drop policy if exists home_docs_update on public.home_docs;
create policy home_docs_update on public.home_docs for update to authenticated
  using ((select public.has_perm('manage_families'))) with check ((select public.has_perm('manage_families')));
drop policy if exists home_docs_delete on public.home_docs;
create policy home_docs_delete on public.home_docs for delete to authenticated
  using ((select public.has_perm('manage_families')) and status <> 'on_file');
grant select, insert, update, delete on public.home_docs to authenticated;
grant all on public.home_docs to service_role;
revoke all on public.home_docs from anon;

create or replace function public.home_docs_stamp() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists home_docs_stamp on public.home_docs;
create trigger home_docs_stamp before update on public.home_docs for each row execute function public.home_docs_stamp();
drop trigger if exists zz_audit on public.home_docs;
create trigger zz_audit after insert or update or delete on public.home_docs for each row execute function public.audit_row();

-- Each home's files sit in a folder named for the home (a scrambled form of its name, so names are not in file paths).
-- Families may only use their own home's folder. Staff-only items go under staff/<folder>/ , which families cannot open.
create or replace function public.hd_key(h text) returns text language sql immutable as $$ select md5(coalesce(h,'')) $$;
create or replace function public.hd_my_folder(f text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.approved_people a
    where lower(a.email) = lower(coalesce(auth.email(),'')) and a.active and a.access = 'caregiver'
      and a.home_label is not null and public.hd_key(a.home_label) = f) $$;
revoke execute on function public.hd_my_folder(text) from public, anon;
grant execute on function public.hd_my_folder(text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('home-docs','home-docs',false, 15728640, array['application/pdf','image/jpeg','image/png','image/heic','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists home_docs_files_read on storage.objects;
create policy home_docs_files_read on storage.objects for select to authenticated using (bucket_id = 'home-docs' and (
  (select public.has_perm('manage_families'))
  or ((storage.foldername(name))[1] <> 'staff' and public.hd_my_folder((storage.foldername(name))[1]))));
drop policy if exists home_docs_files_add on storage.objects;
create policy home_docs_files_add on storage.objects for insert to authenticated with check (bucket_id = 'home-docs' and (
  (select public.has_perm('manage_families'))
  or ((storage.foldername(name))[1] <> 'staff' and public.hd_my_folder((storage.foldername(name))[1]))));
-- Only staff who manage families can remove a wrong upload. Families can never delete or overwrite a file.
drop policy if exists home_docs_files_remove on storage.objects;
create policy home_docs_files_remove on storage.objects for delete to authenticated using (bucket_id = 'home-docs' and (select public.has_perm('manage_families')));

-- Family view: what their home owes, what they sent, and what is on file. Staff-only items are never shown.
create or replace function public.hd_mine() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'home', d.home_label, 'key', public.hd_key(d.home_label), 'item', d.item_code, 'person', d.person,
    'status', d.status, 'note', d.note, 'sent_back', (d.status = 'needed' and jsonb_array_length(d.prior) > 0), 'file_name', d.file_name, 'expires_on', d.expires_on, 'submitted_at', d.submitted_at, 'reviewed_at', d.reviewed_at)
    order by d.item_code, d.person), '[]'::jsonb)
  from public.home_docs d
  where d.who = 'family' and d.status <> 'waived' and public.pl_is_my_home(d.home_label) $$;
revoke execute on function public.hd_mine() from public, anon;
grant execute on function public.hd_mine() to authenticated;

-- A family sends a file for one item. Only their own home's items, only items they are asked for,
-- and only a file already uploaded into their own home's folder.
create or replace function public.hd_submit(p_id bigint, p_path text, p_name text, p_expires date) returns void
language plpgsql security definer set search_path = public as $$
declare d public.home_docs;
begin
  select * into d from public.home_docs where id = p_id for update;
  if d.id is null or d.who <> 'family' or not public.pl_is_my_home(d.home_label) then raise exception 'Not allowed'; end if;
  if d.status not in ('needed','submitted') then raise exception 'This item is already on file. Ask your case manager if it needs to change.'; end if;
  if coalesce(p_path,'') = '' or split_part(p_path,'/',1) <> public.hd_key(d.home_label)
     or not exists (select 1 from storage.objects o where o.bucket_id = 'home-docs' and o.name = p_path) then raise exception 'Upload the file first.'; end if;
  if d.item_code not in ('ID','AUTO-INS','AUTO-REG','PET-VAX','FIRE-INSP','FIRE-EXT') then p_expires := null; end if;
  if p_expires is not null and p_expires < (now() at time zone 'America/Chicago')::date then raise exception 'That expiration date has already passed. Please send a current document.'; end if;
  if p_expires is not null and p_expires > (now() at time zone 'America/Chicago')::date + 5500 then raise exception 'Please check the expiration date.'; end if;
  update public.home_docs set
    prior = case when d.file_path is not null then prior || jsonb_build_array(jsonb_build_object('file_path', d.file_path, 'file_name', d.file_name, 'at', d.submitted_at, 'status', d.status)) else prior end,
    status = 'submitted', file_path = p_path, file_name = left(coalesce(nullif(btrim(p_name),''),'document'),200),
    expires_on = coalesce(p_expires, expires_on), submitted_at = now(), submitted_by = auth.uid(), reviewed_at = null, reviewed_by = null
  where id = p_id;
end $$;
revoke execute on function public.hd_submit(bigint, text, text, date) from public, anon;
grant execute on function public.hd_submit(bigint, text, text, date) to authenticated;

revoke execute on function public.hd_key(text) from public, anon;
grant execute on function public.hd_key(text) to authenticated;
