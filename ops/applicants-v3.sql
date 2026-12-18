-- Applicant portal v3 (Dec 18, 2026)
-- 1. Caregivers can sign at different times: the first signer's copy is saved as "signing" until the other caregiver signs.
-- 2. References, household member questionnaires and adult children questionnaires go out by private link and are tracked.

-- ---------- 1. signing status ----------
alter table public.applicant_items drop constraint if exists applicant_items_status_check;
alter table public.applicant_items add constraint applicant_items_status_check check (status in ('draft','signing','submitted','approved','returned'));

-- the household questionnaires and references are tracked as invites, not as a family form
create or replace function public.ap_family_items() returns text[] language sql immutable as $$
  select array['esign','application','bgc','hmbgc','finance','up_id','up_income','up_vehicle','up_driving','up_relationship','up_education',
               'up_physical','up_tb','up_affidavit','up_pets','up_floorplan','up_photos','up_fire','up_cpr','questionnaire','plan','references',
               'agreements','dd'] $$;

drop function if exists public.ap_submit(text, jsonb, text[], jsonb, boolean);
create or replace function public.ap_submit(p_item text, p_data jsonb, p_files text[], p_signers jsonb, p_final boolean default true, p_partial boolean default false)
returns public.applicant_items language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id(); a public.applicants; r public.applicant_items; f text; st text;
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  select * into a from public.applicants where id = me;
  if a.stage in ('verified','withdrawn','denied') then raise exception 'This application is closed. Please call Benevolent House at (214) 774-4871.'; end if;
  if not (p_item = any(public.ap_family_items())) then raise exception 'Unknown item'; end if;
  if p_item = 'esign' and not p_final then raise exception 'Please sign the consent.'; end if;
  if p_partial and not p_final then raise exception 'Please sign first.'; end if;
  -- the consent counts once any caregiver has signed it; each caregiver is taken to it before their first signature
  if p_final and p_item <> 'esign' and not exists (select 1 from public.applicant_items where applicant_id = me and item = 'esign' and status in ('signing','submitted','approved')) then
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
  if not p_final and r.status in ('submitted','signing') then return r; end if;
  st := case when not p_final then 'draft' when p_partial then 'signing' else 'submitted' end;
  insert into public.applicant_items(applicant_id, item, status, data, files, signers, submitted_at, submitted_by, updated_at)
  values (me, p_item, st, coalesce(p_data,'{}'::jsonb), coalesce(p_files,'{}'), coalesce(p_signers,'[]'::jsonb), now(), lower(auth.email()), now())
  on conflict (applicant_id, item) do update set
     status = case when p_final then st when applicant_items.status = 'returned' then 'returned' else 'draft' end,
     data = excluded.data,
     -- a second signature adds to the first caregiver's signed copy
     files = case when not p_final then applicant_items.files when applicant_items.status = 'signing' then applicant_items.files || excluded.files else excluded.files end,
     signers = case when not p_final then applicant_items.signers when applicant_items.status = 'signing' then applicant_items.signers || excluded.signers else excluded.signers end,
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
revoke execute on function public.ap_submit(text, jsonb, text[], jsonb, boolean, boolean) from public, anon;
grant execute on function public.ap_submit(text, jsonb, text[], jsonb, boolean, boolean) to authenticated;

-- ---------- 2. invites ----------
create table if not exists public.applicant_invites (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references public.applicants(id) on delete cascade,
  kind text not null check (kind in ('reference','household','adult_child')),
  name text not null check (length(name) between 2 and 120),
  email text check (email is null or (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  phone text check (phone is null or length(phone) <= 30),
  relation text check (relation is null or length(relation) <= 120),
  years text check (years is null or length(years) <= 40),
  related text check (related is null or related in ('family','community')),
  mode text not null default 'link' check (mode in ('link','together')),
  token text not null unique default encode(extensions.gen_random_bytes(24),'hex'),
  status text not null default 'new' check (status in ('new','sent','opened','completed','cancelled')),
  created_at timestamptz not null default now(),
  sent_at timestamptz, opened_at timestamptz, completed_at timestamptz, reminded_at timestamptz,
  send_count int not null default 0,
  data jsonb,
  expires_at timestamptz not null default now() + interval '120 days',
  check (mode = 'together' or email is not null)
);
create index if not exists applicant_invites_app on public.applicant_invites(applicant_id);
alter table public.applicant_invites enable row level security;
drop policy if exists inv_staff_all on public.applicant_invites;
create policy inv_staff_all on public.applicant_invites for all to authenticated using ((select public.ap_staff())) with check ((select public.ap_staff()));
revoke all on public.applicant_invites from anon;
grant select, insert, update, delete on public.applicant_invites to authenticated;
grant all on public.applicant_invites to service_role;

-- what the family sees: who was asked and where it stands, never the answers
create or replace function public.ap_my_invites() returns table(id uuid, kind text, name text, email text, phone text, relation text, years text,
  related text, mode text, status text, created_at timestamptz, sent_at timestamptz, opened_at timestamptz, completed_at timestamptz, send_count int)
language sql stable security definer set search_path = public as $$
  select id, kind, name, email, phone, relation, years, related, mode, status, created_at, sent_at, opened_at, completed_at, send_count
    from public.applicant_invites where applicant_id = public.ap_my_id() and status <> 'cancelled' order by created_at $$;
revoke execute on function public.ap_my_invites() from public, anon;
grant execute on function public.ap_my_invites() to authenticated;

create or replace function public.ap_invite_add(p_kind text, p_name text, p_email text, p_phone text, p_relation text, p_years text, p_related text, p_mode text default 'link')
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id(); a public.applicants; n int; nid uuid; em text := nullif(lower(trim(coalesce(p_email,''))),'');
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  select * into a from public.applicants where id = me;
  if a.stage in ('verified','withdrawn','denied') then raise exception 'This application is closed.'; end if;
  if p_kind not in ('reference','household','adult_child') then raise exception 'Unknown request'; end if;
  if coalesce(p_mode,'link') = 'together' and p_kind <> 'household' then raise exception 'Only household questionnaires can be filled out together.'; end if;
  if coalesce(p_mode,'link') = 'link' and (em is null or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then raise exception 'Please enter a valid email address.'; end if;
  if em is not null and (em = a.email or em = a.email2) then raise exception 'Please use the other person''s own email address.'; end if;
  if p_kind = 'reference' then
    if p_related not in ('family','community') then raise exception 'Choose family or community.'; end if;
    select count(*) into n from public.applicant_invites where applicant_id = me and kind = 'reference' and related = p_related and status <> 'cancelled';
    if p_related = 'family' and n >= 2 then raise exception 'You can list up to 2 family references.'; end if;
    if p_related = 'community' and n >= 5 then raise exception 'You can list up to 5 community references.'; end if;
    if exists (select 1 from public.applicant_invites where applicant_id = me and kind = 'reference' and email = em and status <> 'cancelled') then
      raise exception 'That person is already on your list.'; end if;
  else
    select count(*) into n from public.applicant_invites where applicant_id = me and kind = p_kind and status <> 'cancelled';
    if n >= 15 then raise exception 'That list is full. Please call us.'; end if;
    if exists (select 1 from public.applicant_invites where applicant_id = me and kind = p_kind and lower(name) = lower(trim(p_name)) and status <> 'cancelled') then
      raise exception 'That person is already on your list.'; end if;
  end if;
  insert into public.applicant_invites(applicant_id, kind, name, email, phone, relation, years, related, mode)
  values (me, p_kind, trim(p_name), em, nullif(trim(coalesce(p_phone,'')),''), nullif(trim(coalesce(p_relation,'')),''), nullif(trim(coalesce(p_years,'')),''),
          case when p_kind = 'reference' then p_related end, coalesce(p_mode,'link'))
  returning id into nid;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = me;
  return nid;
end $$;
revoke execute on function public.ap_invite_add(text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.ap_invite_add(text,text,text,text,text,text,text,text) to authenticated;

create or replace function public.ap_invite_cancel(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update public.applicant_invites set status = 'cancelled'
   where id = p_id and status <> 'completed' and (applicant_id = public.ap_my_id() or public.ap_staff());
  if not found then raise exception 'That request cannot be removed.'; end if;
end $$;
revoke execute on function public.ap_invite_cancel(uuid) from public, anon;
grant execute on function public.ap_invite_cancel(uuid) to authenticated;

-- filled out together in the family's own session (household members only, such as a young child with a parent)
create or replace function public.ap_invite_together(p_id uuid, p_data jsonb) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id();
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  if pg_column_size(coalesce(p_data,'{}'::jsonb)) > 250000 then raise exception 'That is too much to save at once.'; end if;
  update public.applicant_invites set data = p_data, status = 'completed', completed_at = now(), mode = 'together'
   where id = p_id and applicant_id = me and kind = 'household' and status not in ('completed','cancelled');
  if not found then raise exception 'That questionnaire is already complete.'; end if;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = me;
end $$;
revoke execute on function public.ap_invite_together(uuid, jsonb) from public, anon;
grant execute on function public.ap_invite_together(uuid, jsonb) to authenticated;

-- the person who received the link (no sign-in): read who is asking, and send answers once
create or replace function public.ap_invite_open(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.applicant_invites; a public.applicants;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{48}$' then return null; end if;
  select * into v from public.applicant_invites where token = p_token;
  if not found or v.status = 'cancelled' or v.expires_at < now() or v.mode <> 'link' then return null; end if;
  select * into a from public.applicants where id = v.applicant_id;
  if a.stage in ('withdrawn','denied') then return null; end if;
  if v.status in ('new','sent') then update public.applicant_invites set status = 'opened', opened_at = now() where id = v.id; end if;
  return jsonb_build_object('kind', v.kind, 'name', v.name, 'relation', v.relation, 'years', v.years, 'related', v.related,
    'done', v.status = 'completed', 'name1', a.name1, 'name2', a.name2, 'interest', a.interest);
end $$;
revoke execute on function public.ap_invite_open(text) from public;
grant execute on function public.ap_invite_open(text) to anon, authenticated;

create or replace function public.ap_invite_submit(p_token text, p_data jsonb) returns boolean language plpgsql security definer set search_path = public as $$
declare v public.applicant_invites;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{48}$' then raise exception 'This link is not valid.'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 250000 then raise exception 'That is too much to save at once.'; end if;
  select * into v from public.applicant_invites where token = p_token for update;
  if not found or v.status = 'cancelled' or v.expires_at < now() or v.mode <> 'link' then raise exception 'This link is no longer active. Please call Benevolent House at (214) 774-4871.'; end if;
  if v.status = 'completed' then raise exception 'This form was already sent. Thank you!'; end if;
  update public.applicant_invites set data = p_data, status = 'completed', completed_at = now() where id = v.id;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = v.applicant_id;
  return true;
end $$;
revoke execute on function public.ap_invite_submit(text, jsonb) from public;
grant execute on function public.ap_invite_submit(text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
