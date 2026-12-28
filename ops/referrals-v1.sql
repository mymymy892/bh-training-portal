-- Referrals, Openings and phone alerts (Ms. Orr, December 28, 2026). A copy of each placement email from Ms. Orr's inbox comes in through the
-- referral-mail function. It is compared with the openings staff confirmed. A person answers, and each child becomes one line on the T3C tracker.
begin;
create table if not exists public.referrals (
  id bigint generated always as identity primary key,
  message_id text unique, copy_id text unique, sending_at timestamptz, received_at timestamptz not null default now(), how text not null default 'SSCC or DFPS email',
  source text, from_name text, from_email text, subject text, body text, kind text, county text, level text,
  children jsonb not null default '[]' check (jsonb_typeof(children) = 'array'), clear boolean not null default false, package text, kinship boolean not null default false,
  status text not null default 'new' check (status in ('new','sending','maybe','declined','closed','admitted','skipped')),
  fits text[] not null default '{}', openings_used jsonb, reason text, note text, reply text, auto boolean not null default false,
  decided_at timestamptz, decided_by uuid, decided_name text, alerted_at timestamptz, alert2_at timestamptz,
  history jsonb not null default '[]', created_at timestamptz not null default now());
create index if not exists referrals_received on public.referrals (received_at desc);
create index if not exists referrals_open on public.referrals (status) where status in ('new','sending','maybe');
create table if not exists public.home_openings (
  home_label text primary key, beds int not null default 0 check (beds between 0 and 6), age_min int not null default 0 check (age_min between 0 and 17), age_max int not null default 17 check (age_max between 0 and 17),
  gender text not null default 'Any' check (gender in ('Any','Female','Male')), county text not null default '', adopt_only boolean not null default false, note text not null default '' check (length(note) <= 200),
  confirmed_at timestamptz not null default now(), confirmed_by uuid, confirmed_name text, check (age_min <= age_max));
create table if not exists public.referral_settings (id int primary key default 1 check (id = 1), auto_on boolean not null default false, trial_ends date not null default '2027-01-11', changed_at timestamptz, changed_name text);
insert into public.referral_settings(id) values (1) on conflict do nothing;
-- never readable from the browser: the intake address and the phone alert keys
create table if not exists public.referral_private (id int primary key default 1 check (id = 1), intake_code text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), vapid jsonb);
insert into public.referral_private(id) values (1) on conflict do nothing;
create table if not exists public.phone_alerts (id bigint generated always as identity primary key, user_id uuid not null, endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) < 1000), device text not null default '', added_at timestamptz not null default now(), last_ok timestamptz);

create or replace function public.rf_can(p_level text) returns boolean language sql stable security definer set search_path = public as $$ select coalesce(public.can_area(p_level, 'children'), false) $$;
create or replace function public.rf_name() returns text language sql stable security definer set search_path = public as $$ select coalesce((select nullif(btrim(full_name),'') from public.profiles where id = auth.uid()), auth.email()) $$;

alter table public.referrals enable row level security; alter table public.home_openings enable row level security; alter table public.referral_settings enable row level security;
alter table public.referral_private enable row level security; alter table public.phone_alerts enable row level security;
revoke all on public.referrals, public.home_openings, public.referral_settings, public.referral_private, public.phone_alerts from public, anon, authenticated;
drop policy if exists referrals_read on public.referrals; create policy referrals_read on public.referrals for select to authenticated using ((select public.rf_can('view')));
drop policy if exists openings_read on public.home_openings; create policy openings_read on public.home_openings for select to authenticated using ((select public.rf_can('view')));
drop policy if exists rfset_read on public.referral_settings; create policy rfset_read on public.referral_settings for select to authenticated using ((select public.rf_can('view')));
drop policy if exists alerts_own on public.phone_alerts; create policy alerts_own on public.phone_alerts for select to authenticated using (user_id = (select auth.uid()));
grant select on public.referrals, public.home_openings, public.referral_settings, public.phone_alerts to authenticated;
grant select, insert, update on public.referrals to service_role; grant select on public.home_openings, public.referral_settings to service_role;
grant select, update on public.referral_private to service_role; grant select, update, delete on public.phone_alerts to service_role;

-- what is saved about each child: name, age, gender, PID and, once placed, the home and dates
create or replace function public.rf_kids(p jsonb) returns jsonb language plpgsql immutable set search_path = public as $$
declare k jsonb; o jsonb := '[]'; a int; begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) = 0 or jsonb_array_length(p) > 10 then raise exception 'Add at least one child.'; end if;
  for k in select * from jsonb_array_elements(p) loop
    a := nullif(k->>'age','')::int; if a is null or a not between 0 and 21 then raise exception 'Choose the age.'; end if;
    if coalesce(k->>'gender','') not in ('Female','Male') then raise exception 'Choose girl or boy.'; end if;
    o := o || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('name', left(btrim(coalesce(k->>'name','')),80), 'age', a, 'gender', k->>'gender', 'pid', nullif(left(regexp_replace(coalesce(k->>'pid',''),'\D','','g'),12),''))));
  end loop; return o; end $$;

create or replace function public.openings_save(p_rows jsonb) returns int language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0; begin
  if not public.rf_can('edit') then raise exception 'Not allowed'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if not exists (select 1 from public.approved_people where home_label = r->>'home_label' and access = 'caregiver') then raise exception 'Choose a home.'; end if;
    insert into public.home_openings as h (home_label, beds, age_min, age_max, gender, county, adopt_only, note, confirmed_at, confirmed_by, confirmed_name)
      values (r->>'home_label', (r->>'beds')::int, (r->>'age_min')::int, (r->>'age_max')::int, r->>'gender', left(btrim(coalesce(r->>'county','')),40), coalesce((r->>'adopt_only')::boolean,false), left(btrim(coalesce(r->>'note','')),200), now(), auth.uid(), public.rf_name())
      on conflict (home_label) do update set beds = excluded.beds, age_min = excluded.age_min, age_max = excluded.age_max, gender = excluded.gender, county = coalesce(nullif(excluded.county,''), h.county), adopt_only = excluded.adopt_only, note = excluded.note, confirmed_at = now(), confirmed_by = excluded.confirmed_by, confirmed_name = excluded.confirmed_name;
    n := n + 1;
  end loop; return n; end $$;

-- fill in what the email left out (id given), or add a phone call or a child we asked about (no id)
create or replace function public.rf_save(p_id bigint, p_children jsonb, p jsonb) returns bigint language plpgsql security definer set search_path = public as $$
declare k jsonb := public.rf_kids(p_children); nid bigint; t timestamptz; begin
  if not public.rf_can('edit') then raise exception 'Not allowed'; end if;
  if p_id is not null then
    update public.referrals set children = k, clear = true, status = case when status = 'skipped' then 'new' else status end,
      kind = coalesce(nullif(p->>'kind',''), kind), county = coalesce(nullif(p->>'county',''), county), source = coalesce(nullif(p->>'source',''), source), package = coalesce(nullif(p->>'package',''), package), kinship = coalesce((p->>'kinship')::boolean, kinship),
      history = history || jsonb_build_array(jsonb_build_object('at', now(), 'by', public.rf_name(), 'did', 'details', 'was', children))
      where id = p_id and status in ('new','maybe','skipped','declined','closed') returning id into nid;
    if nid is null then raise exception 'This one changed. Refresh the page.'; end if; return nid;
  end if;
  t := coalesce(nullif(p->>'received_at','')::timestamptz, now()); if t > now() + interval '5 minutes' then raise exception 'The date cannot be in the future.'; end if;
  if btrim(coalesce(p->>'source','')) = '' then raise exception 'Choose who contacted us.'; end if;
  insert into public.referrals(received_at, how, source, from_name, kind, county, children, clear, package, kinship, history)
    values (t, coalesce(nullif(p->>'how',''),'SSCC or DFPS phone call'), left(p->>'source',60), left(nullif(p->>'from_name',''),100), nullif(p->>'kind',''), left(nullif(p->>'county',''),40), k, true, nullif(p->>'package',''), coalesce((p->>'kinship')::boolean,false), jsonb_build_array(jsonb_build_object('at', now(), 'by', public.rf_name(), 'did', 'added'))) returning id into nid;
  return nid; end $$;

-- record an answer that is not sent by email (a phone call, withdrawn, or already placed)
create or replace function public.rf_record(p_id bigint, p_status text, p_reason text, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.rf_can('edit') then raise exception 'Not allowed'; end if;
  if p_status not in ('maybe','declined','closed','skipped') then raise exception 'Choose an answer.'; end if;
  if p_status in ('declined','closed') and length(btrim(coalesce(p_reason,''))) < 3 then raise exception 'Choose the reason.'; end if;
  update public.referrals set status = p_status, reason = nullif(btrim(coalesce(p_reason,'')),''), note = coalesce(nullif(left(btrim(coalesce(p_note,'')),600),''), note), decided_at = now(), decided_by = auth.uid(), decided_name = public.rf_name(),
    history = history || jsonb_build_array(jsonb_build_object('at', now(), 'by', public.rf_name(), 'did', p_status, 'reason', p_reason)) where id = p_id and status in ('new','maybe','declined','closed');
  if not found then raise exception 'This one changed. Refresh the page.'; end if; end $$;

-- the child is coming to a home: the tracker shows admitted and the open bed is used
create or replace function public.rf_admit(p_id bigint, p_home text, p_on date) returns void language plpgsql security definer set search_path = public as $$
declare n int; begin
  if not public.rf_can('edit') then raise exception 'Not allowed'; end if;
  if p_on is null or p_on > current_date + 30 then raise exception 'Choose the placement date.'; end if;
  if not exists (select 1 from public.approved_people where home_label = p_home and access = 'caregiver') then raise exception 'Choose a home.'; end if;
  update public.referrals r set status = 'admitted', reason = null, decided_at = now(), decided_by = auth.uid(), decided_name = public.rf_name(),
    children = (select jsonb_agg(x || jsonb_build_object('home', p_home, 'admitted_on', p_on)) from jsonb_array_elements(r.children) x),
    history = r.history || jsonb_build_array(jsonb_build_object('at', now(), 'by', public.rf_name(), 'did', 'admitted', 'home', p_home))
    where r.id = p_id and r.status in ('new','maybe') and jsonb_array_length(r.children) > 0 returning jsonb_array_length(r.children) into n;
  if n is null then raise exception 'This one changed. Refresh the page.'; end if;
  update public.home_openings set beds = greatest(0, beds - n) where home_label = p_home; end $$;

create or replace function public.rf_auto(p_on boolean) returns void language plpgsql security definer set search_path = public as $$
begin if not coalesce(public.bh_is_lead(), false) then raise exception 'Only Ms. Orr or Mr. Orr can change this.'; end if;
  update public.referral_settings set auto_on = p_on, changed_at = now(), changed_name = public.rf_name() where id = 1; end $$;

create or replace function public.alert_on(p_endpoint text, p_device text) returns void language plpgsql security definer set search_path = public as $$
begin if not public.rf_can('view') then raise exception 'Not allowed'; end if;
  insert into public.phone_alerts(user_id, endpoint, device) values (auth.uid(), p_endpoint, left(coalesce(p_device,''),60)) on conflict (endpoint) do update set user_id = auth.uid(), device = excluded.device, added_at = now(); end $$;
create or replace function public.alert_off(p_endpoint text) returns void language sql security definer set search_path = public as $$ delete from public.phone_alerts where endpoint = p_endpoint and user_id = auth.uid() $$;

do $g$ declare f record; begin
  for f in select oid::regprocedure n, proname from pg_proc where pronamespace = 'public'::regnamespace and proname in ('rf_can','rf_name','rf_kids','openings_save','rf_save','rf_record','rf_admit','rf_auto','alert_on','alert_off') loop
    execute format('revoke execute on function %s from public, anon', f.n); execute format('grant execute on function %s to authenticated', f.n); end loop; end $g$;
-- each referral keeps its own history (who did what, when), so the email is not copied into the activity log
drop trigger if exists zz_audit on public.home_openings; create trigger zz_audit after insert or update or delete on public.home_openings for each row execute function public.audit_row('confirmed_at','confirmed_by','confirmed_name');
commit;
notify pgrst, 'reload schema';
select 'referrals ok' as done, (select count(*) from public.referrals) n;
