-- Dec 2026: CPS placement documents and health records for each child (staff only). Replaces the Medical Audit Tracker tab.
-- One row per child per record. A record has a date (received, completed or due) and/or a short text value
-- (for example "Requested" or "Not needed"), plus who entered it and when, so late entries are visible.

create table if not exists public.placement_records (
  placement_id bigint not null references public.placements(id) on delete cascade,
  rec_key text not null check (rec_key ~ '^[a-z0-9_]{2,40}$'),
  rec_date date,
  rec_text text,
  note text,
  source text not null default 'portal' check (source in ('portal','tracker')),
  entered_at timestamptz not null default now(),
  entered_by uuid default auth.uid(),
  primary key (placement_id, rec_key)
);
alter table public.placement_records enable row level security;
drop policy if exists placement_records_staff on public.placement_records;
create policy placement_records_staff on public.placement_records for select using (public.has_perm('manage_families'));
grant select on public.placement_records to authenticated;
revoke all on public.placement_records from anon;

-- History of every change, so an overwritten date is never lost.
create table if not exists public.placement_records_log (
  id bigint generated always as identity primary key,
  placement_id bigint not null,
  rec_key text not null,
  old_date date, old_text text, new_date date, new_text text, note text,
  changed_at timestamptz not null default now(),
  changed_by uuid default auth.uid()
);
alter table public.placement_records_log enable row level security;
drop policy if exists placement_records_log_staff on public.placement_records_log;
create policy placement_records_log_staff on public.placement_records_log for select using (public.has_perm('manage_families'));
grant select on public.placement_records_log to authenticated;
revoke all on public.placement_records_log from anon;

create or replace function public.pl_rec_set(p_placement bigint, p_key text, p_date date, p_text text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare old public.placement_records;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_key !~ '^[a-z0-9_]{2,40}$' then raise exception 'Unknown record'; end if;
  if not exists (select 1 from public.placements where id = p_placement) then raise exception 'Not allowed'; end if;
  if p_date is not null and (p_date < date '2000-01-01' or p_date > current_date + 800) then raise exception 'Check the date.'; end if;
  select * into old from public.placement_records where placement_id = p_placement and rec_key = p_key;
  insert into public.placement_records_log(placement_id, rec_key, old_date, old_text, new_date, new_text, note)
  values (p_placement, p_key, old.rec_date, old.rec_text, p_date, left(nullif(btrim(coalesce(p_text,'')),''),120), left(nullif(btrim(coalesce(p_note,'')),''),300));
  insert into public.placement_records(placement_id, rec_key, rec_date, rec_text, note, source, entered_at, entered_by)
  values (p_placement, p_key, p_date, left(nullif(btrim(coalesce(p_text,'')),''),120), left(nullif(btrim(coalesce(p_note,'')),''),300), 'portal', now(), auth.uid())
  on conflict (placement_id, rec_key) do update set rec_date = excluded.rec_date, rec_text = excluded.rec_text,
    note = coalesce(excluded.note, public.placement_records.note), source = 'portal', entered_at = now(), entered_by = auth.uid();
end $$;
revoke execute on function public.pl_rec_set(bigint,text,date,text,text) from public, anon;
grant execute on function public.pl_rec_set(bigint,text,date,text,text) to authenticated;
