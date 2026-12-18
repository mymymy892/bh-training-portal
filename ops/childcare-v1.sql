-- Child care (CCMS) requests from verified families (Dec 18, 2026).
-- A family sends a new day care request or a day care change, with the signed Form 1809 and proof of work hours.
-- Ms. Orr and Ms. Mashburn are emailed and see it on the Staff Dashboard; the family sees each status change.
create table if not exists public.childcare_requests (
  id bigint generated always as identity primary key,
  home_label text not null,
  kind text not null check (kind in ('new','change')),
  children jsonb not null default '[]',
  sscc text check (sscc is null or length(sscc) <= 80),
  provider jsonb not null default '{}',          -- name, address, phone, start date
  caregivers jsonb not null default '[]',        -- name, employer, hours, self-employed
  notes text check (notes is null or length(notes) <= 2000),
  files text[] not null default '{}',            -- paths in the private "family-docs" bucket
  status text not null default 'submitted' check (status in ('submitted','needs_info','sent','approved','denied','cancelled')),
  staff_note text check (staff_note is null or length(staff_note) <= 1000),
  submitted_by text,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  decided_at timestamptz,
  decided_by text
);
create index if not exists childcare_home on public.childcare_requests(home_label);
alter table public.childcare_requests enable row level security;

create or replace function public.fam_folder() returns text language sql stable security definer set search_path = public as $$
  select case when public.my_home() is null then null else md5(lower(public.my_home())) end $$;
revoke execute on function public.fam_folder() from public, anon;
grant execute on function public.fam_folder() to authenticated;

drop policy if exists cc_read on public.childcare_requests;
create policy cc_read on public.childcare_requests for select to authenticated
  using (home_label = (select public.my_home()) or (select public.ap_staff()));
grant select on public.childcare_requests to authenticated;
revoke all on public.childcare_requests from anon;
grant all on public.childcare_requests to service_role;

-- the family sends (or resends after "needs info") a request
create or replace function public.cc_submit(p jsonb, p_files text[], p_id bigint default null)
returns public.childcare_requests language plpgsql security definer set search_path = public as $$
declare h text := public.my_home(); fo text := public.fam_folder(); r public.childcare_requests; f text; k text := p->>'kind';
begin
  if h is null then raise exception 'Your account is not linked to a home yet. Please call Benevolent House at (214) 774-4871.'; end if;
  if k not in ('new','change') then raise exception 'Choose a new request or a change'; end if;
  if jsonb_typeof(p->'children') <> 'array' or jsonb_array_length(p->'children') = 0 then raise exception 'Add at least one child'; end if;
  if pg_column_size(p) > 40000 or coalesce(array_length(p_files,1),0) > 40 then raise exception 'That is too much to send at once.'; end if;
  foreach f in array coalesce(p_files,'{}') loop
    if split_part(f,'/',1) <> fo or not exists (select 1 from storage.objects where bucket_id = 'family-docs' and name = f) then raise exception 'Upload the file first.'; end if;
  end loop;
  if p_id is not null then
    update public.childcare_requests set children = p->'children', sscc = p->>'sscc', provider = coalesce(p->'provider','{}'), caregivers = coalesce(p->'caregivers','[]'),
       notes = nullif(p->>'notes',''), files = files || coalesce(p_files,'{}'), status = 'submitted', updated_at = now(), submitted_at = now(), submitted_by = lower(auth.email())
     where id = p_id and home_label = h and status in ('needs_info','submitted') returning * into r;
    if r.id is null then raise exception 'That request cannot be changed now. Please call us.'; end if;
    return r;
  end if;
  insert into public.childcare_requests(home_label, kind, children, sscc, provider, caregivers, notes, files, submitted_by)
  values (h, k, p->'children', nullif(p->>'sscc',''), coalesce(p->'provider','{}'), coalesce(p->'caregivers','[]'), nullif(p->>'notes',''), coalesce(p_files,'{}'), lower(auth.email()))
  returning * into r;
  return r;
end $$;
revoke execute on function public.cc_submit(jsonb, text[], bigint) from public, anon;
grant execute on function public.cc_submit(jsonb, text[], bigint) to authenticated;

create or replace function public.cc_cancel(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  update public.childcare_requests set status = 'cancelled', updated_at = now() where id = p_id and home_label = public.my_home() and status in ('submitted','needs_info');
  if not found then raise exception 'That request cannot be cancelled now. Please call us.'; end if;
end $$;
revoke execute on function public.cc_cancel(bigint) from public, anon;
grant execute on function public.cc_cancel(bigint) to authenticated;

-- staff move a request along: needs_info (with a note the family sees), sent (to the SSCC), approved, denied
create or replace function public.cc_set(p_id bigint, p_status text, p_note text) returns public.childcare_requests
language plpgsql security definer set search_path = public as $$
declare r public.childcare_requests; nm text := nullif(trim(coalesce(p_note,'')),'');
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  if p_status not in ('submitted','needs_info','sent','approved','denied') then raise exception 'Unknown status'; end if;
  if p_status in ('needs_info','denied') and (nm is null or length(nm) < 4) then raise exception 'Say what the family needs to know.'; end if;
  update public.childcare_requests set status = p_status, staff_note = coalesce(nm, staff_note), updated_at = now(),
     sent_at = case when p_status = 'sent' then now() else sent_at end,
     decided_at = case when p_status in ('approved','denied') then now() else decided_at end,
     decided_by = case when p_status in ('approved','denied') then lower(auth.email()) else decided_by end
   where id = p_id returning * into r;
  if r.id is null then raise exception 'Request not found.'; end if;
  return r;
end $$;
revoke execute on function public.cc_set(bigint, text, text) from public, anon;
grant execute on function public.cc_set(bigint, text, text) to authenticated;

-- private bucket: a family adds and reads files only in its own home's folder; staff read all
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('family-docs','family-docs',false,15728640, array['application/pdf','image/jpeg','image/png','image/heic','image/heif','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists fd_add on storage.objects;
create policy fd_add on storage.objects for insert to authenticated
  with check (bucket_id = 'family-docs' and (storage.foldername(name))[1] = (select public.fam_folder()));
drop policy if exists fd_read on storage.objects;
create policy fd_read on storage.objects for select to authenticated
  using (bucket_id = 'family-docs' and ((storage.foldername(name))[1] = (select public.fam_folder()) or (select public.ap_staff())));

notify pgrst, 'reload schema';
