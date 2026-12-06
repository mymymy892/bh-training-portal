-- Dec 2026: inventory v3. A family can still complete the discharge inventory for 7 days after staff record the discharge.

create or replace function public.inv_mine() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'child_name', p.child_name, 'child_dob', p.child_dob, 'placement_date', p.placement_date,
    'seven_day_at', p.seven_day_at, 'kinship_home', p.kinship_home, 'discharge_date', p.discharge_date, 'case_manager', p.case_manager,
    'admission_done', (select i.done_at from public.placement_items i where i.placement_id = p.id and i.item = 'inventory'),
    'inventories', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'period', i.period, 'items', i.items,
        'child_signed', i.child_signed, 'child_unable', i.child_unable, 'child_unable_reason', i.child_unable_reason,
        'caregiver_signed', i.caregiver_signed, 'signed_at', i.signed_at, 'first_signed_at', i.first_signed_at, 'source', i.source, 'reviewed', i.reviewed_at is not null)
        order by i.signed_at), '[]'::jsonb) from public.placement_inventories i where i.placement_id = p.id)) order by p.placement_date desc), '[]'::jsonb)
  from public.placements p
  where public.pl_is_my_home(p.home_label) and (p.discharge_date is null or p.discharge_date >= current_date - 7) $$;

create or replace function public.inv_sign(p_placement bigint, p_kind text, p_period text, p_items jsonb,
  p_child text, p_child_unable boolean, p_child_reason text, p_caregiver text) returns bigint
language plpgsql security definer set search_path = public as $$
declare staff boolean := public.has_perm('manage_families'); pl public.placements; nid bigint; per text := coalesce(p_period,''); n int;
begin
  select * into pl from public.placements where id = p_placement;
  if pl.id is null then raise exception 'Not allowed'; end if;
  if not (staff or (public.pl_is_my_home(pl.home_label) and (pl.discharge_date is null or (p_kind = 'discharge' and pl.discharge_date >= current_date - 7)))) then raise exception 'Not allowed'; end if;
  if p_kind not in ('admission','quarterly','discharge') then raise exception 'Unknown inventory'; end if;
  if p_kind = 'quarterly' then
    if pl.kinship_home then raise exception 'Quarterly inventories are not required for kinship homes.'; end if;
    if per !~ '^20[0-9]{2}-Q[1-4]$' then raise exception 'Unknown quarter'; end if;
    -- The quarter must start after the placement quarter and must already have started.
    if make_date(left(per,4)::int, (right(per,1)::int - 1) * 3 + 1, 1) <= date_trunc('quarter', pl.placement_date)::date
       or make_date(left(per,4)::int, (right(per,1)::int - 1) * 3 + 1, 1) > current_date then raise exception 'That quarter is not open for this child.'; end if;
  else per := ''; end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception 'List at least one item.'; end if;
  n := jsonb_array_length(p_items);
  if n = 0 then raise exception 'List at least one item.'; end if;
  if n > 300 or length(p_items::text) > 60000 then raise exception 'The list is too long. Please combine similar items.'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) e where jsonb_typeof(e) <> 'object' or coalesce(btrim(e->>'n'),'') = '' or length(e->>'n') > 80) then
    raise exception 'Each item needs a name.'; end if;
  if coalesce(btrim(p_caregiver),'') = '' then raise exception 'Type your full name to sign.'; end if;
  if not coalesce(p_child_unable,false) and coalesce(btrim(p_child),'') = '' then raise exception 'Have the child type their name, or check that the child is not able to sign and say why.'; end if;
  if coalesce(p_child_unable,false) and coalesce(btrim(p_child_reason),'') = '' then raise exception 'Say why the child is not able to sign.'; end if;
  if not staff and exists (select 1 from public.placement_inventories where placement_id = p_placement and kind = p_kind and period = per and reviewed_at is not null) then
    raise exception 'Your case manager already reviewed this inventory. Ask them if something needs to change.'; end if;
  insert into public.placement_inventories(placement_id, kind, period, items, child_signed, child_unable, child_unable_reason, caregiver_signed, signed_at, first_signed_at, signed_by, source)
  values (p_placement, p_kind, per, p_items, case when coalesce(p_child_unable,false) then null else left(btrim(p_child),120) end, coalesce(p_child_unable,false),
          case when coalesce(p_child_unable,false) then left(btrim(p_child_reason),300) end, left(btrim(p_caregiver),120), now(), now(), auth.uid(), 'portal')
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



