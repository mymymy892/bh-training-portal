-- Dec 17, 2026 (Ms. Orr): staff Onboarding.
-- A new hire signs every onboarding form on screen, uploads the documents the personnel record needs, and completes the
-- staff trainings, all in the portal (no zip packet, no printing). Leadership (Ms. Orr and Mr. Orr) reviews and approves
-- each item. The hire does not start work until every required item is approved.
-- Private information (Social Security number, bank account, ID copies) lives only inside the signed PDFs and uploads in
-- the private "onboarding" storage bucket, which only the hire herself and leadership can open. It is never stored in a
-- table row, so it never reaches the change log.
-- Run once in the Supabase SQL editor. Adds new tables, a private bucket and functions only.

create table if not exists public.onboarding_hires (
  email text primary key check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  full_name text not null check (length(full_name) between 2 and 120),
  title text not null check (length(title) between 2 and 120),
  start_date date,                              -- planned first day; she may not begin until onboarding is complete
  pay_rate numeric(8,2),                        -- hourly rate, e.g. 17.00
  pay_basis text not null default 'hour' check (pay_basis in ('hour','year')),
  mileage boolean not null default false,       -- mileage reimbursement
  phone_stipend numeric(8,2),                   -- monthly cell phone reimbursement
  supervisor text,
  drives_children boolean not null default true,
  status text not null default 'onboarding' check (status in ('onboarding','complete','withdrawn')),
  welcome_sent_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  completed_at timestamptz,
  completed_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.onboarding_items (
  email text not null references public.onboarding_hires(email) on delete cascade,
  item text not null check (item ~ '^[a-z0-9_]{2,40}$'),
  status text not null default 'submitted' check (status in ('submitted','approved','returned')),
  data jsonb not null default '{}'::jsonb,      -- answers that are not private (never SSN, bank or ID numbers)
  files text[] not null default '{}',           -- storage paths in the onboarding bucket
  signed_name text,
  signed_at timestamptz,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  review_note text check (review_note is null or length(review_note) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (email, item)
);

alter table public.onboarding_hires enable row level security;
alter table public.onboarding_items enable row level security;

-- New hires sign in with access 'onboarding' until leadership marks onboarding complete, so they cannot see staff-only
-- information (sent emails, family files) before their background check clears and they sign the confidentiality policy.
alter table public.approved_people drop constraint if exists approved_people_access_check;
alter table public.approved_people add constraint approved_people_access_check check (access in ('caregiver','staff','leadership','onboarding'));

-- The items a hire submits herself. Leadership steps (lead_*) are never accepted from a hire.
create or replace function public.ob_hire_items() returns text[] language sql immutable as $$
  select array['esign','offer','jobdesc','report','pp','handbook','conf','harass','drug','noncomp','bgc','dd','w4','emerg',
               'resume','education','license','sscard','driving','insurance','cpr','affidavit'] $$;

create or replace function public.ob_me() returns text language sql stable as $$ select lower(coalesce(auth.email(),'')) $$;

-- Hires: leadership sees and manages everyone; a hire sees only her own row.
drop policy if exists ob_hires_lead on public.onboarding_hires;
create policy ob_hires_lead on public.onboarding_hires for all to authenticated
  using ((select public.bh_is_lead())) with check ((select public.bh_is_lead()));
drop policy if exists ob_hires_self on public.onboarding_hires;
create policy ob_hires_self on public.onboarding_hires for select to authenticated using (email = (select public.ob_me()));

-- Items: leadership sees all; a hire sees her own and may add or change her own until it is approved.
drop policy if exists ob_items_lead on public.onboarding_items;
create policy ob_items_lead on public.onboarding_items for all to authenticated
  using ((select public.bh_is_lead())) with check ((select public.bh_is_lead()));
drop policy if exists ob_items_self_read on public.onboarding_items;
create policy ob_items_self_read on public.onboarding_items for select to authenticated using (email = (select public.ob_me()));

-- A hire submits through this function so she can never mark her own item approved.
create or replace function public.ob_submit(p_item text, p_data jsonb, p_files text[], p_signed_name text)
returns public.onboarding_items language plpgsql security definer set search_path = public as $$
declare me text := public.ob_me(); h public.onboarding_hires; r public.onboarding_items; f text;
begin
  select * into h from public.onboarding_hires where email = me;
  if h.email is null then raise exception 'No onboarding is open for this account.'; end if;
  if h.status <> 'onboarding' then raise exception 'Onboarding is already finished.'; end if;
  if not (p_item = any(public.ob_hire_items())) then raise exception 'Unknown item'; end if;
  if p_item <> 'esign' and not exists (select 1 from public.onboarding_items where email = me and item = 'esign') then
    raise exception 'Please agree to sign electronically first.'; end if;
  if p_data ?| array['ssn','account','routing','dl_number','bank_account','routing_number','dob','race','sex','hispanic','health'] then
    raise exception 'Private information is kept only in the signed PDF.'; end if;
  foreach f in array coalesce(p_files,'{}') loop
    if left(f, length(me) + 1) <> me || '/' or not exists (select 1 from storage.objects where bucket_id = 'onboarding' and name = f) then
      raise exception 'Upload the file first.'; end if;
  end loop;
  select * into r from public.onboarding_items where email = me and item = p_item;
  if r.status = 'approved' then raise exception 'This item is already approved.'; end if;
  insert into public.onboarding_items(email, item, status, data, files, signed_name, signed_at, submitted_at, reviewed_at, reviewed_by, review_note, updated_at)
  values (me, p_item, 'submitted', coalesce(p_data,'{}'::jsonb), coalesce(p_files,'{}'), nullif(trim(p_signed_name),''),
          case when nullif(trim(p_signed_name),'') is null then null else now() end, now(), null, null, null, now())
  on conflict (email, item) do update set status = 'submitted', data = excluded.data, files = excluded.files,
     signed_name = excluded.signed_name, signed_at = excluded.signed_at, submitted_at = now(),
     reviewed_at = null, reviewed_by = null, review_note = null, updated_at = now()
  returning * into r;
  return r;
end $$;
revoke execute on function public.ob_submit(text,jsonb,text[],text) from public, anon;
grant execute on function public.ob_submit(text,jsonb,text[],text) to authenticated;

-- Leadership approves or returns an item, with a note when returned.
create or replace function public.ob_review(p_email text, p_item text, p_ok boolean, p_note text)
returns public.onboarding_items language plpgsql security definer set search_path = public as $$
declare r public.onboarding_items;
begin
  if not public.bh_is_lead() then raise exception 'Only leadership can review onboarding.'; end if;
  if not p_ok and nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Say what needs to change.'; end if;
  update public.onboarding_items set status = case when p_ok then 'approved' else 'returned' end,
     reviewed_at = now(), reviewed_by = auth.uid(), review_note = nullif(trim(coalesce(p_note,'')),''), updated_at = now()
   where email = lower(p_email) and item = p_item returning * into r;
  if r.email is null then raise exception 'Item not found.'; end if;
  return r;
end $$;
revoke execute on function public.ob_review(text,text,boolean,text) from public, anon;
grant execute on function public.ob_review(text,text,boolean,text) to authenticated;

-- Private bucket: a hire can add and read files only in her own folder; leadership can read all.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('onboarding','onboarding',false,15728640,
        array['application/pdf','image/jpeg','image/png','image/heic','image/heif','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists ob_files_add on storage.objects;
create policy ob_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'onboarding' and ((storage.foldername(name))[1] = (select public.ob_me())
              and exists (select 1 from public.onboarding_hires h where h.email = (select public.ob_me()) and h.status = 'onboarding')));
drop policy if exists ob_files_lead_add on storage.objects;
create policy ob_files_lead_add on storage.objects for insert to authenticated
  with check (bucket_id = 'onboarding' and (select public.bh_is_lead()));
-- "_docs/" holds what every new hire reads (employee handbook, policy manual); anyone with an open onboarding may read it.
drop policy if exists ob_files_read on storage.objects;
create policy ob_files_read on storage.objects for select to authenticated
  using (bucket_id = 'onboarding' and ((storage.foldername(name))[1] = (select public.ob_me()) or (select public.bh_is_lead())
         or ((storage.foldername(name))[1] = '_docs' and exists (select 1 from public.onboarding_hires h where h.email = (select public.ob_me()) and h.status <> 'withdrawn'))));

-- Leadership records its own steps for a hire (background check, Concentra drug screen and TB test, I-9 Section 2).
-- p_done false keeps the step open (for example, background check requested but not yet cleared).
create or replace function public.ob_lead_record(p_email text, p_item text, p_data jsonb, p_files text[], p_done boolean default true)
returns public.onboarding_items language plpgsql security definer set search_path = public as $$
declare r public.onboarding_items; st text := case when p_done then 'approved' else 'submitted' end;
begin
  if not public.bh_is_lead() then raise exception 'Only leadership can record this.'; end if;
  -- leadership steps, or a hire's upload that leadership files for her (for example an affidavit notarized at the office)
  if p_item !~ '^lead_[a-z0-9_]{2,34}$' and not (p_item = any(public.ob_hire_items())) then raise exception 'Unknown item'; end if;
  insert into public.onboarding_items(email, item, status, data, files, submitted_at, reviewed_at, reviewed_by, updated_at)
  values (lower(p_email), p_item, st, coalesce(p_data,'{}'::jsonb), coalesce(p_files,'{}'), now(), now(), auth.uid(), now())
  on conflict (email, item) do update set status = st, data = excluded.data, files = excluded.files,
     reviewed_at = now(), reviewed_by = auth.uid(), review_note = null, updated_at = now()
  returning * into r;
  return r;
end $$;
revoke execute on function public.ob_lead_record(text,text,jsonb,text[],boolean) from public, anon;
grant execute on function public.ob_lead_record(text,text,jsonb,text[],boolean) to authenticated;

-- Leadership marks onboarding complete only when every required item is approved, and her portal access becomes staff.
create or replace function public.ob_complete(p_email text, p_done boolean)
returns public.onboarding_hires language plpgsql security definer set search_path = public as $$
declare h public.onboarding_hires; missing text;
begin
  if not public.bh_is_lead() then raise exception 'Only leadership can finish onboarding.'; end if;
  select * into h from public.onboarding_hires where email = lower(p_email);
  if h.email is null then raise exception 'New hire not found.'; end if;
  if p_done then
    select string_agg(k, ', ') into missing
      from unnest(public.ob_hire_items() || array['lead_bgc','lead_drug','lead_tb','lead_i9']) k
     where not (h.drives_children = false and k in ('license','driving','insurance'))
       and not exists (select 1 from public.onboarding_items i where i.email = h.email and i.item = k and i.status = 'approved');
    if missing is not null then raise exception 'Not approved yet: %', missing; end if;
  end if;
  update public.onboarding_hires set status = case when p_done then 'complete' else 'onboarding' end,
    completed_at = case when p_done then now() end, completed_by = case when p_done then auth.uid() end, updated_at = now()
   where email = h.email returning * into h;
  if p_done then update public.approved_people set access = 'staff' where email = h.email and access = 'onboarding';
  else update public.approved_people set access = 'onboarding' where email = h.email and access = 'staff' and coalesce(array_length(permissions,1),0) = 0; end if;
  return h;
end $$;
revoke execute on function public.ob_complete(text,boolean) from public, anon;
grant execute on function public.ob_complete(text,boolean) to authenticated;

drop trigger if exists zz_audit on public.onboarding_hires;
create trigger zz_audit after insert or update or delete on public.onboarding_hires for each row execute function public.audit_row();
drop trigger if exists zz_audit on public.onboarding_items;
create trigger zz_audit after insert or update or delete on public.onboarding_items for each row execute function public.audit_row();

select 'onboarding-v1 ok' as result;
