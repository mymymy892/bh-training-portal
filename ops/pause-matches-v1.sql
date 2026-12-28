-- Dec 28, 2026 (Ms. Orr): pause placement matches for a family that is traveling, adjusting to a new placement or needs a break.
-- Uses the same table as "No new placements", so matching already skips the home. A pause can be started and ended by staff who can edit Children;
-- a "No new placements" marker set by leadership can still only be ended by leadership. Nothing is erased.
begin;
alter table public.placement_holds add column if not exists pause boolean not null default false;
alter table public.placement_holds add column if not exists check_back date;
create or replace function public.pause_start(p_home text, p_reason text, p_since date, p_back date) returns bigint language plpgsql security definer set search_path = public as $$
declare nid bigint; t date := (now() at time zone 'America/Chicago')::date; s date := coalesce(p_since, (now() at time zone 'America/Chicago')::date); w text;
begin
  if not (coalesce(public.bh_is_lead(), false) or public.rf_can('edit')) then raise exception 'Not allowed'; end if;
  if length(btrim(coalesce(p_reason,''))) < 3 then raise exception 'Choose the reason.'; end if;
  if s > t then raise exception 'The pause date cannot be in the future.'; end if;
  if p_back is not null and p_back < t then raise exception 'The check back date has already passed.'; end if;
  if not exists (select 1 from public.approved_people where home_label = p_home and access = 'caregiver') then raise exception 'Choose a home.'; end if;
  if exists (select 1 from public.placement_holds where home_label = p_home and ended_at is null) then raise exception 'This home is already paused.'; end if;
  select full_name into w from public.profiles where id = auth.uid();
  insert into public.placement_holds(home_label, reason, since, created_name, pause, check_back) values (p_home, left(btrim(p_reason),1000), s, coalesce(w, auth.email()), true, p_back) returning id into nid;
  return nid;
end $$;
create or replace function public.pause_back(p_id bigint, p_back date) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (coalesce(public.bh_is_lead(), false) or public.rf_can('edit')) then raise exception 'Not allowed'; end if;
  if p_back is null or p_back <= (now() at time zone 'America/Chicago')::date then raise exception 'Choose a date after today.'; end if;
  update public.placement_holds set check_back = p_back where id = p_id and ended_at is null and pause;
  if not found then raise exception 'This pause has already ended.'; end if;
end $$;
create or replace function public.pause_end(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare w text;
begin
  if not (coalesce(public.bh_is_lead(), false) or public.rf_can('edit')) then raise exception 'Not allowed'; end if;
  select full_name into w from public.profiles where id = auth.uid();
  update public.placement_holds set ended_at = now(), ended_name = coalesce(w, auth.email()) where id = p_id and ended_at is null and pause;
  if not found then raise exception 'This pause has already ended.'; end if;
end $$;
revoke execute on function public.pause_start(text,text,date,date), public.pause_back(bigint,date), public.pause_end(bigint) from public, anon;
grant execute on function public.pause_start(text,text,date,date), public.pause_back(bigint,date), public.pause_end(bigint) to authenticated;
commit; notify pgrst, 'reload schema';
select 'pause-matches ok' as done;
