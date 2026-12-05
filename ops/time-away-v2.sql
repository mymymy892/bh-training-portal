-- Dec 2026: Time Away v2, from two independent reviews.
-- Server now enforces the T3C rule, works out overnight care vs respite and caseworker approval itself,
-- keeps office checks staff-only, narrows staff reading to Manage families, and locks function access.

-- Office checks move to a staff-only table so families never see staff reasoning.
create table if not exists public.time_away_office (
  request_id bigint primary key references public.time_away(id) on delete cascade,
  office jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.time_away_office enable row level security;
drop policy if exists time_away_office_read on public.time_away_office;
create policy time_away_office_read on public.time_away_office for select using (public.has_perm('manage_families'));
grant select on public.time_away_office to authenticated;
revoke all on public.time_away_office from anon;
alter table public.time_away drop column if exists office;

alter table public.time_away add column if not exists dfps_marked_by uuid;
alter table public.time_away add column if not exists dfps_marked_at timestamptz;
alter table public.time_away add column if not exists dfps_marked_role text;

create or replace function public.my_home() returns text language sql stable security definer set search_path = public as $$
  select home_label from public.approved_people
  where lower(email) = lower(coalesce(auth.email(),'')) and active and home_label is not null order by home_label limit 1 $$;

create or replace function public.ta_staff() returns boolean language sql stable security definer set search_path = public as $$
  select public.has_perm('manage_families') $$;

create or replace function public.ta_row(p jsonb, p_home text, p_source text) returns bigint
language plpgsql security definer set search_path = public as $$
declare k text := p->>'kind'; ct text; need boolean; st text; nid bigint; prov jsonb := coalesce(p->'provider','{}');
  sa timestamptz := (p->>'start_at')::timestamptz; ea timestamptz := (p->>'end_at')::timestamptz; rg text := nullif(p->>'region','');
  kin boolean; dfps boolean := false; t3c boolean;
begin
  if length(p::text) > 20000 then raise exception 'This request is too long. Please shorten the notes.'; end if;
  if k not in ('trip','sleepover','care','emergency') then raise exception 'Unknown request type'; end if;
  if jsonb_typeof(coalesce(p->'children','[]')) <> 'array' or jsonb_array_length(coalesce(p->'children','[]')) = 0 then raise exception 'Add at least one child'; end if;
  if sa is null or ea is null or ea <= sa then raise exception 'The return must be after the start.'; end if;
  t3c := exists (select 1 from jsonb_array_elements(p->'children') c where jsonb_typeof(c) = 'object' and coalesce((c->>'t3c')::boolean,false));
  if k in ('care','emergency') then
    if (sa at time zone 'America/Chicago')::date >= (ea at time zone 'America/Chicago')::date then raise exception 'Overnight care includes at least one night. For daytime care, no request is needed.'; end if;
    ct := case when ea - sa > interval '72 hours' then 'respite' else 'overnight' end;
    if t3c and coalesce(prov->>'type','') <> 'bh' then raise exception 'A child served under T3C may stay only in a verified Benevolent House foster home.'; end if;
  end if;
  if k = 'trip' then
    if rg is null then raise exception 'Choose where the trip is.'; end if;
    kin := exists (select 1 from public.profiles pr join public.approved_people a on lower(a.email) = lower(pr.email)
                   where a.home_label = p_home and a.active and pr.caregiver_type ilike '%kinship%');
    dfps := rg = 'outside_us' or (not kin and (rg = 'other_state' or (rg = 'texas' and ea - sa > interval '72 hours') or (rg = 'neighbor' and ea - sa >= interval '72 hours')));
  end if;
  need := k in ('care','emergency');
  st := case when need then 'pending' else 'notice' end;
  insert into public.time_away(home_label, kind, care_type, children, start_at, end_at, location, destination, region, dfps_needed, dfps_approved,
     provider, info_given, pay_terms, notes, needs_approval, status, source, phone_approved_by, phone_approved_at, submitted_name)
  values (p_home, k, ct, p->'children', sa, ea, left(p->>'location',300), left(p->>'destination',300), rg, dfps, false,
     prov, coalesce(p->'info_given','[]'), left(p->>'pay_terms',1000), left(p->>'notes',2000), need, st, p_source,
     left(p->>'phone_approved_by',120), nullif(p->>'phone_approved_at','')::timestamptz, left(p->>'submitted_name',120))
  returning id into nid;
  if need then
    insert into public.time_away_signers(request_id, role, name) values (nid, 'provider', left(prov->>'names',200));
    if prov->>'type' = 'other_agency' then
      insert into public.time_away_signers(request_id, role, name) values (nid, 'agency', left(coalesce(nullif(prov->>'agency_contact',''), prov->>'agency_name'),200));
    end if;
  end if;
  return nid;
end $$;
revoke all on function public.ta_row(jsonb, text, text) from public, anon, authenticated;

create or replace function public.ta_sign_get(p_token uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select case when s.signed_at is not null then jsonb_build_object('status','signed','signed_at',s.signed_at)
    when t.status <> 'pending' or t.end_at <= now() then jsonb_build_object('status','closed')
    else jsonb_build_object('role', s.role, 'name', s.name, 'status', t.status, 'care_type', t.care_type,
    'start_at', t.start_at, 'end_at', t.end_at, 'location', t.location, 'pay_terms', t.pay_terms, 'family', t.submitted_name,
    'children', (select jsonb_agg(jsonb_build_object('name', c->>'name')) from jsonb_array_elements(t.children) c)) end
  from public.time_away_signers s join public.time_away t on t.id = s.request_id where s.token = p_token $$;

create or replace function public.ta_decide(p_id bigint, p_approve boolean, p_note text, p_office jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare t public.time_away; unsigned int;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  select * into t from public.time_away where id = p_id for update;
  if t.id is null or t.status <> 'pending' then raise exception 'This request is not waiting for a decision.'; end if;
  select count(*) into unsigned from public.time_away_signers where request_id = p_id and signed_at is null;
  if p_approve and unsigned > 0 and t.kind <> 'emergency' then raise exception 'Every signature is needed before approval. Mark paper signatures first if they signed on paper.'; end if;
  if p_approve and exists (select 1 from jsonb_array_elements(t.children) c where coalesce((c->>'t3c')::boolean,false))
     and not coalesce((p_office->>'t3c_home')::boolean,false) then raise exception 'Check the T3C home box (verified BH home, TST-FC complete) before approving.'; end if;
  update public.time_away set status = case when p_approve then 'approved' else 'not_approved' end, decided_by = auth.uid(), decided_at = now(),
    decision_note = nullif(btrim(coalesce(p_note,'')),''), updated_at = now() where id = p_id;
  insert into public.time_away_office(request_id, office) values (p_id, coalesce(p_office,'{}'))
    on conflict (request_id) do update set office = excluded.office, updated_at = now();
end $$;

create or replace function public.ta_mark_signed(p_signer bigint, p_name text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if length(btrim(coalesce(p_name,''))) < 3 then raise exception 'Type the full name of the person who signed.'; end if;
  update public.time_away_signers s set signed_name = left(btrim(p_name),120), signed_at = now(), signed_how = 'paper'
  from public.time_away t where s.id = p_signer and t.id = s.request_id and s.signed_at is null and t.status = 'pending';
  if not found then raise exception 'This signature is already recorded or the request is closed.'; end if;
end $$;

create or replace function public.ta_dfps_ok(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare staff boolean := public.has_perm('manage_families');
begin
  update public.time_away set dfps_approved = true, dfps_marked_by = auth.uid(), dfps_marked_at = now(),
    dfps_marked_role = case when staff then 'staff' else 'family' end, updated_at = now()
  where id = p_id and kind = 'trip' and dfps_needed and status not in ('cancelled','not_approved')
    and (staff or home_label = public.my_home());
  if not found then raise exception 'This trip could not be updated. Please call your case manager.'; end if;
end $$;

revoke execute on function public.ta_submit(jsonb), public.ta_cancel(bigint), public.ta_decide(bigint,boolean,text,jsonb),
  public.ta_mark_signed(bigint,text), public.ta_staff_log(jsonb,text,text), public.ta_dfps_ok(bigint), public.my_home(), public.ta_staff() from public, anon;
grant execute on function public.ta_submit(jsonb), public.ta_cancel(bigint), public.ta_decide(bigint,boolean,text,jsonb),
  public.ta_mark_signed(bigint,text), public.ta_staff_log(jsonb,text,text), public.ta_dfps_ok(bigint), public.my_home(), public.ta_staff() to authenticated;
