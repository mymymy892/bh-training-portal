-- Service plans (ISPs) through the portal. Ms. Orr, December 23, 2026.
-- Haddie fills in one page after the meeting. Ms. Orr adds the transcript, or says there is none. The portal writes the plan.
-- Ms. Orr approves it. Haddie chooses who gets it and clicks Send; nothing goes to anyone before that. The team signs first,
-- then Ms. Orr clicks once and her signature and Haddie's go on. A missing signature stays blank and stops nothing.
-- Everyone should have the plan within 5 days of the meeting (Benevolent House's own rule), so due_on counts down from the meeting.
-- Transcripts can be opened by leadership only.
create table if not exists public.service_plans (
  id bigint generated always as identity primary key,
  placement_id bigint not null references public.placements(id) on delete restrict,
  cycle int not null check (cycle between 0 and 60),
  kind text not null check (kind in ('initial','review')),
  meeting_on date not null,
  due_on date generated always as (meeting_on + 5) stored,
  status text not null default 'open' check (status in ('open','transcript','extra','writing','questions','review','ready','out','signing','done','cancelled')),
  data jsonb not null default '{}', pre jsonb not null default '{}', pre_at timestamptz,
  submitted_at timestamptz, submitted_by uuid, submitted_name text,
  tr_state text check (tr_state in ('file','none')), tr_path text, tr_name text, tr_at timestamptz, tr_by uuid,
  asks jsonb not null default '[]', review_note text, changed text, look text,
  plan jsonb, pdf_path text, docx_path text, written_at timestamptz,
  approved_at timestamptz, approved_by uuid, approved_name text, sent_at timestamptz,
  finished_at timestamptz, finished_by uuid, finished_name text, final_pdf text, final_docx text, filed_at timestamptz, filed_where text,
  closed_note text, rev int not null default 1, notified jsonb not null default '{}',
  created_at timestamptz not null default now(), created_by uuid default auth.uid(), updated_at timestamptz not null default now());
create unique index if not exists service_plans_one on public.service_plans(placement_id, cycle) where status <> 'cancelled';
create table if not exists public.service_plan_people (
  id bigint generated always as identity primary key,
  plan_id bigint not null references public.service_plans(id) on delete cascade,
  role text not null, name text not null, email text not null, token uuid not null default gen_random_uuid() unique,
  sent_at timestamptz, send_error text, opened_at timestamptz, signed_name text, signed_at timestamptz, reminded_at timestamptz,
  added_at timestamptz not null default now(), added_by uuid);
create unique index if not exists service_plan_people_one on public.service_plan_people(plan_id, lower(email));
alter table public.service_plans enable row level security; alter table public.service_plan_people enable row level security;
revoke all on public.service_plans, public.service_plan_people from anon, authenticated;
create or replace function public.sp_can(p_edit boolean) returns boolean language sql stable security definer set search_path = public as $$
  select public.has_perm('manage_families') or public.can_area(case when p_edit then 'edit' else 'view' end, 'paperwork') $$;
drop policy if exists sp_read on public.service_plans; create policy sp_read on public.service_plans for select to authenticated using ((select public.sp_can(false)));
drop policy if exists spp_read on public.service_plan_people; create policy spp_read on public.service_plan_people for select to authenticated using ((select public.sp_can(false)));
-- the transcript's place and the private signing links are never readable from the browser
grant select (id,placement_id,cycle,kind,meeting_on,due_on,status,data,pre,pre_at,submitted_at,submitted_by,submitted_name,tr_state,tr_name,tr_at,asks,review_note,changed,look,plan,pdf_path,docx_path,written_at,approved_at,approved_name,sent_at,finished_at,finished_name,final_pdf,final_docx,filed_at,filed_where,closed_note,rev,created_at,updated_at) on public.service_plans to authenticated;
grant select (id,plan_id,role,name,email,sent_at,send_error,opened_at,signed_name,signed_at,reminded_at,added_at) on public.service_plan_people to authenticated;
grant select, update on public.service_plans to service_role; grant select, insert, update on public.service_plan_people to service_role;
drop trigger if exists zz_audit on public.service_plans; create trigger zz_audit after insert or update or delete on public.service_plans for each row execute function public.audit_row();
drop trigger if exists zz_audit on public.service_plan_people; create trigger zz_audit after insert or update or delete on public.service_plan_people for each row execute function public.audit_row();

insert into storage.buckets(id, name, public, file_size_limit) values ('service-plans','service-plans',false,52428800) on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
drop policy if exists service_plans_read on storage.objects;
create policy service_plans_read on storage.objects for select to authenticated using (bucket_id = 'service-plans' and case when name like 'transcripts/%' then (select public.bh_is_lead()) else (select public.sp_can(false)) end);
drop policy if exists service_plans_add on storage.objects;
create policy service_plans_add on storage.objects for insert to authenticated with check (bucket_id = 'service-plans' and name ~ '^transcripts/[0-9]+-[0-9]+[.](txt|docx|pdf|vtt|srt)$' and (select public.bh_is_lead()));

create or replace function public.sp_lock(p_id bigint, p_lead boolean) returns public.service_plans language plpgsql security definer set search_path = public as $$
declare w public.service_plans; begin
  if p_lead and not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if not p_lead and not public.sp_can(true) then raise exception 'Not allowed'; end if;
  select * into w from public.service_plans where id = p_id for update;
  if not found then raise exception 'That service plan was not found.'; end if; return w; end $$;
-- where a plan goes once the page is in and the transcript question is answered
create or replace function public.sp_next(w public.service_plans) returns text language sql immutable as $$
  select case when w.submitted_at is null then 'open' when w.tr_state is null then 'transcript'
    when w.tr_state = 'none' and coalesce(w.data->>'extra_done','') <> 'yes' then 'extra' else 'writing' end $$;
-- start one, or open the one already started for this meeting
create or replace function public.sp_new(p_placement bigint, p_meeting date) returns bigint language plpgsql security definer set search_path = public as $$
declare n int; v bigint; p public.placements; k text; begin
  if not public.sp_can(true) then raise exception 'Not allowed'; end if;
  select * into p from public.placements where id = p_placement; if not found then raise exception 'Choose a child.'; end if;
  if p_meeting is null or p_meeting < p.placement_date or p_meeting > (now() at time zone 'America/Chicago')::date + 120 then raise exception 'Check the meeting date.'; end if;
  perform pg_advisory_xact_lock(hashtext('sp_new' || p_placement));
  select id into v from public.service_plans where placement_id = p_placement and status not in ('done','cancelled') order by id desc limit 1;
  if v is not null then return v; end if;
  select min(s) into n from generate_series(0,60) s where not exists (select 1 from public.placement_records r where r.placement_id = p_placement and r.rec_key = 'isp'||s||'_meeting' and r.rec_date is not null)
    and not exists (select 1 from public.service_plans x where x.placement_id = p_placement and x.cycle = s and x.status <> 'cancelled');
  k := case when n = 0 then 'initial' else 'review' end;
  insert into public.service_plans(placement_id, cycle, kind, meeting_on, created_by) values (p_placement, n, k, p_meeting, auth.uid()) returning id into v;
  return v; end $$;
create or replace function public.sp_save(p_id bigint, p_rev int, p_data jsonb, p_meeting date, p_submit boolean) returns int language plpgsql security definer set search_path = public as $$
declare w public.service_plans; begin
  w := public.sp_lock(p_id, false);
  if w.status not in ('open','transcript','extra','questions') then raise exception 'This plan is already being written. Ask Ms. Orr to send it back if something changed.'; end if;
  if w.rev <> p_rev then raise exception 'Someone else saved this page. Reload it to see the latest.'; end if;
  if jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 200000 then raise exception 'The page could not be saved.'; end if;
  if p_meeting is null or p_meeting > (now() at time zone 'America/Chicago')::date + 120 then raise exception 'Check the meeting date.'; end if;
  if p_submit and p_meeting > (now() at time zone 'America/Chicago')::date then raise exception 'The meeting has not happened yet. Save it, and send it after the meeting.'; end if;
  w.data := p_data; w.meeting_on := p_meeting;
  if p_submit then w.submitted_at := now(); w.submitted_by := auth.uid(); w.submitted_name := public.pw_me(); w.status := public.sp_next(w); end if;
  update public.service_plans set data = w.data, meeting_on = w.meeting_on, submitted_at = w.submitted_at, submitted_by = w.submitted_by, submitted_name = w.submitted_name, status = w.status, rev = rev + 1, updated_at = now() where id = p_id;
  if p_submit then perform public.pl_rec_set(w.placement_id, 'isp'||w.cycle||'_meeting', w.meeting_on, null, null); end if;
  return w.rev + 1; end $$;
-- the transcript, for one child or for every child the meeting covered. It can be added before the page is filled in.
create or replace function public.sp_transcript(p_ids bigint[], p_path text, p_name text) returns void language plpgsql security definer set search_path = public as $$
declare w public.service_plans; i bigint; begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if p_path is not null and not exists (select 1 from storage.objects where bucket_id = 'service-plans' and name = p_path and name like 'transcripts/%') then raise exception 'The transcript did not upload. Please try again.'; end if;
  foreach i in array p_ids loop
    w := public.sp_lock(i, true);
    if w.status not in ('open','transcript','extra','writing','questions') then raise exception 'That plan is already written. Ask for changes on it instead.'; end if;
    w.tr_state := case when p_path is null then 'none' else 'file' end;
    update public.service_plans set tr_state = w.tr_state, tr_path = p_path, tr_name = left(p_name,200), tr_at = now(), tr_by = auth.uid(), rev = rev + 1, updated_at = now(),
      status = case when w.status = 'questions' then 'questions' else public.sp_next(w) end where id = i;
  end loop; end $$;
create or replace function public.sp_decide(p_id bigint, p_rev int, p_ok boolean, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare w public.service_plans; begin
  w := public.sp_lock(p_id, true);
  if w.status not in ('review','ready') or w.rev <> p_rev then raise exception 'This plan changed. Reload it first.'; end if;
  if not p_ok and length(btrim(coalesce(p_note,''))) < 5 then raise exception 'Say what to change.'; end if;
  update public.service_plans set status = case when p_ok then 'ready' else 'writing' end, review_note = case when p_ok then null else left(p_note,6000) end,
    approved_at = case when p_ok then now() end, approved_by = case when p_ok then auth.uid() end, approved_name = case when p_ok then public.pw_me() end, rev = rev + 1, updated_at = now() where id = p_id; end $$;
-- one click by Ms. Orr after the team has had its chance: her signature and the case manager's go on
create or replace function public.sp_finish(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare w public.service_plans; begin
  w := public.sp_lock(p_id, true); if w.status <> 'out' then raise exception 'This plan has not been sent to the team yet.'; end if;
  update public.service_plans set status = 'signing', finished_at = now(), finished_by = auth.uid(), finished_name = public.pw_me(), rev = rev + 1, updated_at = now() where id = p_id;
  perform public.pl_rec_set(w.placement_id, 'isp'||w.cycle||'_sigs', null, case when exists (select 1 from public.service_plan_people where plan_id = p_id and signed_at is null) then 'Pending' else 'Yes' end, null); end $$;
create or replace function public.sp_cancel(p_id bigint, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare w public.service_plans; begin
  w := public.sp_lock(p_id, false); if w.status in ('out','signing','done') and not public.bh_is_lead() then raise exception 'It was already sent. Ask Ms. Orr.'; end if;
  if length(btrim(coalesce(p_note,''))) < 3 then raise exception 'Say why.'; end if;
  update public.service_plans set status = 'cancelled', closed_note = left(p_note,500), rev = rev + 1, updated_at = now() where id = p_id; end $$;
do $g$ declare f record; begin
  for f in select oid::regprocedure n, proname from pg_proc where pronamespace = 'public'::regnamespace and proname in ('sp_can','sp_lock','sp_next','sp_new','sp_save','sp_transcript','sp_decide','sp_finish','sp_cancel') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.n);
    if f.proname not in ('sp_lock','sp_next') then execute format('grant execute on function %s to authenticated', f.n); end if;
  end loop; end $g$;
grant execute on function public.sp_next(public.service_plans) to service_role;
