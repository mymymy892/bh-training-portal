-- Dec 2026: Placements (preview). One staff entry per placement drives the live census, the family welcome email,
-- the family's first-30-days checklist and the caseworker records request. Adds new tables and functions only.

create table if not exists public.placements (
  id bigint generated always as identity primary key,
  home_label text not null,
  child_name text not null,
  child_dob date,
  sex text,
  dfps_id text,
  county text,
  placement_date date not null,
  new_to_care boolean not null default false,   -- first placement after coming into DFPS care
  removal_date date,
  three_day_needed boolean not null default false,
  sscc text,
  service_level text,
  t3c boolean not null default false,
  cw_name text, cw_phone text, cw_email text,
  cw_sup_name text, cw_sup_email text,
  case_manager text,
  seven_day_at timestamptz,
  discharge_date date,
  discharge_reason text,
  source text not null default 'portal' check (source in ('portal','tracker')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  welcome_sent_at timestamptz, welcome_sent_to text, welcome_error text,
  records_sent_at timestamptz, records_sent_to text, records_error text,
  check (discharge_date is null or discharge_date >= placement_date)
);
create index if not exists placements_home on public.placements(home_label);
create index if not exists placements_open on public.placements(discharge_date);

create table if not exists public.placement_items (
  placement_id bigint not null references public.placements(id) on delete cascade,
  item text not null,
  done_at timestamptz,
  done_by uuid,
  file_path text,
  note text,
  primary key (placement_id, item)
);

alter table public.placements enable row level security;
alter table public.placement_items enable row level security;

drop policy if exists placements_staff on public.placements;
create policy placements_staff on public.placements for select using (public.has_perm('manage_families'));
drop policy if exists placement_items_staff on public.placement_items;
create policy placement_items_staff on public.placement_items for select using (public.has_perm('manage_families'));
grant select on public.placements, public.placement_items to authenticated;
revoke all on public.placements, public.placement_items from anon;

-- Staff: add or update a placement.
create or replace function public.pl_save(p jsonb) returns bigint language plpgsql security definer set search_path = public as $$
declare nid bigint := nullif(p->>'id','')::bigint;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p->>'child_name'),'') = '' or coalesce(p->>'home_label','') = '' or nullif(p->>'placement_date','') is null then
    raise exception 'Add the child, the home and the placement date.'; end if;
  if nid is null then
    insert into public.placements(home_label, child_name, child_dob, sex, dfps_id, county, placement_date, new_to_care, removal_date, three_day_needed,
      sscc, service_level, t3c, cw_name, cw_phone, cw_email, cw_sup_name, cw_sup_email, case_manager, seven_day_at)
    values (p->>'home_label', btrim(p->>'child_name'), nullif(p->>'child_dob','')::date, nullif(p->>'sex',''), nullif(p->>'dfps_id',''), nullif(p->>'county',''),
      (p->>'placement_date')::date, coalesce((p->>'new_to_care')::boolean,false), nullif(p->>'removal_date','')::date, coalesce((p->>'three_day_needed')::boolean,false),
      nullif(p->>'sscc',''), nullif(p->>'service_level',''), coalesce((p->>'t3c')::boolean,false),
      nullif(p->>'cw_name',''), nullif(p->>'cw_phone',''), nullif(lower(btrim(p->>'cw_email')),''), nullif(p->>'cw_sup_name',''), nullif(lower(btrim(p->>'cw_sup_email')),''),
      nullif(p->>'case_manager',''), nullif(p->>'seven_day_at','')::timestamptz)
    returning id into nid;
  else
    update public.placements set home_label = p->>'home_label', child_name = btrim(p->>'child_name'), child_dob = nullif(p->>'child_dob','')::date, sex = nullif(p->>'sex',''),
      dfps_id = nullif(p->>'dfps_id',''), county = nullif(p->>'county',''), placement_date = (p->>'placement_date')::date,
      new_to_care = coalesce((p->>'new_to_care')::boolean,false), removal_date = nullif(p->>'removal_date','')::date, three_day_needed = coalesce((p->>'three_day_needed')::boolean,false),
      sscc = nullif(p->>'sscc',''), service_level = nullif(p->>'service_level',''), t3c = coalesce((p->>'t3c')::boolean,false),
      cw_name = nullif(p->>'cw_name',''), cw_phone = nullif(p->>'cw_phone',''), cw_email = nullif(lower(btrim(p->>'cw_email')),''),
      cw_sup_name = nullif(p->>'cw_sup_name',''), cw_sup_email = nullif(lower(btrim(p->>'cw_sup_email')),''),
      case_manager = nullif(p->>'case_manager',''), seven_day_at = nullif(p->>'seven_day_at','')::timestamptz, updated_at = now()
    where id = nid;
  end if;
  return nid;
end $$;

-- Staff: record a discharge.
create or replace function public.pl_discharge(p_id bigint, p_date date, p_reason text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  update public.placements set discharge_date = p_date, discharge_reason = nullif(btrim(coalesce(p_reason,'')),''), updated_at = now()
  where id = p_id and discharge_date is null and p_date >= placement_date;
  if not found then raise exception 'Check the discharge date (it cannot be before the placement date).'; end if;
end $$;

-- Family: their own home's current placements and checklist (no staff-only fields).
create or replace function public.pl_mine() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'child_name', p.child_name, 'child_dob', p.child_dob, 'placement_date', p.placement_date,
    'new_to_care', p.new_to_care, 'removal_date', p.removal_date, 'three_day_needed', p.three_day_needed, 'sscc', p.sscc, 't3c', p.t3c,
    'cw_name', p.cw_name, 'cw_phone', p.cw_phone, 'cw_email', p.cw_email, 'case_manager', p.case_manager, 'seven_day_at', p.seven_day_at,
    'items', (select coalesce(jsonb_object_agg(i.item, jsonb_build_object('done_at', i.done_at, 'has_file', i.file_path is not null, 'note', i.note)), '{}'::jsonb)
              from public.placement_items i where i.placement_id = p.id)) order by p.placement_date desc), '[]'::jsonb)
  from public.placements p
  where p.home_label = public.my_home() and p.discharge_date is null $$;

-- Family or staff: mark a checklist item done, with an optional uploaded file and note.
create or replace function public.pl_item(p_id bigint, p_item text, p_file text, p_note text, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_perm('manage_families') or exists (select 1 from public.placements where id = p_id and home_label = public.my_home() and discharge_date is null)) then
    raise exception 'Not allowed'; end if;
  if p_item !~ '^[a-z0-9_]{2,40}$' then raise exception 'Unknown item'; end if;
  if p_file is not null and p_file !~ ('^' || auth.uid()::text || '/') and not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  insert into public.placement_items(placement_id, item, done_at, done_by, file_path, note)
  values (p_id, p_item, case when p_done then now() end, auth.uid(), p_file, left(nullif(btrim(coalesce(p_note,'')),''),500))
  on conflict (placement_id, item) do update set done_at = case when p_done then coalesce(public.placement_items.done_at, now()) else null end,
    done_by = auth.uid(), file_path = coalesce(excluded.file_path, public.placement_items.file_path), note = coalesce(excluded.note, public.placement_items.note);
end $$;

revoke execute on function public.pl_save(jsonb), public.pl_discharge(bigint,date,text), public.pl_mine(), public.pl_item(bigint,text,text,text,boolean) from public, anon;
grant execute on function public.pl_save(jsonb), public.pl_discharge(bigint,date,text), public.pl_mine(), public.pl_item(bigint,text,text,text,boolean) to authenticated;
