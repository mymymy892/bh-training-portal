-- Dec 2026: Placements v2. Reviewer fixes, plus a referral log so every referral (CANS, psychological, therapy, ECI and more)
-- shows when it was sent, when it was entered and by whom, and when it was completed.

-- Only a caregiver of that exact home can see or update its children (not providers or staff rows, and any of their homes).
create or replace function public.pl_is_my_home(h text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.approved_people where lower(email) = lower(coalesce(auth.email(),'')) and active and access = 'caregiver' and home_label = h) $$;
revoke execute on function public.pl_is_my_home(text) from public, anon;
grant execute on function public.pl_is_my_home(text) to authenticated;

alter table public.placements drop constraint if exists placements_cw_email_ok;
alter table public.placements add constraint placements_cw_email_ok check (cw_email is null or cw_email ~ '^[^@[:space:],;]+@[^@[:space:],;]+\.[^@[:space:],;]+$');
alter table public.placements drop constraint if exists placements_sup_email_ok;
alter table public.placements add constraint placements_sup_email_ok check (cw_sup_email is null or cw_sup_email ~ '^[^@[:space:],;]+@[^@[:space:],;]+\.[^@[:space:],;]+$');

create or replace function public.pl_save(p jsonb) returns bigint language plpgsql security definer set search_path = public as $$
declare nid bigint := nullif(p->>'id','')::bigint;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p->>'child_name'),'') = '' or coalesce(p->>'home_label','') = '' or nullif(p->>'placement_date','') is null then
    raise exception 'Add the child, the home and the placement date.'; end if;
  if coalesce((p->>'new_to_care')::boolean,false) and nullif(p->>'removal_date','') is null then raise exception 'Add the date the child came into care.'; end if;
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

create or replace function public.pl_mine() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'child_name', p.child_name, 'child_dob', p.child_dob, 'placement_date', p.placement_date,
    'new_to_care', p.new_to_care, 'removal_date', p.removal_date, 'three_day_needed', p.three_day_needed, 'sscc', p.sscc, 't3c', p.t3c,
    'cw_name', p.cw_name, 'cw_phone', p.cw_phone, 'cw_email', p.cw_email, 'case_manager', p.case_manager, 'seven_day_at', p.seven_day_at,
    'items', (select coalesce(jsonb_object_agg(i.item, jsonb_build_object('done_at', i.done_at, 'has_file', i.file_path is not null, 'note', i.note)), '{}'::jsonb)
              from public.placement_items i where i.placement_id = p.id)) order by p.placement_date desc), '[]'::jsonb)
  from public.placements p
  where public.pl_is_my_home(p.home_label) and p.discharge_date is null $$;

create or replace function public.pl_item(p_id bigint, p_item text, p_file text, p_note text, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
declare staff boolean := public.has_perm('manage_families');
begin
  if not (staff or exists (select 1 from public.placements where id = p_id and public.pl_is_my_home(home_label) and discharge_date is null)) then
    raise exception 'Not allowed'; end if;
  if p_item !~ '^[a-z0-9_]{2,40}$' then raise exception 'Unknown item'; end if;
  if not staff and p_item not in ('three_day','thsteps_medical','thsteps_dental','cans','star_call','inventory','drills','pcp','school','binder','medlog','other_docs') then
    raise exception 'Unknown item'; end if;
  if p_file is not null and not staff and not (p_file ~ ('^' || auth.uid()::text || '/[A-Za-z0-9-]+\.(pdf|jpg|jpeg|png|heic|webp)$')
     and exists (select 1 from storage.objects o where o.bucket_id = 'certificates' and o.name = p_file)) then raise exception 'Not allowed'; end if;
  insert into public.placement_items(placement_id, item, done_at, done_by, file_path, note)
  values (p_id, p_item, case when p_done then now() end, auth.uid(), p_file, left(nullif(btrim(coalesce(p_note,'')),''),500))
  on conflict (placement_id, item) do update set done_at = case when p_done then coalesce(public.placement_items.done_at, now()) else null end,
    done_by = auth.uid(), file_path = coalesce(excluded.file_path, public.placement_items.file_path), note = coalesce(excluded.note, public.placement_items.note);
end $$;

-- Referral log: staff record each referral (CANS, psychological evaluation, therapy, ECI, and others).
-- entered_at and entered_by are set by the system, so a late entry or a back-dated "sent" date is always visible.
create table if not exists public.placement_referrals (
  id bigint generated always as identity primary key,
  placement_id bigint not null references public.placements(id) on delete cascade,
  kind text not null check (kind in ('cans','psych_eval','psychiatric','therapy','eci','thsteps_medical','thsteps_dental','other')),
  other_label text,
  sent_on date not null,
  sent_to text,
  note text,
  entered_at timestamptz not null default now(),
  entered_by uuid default auth.uid(),
  completed_on date,
  completed_entered_at timestamptz,
  completed_by uuid
);
alter table public.placement_referrals enable row level security;
drop policy if exists placement_referrals_staff on public.placement_referrals;
create policy placement_referrals_staff on public.placement_referrals for select using (public.has_perm('manage_families'));
grant select on public.placement_referrals to authenticated;
revoke all on public.placement_referrals from anon;

create or replace function public.pl_ref_add(p_placement bigint, p_kind text, p_other text, p_sent date, p_to text, p_note text) returns bigint
language plpgsql security definer set search_path = public as $$
declare nid bigint;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_sent is null or p_sent > current_date then raise exception 'Add the date the referral was sent (not a future date).'; end if;
  insert into public.placement_referrals(placement_id, kind, other_label, sent_on, sent_to, note)
  values (p_placement, p_kind, left(nullif(btrim(coalesce(p_other,'')),''),80), p_sent, left(nullif(btrim(coalesce(p_to,'')),''),160), left(nullif(btrim(coalesce(p_note,'')),''),500))
  returning id into nid;
  return nid;
end $$;

create or replace function public.pl_ref_done(p_id bigint, p_done date) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_done is null or p_done > current_date then raise exception 'Add the date it was completed (not a future date).'; end if;
  update public.placement_referrals set completed_on = p_done, completed_entered_at = now(), completed_by = auth.uid() where id = p_id and completed_on is null and p_done >= sent_on;
  if not found then raise exception 'Check the date (it cannot be before the referral was sent).'; end if;
end $$;

revoke execute on function public.pl_ref_add(bigint,text,text,date,text,text), public.pl_ref_done(bigint,date) from public, anon;
grant execute on function public.pl_ref_add(bigint,text,text,date,text,text), public.pl_ref_done(bigint,date) to authenticated;
