-- Dec 2026: Time Away and Respite requests (preview).
-- Families tell Benevolent House about trips and sleepovers, and ask approval for overnight care and respite.
-- Respite providers and other agencies sign through a private link with no account.
-- Adds new tables and functions only; changes nothing that already exists.

create table if not exists public.time_away (
  id bigint generated always as identity primary key,
  home_label text not null,
  created_by uuid default auth.uid(),
  kind text not null check (kind in ('trip','sleepover','care','emergency')),
  care_type text check (care_type in ('overnight','respite')),
  children jsonb not null default '[]',
  start_at timestamptz not null,
  end_at timestamptz not null,
  location text,
  destination text,
  region text check (region in ('texas','neighbor','other_state','outside_us')),
  dfps_needed boolean not null default false,
  dfps_approved boolean not null default false,
  provider jsonb not null default '{}',
  info_given jsonb not null default '[]',
  pay_terms text,
  notes text,
  needs_approval boolean not null default false,
  status text not null default 'pending' check (status in ('notice','pending','approved','not_approved','cancelled')),
  source text not null default 'portal' check (source in ('portal','paper','phone')),
  phone_approved_by text,
  phone_approved_at timestamptz,
  submitted_name text,
  office jsonb not null default '{}',
  decided_by uuid,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at)
);
create index if not exists time_away_home on public.time_away(home_label);
create index if not exists time_away_start on public.time_away(start_at);

create table if not exists public.time_away_signers (
  id bigint generated always as identity primary key,
  request_id bigint not null references public.time_away(id) on delete cascade,
  role text not null check (role in ('provider','agency')),
  name text,
  token uuid not null default gen_random_uuid() unique,
  signed_name text,
  signed_at timestamptz,
  signed_how text check (signed_how in ('link','paper')),
  created_at timestamptz not null default now()
);

alter table public.time_away enable row level security;
alter table public.time_away_signers enable row level security;

-- The signed-in caregiver's home, taken from the staff-approved list (not from what they typed).
create or replace function public.my_home() returns text language sql stable security definer set search_path = public as $$
  select home_label from public.approved_people
  where lower(email) = lower(coalesce(auth.email(),'')) and active and home_label is not null limit 1 $$;

create or replace function public.ta_staff() returns boolean language sql stable security definer set search_path = public as $$
  select public.has_perm('manage_families') or public.has_perm('view_training') $$;

drop policy if exists time_away_read on public.time_away;
create policy time_away_read on public.time_away for select
  using (home_label = public.my_home() or public.ta_staff());
drop policy if exists time_away_signers_read on public.time_away_signers;
create policy time_away_signers_read on public.time_away_signers for select
  using (exists (select 1 from public.time_away t where t.id = request_id and (t.home_label = public.my_home() or public.ta_staff())));
-- Signed-in people can read (rows limited by the policies above). No insert, update or delete: every change goes through the functions below.
grant select on public.time_away, public.time_away_signers to authenticated;
revoke all on public.time_away, public.time_away_signers from anon;

-- Shared: build a row from the request JSON.
create or replace function public.ta_row(p jsonb, p_home text, p_source text) returns bigint
language plpgsql security definer set search_path = public as $$
declare k text := p->>'kind'; ct text := nullif(p->>'care_type',''); need boolean; st text; nid bigint; prov jsonb := coalesce(p->'provider','{}');
begin
  if k not in ('trip','sleepover','care','emergency') then raise exception 'Unknown request type'; end if;
  if k in ('care','emergency') and ct not in ('overnight','respite') then raise exception 'Choose overnight care or respite'; end if;
  if k in ('trip','sleepover') then ct := null; end if;
  need := k in ('care','emergency');
  st := case when need then 'pending' else 'notice' end;
  insert into public.time_away(home_label, kind, care_type, children, start_at, end_at, location, destination, region, dfps_needed, dfps_approved,
     provider, info_given, pay_terms, notes, needs_approval, status, source, phone_approved_by, phone_approved_at, submitted_name)
  values (p_home, k, ct, coalesce(p->'children','[]'), (p->>'start_at')::timestamptz, (p->>'end_at')::timestamptz,
     left(p->>'location',300), left(p->>'destination',300), nullif(p->>'region',''), coalesce((p->>'dfps_needed')::boolean,false), coalesce((p->>'dfps_approved')::boolean,false),
     prov, coalesce(p->'info_given','[]'), left(p->>'pay_terms',1000), left(p->>'notes',2000), need, st, p_source,
     left(p->>'phone_approved_by',120), nullif(p->>'phone_approved_at','')::timestamptz, left(p->>'submitted_name',120))
  returning id into nid;
  if need then
    insert into public.time_away_signers(request_id, role, name) values (nid, 'provider', left(prov->>'names',200));
    if prov->>'type' = 'other_agency' then
      insert into public.time_away_signers(request_id, role, name) values (nid, 'agency', left(coalesce(prov->>'agency_contact', prov->>'agency_name'),200));
    end if;
  end if;
  return nid;
end $$;
revoke all on function public.ta_row(jsonb, text, text) from public, anon, authenticated;

-- Family: send a request for their own home.
create or replace function public.ta_submit(p jsonb) returns bigint language plpgsql security definer set search_path = public as $$
declare h text := public.my_home();
begin
  if h is null then raise exception 'Your account is not linked to a home yet. Please call Benevolent House at (214) 774-4871.'; end if;
  if jsonb_array_length(coalesce(p->'children','[]')) = 0 then raise exception 'Add at least one child'; end if;
  return public.ta_row(p, h, 'portal');
end $$;

-- Family: cancel their own request before it starts.
create or replace function public.ta_cancel(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  update public.time_away set status = 'cancelled', updated_at = now()
  where id = p_id and home_label = public.my_home() and status in ('notice','pending') and start_at > now();
  if not found then raise exception 'This request can no longer be cancelled here. Please call your case manager.'; end if;
end $$;

-- Signer (no account): see what they are signing.
create or replace function public.ta_sign_get(p_token uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('role', s.role, 'name', s.name, 'signed_at', s.signed_at, 'status', t.status, 'care_type', t.care_type,
    'start_at', t.start_at, 'end_at', t.end_at, 'location', t.location, 'pay_terms', t.pay_terms, 'family', t.submitted_name,
    'children', (select jsonb_agg(jsonb_build_object('name', c->>'name')) from jsonb_array_elements(t.children) c))
  from public.time_away_signers s join public.time_away t on t.id = s.request_id where s.token = p_token $$;

-- Signer (no account): sign by typing their name.
create or replace function public.ta_sign(p_token uuid, p_name text) returns void language plpgsql security definer set search_path = public as $$
begin
  if length(btrim(coalesce(p_name,''))) < 3 then raise exception 'Please type your full name'; end if;
  update public.time_away_signers s set signed_name = left(btrim(p_name),120), signed_at = now(), signed_how = 'link'
  from public.time_away t
  where s.token = p_token and t.id = s.request_id and s.signed_at is null and t.status = 'pending' and t.end_at > now();
  if not found then raise exception 'This link has already been used or is no longer open.'; end if;
end $$;
grant execute on function public.ta_sign_get(uuid) to anon, authenticated;
grant execute on function public.ta_sign(uuid, text) to anon, authenticated;

-- Staff: approve or not approve. Benevolent House approval is the agency signature.
create or replace function public.ta_decide(p_id bigint, p_approve boolean, p_note text, p_office jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare t public.time_away; unsigned int;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  select * into t from public.time_away where id = p_id for update;
  if t.id is null or t.status <> 'pending' then raise exception 'This request is not waiting for a decision.'; end if;
  select count(*) into unsigned from public.time_away_signers where request_id = p_id and signed_at is null;
  if p_approve and unsigned > 0 and t.kind <> 'emergency' then raise exception 'Every signature is needed before approval. Mark paper signatures first if they signed on paper.'; end if;
  update public.time_away set status = case when p_approve then 'approved' else 'not_approved' end, decided_by = auth.uid(), decided_at = now(),
    decision_note = nullif(btrim(coalesce(p_note,'')),''), office = coalesce(p_office,'{}'), updated_at = now() where id = p_id;
end $$;

-- Staff: record that a provider or agency signed on paper.
create or replace function public.ta_mark_signed(p_signer bigint, p_name text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  update public.time_away_signers set signed_name = left(btrim(p_name),120), signed_at = now(), signed_how = 'paper' where id = p_signer and signed_at is null;
end $$;

-- Staff: log a request that came in on paper or by phone, so nothing lives outside the portal.
create or replace function public.ta_staff_log(p jsonb, p_home text, p_source text) returns bigint language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_source not in ('paper','phone') then raise exception 'Choose paper or phone'; end if;
  return public.ta_row(p, p_home, p_source);
end $$;

-- Staff: record that the DFPS caseworker approved a trip.
create or replace function public.ta_dfps_ok(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_perm('manage_families') or p_id in (select id from public.time_away where home_label = public.my_home())) then raise exception 'Not allowed'; end if;
  update public.time_away set dfps_approved = true, updated_at = now() where id = p_id;
end $$;
