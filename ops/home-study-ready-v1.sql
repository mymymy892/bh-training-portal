-- Dec 30, 2026 (Ms. Orr): "Ready to write". The case manager sends a family's home study information to Ms. Orr in the portal,
-- with the same questions she used to answer by email. Ms. Orr starts writing or sends it back. Recording the finished
-- home assessment (lead_homestudy) completes it. Check-in 2 has to be done first.
begin;
create table if not exists public.applicant_hs (
  applicant_id uuid primary key references public.applicants(id) on delete cascade,
  status text not null check (status in ('draft','sent','returned','writing','done')),
  data jsonb not null default '{}'::jsonb,        -- the answers, what the portal filled in, and the household summary as of the day it was sent
  missing jsonb not null default '[]'::jsonb,     -- [{k,t,why,by}] items still open when it was sent
  need_by date,
  saved_at timestamptz not null default now(), saved_name text,
  sent_at timestamptz, sent_name text, sent_by uuid,
  returned_at timestamptz, returned_name text, returned_note text,
  started_at timestamptz, started_name text,
  done_at timestamptz, seen_at timestamptz, seen_name text,
  history jsonb not null default '[]'::jsonb,     -- every send, return, start and finish
  mailed text[] not null default '{}'
);
alter table public.applicant_hs enable row level security;
drop policy if exists applicant_hs_staff on public.applicant_hs;
create policy applicant_hs_staff on public.applicant_hs for select to authenticated using ((select public.sn_can('view','applicant')));
revoke all on public.applicant_hs from anon, authenticated;
grant select on public.applicant_hs to authenticated;
grant all on public.applicant_hs to service_role;
drop trigger if exists zz_audit on public.applicant_hs;
create trigger zz_audit after insert or update or delete on public.applicant_hs for each row execute function public.audit_row();

create or replace function public.ap_hs_log(p_what text, p_note text default null) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('what', p_what, 'at', now(), 'by', public.ap_reviewer_name(auth.uid()), 'note', p_note))) $$;
revoke all on function public.ap_hs_log(text,text) from public, anon, authenticated;

create or replace function public.ap_hs_save(p_id uuid, p_data jsonb, p_missing jsonb, p_need_by date, p_send boolean) returns void
language plpgsql security definer set search_path = public as $$
declare h public.applicant_hs; a public.applicants; k text; m jsonb; t text; who text := public.ap_reviewer_name(auth.uid()); today date := (now() at time zone 'America/Chicago')::date;
begin
  if not coalesce(public.sn_can('edit','applicant'), false) then raise exception 'Your account cannot send a home study.'; end if;
  select * into a from public.applicants where id = p_id;
  if not found then raise exception 'That family was not found. Refresh the page and try again.'; end if;
  if a.stage in ('verified','withdrawn','denied') then raise exception 'This application is closed.'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' or jsonb_typeof(coalesce(p_missing,'[]'::jsonb)) <> 'array' or length(p_data::text) > 60000 or length(p_missing::text) > 20000 then raise exception 'That is too long to save.'; end if;
  select * into h from public.applicant_hs where applicant_id = p_id for update;
  if h.status in ('sent','writing') then raise exception 'This home study is already with Ms. Orr. Ask her to send it back if something needs to change.'; end if;
  if h.status = 'done' then raise exception 'This home study is already finished.'; end if;
  if p_send then
    if not public.ap_checkin_done(p_id, 2) then raise exception 'Record required check-in 2 first. It is on the family''s page, under Required check-ins.'; end if;
    if p_need_by is null then raise exception 'Choose the date you need it by.'; end if;
    if p_need_by < today then raise exception 'The date you need it by has already passed.'; end if;
    foreach k in array array['lead_walk1','lead_training','questionnaire','lead_bgc'] loop
      if exists (select 1 from public.applicant_items where applicant_id = p_id and item = k and status = 'approved') then continue; end if;
      if not exists (select 1 from jsonb_array_elements(p_missing) x where x->>'k' = k) then raise exception 'Something changed on this family''s page. Refresh and check what is still open.'; end if;
    end loop;
    for m in select * from jsonb_array_elements(p_missing) loop
      if length(btrim(coalesce(m->>'why',''))) < 4 or coalesce(m->>'by','') !~ '^\d{4}-\d\d-\d\d$' then raise exception 'For each open item, say why it is open and when you expect it.'; end if;
    end loop;
  end if;
  t := case when p_send then 'sent' when h.status = 'returned' then 'returned' else 'draft' end;
  insert into public.applicant_hs as z (applicant_id, status, data, missing, need_by, saved_at, saved_name, sent_at, sent_name, sent_by, history)
  values (p_id, t, p_data, coalesce(p_missing,'[]'::jsonb), p_need_by, now(), who, case when p_send then now() end, case when p_send then who end, case when p_send then auth.uid() end,
    case when p_send then public.ap_hs_log('sent') else '[]'::jsonb end)
  on conflict (applicant_id) do update set status = t, data = excluded.data, missing = excluded.missing, need_by = excluded.need_by, saved_at = now(), saved_name = who,
    sent_at = coalesce(excluded.sent_at, z.sent_at), sent_name = coalesce(excluded.sent_name, z.sent_name), sent_by = coalesce(excluded.sent_by, z.sent_by), history = z.history || excluded.history;
  if p_send then update public.applicants set last_activity = now(), stalled_alerted_at = null where id = p_id; end if;
end $$;

-- leadership: start writing, or send it back with what is needed
create or replace function public.ap_hs_lead(p_id uuid, p_act text, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare h public.applicant_hs; w text := btrim(coalesce(p_note,'')); who text := public.ap_reviewer_name(auth.uid());
begin
  if not coalesce(public.bh_is_lead(), false) then raise exception 'Only leadership can do this.'; end if;
  select * into h from public.applicant_hs where applicant_id = p_id for update;
  if h.applicant_id is null or h.status not in ('sent','writing') then raise exception 'This was already answered. Refresh the page.'; end if;
  if p_act = 'start' then
    if h.status <> 'sent' then raise exception 'You already started this one.'; end if;
    update public.applicant_hs set status = 'writing', started_at = now(), started_name = who, history = history || public.ap_hs_log('started') where applicant_id = p_id;
    update public.applicants set homestudy_status = 'writing', homestudy_at = now() where id = p_id and homestudy_status is null;
  elsif p_act = 'return' then
    if length(w) < 4 then raise exception 'Write what you need first.'; end if;
    update public.applicant_hs set status = 'returned', returned_at = now(), returned_name = who, returned_note = left(w,1500), history = history || public.ap_hs_log('returned', left(w,1500)) where applicant_id = p_id;
  else raise exception 'Unknown step.'; end if;
end $$;

create or replace function public.ap_hs_seen(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.sn_can('edit','applicant'), false) then raise exception 'Your account cannot do this.'; end if;
  update public.applicant_hs set seen_at = now(), seen_name = public.ap_reviewer_name(auth.uid()) where applicant_id = p_id and status = 'done' and seen_at is null;
end $$;
revoke all on function public.ap_hs_save(uuid,jsonb,jsonb,date,boolean), public.ap_hs_lead(uuid,text,text), public.ap_hs_seen(uuid) from public, anon;
grant execute on function public.ap_hs_save(uuid,jsonb,jsonb,date,boolean), public.ap_hs_lead(uuid,text,text), public.ap_hs_seen(uuid) to authenticated;

-- the finished home assessment, recorded on the family's page, completes it
create or replace function public.ap_hs_finish() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.item = 'lead_homestudy' and new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    update public.applicant_hs set status = 'done', done_at = now(), seen_at = null, seen_name = null, history = history || public.ap_hs_log('finished') where applicant_id = new.applicant_id and status in ('sent','writing');
  elsif tg_op = 'UPDATE' and new.item = 'lead_homestudy' and old.status = 'approved' and new.status <> 'approved' then
    update public.applicant_hs set status = 'writing', done_at = null, history = history || public.ap_hs_log('reopened') where applicant_id = new.applicant_id and status = 'done';
  end if;
  return null;
end $$;
drop trigger if exists ap_hs_finish on public.applicant_items;
create trigger ap_hs_finish after insert or update of status on public.applicant_items for each row execute function public.ap_hs_finish();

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
select 'home-study-ready-v1 ok' as done, count(*) as rows_now from public.applicant_hs;
