-- Dec 2026: Time Away v4. Caseworker approval rules apply to kinship caregivers the same as everyone else.
create or replace function public.ta_row(p jsonb, p_home text, p_source text) returns bigint
language plpgsql security definer set search_path = public as $$
declare k text := p->>'kind'; ct text; need boolean; st text; nid bigint; prov jsonb := coalesce(p->'provider','{}');
  sa timestamptz := (p->>'start_at')::timestamptz; ea timestamptz := (p->>'end_at')::timestamptz; rg text := nullif(p->>'region','');
  dfps boolean := false; t3c boolean;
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
    -- DFPS travel rules apply to every caregiver, kinship included (CPS Handbook 6471 and 6474).
    dfps := rg in ('outside_us','other_state') or (rg = 'texas' and ea - sa > interval '72 hours') or (rg = 'neighbor' and ea - sa >= interval '72 hours');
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
