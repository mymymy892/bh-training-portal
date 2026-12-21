-- Dec 21, 2026 (Ms. Orr): every CLASS update keeps its home verification report (CLASS prints it as the "Agency Home Report").
-- Going forward only: anything recorded in the portal from this point on. Older closings and addendums still need only their CLASS date.
-- What asks for a report: a closing or transfer, an addendum that needs a CLASS update, a newly verified home, a home going on or off
-- inactive status, and a child adopted by the current caregivers (or "No CLASS update needed" with the reason).
-- Staff only. The report shows partial Social Security numbers, so no family login can read this table or open the files.
create table if not exists public.class_reports (
  id bigint generated always as identity primary key,
  home_label text not null,
  kind text not null check (kind in ('Initial','Active','Inactive','Change','Closed')),   -- the same words staff use in the Drive file name
  event_date date not null,
  why text,
  paperwork_id bigint unique references public.paperwork(id) on delete set null,          -- its CLASS date stays on the paperwork
  class_on date, class_name text, class_at timestamptz,
  path text, name text, up_name text, up_at timestamptz,
  skip_note text, skip_name text, skip_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists class_reports_event on public.class_reports (home_label, kind, event_date) where paperwork_id is null;
alter table public.class_reports enable row level security;
revoke all on public.class_reports from anon, authenticated;
grant select on public.class_reports to authenticated;
grant all on public.class_reports to service_role;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'class_reports' and policyname = 'class_reports_read') then
    create policy class_reports_read on public.class_reports for select to authenticated using ((select public.has_perm('manage_families')));
  end if;
end $$;
create or replace trigger zz_audit after insert or update or delete on public.class_reports for each row execute function public.audit_row();

create or replace function public.class_from() returns timestamptz language sql immutable as $$ select timestamptz '2026-12-21 08:30:00-06' $$;
create or replace function public.class_kind(w public.paperwork) returns text language sql stable set search_path = public as $$
  select case when w.kind in ('closing','transfer') then 'Closed' when w.data->>'reason' = 'Return to active from inactive' then 'Active' else 'Change' end $$;

-- A new, changed or adopted-in home. A problem here never blocks the change being saved.
create or replace function public.class_on_standing() returns trigger language plpgsql security definer set search_path = public as $$
declare k text; was text := case when tg_op = 'UPDATE' then coalesce(old.standing,'Active') end; now_ text := coalesce(new.standing,'Active');
begin
  begin
    if new.access is distinct from 'caregiver' or new.alias_of is not null or coalesce(new.caregiver_type,'') = 'Contracted Provider' or coalesce(new.home_label,'') = ''
       or coalesce(new.standing_since, public.pw_today()) < date '2026-12-01' then return null; end if;
    if tg_op = 'INSERT' then
      if now_ = 'Active' and not exists (select 1 from public.approved_people a where a.home_label = new.home_label and a.email <> new.email) then k := 'Initial'; end if;
    elsif was = now_ then
      -- the date was corrected: move the item that is still open
      update public.class_reports set event_date = new.standing_since where home_label = new.home_label and paperwork_id is null and path is null and skip_at is null and class_on is null
        and event_date = old.standing_since and new.standing_since is not null and kind in ('Initial','Active','Inactive')
        and not exists (select 1 from public.class_reports z where z.home_label = new.home_label and z.paperwork_id is null and z.kind = class_reports.kind and z.event_date = new.standing_since);
      return null;
    elsif now_ = 'Active' then k := case when was = 'Inactive' then 'Active' else 'Initial' end;
    elsif now_ = 'Inactive' and was = 'Active' then k := 'Inactive';
    end if;
    if k is not null then
      insert into public.class_reports(home_label, kind, event_date, why) values (new.home_label, k, coalesce(new.standing_since, public.pw_today()),
        case k when 'Initial' then 'The home was verified' when 'Active' then 'The home returned to active' else 'The home went on inactive status' end) on conflict do nothing;
    end if;
  exception when others then raise warning 'class_on_standing: %', sqlerrm;
  end;
  return null;
end $$;
create or replace trigger class_on_standing after insert or update of standing, standing_since on public.approved_people for each row execute function public.class_on_standing();
create or replace function public.class_on_adoption() returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.kind = 'discharge' and new.data->>'dest' = 'Adopted by the current caregivers' and old.data->>'dest' is distinct from new.data->>'dest' and new.event_date >= date '2026-12-01' then
      insert into public.class_reports(home_label, kind, event_date, why) values (new.home_label, 'Change', new.event_date, 'A child was adopted by this family, so the number of foster children the home can accept may be lower') on conflict do nothing;
    end if;
  exception when others then raise warning 'class_on_adoption: %', sqlerrm;
  end;
  return null;
end $$;
create or replace trigger class_on_adoption after update of data on public.paperwork for each row execute function public.class_on_adoption();

-- Everything still waiting for a CLASS date, a report, or both. Used by the Paperwork page, the family page and the morning email.
create or replace function public.class_todo() returns table(id bigint, paperwork_id bigint, home text, kind text, doc text, event_date date, why text, class_on date, need_date boolean, need_report boolean, since timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (coalesce(public.has_perm('manage_families'), false) or coalesce(auth.role(),'') = 'service_role') then raise exception 'Not allowed'; end if;
  return query
  select r.id, w.id, w.home_label, public.class_kind(w), w.kind, w.event_date, null::text, w.ccr_on, w.ccr_on is null, w.opened_at >= public.class_from() and r.path is null, w.opened_at
    from public.paperwork w left join public.class_reports r on r.paperwork_id = w.id
   where w.ccr_due is not null and w.status <> 'cancelled' and (w.ccr_on is null or (w.opened_at >= public.class_from() and r.path is null))
  union all
  select r.id, null, r.home_label, r.kind, null, r.event_date, r.why, r.class_on, r.class_on is null, r.path is null, r.created_at
    from public.class_reports r
   where r.paperwork_id is null and r.skip_at is null and (r.class_on is null or r.path is null)
     -- an addendum about the same change already carries the date and the report
     and not exists (select 1 from public.paperwork w where w.home_label = r.home_label and w.kind = 'addendum' and w.ccr_due is not null and w.status <> 'cancelled' and w.opened_at >= public.class_from()
        and abs(w.event_date - r.event_date) <= 14 and ((r.kind = 'Active' and w.data->>'reason' = 'Return to active from inactive') or (r.kind = 'Change' and w.data->>'reason' in ('Birth or adoption','Number of children'))))
  order by 6, 3;
end $$;

-- Save the CLASS date, the report, or both. p_id: an open item. p_paperwork: a closing, transfer or addendum. Neither: staff add a report for a home.
create or replace function public.class_save(p_id bigint, p_paperwork bigint, p_home text, p_kind text, p_date date, p_path text, p_name text) returns bigint
language plpgsql security definer set search_path = public as $$
declare w public.paperwork; r public.class_reports; me text := public.pw_me(); pth text := nullif(btrim(coalesce(p_path,'')),'');
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_date is null and pth is null then raise exception 'Add the CLASS date, the report, or both.'; end if;
  if pth is not null and (pth !~ ('^sup/' || auth.uid()::text || '/PW[0-9]+-[0-9]+-[0-9]+[.](pdf|jpg|jpeg|png|heic|webp)$')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'paperwork' and o.name = pth)) then raise exception 'Upload the report as a PDF or a photo.'; end if;
  if p_paperwork is not null then
    select * into w from public.paperwork where id = p_paperwork;
    if w.id is null or w.status = 'cancelled' or w.ccr_due is null then raise exception 'This document does not need a CLASS update.'; end if;
    if p_date is not null and p_date is distinct from w.ccr_on then perform public.pw_mark(p_paperwork, 'ccr', p_date, null); end if;
    if pth is null then return null; end if;
    insert into public.class_reports(home_label, kind, event_date, paperwork_id, path, name, up_name, up_at)
    values (w.home_label, public.class_kind(w), w.event_date, w.id, pth, left(p_name,200), me, now())
    on conflict (paperwork_id) do update set path = excluded.path, name = excluded.name, up_name = excluded.up_name, up_at = excluded.up_at, kind = excluded.kind, event_date = excluded.event_date
    returning * into r;
    return r.id;
  end if;
  if p_date > public.pw_today() then raise exception 'That date is after today. Check the date.'; end if;
  if p_id is null then
    if p_date is null or pth is null then raise exception 'Add both the CLASS date and the report.'; end if;
    if not exists (select 1 from public.approved_people where home_label = p_home and access = 'caregiver') then raise exception 'Choose a home.'; end if;
    insert into public.class_reports(home_label, kind, event_date, why) values (p_home, p_kind, p_date, 'Added by staff')
      on conflict (home_label, kind, event_date) where paperwork_id is null do update set skip_at = null, skip_note = null, skip_name = null returning * into r;
  else
    select * into r from public.class_reports where class_reports.id = p_id and paperwork_id is null for update;
    if r.id is null then raise exception 'Not found'; end if;
    if p_date < r.event_date - 90 then raise exception 'That date is more than 90 days before the change (%). Check the date.', to_char(r.event_date,'MM/DD/YYYY'); end if;
  end if;
  update public.class_reports set class_on = coalesce(p_date, class_on), class_name = case when p_date is null then class_name else me end, class_at = case when p_date is null then class_at else now() end,
    path = coalesce(pth, path), name = case when pth is null then name else left(p_name,200) end, up_name = case when pth is null then up_name else me end, up_at = case when pth is null then up_at else now() end
   where class_reports.id = r.id;
  return r.id;
end $$;
create or replace function public.class_skip(p_id bigint, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if length(btrim(coalesce(p_note,''))) < 10 then raise exception 'Add a short reason.'; end if;
  update public.class_reports set skip_note = left(btrim(p_note),500), skip_name = public.pw_me(), skip_at = now() where id = p_id and paperwork_id is null and path is null and skip_at is null;
  if not found then raise exception 'This item is not waiting for a CLASS update.'; end if;
end $$;
revoke execute on function public.class_from(), public.class_kind(public.paperwork), public.class_on_standing(), public.class_on_adoption(), public.class_todo(), public.class_save(bigint,bigint,text,text,date,text,text), public.class_skip(bigint,text) from public, anon, authenticated;
grant execute on function public.class_todo(), public.class_save(bigint,bigint,text,text,date,text,text), public.class_skip(bigint,text) to authenticated;
grant execute on function public.class_todo() to service_role;
notify pgrst, 'reload schema';
select 'class-updates ok' as done;
