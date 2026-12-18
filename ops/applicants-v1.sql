-- Dec 18, 2026 (Ms. Orr): Applicants, the Binti replacement.
-- Families apply inside the portal: they sign every form on screen, upload their documents and take their pre-service
-- trainings, and staff move them through seven stages: Inquiry, Application and documents, Initial walk-through,
-- Training, Home study, Final walk-through, Verified.
-- Private numbers (Social Security, driver's license, bank) live only inside the signed PDFs in the private
-- "applicants" bucket. Narrative answers (health, history) are in applicant_items.data, readable only by the family
-- itself and by staff with manage_families. applicant_items has no change-log trigger, so those answers never reach
-- the change log; applicants and applicant_stage_log do.
-- Run once in the Supabase SQL editor. Adds new tables, a private bucket and functions only.

create table if not exists public.applicants (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  email2 text check (email2 is null or (email2 = lower(email2) and email2 ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  name1 text not null check (length(name1) between 2 and 120),
  name2 text check (name2 is null or length(name2) between 2 and 120),
  home_label text not null check (length(home_label) between 2 and 120),   -- the family's home name in the portal
  phone text check (phone is null or length(phone) <= 30),
  county text check (county is null or length(county) <= 60),
  interest text check (interest is null or length(interest) <= 200),      -- foster, foster-to-adopt, adoption, kinship
  source text check (source is null or length(source) <= 120),
  kinship boolean not null default false,
  adoption_motivated boolean not null default false,
  stage text not null default 'inquiry' check (stage in ('inquiry','application','walkthrough','training','homestudy','final','verified','withdrawn','denied')),
  stage_since timestamptz not null default now(),
  last_activity timestamptz not null default now(),
  assigned_to text check (assigned_to is null or length(assigned_to) <= 120),
  notes text check (notes is null or length(notes) <= 2000),
  has_second boolean,
  welcome_sent_at timestamptz,
  stalled_alerted_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
create index if not exists applicants_email2 on public.applicants (email2);

create table if not exists public.applicant_items (
  applicant_id uuid not null references public.applicants(id) on delete cascade,
  item text not null check (item ~ '^[a-z0-9_]{2,40}$'),
  status text not null default 'submitted' check (status in ('draft','submitted','approved','returned')),
  data jsonb not null default '{}'::jsonb,
  files text[] not null default '{}',
  signers jsonb not null default '[]'::jsonb,       -- [{name, role, at}] for each person who signed
  submitted_at timestamptz not null default now(),
  submitted_by text,
  reviewed_at timestamptz,
  reviewed_by uuid,
  review_note text check (review_note is null or length(review_note) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (applicant_id, item)
);

create table if not exists public.applicant_stage_log (
  id bigint generated always as identity primary key,
  applicant_id uuid not null references public.applicants(id) on delete cascade,
  from_stage text,
  to_stage text not null,
  note text check (note is null or length(note) <= 500),
  at timestamptz not null default now(),
  by_user uuid default auth.uid()
);
create index if not exists applicant_stage_log_a on public.applicant_stage_log (applicant_id, at);

alter table public.applicants enable row level security;
alter table public.applicant_items enable row level security;
alter table public.applicant_stage_log enable row level security;

create or replace function public.ap_staff() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.bh_is_lead(), false) or coalesce(public.has_perm('manage_families'), false) $$;
revoke execute on function public.ap_staff() from public, anon;
grant execute on function public.ap_staff() to authenticated;

-- The applicant record for the signed-in family (either caregiver's email).
create or replace function public.ap_my_id() returns uuid language sql stable security definer set search_path = public as $$
  select id from public.applicants where email = lower(coalesce(auth.email(),'')) or email2 = lower(coalesce(auth.email(),'')) limit 1 $$;
revoke execute on function public.ap_my_id() from public, anon;
grant execute on function public.ap_my_id() to authenticated;

drop policy if exists ap_staff_all on public.applicants;
create policy ap_staff_all on public.applicants for all to authenticated using ((select public.ap_staff())) with check ((select public.ap_staff()));
drop policy if exists ap_self_read on public.applicants;
create policy ap_self_read on public.applicants for select to authenticated using (id = (select public.ap_my_id()));

drop policy if exists api_staff_all on public.applicant_items;
create policy api_staff_all on public.applicant_items for all to authenticated using ((select public.ap_staff())) with check ((select public.ap_staff()));
drop policy if exists api_self_read on public.applicant_items;
create policy api_self_read on public.applicant_items for select to authenticated using (applicant_id = (select public.ap_my_id()));

drop policy if exists aplog_staff on public.applicant_stage_log;
create policy aplog_staff on public.applicant_stage_log for select to authenticated using ((select public.ap_staff()));
drop policy if exists aplog_self on public.applicant_stage_log;
create policy aplog_self on public.applicant_stage_log for select to authenticated using (applicant_id = (select public.ap_my_id()));

-- Items a family submits itself. Staff steps (lead_*) are never accepted from a family.
create or replace function public.ap_family_items() returns text[] language sql immutable as $$
  select array['esign','application','bgc','hmbgc','finance','up_id','up_income','up_vehicle','up_driving','up_relationship','up_education',
               'up_physical','up_tb','up_affidavit','up_pets','up_floorplan','up_photos','up_fire','up_cpr','questionnaire','plan','references',
               'agreements','dd'] $$;
create or replace function public.ap_final_items() returns text[] language sql immutable as $$ select array['agreements','dd'] $$;
create or replace function public.ap_stage_order(s text) returns int language sql immutable as $$
  select array_position(array['inquiry','application','walkthrough','training','homestudy','final','verified'], s) $$;

-- A family saves a draft (p_final false; nothing signed yet, staff do not review it) or submits a signed item (p_final true).
-- A draft never changes the files or signatures already on a submitted item.
create or replace function public.ap_submit(p_item text, p_data jsonb, p_files text[], p_signers jsonb, p_final boolean default true)
returns public.applicant_items language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id(); a public.applicants; r public.applicant_items; f text;
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  select * into a from public.applicants where id = me;
  if a.stage in ('verified','withdrawn','denied') then raise exception 'This application is closed. Please call Benevolent House at (214) 774-4871.'; end if;
  if not (p_item = any(public.ap_family_items())) then raise exception 'Unknown item'; end if;
  if p_final and p_item <> 'esign' and not exists (select 1 from public.applicant_items where applicant_id = me and item = 'esign' and status <> 'returned') then
    raise exception 'Please agree to sign electronically first.'; end if;
  if p_item = any(public.ap_final_items()) and public.ap_stage_order(a.stage) < public.ap_stage_order('final') then
    raise exception 'This opens at your final walk-through.'; end if;
  if exists (select 1 from jsonb_object_keys(coalesce(p_data,'{}'::jsonb)) k where k ~* '(ssn|dlnum)$' or k in ('routing','account')) then
    raise exception 'Private numbers are kept only in the signed PDF.'; end if;
  foreach f in array coalesce(p_files,'{}') loop
    if split_part(f,'/',1) <> me::text or not exists (select 1 from storage.objects where bucket_id = 'applicants' and name = f) then
      raise exception 'Upload the file first.'; end if;
  end loop;
  select * into r from public.applicant_items where applicant_id = me and item = p_item;
  if r.status = 'approved' then raise exception 'This item is already approved.'; end if;
  insert into public.applicant_items(applicant_id, item, status, data, files, signers, submitted_at, submitted_by, updated_at)
  values (me, p_item, case when p_final then 'submitted' else 'draft' end, coalesce(p_data,'{}'::jsonb), coalesce(p_files,'{}'), coalesce(p_signers,'[]'::jsonb),
          now(), lower(auth.email()), now())
  on conflict (applicant_id, item) do update set
     status = case when p_final then 'submitted' when applicant_items.status = 'returned' then 'returned' else 'draft' end,
     data = excluded.data, files = case when p_final then excluded.files else applicant_items.files end,
     signers = case when p_final then excluded.signers else applicant_items.signers end,
     submitted_at = case when p_final then now() else applicant_items.submitted_at end, submitted_by = excluded.submitted_by,
     reviewed_at = case when p_final then null else applicant_items.reviewed_at end, reviewed_by = case when p_final then null else applicant_items.reviewed_by end,
     review_note = case when p_final then null else applicant_items.review_note end, updated_at = now()
  returning * into r;
  update public.applicants set last_activity = now(), stalled_alerted_at = null, updated_at = now(),
     stage = case when stage = 'inquiry' and p_final then 'application' else stage end,
     stage_since = case when stage = 'inquiry' and p_final then now() else stage_since end
   where id = me;
  if a.stage = 'inquiry' and p_final then
    insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note) values (me, 'inquiry', 'application', 'Started the application');
  end if;
  return r;
end $$;
revoke execute on function public.ap_submit(text,jsonb,text[],jsonb,boolean) from public, anon;
grant execute on function public.ap_submit(text,jsonb,text[],jsonb,boolean) to authenticated;

-- A family says an upload does not apply (for example, no pets). Staff confirm it like any other item.
create or replace function public.ap_not_applicable(p_item text, p_note text)
returns public.applicant_items language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id(); r public.applicant_items;
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  if p_item not in ('up_pets','up_relationship','up_vehicle','up_driving','up_fire') then raise exception 'This item is needed for every family.'; end if;
  insert into public.applicant_items(applicant_id, item, status, data, submitted_at, submitted_by, updated_at)
  values (me, p_item, 'submitted', jsonb_build_object('not_applicable', true, 'note', left(coalesce(p_note,''),300)), now(), lower(auth.email()), now())
  on conflict (applicant_id, item) do update set status = 'submitted', data = excluded.data, files = '{}', submitted_at = now(),
     submitted_by = excluded.submitted_by, reviewed_at = null, reviewed_by = null, review_note = null, updated_at = now()
  returning * into r;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = me;
  return r;
end $$;
revoke execute on function public.ap_not_applicable(text,text) from public, anon;
grant execute on function public.ap_not_applicable(text,text) to authenticated;

-- Staff approve or return an item (a note is required to return it).
create or replace function public.ap_review(p_id uuid, p_item text, p_ok boolean, p_note text)
returns public.applicant_items language plpgsql security definer set search_path = public as $$
declare r public.applicant_items;
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can review applications.'; end if;
  if not p_ok and nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Say what needs to change.'; end if;
  update public.applicant_items set status = case when p_ok then 'approved' else 'returned' end, reviewed_at = now(), reviewed_by = auth.uid(),
     review_note = nullif(trim(coalesce(p_note,'')),''), updated_at = now()
   where applicant_id = p_id and item = p_item returning * into r;
  if r.applicant_id is null then raise exception 'Item not found.'; end if;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = p_id;
  return r;
end $$;
revoke execute on function public.ap_review(uuid,text,boolean,text) from public, anon;
grant execute on function public.ap_review(uuid,text,boolean,text) to authenticated;

-- Staff record their own steps (walk-throughs, background checks cleared, home study, verification).
create or replace function public.ap_lead_record(p_id uuid, p_item text, p_data jsonb, p_files text[], p_done boolean default true)
returns public.applicant_items language plpgsql security definer set search_path = public as $$
declare r public.applicant_items; st text := case when p_done then 'approved' else 'submitted' end;
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can record this.'; end if;
  if p_item !~ '^lead_[a-z0-9_]{2,34}$' and not (p_item = any(public.ap_family_items())) then raise exception 'Unknown item'; end if;
  insert into public.applicant_items(applicant_id, item, status, data, files, submitted_at, submitted_by, reviewed_at, reviewed_by, updated_at)
  values (p_id, p_item, st, coalesce(p_data,'{}'::jsonb), coalesce(p_files,'{}'), now(), lower(auth.email()), now(), auth.uid(), now())
  on conflict (applicant_id, item) do update set status = st, data = excluded.data,
     files = case when array_length(excluded.files,1) > 0 then excluded.files else applicant_items.files end,
     reviewed_at = now(), reviewed_by = auth.uid(), review_note = null, updated_at = now()
  returning * into r;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = p_id;
  return r;
end $$;
revoke execute on function public.ap_lead_record(uuid,text,jsonb,text[],boolean) from public, anon;
grant execute on function public.ap_lead_record(uuid,text,jsonb,text[],boolean) to authenticated;

-- Staff move a family to another stage. Withdrawn and denied need a reason; verified makes the home Active.
create or replace function public.ap_set_stage(p_id uuid, p_stage text, p_note text)
returns public.applicants language plpgsql security definer set search_path = public as $$
declare a public.applicants; old text; nm text := nullif(trim(coalesce(p_note,'')),'');
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can change a stage.'; end if;
  if p_stage not in ('inquiry','application','walkthrough','training','homestudy','final','verified','withdrawn','denied') then raise exception 'Unknown stage'; end if;
  if p_stage in ('withdrawn','denied') and (nm is null or length(nm) < 4) then raise exception 'Give the reason.'; end if;
  select * into a from public.applicants where id = p_id;
  if a.id is null then raise exception 'Applicant not found.'; end if;
  old := a.stage;
  if old = p_stage then return a; end if;
  update public.applicants set stage = p_stage, stage_since = now(), last_activity = now(), stalled_alerted_at = null, updated_at = now()
   where id = p_id returning * into a;
  insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note) values (p_id, old, p_stage, nm);
  -- keep the home's standing in step (the change log and standing history record it)
  if p_stage in ('withdrawn','verified') or old in ('withdrawn','verified') then
    perform set_config('bh.standing_note', coalesce(nm, case when p_stage = 'verified' then 'Verified' else 'Application reopened' end), true);
    update public.approved_people set standing = case p_stage when 'withdrawn' then 'Withdrawn' when 'verified' then 'Active' else 'Applicant' end
     where access = 'caregiver' and (email in (a.email, a.email2) or home_label = a.home_label);
  end if;
  return a;
end $$;
revoke execute on function public.ap_set_stage(uuid,text,text) from public, anon;
grant execute on function public.ap_set_stage(uuid,text,text) to authenticated;

-- Private bucket: a family adds and reads files only in its own folder (<applicant id>/...); staff read and add all.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('applicants','applicants',false,15728640, array['application/pdf','image/jpeg','image/png','image/heic','image/heif','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists ap_files_add on storage.objects;
create policy ap_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'applicants' and ((storage.foldername(name))[1] = (select public.ap_my_id())::text or (select public.ap_staff())));
drop policy if exists ap_files_read on storage.objects;
create policy ap_files_read on storage.objects for select to authenticated
  using (bucket_id = 'applicants' and ((storage.foldername(name))[1] = (select public.ap_my_id())::text or (select public.ap_staff())));
drop policy if exists ap_files_remove on storage.objects;
create policy ap_files_remove on storage.objects for delete to authenticated
  using (bucket_id = 'applicants' and (select public.ap_staff()));

drop trigger if exists zz_audit on public.applicants;
create trigger zz_audit after insert or update or delete on public.applicants for each row execute function public.audit_row();

-- The email function and the backup read these with the service role.
grant select, update on public.applicants to service_role;
grant select on public.applicant_items, public.applicant_stage_log to service_role;

select 'applicants-v1 ok' as result;

-- Scheduled Dec 18, 2026 (pg_cron job 6, "applicant stalled check", 7:20 AM Central):
-- select cron.schedule('applicant stalled check', '20 13 * * *', $$select net.http_post(url:='https://vlnkonohruekslfoazzx.supabase.co/functions/v1/apply-mail?mode=stalled', headers:='{"Content-Type":"application/json","apikey":"<publishable key>"}'::jsonb, body:='{}'::jsonb)$$);
