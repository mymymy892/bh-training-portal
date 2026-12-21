-- Dec 21, 2026 (Ms. Orr): a staff-only "No new placements" marker for a home.
-- Kept in its own table (not on approved_people) so a family login can never read it. The home's status does not change.
-- Staff who manage families can see it. Only leadership can turn it on or off. Nothing is erased: turning it off keeps the entry as history.
create table if not exists public.placement_holds (
  id bigint generated always as identity primary key,
  home_label text not null,
  reason text not null check (length(btrim(reason)) between 3 and 1000),
  since date not null,
  created_by uuid default auth.uid(),
  created_name text,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_name text,
  ended_note text check (length(ended_note) <= 1000)
);
create unique index if not exists placement_holds_one_open on public.placement_holds (home_label) where ended_at is null;
alter table public.placement_holds enable row level security;
revoke all on public.placement_holds from anon, authenticated;
grant select on public.placement_holds to authenticated;
grant all on public.placement_holds to service_role;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'placement_holds' and policyname = 'placement_holds_read') then
    create policy placement_holds_read on public.placement_holds for select to authenticated using ((select public.ap_staff()));
  end if;
end $$;
create or replace trigger zz_audit after insert or update or delete on public.placement_holds for each row execute function public.audit_row();

create or replace function public.hold_set(p_home text, p_reason text, p_since date) returns bigint language plpgsql security definer set search_path = public as $$
declare nid bigint; t date := (now() at time zone 'America/Chicago')::date; w text;
begin
  if not coalesce(public.bh_is_lead(), false) then raise exception 'Only Ms. Orr or Mr. Orr can change this.'; end if;
  if length(btrim(coalesce(p_reason,''))) < 3 then raise exception 'Add the reason.'; end if;
  if coalesce(p_since, t) > t then raise exception 'The start date cannot be in the future.'; end if;
  if not exists (select 1 from public.approved_people where home_label = p_home and access = 'caregiver') then raise exception 'Choose a home.'; end if;
  if exists (select 1 from public.placement_holds where home_label = p_home and ended_at is null) then raise exception 'This home is already marked.'; end if;
  select full_name into w from public.profiles where id = auth.uid();
  insert into public.placement_holds(home_label, reason, since, created_name) values (p_home, btrim(p_reason), coalesce(p_since, t), coalesce(w, auth.email())) returning id into nid;
  return nid;
end $$;
create or replace function public.hold_end(p_id bigint, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare w text;
begin
  if not coalesce(public.bh_is_lead(), false) then raise exception 'Only Ms. Orr or Mr. Orr can change this.'; end if;
  select full_name into w from public.profiles where id = auth.uid();
  update public.placement_holds set ended_at = now(), ended_name = coalesce(w, auth.email()), ended_note = nullif(btrim(coalesce(p_note,'')),'') where id = p_id and ended_at is null;
  if not found then raise exception 'This marker is already off.'; end if;
end $$;
revoke execute on function public.hold_set(text,text,date), public.hold_end(bigint,text) from public, anon;
grant execute on function public.hold_set(text,text,date), public.hold_end(bigint,text) to authenticated;
notify pgrst, 'reload schema';
select 'no-placements ok' as done;
