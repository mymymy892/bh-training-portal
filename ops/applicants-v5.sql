-- Applicant portal v5 (Dec 18, 2026)
-- 1. Home readiness checklist (family item "homecheck").
-- 2. "Need help?" requests from any family page, reference or questionnaire link, shown on the Staff Dashboard.
-- 3. Walk-through scheduling inside the portal (family and staff trade times until one is confirmed).
-- 4. Expiration dates collected at upload, carried to the home at verification, with renewal reminders.

create or replace function public.ap_family_items() returns text[] language sql immutable as $$
  select array['esign','application','bgc','hmbgc','finance','up_id','up_income','up_vehicle','up_driving','up_relationship','up_education',
               'up_physical','up_tb','up_affidavit','up_pets','up_floorplan','up_photos','up_fire','homecheck','up_cpr','questionnaire','plan','references',
               'agreements','dd'] $$;

-- adult children may also fill out their questionnaire with the family when they have no email
create or replace function public.ap_invite_together(p_id uuid, p_data jsonb) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id();
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  if pg_column_size(coalesce(p_data,'{}'::jsonb)) > 250000 then raise exception 'That is too much to save at once.'; end if;
  update public.applicant_invites set data = p_data, status = 'completed', completed_at = now(), mode = 'together'
   where id = p_id and applicant_id = me and kind in ('household','adult_child') and status not in ('completed','cancelled');
  if not found then raise exception 'That questionnaire is already complete.'; end if;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = me;
end $$;

create or replace function public.ap_invite_add(p_kind text, p_name text, p_email text, p_phone text, p_relation text, p_years text, p_related text, p_mode text default 'link')
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id(); a public.applicants; n int; nid uuid; em text := nullif(lower(trim(coalesce(p_email,''))),'');
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  select * into a from public.applicants where id = me;
  if a.stage in ('verified','withdrawn','denied') then raise exception 'This application is closed.'; end if;
  if p_kind not in ('reference','household','adult_child') then raise exception 'Unknown request'; end if;
  if coalesce(p_mode,'link') = 'together' and p_kind not in ('household','adult_child') then raise exception 'References are always sent by email.'; end if;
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

-- ---------- 2. help requests ----------
create table if not exists public.help_requests (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  email text check (email is null or length(email) <= 200),
  name text check (name is null or length(name) <= 120),
  home_label text,
  page text check (page is null or length(page) <= 300),
  message text not null check (length(message) between 3 and 3000),
  browser text check (browser is null or length(browser) <= 300),
  via text not null default 'portal' check (via in ('portal','link')),
  status text not null default 'open' check (status in ('open','answered')),
  answer text check (answer is null or length(answer) <= 3000),
  answered_at timestamptz,
  answered_by text
);
alter table public.help_requests enable row level security;
drop policy if exists help_staff on public.help_requests;
create policy help_staff on public.help_requests for all to authenticated using ((select public.ap_staff())) with check ((select public.ap_staff()));
grant select, update on public.help_requests to authenticated;
revoke all on public.help_requests from anon;
grant all on public.help_requests to service_role;

create or replace function public.help_submit(p_message text, p_page text, p_browser text, p_name text default null, p_email text default null, p_token text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare em text := lower(nullif(trim(coalesce(auth.email(), p_email, '')), '')); hl text; nm text := nullif(trim(coalesce(p_name,'')),''); v public.applicant_invites; v_via text := 'portal'; nid bigint;
begin
  if p_message is null or length(trim(p_message)) < 3 then raise exception 'Please tell us what you need help with.'; end if;
  if auth.email() is null and p_token is not null and p_token ~ '^[0-9a-f]{48}$' then
    select * into v from public.applicant_invites where token = p_token;
    if not found then raise exception 'Please call Benevolent House at (214) 774-4871.'; end if;
    em := coalesce(em, v.email); nm := coalesce(nm, v.name); v_via := 'link';
    select home_label into hl from public.applicants where id = v.applicant_id;
  elsif auth.email() is null then
    if em is null or em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please add your email so we can answer you.'; end if;
    if (select count(*) from public.help_requests where created_at > now() - interval '1 day' and help_requests.via = 'link') >= 200 then raise exception 'Please call Benevolent House at (214) 774-4871.'; end if;
    v_via := 'link';
  else
    hl := coalesce(public.my_home(), (select home_label from public.applicants where id = public.ap_my_id()));
  end if;
  if (select count(*) from public.help_requests where email = em and created_at > now() - interval '1 day') >= 10 then
    raise exception 'We have your messages. Please call Benevolent House at (214) 774-4871 for anything urgent.'; end if;
  insert into public.help_requests(email, name, home_label, page, message, browser, via)
  values (em, nm, hl, left(p_page,300), left(trim(p_message),3000), left(p_browser,300), v_via) returning id into nid;
  return nid;
end $$;
revoke execute on function public.help_submit(text,text,text,text,text,text) from public;
grant execute on function public.help_submit(text,text,text,text,text,text) to anon, authenticated;

-- ---------- 3. visit scheduling ----------
create table if not exists public.applicant_visits (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references public.applicants(id) on delete cascade,
  kind text not null check (kind in ('walk1','final')),
  status text not null default 'family' check (status in ('family','staff','confirmed','cancelled')),  -- family: waiting on staff; staff: waiting on family
  options jsonb not null default '[]',         -- the times on the table, ISO strings
  confirmed_at timestamptz,
  note text check (note is null or length(note) <= 1000),
  history jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  unique (applicant_id, kind)
);
alter table public.applicant_visits enable row level security;
drop policy if exists visits_staff on public.applicant_visits;
create policy visits_staff on public.applicant_visits for all to authenticated using ((select public.ap_staff())) with check ((select public.ap_staff()));
grant select on public.applicant_visits to authenticated;
revoke all on public.applicant_visits from anon;
grant all on public.applicant_visits to service_role;

create or replace function public.ap_my_visits() returns setof public.applicant_visits language sql stable security definer set search_path = public as $$
  select * from public.applicant_visits where applicant_id = public.ap_my_id() $$;
revoke execute on function public.ap_my_visits() from public, anon;
grant execute on function public.ap_my_visits() to authenticated;

-- one function for both sides: offer times (p_options), or pick one of the other side's times (p_pick)
create or replace function public.ap_visit(p_applicant uuid, p_kind text, p_options jsonb, p_pick text, p_note text)
returns public.applicant_visits language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id(); staff boolean := public.ap_staff(); aid uuid; v public.applicant_visits; side text; nm text := nullif(trim(coalesce(p_note,'')),'');
begin
  if staff and p_applicant is not null then aid := p_applicant; side := 'staff';
  elsif me is not null then aid := me; side := 'family';
  else raise exception 'Not allowed.'; end if;
  if p_kind not in ('walk1','final') then raise exception 'Unknown visit'; end if;
  select * into v from public.applicant_visits where applicant_id = aid and kind = p_kind;
  if p_pick is not null then
    if v.id is null or not (v.options ? p_pick) then raise exception 'Choose one of the offered times.'; end if;
    if (side = 'family' and v.status <> 'staff') or (side = 'staff' and v.status <> 'family') then raise exception 'Those times were offered by your side. Wait for a reply.'; end if;
    update public.applicant_visits set status = 'confirmed', confirmed_at = p_pick::timestamptz, note = coalesce(nm, note), updated_at = now(),
      history = history || jsonb_build_object('by', side, 'at', now(), 'confirmed', p_pick, 'note', nm) where id = v.id returning * into v;
  else
    if jsonb_typeof(p_options) <> 'array' or jsonb_array_length(p_options) not between 1 and 5 then raise exception 'Offer one to five times.'; end if;
    insert into public.applicant_visits(applicant_id, kind, status, options, note, history)
    values (aid, p_kind, side, p_options, nm, jsonb_build_array(jsonb_build_object('by', side, 'at', now(), 'offered', p_options, 'note', nm)))
    on conflict (applicant_id, kind) do update set status = side, options = p_options, confirmed_at = null, note = nm, updated_at = now(),
      history = applicant_visits.history || jsonb_build_object('by', side, 'at', now(), 'offered', p_options, 'note', nm)
    returning * into v;
  end if;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = aid;
  return v;
end $$;
revoke execute on function public.ap_visit(uuid,text,jsonb,text,text) from public, anon;
grant execute on function public.ap_visit(uuid,text,jsonb,text,text) to authenticated;

-- ---------- 4. expirations ----------
create table if not exists public.home_expirations (
  id bigint generated always as identity primary key,
  home_label text,
  applicant_id uuid references public.applicants(id) on delete set null,
  item text not null check (length(item) <= 40),            -- up_cpr, up_vehicle, up_pets, up_tb ...
  label text not null check (length(label) <= 200),         -- "CPR and First Aid: Lisa Sullivan"
  expires_on date not null,
  file_path text,
  reminded_at timestamptz,
  renewed_by bigint,                                         -- the row that replaced this one
  created_at timestamptz not null default now()
);
create index if not exists home_exp_home on public.home_expirations(home_label);
alter table public.home_expirations enable row level security;
drop policy if exists exp_read on public.home_expirations;
create policy exp_read on public.home_expirations for select to authenticated
  using ((select public.ap_staff()) or home_label = (select public.my_home()) or applicant_id = (select public.ap_my_id()));
grant select on public.home_expirations to authenticated;
revoke all on public.home_expirations from anon;
grant all on public.home_expirations to service_role;

-- applicants: each upload item with dates writes its rows (replacing earlier ones for that item)
create or replace function public.ap_set_expirations(p_item text, p_rows jsonb) returns int language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id(); r jsonb; n int := 0;
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  if p_item not in ('up_cpr','up_vehicle','up_pets','up_tb','up_id') then raise exception 'Unknown item'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 20 then raise exception 'Too many dates'; end if;
  delete from public.home_expirations where applicant_id = me and item = p_item and home_label is null;
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.home_expirations(applicant_id, item, label, expires_on) values (me, p_item, left(r->>'label',200), (r->>'expires')::date);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.ap_set_expirations(text,jsonb) from public, anon;
grant execute on function public.ap_set_expirations(text,jsonb) to authenticated;

-- verified families renew a document: the new date replaces the old row
create or replace function public.exp_renew(p_id bigint, p_expires date, p_file text) returns bigint language plpgsql security definer set search_path = public as $$
declare o public.home_expirations; nid bigint; h text := public.my_home();
begin
  select * into o from public.home_expirations where id = p_id and renewed_by is null;
  if o.id is null or (o.home_label is distinct from h and not public.ap_staff()) then raise exception 'Not found.'; end if;
  if p_expires <= (now() at time zone 'America/Chicago')::date then raise exception 'Enter the new expiration date.'; end if;
  if p_file is not null and not exists (select 1 from storage.objects where bucket_id = 'family-docs' and name = p_file and (split_part(p_file,'/',1) = public.fam_folder() or public.ap_staff())) then
    raise exception 'Upload the file first.'; end if;
  insert into public.home_expirations(home_label, applicant_id, item, label, expires_on, file_path) values (o.home_label, o.applicant_id, o.item, o.label, p_expires, p_file) returning id into nid;
  update public.home_expirations set renewed_by = nid where id = o.id;
  return nid;
end $$;
revoke execute on function public.exp_renew(bigint,date,text) from public, anon;
grant execute on function public.exp_renew(bigint,date,text) to authenticated;

-- at verification the applicant's dates move to the home
create or replace function public.ap_exp_to_home() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.stage = 'verified' and old.stage is distinct from 'verified' then
    update public.home_expirations set home_label = new.home_label where applicant_id = new.id and home_label is null;
  end if;
  return new;
end $$;
drop trigger if exists ap_exp_to_home on public.applicants;
create trigger ap_exp_to_home after update of stage on public.applicants for each row execute function public.ap_exp_to_home();

notify pgrst, 'reload schema';
