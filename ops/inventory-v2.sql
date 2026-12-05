-- Dec 2026: inventory v2 (reviewer fixes): check each item, only open quarters, show an admission inventory already on file,
-- keep the first signing date, staff can reopen a reviewed inventory and record when the discharge inventory went to the caseworker,
-- families can no longer check off the inventory without signing it, and new placements in kinship homes start as kinship.

alter table public.placement_inventories add column if not exists first_signed_at timestamptz;
update public.placement_inventories set first_signed_at = signed_at where first_signed_at is null;
alter table public.placement_inventories add column if not exists sent_to_cw_on date;
alter table public.placement_inventories add column if not exists sent_to_cw_by uuid;

create or replace function public.pl_kinship_default() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not new.kinship_home and exists (select 1 from public.approved_people a join public.profiles pr on lower(pr.email) = lower(a.email)
     where a.home_label = new.home_label and a.active and a.access = 'caregiver' and pr.caregiver_type ilike '%kinship%') then new.kinship_home := true; end if;
  return new;
end $$;
drop trigger if exists placements_kinship_default on public.placements;
create trigger placements_kinship_default before insert on public.placements for each row execute function public.pl_kinship_default();

create or replace function public.inv_mine() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'child_name', p.child_name, 'child_dob', p.child_dob, 'placement_date', p.placement_date,
    'seven_day_at', p.seven_day_at, 'kinship_home', p.kinship_home, 'case_manager', p.case_manager,
    'admission_done', (select i.done_at from public.placement_items i where i.placement_id = p.id and i.item = 'inventory'),
    'inventories', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'period', i.period, 'items', i.items,
        'child_signed', i.child_signed, 'child_unable', i.child_unable, 'child_unable_reason', i.child_unable_reason,
        'caregiver_signed', i.caregiver_signed, 'signed_at', i.signed_at, 'first_signed_at', i.first_signed_at, 'source', i.source, 'reviewed', i.reviewed_at is not null)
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



create or replace function public.pl_item(p_id bigint, p_item text, p_file text, p_note text, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
declare staff boolean := public.has_perm('manage_families');
begin
  if not (staff or exists (select 1 from public.placements where id = p_id and public.pl_is_my_home(home_label) and discharge_date is null)) then
    raise exception 'Not allowed'; end if;
  if p_item !~ '^[a-z0-9_]{2,40}$' then raise exception 'Unknown item'; end if;
  if not staff and p_item not in ('three_day','thsteps_medical','thsteps_dental','cans','star_call','drills','pcp','school','binder','medlog','other_docs') then
    raise exception 'Unknown item'; end if;
  if p_file is not null and not staff and not (p_file ~ ('^' || auth.uid()::text || '/[A-Za-z0-9-]+\.(pdf|jpg|jpeg|png|heic|webp)$')
     and exists (select 1 from storage.objects o where o.bucket_id = 'certificates' and o.name = p_file)) then raise exception 'Not allowed'; end if;
  insert into public.placement_items(placement_id, item, done_at, done_by, file_path, note)
  values (p_id, p_item, case when p_done then now() end, auth.uid(), p_file, left(nullif(btrim(coalesce(p_note,'')),''),500))
  on conflict (placement_id, item) do update set done_at = case when p_done then coalesce(public.placement_items.done_at, now()) else null end,
    done_by = auth.uid(), file_path = coalesce(excluded.file_path, public.placement_items.file_path), note = coalesce(excluded.note, public.placement_items.note);
end $$;

create or replace function public.inv_reopen(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  update public.placement_inventories set reviewed_at = null, reviewed_by = null, updated_at = now() where id = p_id;
end $$;

create or replace function public.inv_sent(p_id bigint, p_date date) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_date is null or p_date > current_date then raise exception 'Add the date it was given to the caseworker (not a future date).'; end if;
  update public.placement_inventories set sent_to_cw_on = p_date, sent_to_cw_by = auth.uid(), updated_at = now() where id = p_id and kind = 'discharge';
end $$;

revoke execute on function public.inv_reopen(bigint), public.inv_sent(bigint,date), public.pl_kinship_default() from public, anon;
grant execute on function public.inv_reopen(bigint), public.inv_sent(bigint,date) to authenticated;
