-- Onboarding v2: a staff permission ("onboarding") for staff who help with new hires, such as the Case Manager Supervisor.
-- They see each hire's checklist, open and approve her items, record the Benevolent House steps and print her personnel file.
-- They never see pay: not the offer letter (item, signed PDF or files) and not the pay columns of onboarding_hires.
-- Leadership (Ms. Orr and Mr. Orr) keeps full access, offer letters included. Adding a hire, changing pay,
-- the welcome email and marking onboarding complete stay with leadership.

create or replace function public.ob_staff_hidden() returns text[] language sql immutable as $$ select array['offer'] $$;

create or replace function public.ob_can_staff() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.has_perm('onboarding'), false) $$;
revoke execute on function public.ob_can_staff() from public, anon;
grant execute on function public.ob_can_staff() to authenticated;

-- Hires without pay, for leadership and onboarding staff. The view filters itself; the table stays leadership-only.
drop view if exists public.onboarding_hires_staff;
create view public.onboarding_hires_staff as
  select email, full_name, title, start_date, supervisor, drives_children, status, welcome_sent_at,
         created_at, completed_at, updated_at
    from public.onboarding_hires
   where public.bh_is_lead() or public.ob_can_staff();
revoke all on public.onboarding_hires_staff from public, anon;
grant select on public.onboarding_hires_staff to authenticated;

-- Items: onboarding staff read every item except the hidden ones.
drop policy if exists ob_items_staff_read on public.onboarding_items;
create policy ob_items_staff_read on public.onboarding_items for select to authenticated
  using ((select public.ob_can_staff()) and not (item = any(public.ob_staff_hidden())));

-- Files: onboarding staff read and add files, except offer letters (stored as <email>/offer-<time>.pdf).
drop policy if exists ob_files_staff_read on storage.objects;
create policy ob_files_staff_read on storage.objects for select to authenticated
  using (bucket_id = 'onboarding' and (select public.ob_can_staff())
         and split_part(name, '/', 2) not like 'offer-%');
drop policy if exists ob_files_staff_add on storage.objects;
create policy ob_files_staff_add on storage.objects for insert to authenticated
  with check (bucket_id = 'onboarding' and (select public.ob_can_staff())
              and split_part(name, '/', 2) not like 'offer-%');

create or replace function public.ob_review(p_email text, p_item text, p_ok boolean, p_note text)
returns public.onboarding_items language plpgsql security definer set search_path = public as $$
declare r public.onboarding_items;
begin
  if not (public.bh_is_lead() or (public.ob_can_staff() and not (p_item = any(public.ob_staff_hidden())))) then
    raise exception 'Only leadership can review this item.'; end if;
  if not p_ok and nullif(trim(coalesce(p_note,'')),'') is null then raise exception 'Say what needs to change.'; end if;
  update public.onboarding_items set status = case when p_ok then 'approved' else 'returned' end,
     reviewed_at = now(), reviewed_by = auth.uid(), review_note = nullif(trim(coalesce(p_note,'')),''), updated_at = now()
   where email = lower(p_email) and item = p_item returning * into r;
  if r.email is null then raise exception 'Item not found.'; end if;
  return r;
end $$;

create or replace function public.ob_lead_record(p_email text, p_item text, p_data jsonb, p_files text[], p_done boolean default true)
returns public.onboarding_items language plpgsql security definer set search_path = public as $$
declare r public.onboarding_items; st text := case when p_done then 'approved' else 'submitted' end;
begin
  if not (public.bh_is_lead() or (public.ob_can_staff() and not (p_item = any(public.ob_staff_hidden())))) then
    raise exception 'Only leadership can record this.'; end if;
  if p_item !~ '^lead_[a-z0-9_]{2,34}$' and not (p_item = any(public.ob_hire_items())) then raise exception 'Unknown item'; end if;
  insert into public.onboarding_items(email, item, status, data, files, submitted_at, reviewed_at, reviewed_by, updated_at)
  values (lower(p_email), p_item, st, coalesce(p_data,'{}'::jsonb), coalesce(p_files,'{}'), now(), now(), auth.uid(), now())
  on conflict (email, item) do update set status = st, data = excluded.data, files = excluded.files,
     reviewed_at = now(), reviewed_by = auth.uid(), review_note = null, updated_at = now()
  returning * into r;
  return r;
end $$;

-- Leadership-only settings for onboarding (for example Ms. Orr's cell for the welcome email). Kept out of the public code.
create table if not exists public.ob_settings (key text primary key, value text not null, updated_at timestamptz not null default now());
alter table public.ob_settings enable row level security;
drop policy if exists ob_settings_lead on public.ob_settings;
create policy ob_settings_lead on public.ob_settings for all to authenticated
  using ((select public.bh_is_lead())) with check ((select public.bh_is_lead()));
-- The value itself is entered in the dashboard SQL editor, not in this file.

-- Allow the new permission name on approved_people.
alter table public.approved_people drop constraint if exists approved_permissions_known;
alter table public.approved_people add constraint approved_permissions_known check (permissions <@ array['view_training','record_trainings','manage_families','print_records','licensing','case_records','reports','billing','discrepancies','onboarding']::text[]);
