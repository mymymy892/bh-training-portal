-- Dec 2026: Time Away v3. Providers get the signing link by email; staff must confirm the provider by phone before approving.
alter table public.time_away_signers add column if not exists email text;
alter table public.time_away_signers add column if not exists emailed_at timestamptz;
alter table public.time_away_signers add column if not exists email_error text;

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
    insert into public.time_away_signers(request_id, role, name, email) values (nid, 'provider', left(prov->>'names',200), nullif(lower(btrim(coalesce(prov->>'email',''))),''));
    if prov->>'type' = 'other_agency' then
      insert into public.time_away_signers(request_id, role, name, email) values (nid, 'agency', left(coalesce(nullif(prov->>'agency_contact',''), prov->>'agency_name'),200), nullif(lower(btrim(coalesce(prov->>'agency_email',''))),''));
    end if;
  end if;
  return nid;
end $$;
revoke all on function public.ta_row(jsonb, text, text) from public, anon, authenticated;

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
  if p_approve and not coalesce((p_office->>'provider_phone')::boolean,false) then raise exception 'Confirm the provider by phone, then check that box, before approving.'; end if;
  update public.time_away set status = case when p_approve then 'approved' else 'not_approved' end, decided_by = auth.uid(), decided_at = now(),
    decision_note = nullif(btrim(coalesce(p_note,'')),''), updated_at = now() where id = p_id;
  insert into public.time_away_office(request_id, office) values (p_id, coalesce(p_office,'{}'))
    on conflict (request_id) do update set office = excluded.office, updated_at = now();
end $$;


-- Family (own home) or staff: send the signing email again, optionally to a corrected address.
create or replace function public.ta_resend(p_signer bigint, p_email text) returns void language plpgsql security definer set search_path = public as $$
declare e text := nullif(lower(btrim(coalesce(p_email,''))),'');
begin
  if e is not null and e !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'Please check the email address.'; end if;
  update public.time_away_signers s set email = coalesce(e, s.email), emailed_at = null, email_error = null
  from public.time_away t
  where s.id = p_signer and t.id = s.request_id and s.signed_at is null and t.status = 'pending'
    and (public.has_perm('manage_families') or t.home_label = public.my_home());
  if not found then raise exception 'This signature is already recorded or the request is closed.'; end if;
end $$;
revoke execute on function public.ta_resend(bigint, text) from public, anon;
grant execute on function public.ta_resend(bigint, text) to authenticated;
