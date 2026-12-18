-- Dec 18, 2026 (Ms. Orr): the finish line and the verification certificate.
-- 1. Before a family says "We are complete", they say whether anything has changed:
--    ready / a major life change / a pause (with a date to start again) / done but not ready for a child until a date.
-- 2. Families see where their home study is: being written, in final review, approved, verified.
-- 3. Verification certificates in the Benevolent House layout, kept in the portal. The family views and
--    prints its current one; a new one is issued any time a change affects the verification (26 TAC 749).

-- ---------- 1. the finish line ----------
alter table public.applicants add column if not exists finished_at timestamptz;
alter table public.applicants add column if not exists finish_choice text check (finish_choice in ('ready','change','pause','not_until'));
alter table public.applicants add column if not exists finish_note text check (finish_note is null or length(finish_note) <= 2000);
alter table public.applicants add column if not exists finish_date date;
alter table public.applicants add column if not exists paused_until date;
alter table public.applicants add column if not exists homestudy_status text check (homestudy_status in ('writing','review','approved'));
alter table public.applicants add column if not exists homestudy_at timestamptz;

create or replace function public.ap_finish(p_choice text, p_note text, p_date date)
returns public.applicants language plpgsql security definer set search_path = public as $$
declare a public.applicants; nm text := nullif(trim(coalesce(p_note,'')),''); msg text;
begin
  select * into a from public.applicants where id = public.ap_my_id() for update;
  if not found then raise exception 'Please sign in with the email on your application.'; end if;
  if a.stage in ('verified','withdrawn','denied') then raise exception 'This application is closed. Please call Benevolent House at (214) 774-4871.'; end if;
  if p_choice not in ('ready','change','pause','not_until') then raise exception 'Please choose one answer.'; end if;
  if p_choice = 'change' and (nm is null or length(nm) < 5) then raise exception 'Please tell us what changed.'; end if;
  if p_choice in ('pause','not_until') and (p_date is null or p_date <= current_date or p_date > current_date + 365) then
    raise exception 'Please pick a date within the next year.'; end if;

  if p_choice = 'pause' then
    -- the clock stops: they get 90 days from the day they start again
    update public.applicants set finish_choice = 'pause', finish_note = nm, finish_date = p_date, paused_until = p_date,
      timeline_extended_to = greatest(public.ap_close_date(a), p_date + 90), last_activity = now()
    where id = a.id returning * into a;
    msg := 'Paused their application until ' || to_char(p_date, 'FMMonth FMDD, YYYY') || '.';
  elsif p_choice = 'change' then
    update public.applicants set finish_choice = 'change', finish_note = nm, finish_date = null, last_activity = now()
    where id = a.id returning * into a;
    msg := 'Told us something changed before finishing: ' || nm;
  else
    update public.applicants set finish_choice = p_choice, finish_note = nm, finish_date = case when p_choice = 'not_until' then p_date end,
      paused_until = null, finished_at = coalesce(finished_at, now()), homestudy_status = coalesce(homestudy_status, 'writing'),
      homestudy_at = coalesce(homestudy_at, now()), last_activity = now()
    where id = a.id returning * into a;
    msg := 'Finished their checklist.' || case when p_choice = 'not_until' then ' Not ready for a child until ' || to_char(p_date, 'FMMonth FMDD, YYYY') || '.' else '' end
      || coalesce(' Note: ' || nm, '');
  end if;
  insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note) values (a.id, a.stage, a.stage, left(msg, 500));
  -- reaches Ms. Orr's dashboard and morning email the same way a Need help message does
  insert into public.help_requests(email, name, home_label, page, message, via)
  values (lower(auth.email()), coalesce(a.name1, a.home_label), a.home_label, '/apply/ (finish line)', left(msg, 3000), 'portal');
  return a;
end $$;
revoke execute on function public.ap_finish(text,text,date) from public, anon;
grant execute on function public.ap_finish(text,text,date) to authenticated;

-- a paused family picks up again early
create or replace function public.ap_resume() returns void language plpgsql security definer set search_path = public as $$
declare a public.applicants;
begin
  select * into a from public.applicants where id = public.ap_my_id();
  if not found or a.paused_until is null then return; end if;
  update public.applicants set paused_until = null, finish_choice = null, timeline_extended_to = greatest(public.ap_close_date(a), current_date + 90), last_activity = now() where id = a.id;
  insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note) values (a.id, a.stage, a.stage, 'Started again after a pause.');
end $$;
revoke execute on function public.ap_resume() from public, anon;
grant execute on function public.ap_resume() to authenticated;

-- staff: where the home study is
create or replace function public.ap_homestudy(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  if p_status is not null and p_status not in ('writing','review','approved') then raise exception 'Unknown status'; end if;
  update public.applicants set homestudy_status = p_status, homestudy_at = now() where id = p_id;
  insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note) select p_id, stage, stage, 'Home study: ' || coalesce(case p_status when 'writing' then 'being written' when 'review' then 'in final review' else 'approved' end, 'cleared') from public.applicants where id = p_id;
end $$;
revoke execute on function public.ap_homestudy(uuid,text) from public, anon;
grant execute on function public.ap_homestudy(uuid,text) to authenticated;

drop function if exists public.ap_me();
create or replace function public.ap_me() returns table(id uuid, email text, email2 text, name1 text, name2 text, home_label text,
  phone text, county text, stage text, stage_since timestamptz, timeline_start date, close_date date,
  finished_at timestamptz, finish_choice text, finish_date date, paused_until date, homestudy_status text, homestudy_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.email, a.email2, a.name1, a.name2, a.home_label, a.phone, a.county, a.stage, a.stage_since, a.timeline_start, public.ap_close_date(a),
         a.finished_at, a.finish_choice, a.finish_date, a.paused_until, a.homestudy_status, a.homestudy_at
    from public.applicants a where a.id = public.ap_my_id() $$;
revoke execute on function public.ap_me() from public, anon;
grant execute on function public.ap_me() to authenticated;

-- ---------- 3. verification certificates ----------
create table if not exists public.home_certificates (
  id bigint generated always as identity primary key,
  home_label text not null,
  applicant_id uuid references public.applicants(id) on delete set null,
  family_name text not null check (length(family_name) between 2 and 200),
  address text not null check (length(address) between 5 and 300),
  home_type text not null check (length(home_type) between 3 and 120),
  capacity text not null check (length(capacity) between 1 and 300),
  ages_gender text not null check (length(ages_gender) between 3 and 300),
  services text not null check (length(services) between 3 and 400),
  verification_dates text not null check (length(verification_dates) between 3 and 300),
  issued_on date not null default current_date,
  reason text check (reason is null or length(reason) <= 500),   -- staff only: why this one was issued
  status text not null default 'current' check (status in ('current','replaced')),
  created_by text default lower(auth.email()),
  created_at timestamptz not null default now()
);
create unique index if not exists home_certificates_one_current on public.home_certificates(home_label) where status = 'current';
alter table public.home_certificates enable row level security;
drop policy if exists hc_staff on public.home_certificates;
create policy hc_staff on public.home_certificates for select to authenticated using ((select public.ap_staff()));
revoke all on public.home_certificates from anon;
grant select on public.home_certificates to authenticated;
grant all on public.home_certificates to service_role;
drop trigger if exists zz_audit on public.home_certificates;
create trigger zz_audit after insert or update or delete on public.home_certificates for each row execute function public.audit_row();

create or replace function public.cert_issue(p_home text, p_applicant uuid, p_family text, p_address text, p_type text, p_capacity text,
  p_ages text, p_services text, p_dates text, p_issued date, p_reason text)
returns public.home_certificates language plpgsql security definer set search_path = public as $$
declare r public.home_certificates;
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  if nullif(trim(coalesce(p_home,'')),'') is null then raise exception 'Choose the home.'; end if;
  update public.home_certificates set status = 'replaced' where home_label = p_home and status = 'current';
  insert into public.home_certificates(home_label, applicant_id, family_name, address, home_type, capacity, ages_gender, services, verification_dates, issued_on, reason)
  values (p_home, p_applicant, trim(p_family), trim(p_address), trim(p_type), trim(p_capacity), trim(p_ages), trim(p_services), trim(p_dates),
          coalesce(p_issued, current_date), nullif(trim(coalesce(p_reason,'')),''))
  returning * into r;
  if p_applicant is not null then insert into public.applicant_stage_log(applicant_id, from_stage, to_stage, note) select p_applicant, stage, stage, 'Verification certificate issued.' from public.applicants where id = p_applicant; end if;
  return r;
end $$;
revoke execute on function public.cert_issue(text,uuid,text,text,text,text,text,text,text,date,text) from public, anon;
grant execute on function public.cert_issue(text,uuid,text,text,text,text,text,text,text,date,text) to authenticated;

-- the family's current certificate, with Ms. Orr's signature image to print on it (the only signer of verification certificates)
create or replace function public.cert_mine() returns jsonb language sql stable security definer set search_path = public as $$
  select case when c.id is null then null else jsonb_build_object(
    'family_name', c.family_name, 'address', c.address, 'home_type', c.home_type, 'capacity', c.capacity,
    'ages_gender', c.ages_gender, 'services', c.services, 'verification_dates', c.verification_dates, 'issued_on', c.issued_on,
    'sig', (select data from public.cert_assets where key = 'sig_torr')) end
  from (select 1) x left join lateral (
    select * from public.home_certificates h
     where h.status = 'current' and (h.home_label = public.my_home() or h.applicant_id = public.ap_my_id())
     order by h.id desc limit 1) c on true $$;
revoke execute on function public.cert_mine() from public, anon;
grant execute on function public.cert_mine() to authenticated;

notify pgrst, 'reload schema';
