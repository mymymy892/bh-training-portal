-- Dec 30, 2026 (Ms. Orr): the case manager sends a home study to be written: a new family's home assessment, or a reverification of a home.
-- The questions are the ones she used to answer by email. Ms. Orr starts writing or sends it back; every step keeps the date and the name.
-- Families moved from Binti can be sent at any time, because work finished there does not all show here yet. What is not in the portal is
-- listed for Ms. Orr as done somewhere else or still open. Files go in the private staff-notes bucket. Families never see any of this.
begin;
create table if not exists public.home_studies (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('new','reverify')),
  applicant_id uuid references public.applicants(id) on delete cascade,
  home text not null check (length(home) between 2 and 160),
  status text not null check (status in ('draft','sent','returned','writing','done')),
  data jsonb not null default '{}'::jsonb,        -- the answers, what the portal filled in, and the household as of the day it was sent
  missing jsonb not null default '[]'::jsonb,     -- [{k,t,st,why,by}] what the portal does not show as finished
  files jsonb not null default '[]'::jsonb,       -- [{p,n}] supporting documents
  need_by date,
  created_at timestamptz not null default now(),
  saved_at timestamptz not null default now(), saved_name text,
  sent_at timestamptz, sent_name text, sent_by uuid,
  returned_at timestamptz, returned_name text, returned_note text,
  started_at timestamptz, started_name text,
  done_at timestamptz, done_files jsonb not null default '[]'::jsonb, seen_at timestamptz, seen_name text,
  history jsonb not null default '[]'::jsonb, mailed text[] not null default '{}',
  check ((kind = 'new') = (applicant_id is not null))
);
create unique index if not exists home_studies_one_new on public.home_studies (applicant_id) where kind = 'new';
create unique index if not exists home_studies_one_open on public.home_studies (home) where kind = 'reverify' and status <> 'done';
alter table public.home_studies enable row level security;
drop policy if exists home_studies_read on public.home_studies;
create policy home_studies_read on public.home_studies for select to authenticated using ((kind = 'new' and (select public.sn_can('view','applicant'))) or (kind = 'reverify' and (select public.sn_can('view','home'))));
revoke all on public.home_studies from anon, authenticated;
grant select on public.home_studies to authenticated;
grant all on public.home_studies to service_role;
drop trigger if exists zz_audit on public.home_studies;
create trigger zz_audit after insert or update or delete on public.home_studies for each row execute function public.audit_row();

create or replace function public.hs_log(p_what text, p_note text default null) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('what', p_what, 'at', now(), 'by', public.ap_reviewer_name(auth.uid()), 'note', p_note))) $$;
create or replace function public.hs_files_ok(f jsonb, p_scope text) returns boolean language sql immutable set search_path = public as $$
  select jsonb_typeof(f) = 'array' and jsonb_array_length(f) <= 20 and not exists (select 1 from jsonb_array_elements(f) x where coalesce(x->>'p','') !~ ('^' || p_scope || '/[0-9a-f-]{36}\.[a-z]{3,5}$') or length(coalesce(x->>'n','')) not between 1 and 200) $$;
revoke all on function public.hs_log(text,text), public.hs_files_ok(jsonb,text) from public, anon, authenticated;

create or replace function public.hs_save(p_applicant uuid, p_home text, p_data jsonb, p_missing jsonb, p_files jsonb, p_need_by date, p_send boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare h public.home_studies; a public.applicants; kd text := case when p_applicant is null then 'reverify' else 'new' end; k text; m jsonb; t text; hm text; rid uuid; scope text := case when p_applicant is null then 'home' else 'applicant' end;
  who text := public.ap_reviewer_name(auth.uid()); today date := (now() at time zone 'America/Chicago')::date;
begin
  if not coalesce(public.sn_can('edit', scope), false) then raise exception 'Your account cannot send a home study.'; end if;
  if p_applicant is not null then
    select * into a from public.applicants where id = p_applicant;
    if not found then raise exception 'That family was not found. Refresh the page and try again.'; end if;
    if a.stage in ('verified','withdrawn','denied') then raise exception 'This application is closed. For a verified home, send a reverification.'; end if;
    hm := a.home_label;
  else
    select home_label into hm from public.approved_people where home_label = p_home and access = 'caregiver' and coalesce(standing,'Active') in ('Active','Inactive','Closed') limit 1;
    if hm is null then raise exception 'That home was not found. Refresh the page and try again.'; end if;
  end if;
  if jsonb_typeof(p_data) is distinct from 'object' or jsonb_typeof(p_missing) is distinct from 'array' or length(p_data::text) > 80000 or length(p_missing::text) > 30000 then raise exception 'That is too long to save.'; end if;
  if not public.hs_files_ok(p_files, scope) then raise exception 'The files could not be saved. You can add up to 20.'; end if;
  select * into h from public.home_studies where kind = kd and (applicant_id = p_applicant or (kd = 'reverify' and home = hm and status <> 'done')) for update;
  if h.status in ('sent','writing') then raise exception 'This one is already with Ms. Orr. Ask her to send it back if something needs to change.'; end if;
  if h.status = 'done' then raise exception 'This home study is already finished.'; end if;
  if p_send then
    if kd = 'new' and lower(btrim(coalesce(a.source,''))) <> 'binti' and not public.ap_checkin_done(p_applicant, 2) then raise exception 'Record required check-in 2 first. It is on the family''s page, under Required check-ins.'; end if;
    if p_need_by is null then raise exception 'Choose the date you need it by.'; end if;
    if p_need_by < today then raise exception 'The date you need it by has already passed.'; end if;
    if kd = 'new' then
      if not public.ap_checkin_done(p_applicant, 2) and not exists (select 1 from jsonb_array_elements(p_missing) x where x->>'k' = 'check2') then raise exception 'Something changed on this family''s page. Refresh and check where everything stands.'; end if;
      foreach k in array array['lead_walk1','lead_training','questionnaire','lead_bgc'] loop
        if not exists (select 1 from public.applicant_items where applicant_id = p_applicant and item = k and status = 'approved')
           and not exists (select 1 from jsonb_array_elements(p_missing) x where x->>'k' = k) then raise exception 'Something changed on this family''s page. Refresh and check where everything stands.'; end if;
      end loop;
    end if;
    for m in select * from jsonb_array_elements(p_missing) loop
      if coalesce(m->>'st','') not in ('binti','jotform','paper','here','portal','na','open') then raise exception 'For each item, choose where it stands.'; end if;
      if m->>'st' = 'here' and jsonb_array_length(p_files) = 0 then raise exception 'Upload the documents you marked as uploaded here.'; end if;
      if m->>'st' = 'open' and (length(btrim(coalesce(m->>'why',''))) < 4 or coalesce(m->>'by','') !~ '^\d{4}-\d\d-\d\d$') then raise exception 'For each open item, say why it is open and when you expect it.'; end if;
    end loop;
  end if;
  t := case when p_send then 'sent' when h.status = 'returned' then 'returned' else 'draft' end;
  if h.id is null then
    insert into public.home_studies(kind, applicant_id, home, status) values (kd, p_applicant, hm, 'draft') returning id into rid;
  else rid := h.id; end if;
  update public.home_studies set status = t, home = hm, data = p_data, missing = p_missing, files = p_files, need_by = p_need_by, saved_at = now(), saved_name = who where id = rid;
  if p_send then
    update public.home_studies set sent_at = now(), sent_name = who, sent_by = auth.uid(), history = history || public.hs_log('sent') where id = rid;
    if kd = 'new' then update public.applicants set last_activity = now(), stalled_alerted_at = null where id = p_applicant; end if;
  end if;
  return rid;
end $$;

-- leadership: start writing, or send it back with what is needed
create or replace function public.hs_lead(p_id uuid, p_act text, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare h public.home_studies; w text := btrim(coalesce(p_note,'')); who text := public.ap_reviewer_name(auth.uid());
begin
  if not coalesce(public.bh_is_lead(), false) then raise exception 'Only leadership can do this.'; end if;
  select * into h from public.home_studies where id = p_id for update;
  if h.id is null or h.status not in ('sent','writing') then raise exception 'This was already answered. Refresh the page.'; end if;
  if p_act = 'start' then
    if h.status <> 'sent' then raise exception 'You already started this one.'; end if;
    update public.home_studies set status = 'writing', started_at = now(), started_name = who, history = history || public.hs_log('started') where id = p_id;
    -- the family's own page says "being written" only once check-in 2 is recorded
    if h.kind = 'new' and public.ap_checkin_done(h.applicant_id, 2) then
      update public.applicants set homestudy_status = 'writing', homestudy_at = now() where id = h.applicant_id and homestudy_status is null; end if;
  elsif p_act = 'return' then
    if length(w) < 4 then raise exception 'Write what you need first.'; end if;
    update public.home_studies set status = 'returned', returned_at = now(), returned_name = who, returned_note = left(w,1500), history = history || public.hs_log('returned', left(w,1500)) where id = p_id;
  else raise exception 'Unknown step.'; end if;
end $$;

-- leadership: a finished reverification, with the documents. A new family's is finished from the family's page (lead_homestudy, below).
create or replace function public.hs_finish(p_id uuid, p_files jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.bh_is_lead(), false) then raise exception 'Only leadership can do this.'; end if;
  if not public.hs_files_ok(p_files, 'home') or jsonb_array_length(p_files) = 0 then raise exception 'Add the finished home assessment.'; end if;
  update public.home_studies set status = 'done', done_at = now(), done_files = p_files, seen_at = null, seen_name = null, history = history || public.hs_log('finished') where id = p_id and kind = 'reverify' and status in ('sent','writing');
  if not found then raise exception 'This was already finished. Refresh the page.'; end if;
end $$;

create or replace function public.hs_seen(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update public.home_studies set seen_at = now(), seen_name = public.ap_reviewer_name(auth.uid()) where id = p_id and status = 'done' and seen_at is null
    and coalesce(public.sn_can('edit', case kind when 'new' then 'applicant' else 'home' end), false);
  if not found then raise exception 'This was already done. Refresh the page.'; end if;
end $$;
revoke all on function public.hs_save(uuid,text,jsonb,jsonb,jsonb,date,boolean), public.hs_lead(uuid,text,text), public.hs_finish(uuid,jsonb), public.hs_seen(uuid) from public, anon;
grant execute on function public.hs_save(uuid,text,jsonb,jsonb,jsonb,date,boolean), public.hs_lead(uuid,text,text), public.hs_finish(uuid,jsonb), public.hs_seen(uuid) to authenticated;

-- a new family: the finished home assessment, recorded on the family's page, completes it
create or replace function public.hs_item_done() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.item = 'lead_homestudy' and new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    update public.home_studies set status = 'done', done_at = now(), seen_at = null, seen_name = null, history = history || public.hs_log('finished') where applicant_id = new.applicant_id and status in ('sent','writing');
  elsif tg_op = 'UPDATE' and new.item = 'lead_homestudy' and old.status = 'approved' and new.status <> 'approved' then
    update public.home_studies set status = 'writing', done_at = null, history = history || public.hs_log('reopened') where applicant_id = new.applicant_id and status = 'done';
  end if;
  return null;
end $$;
drop trigger if exists hs_item_done on public.applicant_items;
create trigger hs_item_done after insert or update of status on public.applicant_items for each row execute function public.hs_item_done();

-- the gap Ms. Orr was told about: "Being written" also waits for check-in 2.
-- When the FAMILY says they are complete, nothing is marked as being written until staff start it, and they are never stopped.
create or replace function public.ap_checkin_stage_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.homestudy_status = 'writing' and old.homestudy_status is null and not coalesce(public.can_area('edit','applicants'), false) then
    new.homestudy_status := null; new.homestudy_at := old.homestudy_at;
  end if;
  if (new.stage in ('homestudy','final') and old.stage in ('inquiry','application','walkthrough','training')
      or new.homestudy_status in ('writing','review','approved') and new.homestudy_status is distinct from old.homestudy_status)
     and not public.ap_checkin_done(new.id, 2) then
    raise exception 'Record required check-in 2 before the home study. It is on the family''s page, under Required check-ins. If Ms. Orr was asked to look at the family, wait for her answer.'; end if;
  return new;
end $$;
commit;
notify pgrst, 'reload schema';
select 'home-studies-v1 ok' as done, count(*) as rows_now from public.home_studies;
