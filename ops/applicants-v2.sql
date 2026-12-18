-- Dec 18, 2026: Applicants v2, fixes from the independent security review.
-- 1. Families never read Benevolent House's own steps (lead_* rows) or staff files; they see only each step's status.
-- 2. Families read their own record through ap_me(), which leaves out staff notes and alert columns.
-- 3. Changing a stage updates only that family's own portal accounts.
-- 4. A draft can never overwrite a sent or approved item; e-sign consent must be sent, not drafted.
-- 5. Private numbers are refused anywhere in the answers, and answer size is capped.
-- 6. No email can belong to two applications.
-- 7. The daily stalled check needs a token that only the scheduler has.

drop policy if exists api_self_read on public.applicant_items;
create policy api_self_read on public.applicant_items for select to authenticated
  using (applicant_id = (select public.ap_my_id()) and item !~ '^lead_');

create or replace function public.ap_my_lead_status() returns table(item text, status text)
language sql stable security definer set search_path = public as $$
  select item, status from public.applicant_items where applicant_id = public.ap_my_id() and item ~ '^lead_' $$;
revoke execute on function public.ap_my_lead_status() from public, anon;
grant execute on function public.ap_my_lead_status() to authenticated;

drop policy if exists ap_self_read on public.applicants;
create or replace function public.ap_me() returns table(id uuid, email text, email2 text, name1 text, name2 text, home_label text,
  phone text, county text, stage text, stage_since timestamptz)
language sql stable security definer set search_path = public as $$
  select id, email, email2, name1, name2, home_label, phone, county, stage, stage_since from public.applicants where id = public.ap_my_id() $$;
revoke execute on function public.ap_me() from public, anon;
grant execute on function public.ap_me() to authenticated;

-- files: families read and add only in their own folder; staff files live under staff/<id>/
drop policy if exists ap_files_read on storage.objects;
create policy ap_files_read on storage.objects for select to authenticated
  using (bucket_id = 'applicants' and ((storage.foldername(name))[1] = (select public.ap_my_id())::text or (select public.ap_staff())));
drop policy if exists ap_files_add on storage.objects;
create policy ap_files_add on storage.objects for insert to authenticated
  with check (bucket_id = 'applicants' and ((storage.foldername(name))[1] = (select public.ap_my_id())::text or (select public.ap_staff())));

-- one email, one application
create or replace function public.ap_unique_email() returns trigger language plpgsql set search_path = public as $$
begin
  if new.email2 = new.email then raise exception 'The two caregivers need different email addresses.'; end if;
  if exists (select 1 from public.applicants a where a.id <> new.id and (a.email in (new.email, new.email2) or a.email2 in (new.email, new.email2))) then
    raise exception 'That email already has an application.'; end if;
  return new;
end $$;
drop trigger if exists ap_unique_email on public.applicants;
create trigger ap_unique_email before insert or update of email, email2 on public.applicants for each row execute function public.ap_unique_email();

create or replace function public.ap_private_ok(p jsonb) returns boolean language sql immutable as $$
  select not (coalesce(p,'{}'::jsonb)::text ~* '"[a-z0-9_]*(ssn|dlnum)"\s*:|"(routing|account)"\s*:'
              or coalesce(p,'{}'::jsonb)::text ~ '\m\d{3}-\d{2}-\d{4}\M') $$;

create or replace function public.ap_submit(p_item text, p_data jsonb, p_files text[], p_signers jsonb, p_final boolean default true)
returns public.applicant_items language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id(); a public.applicants; r public.applicant_items; f text;
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  select * into a from public.applicants where id = me;
  if a.stage in ('verified','withdrawn','denied') then raise exception 'This application is closed. Please call Benevolent House at (214) 774-4871.'; end if;
  if not (p_item = any(public.ap_family_items())) then raise exception 'Unknown item'; end if;
  if p_item = 'esign' and not p_final then raise exception 'Please sign the consent.'; end if;
  if p_final and p_item <> 'esign' and not exists (select 1 from public.applicant_items where applicant_id = me and item = 'esign' and status in ('submitted','approved')) then
    raise exception 'Please agree to sign electronically first.'; end if;
  if p_item = any(public.ap_final_items()) and public.ap_stage_order(a.stage) < public.ap_stage_order('final') then
    raise exception 'This opens at your final walk-through.'; end if;
  if not public.ap_private_ok(p_data) then raise exception 'Private numbers are kept only in the signed PDF.'; end if;
  if pg_column_size(coalesce(p_data,'{}'::jsonb)) > 200000 or jsonb_array_length(coalesce(p_signers,'[]'::jsonb)) > 10 or coalesce(array_length(p_files,1),0) > 40 then
    raise exception 'That is too much to save at once.'; end if;
  foreach f in array coalesce(p_files,'{}') loop
    if split_part(f,'/',1) <> me::text or not exists (select 1 from storage.objects where bucket_id = 'applicants' and name = f) then
      raise exception 'Upload the file first.'; end if;
  end loop;
  select * into r from public.applicant_items where applicant_id = me and item = p_item;
  if r.status = 'approved' then raise exception 'This item is already approved.'; end if;
  if not p_final and r.status = 'submitted' then return r; end if;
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

create or replace function public.ap_not_applicable(p_item text, p_note text)
returns public.applicant_items language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id(); a public.applicants; r public.applicant_items;
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  select * into a from public.applicants where id = me;
  if a.stage in ('verified','withdrawn','denied') then raise exception 'This application is closed. Please call Benevolent House at (214) 774-4871.'; end if;
  if p_item not in ('up_pets','up_fire') then raise exception 'This item is needed for every family.'; end if;
  if not exists (select 1 from public.applicant_items where applicant_id = me and item = 'esign' and status in ('submitted','approved')) then
    raise exception 'Please agree to sign electronically first.'; end if;
  select * into r from public.applicant_items where applicant_id = me and item = p_item;
  if r.status = 'approved' then raise exception 'This item is already approved.'; end if;
  insert into public.applicant_items(applicant_id, item, status, data, submitted_at, submitted_by, updated_at)
  values (me, p_item, 'submitted', jsonb_build_object('not_applicable', true, 'note', left(coalesce(p_note,''),300)), now(), lower(auth.email()), now())
  on conflict (applicant_id, item) do update set status = 'submitted', data = excluded.data, files = '{}', submitted_at = now(),
     submitted_by = excluded.submitted_by, reviewed_at = null, reviewed_by = null, review_note = null, updated_at = now()
  returning * into r;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = me;
  return r;
end $$;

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
  if p_stage in ('withdrawn','denied','verified') or old in ('withdrawn','denied','verified') then
    perform set_config('bh.standing_note', coalesce(nm, case when p_stage = 'verified' then 'Verified' else 'Application reopened' end), true);
    update public.approved_people set standing = case p_stage when 'withdrawn' then 'Withdrawn' when 'denied' then 'Withdrawn' when 'verified' then 'Active' else 'Applicant' end
     where access = 'caregiver' and email in (a.email, coalesce(a.email2, a.email));
  end if;
  return a;
end $$;

-- the scheduler's token for the stalled check (no policies: only the service role and the database owner read it)
create table if not exists public.ap_cron (id int primary key default 1 check (id = 1), token text not null);
alter table public.ap_cron enable row level security;
insert into public.ap_cron(id, token) values (1, encode(gen_random_bytes(24), 'hex')) on conflict (id) do nothing;
grant select on public.ap_cron to service_role;

select 'applicants-v2 ok' as result;

-- Table privileges (row-level security still decides which rows each person sees).
grant select, insert, update, delete on public.applicants to authenticated;
grant select, insert, update, delete on public.applicant_items to authenticated;
grant select on public.applicant_stage_log to authenticated;
revoke all on public.ap_cron from anon, authenticated;
