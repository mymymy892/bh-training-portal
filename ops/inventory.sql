-- Dec 2026: Belongings inventory in the portal.
-- Rule: DFPS 24-Hour Residential Child Care Requirements, Section 4620 Clothing and Personal Items:
--   inventory at admission, updated quarterly and at discharge, signed and dated by the Child (if able) and the provider,
--   sent with the CPS Caseworker at discharge. Verified Kinship Homes: admission and discharge only (January 2026).
-- Quarters follow the TST-FC calendar quarters (due by the last day of March, June, September and December).

alter table public.placements add column if not exists kinship_home boolean not null default false;
-- Starting point: homes where a caregiver's profile says kinship. Staff can change it on the placement.
update public.placements p set kinship_home = true
 where not p.kinship_home and exists (select 1 from public.approved_people a join public.profiles pr on lower(pr.email) = lower(a.email)
   where a.home_label = p.home_label and a.active and a.access = 'caregiver' and pr.caregiver_type ilike '%kinship%');

create table if not exists public.placement_inventories (
  id bigint generated always as identity primary key,
  placement_id bigint not null references public.placements(id) on delete cascade,
  kind text not null check (kind in ('admission','quarterly','discharge')),
  period text not null default '',          -- '2027-Q1' for quarterly, '' otherwise
  items jsonb not null default '[]'::jsonb,  -- [{name, details, qty, kind, condition, status}]
  child_signed text,
  child_unable boolean not null default false,
  child_unable_reason text,
  caregiver_signed text,
  signed_at timestamptz,
  signed_by uuid,
  source text not null default 'portal' check (source in ('portal','paper')),
  paper_file text,
  reviewed_at timestamptz,
  reviewed_by uuid,
  updated_at timestamptz not null default now(),
  unique (placement_id, kind, period)
);
alter table public.placement_inventories enable row level security;
drop policy if exists placement_inventories_staff on public.placement_inventories;
create policy placement_inventories_staff on public.placement_inventories for select using (public.has_perm('manage_families'));
grant select on public.placement_inventories to authenticated;
revoke all on public.placement_inventories from anon;

-- Family view: their open placements with every inventory on file.
create or replace function public.inv_mine() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'child_name', p.child_name, 'child_dob', p.child_dob, 'placement_date', p.placement_date,
    'seven_day_at', p.seven_day_at, 'kinship_home', p.kinship_home, 'case_manager', p.case_manager,
    'inventories', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'period', i.period, 'items', i.items,
        'child_signed', i.child_signed, 'child_unable', i.child_unable, 'child_unable_reason', i.child_unable_reason,
        'caregiver_signed', i.caregiver_signed, 'signed_at', i.signed_at, 'source', i.source, 'reviewed', i.reviewed_at is not null)
        order by i.signed_at), '[]'::jsonb) from public.placement_inventories i where i.placement_id = p.id)) order by p.placement_date desc), '[]'::jsonb)
  from public.placements p
  where public.pl_is_my_home(p.home_label) and p.discharge_date is null $$;

-- Sign and submit an inventory. Families: only their own open placements, and only until staff review it.
create or replace function public.inv_sign(p_placement bigint, p_kind text, p_period text, p_items jsonb,
  p_child text, p_child_unable boolean, p_child_reason text, p_caregiver text) returns bigint
language plpgsql security definer set search_path = public as $$
declare staff boolean := public.has_perm('manage_families'); pl public.placements; nid bigint; per text := coalesce(p_period,''); n int;
begin
  select * into pl from public.placements where id = p_placement;
  if pl.id is null then raise exception 'Not allowed'; end if;
  if not (staff or (public.pl_is_my_home(pl.home_label) and pl.discharge_date is null)) then raise exception 'Not allowed'; end if;
  if p_kind not in ('admission','quarterly','discharge') then raise exception 'Unknown inventory'; end if;
  if p_kind = 'quarterly' then
    if pl.kinship_home then raise exception 'Quarterly inventories are not required for kinship homes.'; end if;
    if per !~ '^20[0-9]{2}-Q[1-4]$' then raise exception 'Unknown quarter'; end if;
  else per := ''; end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception 'List at least one item.'; end if;
  n := jsonb_array_length(p_items);
  if n = 0 then raise exception 'List at least one item.'; end if;
  if n > 300 or length(p_items::text) > 60000 then raise exception 'The list is too long. Please combine similar items.'; end if;
  if coalesce(btrim(p_caregiver),'') = '' then raise exception 'Type your full name to sign.'; end if;
  if not coalesce(p_child_unable,false) and coalesce(btrim(p_child),'') = '' then raise exception 'Have the child type their name, or check that the child is not able to sign and say why.'; end if;
  if coalesce(p_child_unable,false) and coalesce(btrim(p_child_reason),'') = '' then raise exception 'Say why the child is not able to sign.'; end if;
  if not staff and exists (select 1 from public.placement_inventories where placement_id = p_placement and kind = p_kind and period = per and reviewed_at is not null) then
    raise exception 'Your case manager already reviewed this inventory. Ask them if something needs to change.'; end if;
  insert into public.placement_inventories(placement_id, kind, period, items, child_signed, child_unable, child_unable_reason, caregiver_signed, signed_at, signed_by, source)
  values (p_placement, p_kind, per, p_items, case when coalesce(p_child_unable,false) then null else left(btrim(p_child),120) end, coalesce(p_child_unable,false),
          case when coalesce(p_child_unable,false) then left(btrim(p_child_reason),300) end, left(btrim(p_caregiver),120), now(), auth.uid(), 'portal')
  on conflict (placement_id, kind, period) do update set items = excluded.items, child_signed = excluded.child_signed, child_unable = excluded.child_unable,
    child_unable_reason = excluded.child_unable_reason, caregiver_signed = excluded.caregiver_signed, signed_at = now(), signed_by = auth.uid(),
    source = 'portal', reviewed_at = null, reviewed_by = null, updated_at = now()
  returning id into nid;
  if p_kind = 'admission' then
    insert into public.placement_items(placement_id, item, done_at, done_by) values (p_placement, 'inventory', now(), auth.uid())
    on conflict (placement_id, item) do update set done_at = coalesce(public.placement_items.done_at, now()), done_by = auth.uid();
  end if;
  return nid;
end $$;

-- Staff: record a paper inventory (photo or scan already uploaded), or mark one reviewed.
create or replace function public.inv_paper(p_placement bigint, p_kind text, p_period text, p_file text) returns bigint
language plpgsql security definer set search_path = public as $$
declare nid bigint; per text := case when p_kind = 'quarterly' then coalesce(p_period,'') else '' end;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_kind not in ('admission','quarterly','discharge') or (p_kind = 'quarterly' and per !~ '^20[0-9]{2}-Q[1-4]$') then raise exception 'Unknown inventory'; end if;
  if coalesce(p_file,'') = '' or not exists (select 1 from storage.objects o where o.bucket_id = 'certificates' and o.name = p_file) then raise exception 'Upload the paper first.'; end if;
  insert into public.placement_inventories(placement_id, kind, period, source, paper_file, signed_at, signed_by, reviewed_at, reviewed_by)
  values (p_placement, p_kind, per, 'paper', p_file, now(), auth.uid(), now(), auth.uid())
  on conflict (placement_id, kind, period) do update set source = 'paper', paper_file = excluded.paper_file, reviewed_at = now(), reviewed_by = auth.uid(), updated_at = now()
  returning id into nid;
  if p_kind = 'admission' then
    insert into public.placement_items(placement_id, item, done_at, done_by, file_path) values (p_placement, 'inventory', now(), auth.uid(), p_file)
    on conflict (placement_id, item) do update set done_at = coalesce(public.placement_items.done_at, now()), done_by = auth.uid(), file_path = excluded.file_path;
  end if;
  return nid;
end $$;

create or replace function public.inv_review(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  update public.placement_inventories set reviewed_at = now(), reviewed_by = auth.uid() where id = p_id and reviewed_at is null;
end $$;

create or replace function public.pl_kinship(p_id bigint, p_on boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  update public.placements set kinship_home = coalesce(p_on,false), updated_at = now() where id = p_id;
end $$;

revoke execute on function public.inv_mine(), public.inv_sign(bigint,text,text,jsonb,text,boolean,text,text), public.inv_paper(bigint,text,text,text),
  public.inv_review(bigint), public.pl_kinship(bigint,boolean) from public, anon;
grant execute on function public.inv_mine(), public.inv_sign(bigint,text,text,jsonb,text,boolean,text,text), public.inv_paper(bigint,text,text,text),
  public.inv_review(bigint), public.pl_kinship(bigint,boolean) to authenticated;
