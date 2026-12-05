-- Dec 2026: News and Updates (read tracking) and the Contracts and Manuals library. Staff and leadership only.
-- The news items themselves live in /news/news.json in the portal site (posted every Monday).

create or replace function public.bh_is_staff() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.approved_people where lower(email) = lower(coalesce(auth.email(),'')) and active and access in ('staff','leadership')) $$;
create or replace function public.bh_is_lead() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.approved_people where lower(email) = lower(coalesce(auth.email(),'')) and active and access = 'leadership') $$;
revoke execute on function public.bh_is_staff(), public.bh_is_lead() from public, anon;
grant execute on function public.bh_is_staff(), public.bh_is_lead() to authenticated;

create table if not exists public.news_reads (
  news_id text not null check (news_id ~ '^[a-z0-9-]{3,80}$'),
  user_id uuid not null default auth.uid(),
  read_at timestamptz not null default now(),
  primary key (news_id, user_id)
);
alter table public.news_reads enable row level security;
drop policy if exists news_reads_view on public.news_reads;
create policy news_reads_view on public.news_reads for select using (user_id = auth.uid() or public.bh_is_lead());
grant select on public.news_reads to authenticated;
revoke all on public.news_reads from anon;

create or replace function public.news_read(p_id text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bh_is_staff() then raise exception 'Not allowed'; end if;
  if p_id !~ '^[a-z0-9-]{3,80}$' then raise exception 'Unknown update'; end if;
  insert into public.news_reads(news_id, user_id) values (p_id, auth.uid()) on conflict do nothing;
end $$;

create table if not exists public.library_docs (
  id bigint generated always as identity primary key,
  doc_key text not null check (doc_key ~ '^[a-z0-9-]{3,60}$'),
  title text not null,
  category text not null,
  issuer text,
  version_date date,
  file_path text,
  source_url text,
  notes text,
  is_current boolean not null default true,
  uploaded_at timestamptz not null default now(),
  uploaded_by uuid default auth.uid(),
  checked_at timestamptz,
  checked_by uuid
);
create index if not exists library_docs_key on public.library_docs(doc_key, is_current);
alter table public.library_docs enable row level security;
drop policy if exists library_docs_staff on public.library_docs;
create policy library_docs_staff on public.library_docs for select using (public.bh_is_staff());
grant select on public.library_docs to authenticated;
revoke all on public.library_docs from anon;

-- Add a new version. The old version stays as history (is_current = false).
create or replace function public.lib_add(p_key text, p_title text, p_category text, p_issuer text, p_version date, p_file text, p_url text, p_notes text) returns bigint
language plpgsql security definer set search_path = public as $$
declare nid bigint;
begin
  if not public.bh_is_staff() then raise exception 'Not allowed'; end if;
  if p_key !~ '^[a-z0-9-]{3,60}$' then raise exception 'Unknown document'; end if;
  if coalesce(btrim(p_title),'') = '' then raise exception 'Add a title.'; end if;
  if coalesce(p_file,'') = '' and coalesce(p_url,'') = '' then raise exception 'Upload the file or add a link.'; end if;
  if p_url is not null and p_url <> '' and p_url !~ '^https://' then raise exception 'Links must start with https://'; end if;
  if coalesce(p_file,'') <> '' and not exists (select 1 from storage.objects o where o.bucket_id = 'library' and o.name = p_file) then raise exception 'Upload the file first.'; end if;
  update public.library_docs set is_current = false where doc_key = p_key and is_current;
  insert into public.library_docs(doc_key, title, category, issuer, version_date, file_path, source_url, notes, checked_at, checked_by)
  values (p_key, left(btrim(p_title),160), left(btrim(p_category),60), left(nullif(btrim(coalesce(p_issuer,'')),''),80), p_version,
          nullif(p_file,''), nullif(p_url,''), left(nullif(btrim(coalesce(p_notes,'')),''),600), now(), auth.uid())
  returning id into nid;
  return nid;
end $$;

-- "I checked, this is still the current version."
create or replace function public.lib_check(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bh_is_staff() then raise exception 'Not allowed'; end if;
  update public.library_docs set checked_at = now(), checked_by = auth.uid() where id = p_id and is_current;
end $$;

revoke execute on function public.news_read(text), public.lib_add(text,text,text,text,date,text,text,text), public.lib_check(bigint) from public, anon;
grant execute on function public.news_read(text), public.lib_add(text,text,text,text,date,text,text,text), public.lib_check(bigint) to authenticated;

-- Private file storage for the library (staff only).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('library', 'library', false, 52428800, array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/msword','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','image/png','image/jpeg'])
on conflict (id) do nothing;
drop policy if exists library_read on storage.objects;
create policy library_read on storage.objects for select to authenticated using (bucket_id = 'library' and public.bh_is_staff());
drop policy if exists library_write on storage.objects;
create policy library_write on storage.objects for insert to authenticated with check (bucket_id = 'library' and public.bh_is_staff());

-- One current version per document.
create unique index if not exists library_docs_one_current on public.library_docs(doc_key) where is_current;
