-- Dec 29, 2026 (Ms. Orr, Haddie): two required check-ins with an applicant family.
-- 1: a call to get to know the family, once the application and the background check consent are in. The walk-through cannot be confirmed without it.
-- 2: a call after the initial walk-through. The home study cannot be started or finished by staff without it.
-- The family can keep filling out the application the whole time. The family sees how and when we reached out, never the notes.
-- When staff ask Ms. Orr to look at a family, the next step on our side also waits for her answer.
begin;
create table if not exists public.applicant_checkins (
  applicant_id uuid not null references public.applicants(id) on delete cascade,
  step int not null check (step in (1,2)),
  reached_at timestamptz not null default now(),
  ask boolean not null default false,          -- moved from Binti: staff first say whether this talk already took place
  done_at timestamptz, done_name text, moved boolean not null default false,
  best_times text check (best_times is null or length(best_times) <= 300), best_at timestamptz,
  concern text, concern_name text, concern_at timestamptz,
  answer text, answer_name text, answer_at timestamptz,
  primary key (applicant_id, step)
);
create table if not exists public.applicant_checkin_tries (
  id bigint generated always as identity primary key,
  applicant_id uuid not null references public.applicants(id) on delete cascade,
  step int not null check (step in (1,2)),
  how text not null check (how in ('talked','voicemail','text','none','already')),
  happened_at timestamptz not null, note text, note_id bigint,
  added_at timestamptz not null default now(), added_by uuid, added_name text,
  removed_at timestamptz, removed_name text, removed_why text
);
create index if not exists applicant_checkin_tries_ap on public.applicant_checkin_tries (applicant_id, step);
do $$ declare t text; begin
  foreach t in array array['applicant_checkins','applicant_checkin_tries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t||'_staff', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.sn_can(''view'',''applicant'')))', t||'_staff', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop trigger if exists zz_audit on public.%I', t);
    execute format('create trigger zz_audit after insert or update or delete on public.%I for each row execute function public.audit_row()', t);
  end loop; end $$;

create or replace function public.ap_checkin_done(p_id uuid, p_step int) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.applicant_checkins where applicant_id = p_id and step = p_step and done_at is not null and (concern is null or answer_at is not null)) $$;
revoke all on function public.ap_checkin_done(uuid,int) from public, anon, authenticated;

-- a check-in opens by itself when the family reaches it, and stays open
create or replace function public.ap_checkin_open() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.item in ('application','bgc') and new.status in ('submitted','approved')
     and (select count(*) from public.applicant_items where applicant_id = new.applicant_id and item in ('application','bgc') and status in ('submitted','approved')) = 2 then
    insert into public.applicant_checkins(applicant_id, step, ask)
    select id, 1, lower(btrim(coalesce(source,''))) = 'binti' from public.applicants where id = new.applicant_id on conflict do nothing;
  elsif new.item = 'lead_walk1' and new.status = 'approved' then
    insert into public.applicant_checkins(applicant_id, step) values (new.applicant_id, 2) on conflict do nothing;
  end if;
  return null;
end $$;
drop trigger if exists ap_checkin_open on public.applicant_items;
create trigger ap_checkin_open after insert or update of status on public.applicant_items for each row execute function public.ap_checkin_open();

-- what waits on our side
create or replace function public.ap_checkin_item_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.status = new.status then return new; end if;
  if new.item = 'lead_walk1' and new.status = 'approved' and not public.ap_checkin_done(new.applicant_id, 1) then
    raise exception 'Record required check-in 1 first. It is on the family''s page, under Required check-ins. If Ms. Orr was asked to look at the family, wait for her answer.'; end if;
  if new.item = 'lead_homestudy' and new.status in ('submitted','approved') and not public.ap_checkin_done(new.applicant_id, 2) then
    raise exception 'Record required check-in 2 before the home study. It is on the family''s page, under Required check-ins. If Ms. Orr was asked to look at the family, wait for her answer.'; end if;
  return new;
end $$;
drop trigger if exists ap_checkin_item_guard on public.applicant_items;
create trigger ap_checkin_item_guard before insert or update on public.applicant_items for each row execute function public.ap_checkin_item_guard();

create or replace function public.ap_checkin_visit_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'walk1' and (new.status = 'staff' or (new.status = 'confirmed' and (tg_op = 'INSERT' or old.status = 'family')))
     and not public.ap_checkin_done(new.applicant_id, 1) then
    raise exception 'Record required check-in 1 before you set the walk-through. It is on the family''s page, under Required check-ins. If Ms. Orr was asked to look at the family, wait for her answer.'; end if;
  return new;
end $$;
drop trigger if exists ap_checkin_visit_guard on public.applicant_visits;
create trigger ap_checkin_visit_guard before insert or update on public.applicant_visits for each row execute function public.ap_checkin_visit_guard();

create or replace function public.ap_checkin_stage_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.stage in ('homestudy','final') and old.stage in ('inquiry','application','walkthrough','training')
      or new.homestudy_status in ('review','approved') and new.homestudy_status is distinct from old.homestudy_status)
     and not public.ap_checkin_done(new.id, 2) then
    raise exception 'Record required check-in 2 before the home study. It is on the family''s page, under Required check-ins. If Ms. Orr was asked to look at the family, wait for her answer.'; end if;
  return new;
end $$;
drop trigger if exists ap_checkin_stage_guard on public.applicants;
create trigger ap_checkin_stage_guard before update on public.applicants for each row execute function public.ap_checkin_stage_guard();

-- staff: record a try, or the talk itself. It is also kept with the family's calls.
create or replace function public.ap_checkin_add(p_id uuid, p_step int, p_how text, p_at timestamptz, p_note text, p_concern text default null, p_home text default '') returns void
language plpgsql security definer set search_path = public as $$
declare k public.applicant_checkins; t text := nullif(btrim(coalesce(p_note,'')),''); cn text := nullif(btrim(coalesce(p_concern,'')),''); nid bigint; w text; who text := public.ap_reviewer_name(auth.uid()); src text;
begin
  if not coalesce(public.sn_can('edit','applicant'), false) then raise exception 'Your account cannot record check-ins.'; end if;
  if p_step not in (1,2) then raise exception 'Unknown check-in.'; end if;
  select lower(btrim(coalesce(source,''))) into src from public.applicants where id = p_id;
  if not found then raise exception 'That family was not found. Refresh the page and try again.'; end if;
  if p_how not in ('talked','voicemail','text','none','already') then raise exception 'Choose how you reached out.'; end if;
  if p_at is null then raise exception 'Enter the date and time.'; end if;
  if p_at > now() + interval '10 minutes' then raise exception 'That date and time has not happened yet.'; end if;
  if p_how = 'already' then
    if p_step <> 1 or src <> 'binti' then raise exception 'This choice is only for families moved from Binti.'; end if;
    if p_at < now() - interval '5 years' then raise exception 'Check the date of the talk.'; end if;
  elsif p_at < now() - interval '60 days' then raise exception 'Check the date. It is more than 60 days ago.'; end if;
  if p_how = 'talked' and (t is null or length(t) < 4) then raise exception 'Write what you talked about.'; end if;
  if length(coalesce(t,'')) > 1200 or length(coalesce(cn,'')) > 600 then raise exception 'That note is too long.'; end if;
  if p_step = 2 and not exists (select 1 from public.applicant_items where applicant_id = p_id and item = 'lead_walk1' and status = 'approved') then
    raise exception 'Record the initial walk-through first. Check-in 2 comes after it.'; end if;
  insert into public.applicant_checkins(applicant_id, step) values (p_id, p_step) on conflict do nothing;
  select * into k from public.applicant_checkins where applicant_id = p_id and step = p_step for update;
  if k.done_at is not null then raise exception 'This check-in is already done.'; end if;
  w := case p_how when 'talked' then 'We talked' when 'voicemail' then 'Left a voicemail' when 'text' then 'Sent a text' when 'none' then 'Could not reach them' else 'We talked before the move from Binti' end
    || '. Required check-in ' || p_step || ', ' || to_char(p_at at time zone 'America/Chicago', 'FMMM/FMDD/YYYY') || case when p_how = 'already' then '' else to_char(p_at at time zone 'America/Chicago', ' FMHH12:MI AM') end || '.' || coalesce(' ' || t, '');
  insert into public.staff_notes (scope, ref, topic, title, home_key, note, added_by, added_name)
    values ('applicant', p_id::text, 'call', 'Required check-in ' || p_step, left(coalesce(p_home,''),120), left(w,1500), auth.uid(), who) returning id into nid;
  insert into public.applicant_checkin_tries(applicant_id, step, how, happened_at, note, note_id, added_by, added_name) values (p_id, p_step, p_how, p_at, t, nid, auth.uid(), who);
  update public.applicant_checkins set ask = false,
    done_at = case when p_how in ('talked','already') then p_at end, done_name = case when p_how in ('talked','already') then who end, moved = p_how = 'already',
    concern = coalesce(cn, concern), concern_name = case when cn is null then concern_name else who end, concern_at = case when cn is null then concern_at else now() end,
    answer = case when cn is null then answer end, answer_name = case when cn is null then answer_name end, answer_at = case when cn is null then answer_at end
  where applicant_id = p_id and step = p_step;
end $$;

-- a family moved from Binti that no one has talked to yet: the check-in starts today
create or replace function public.ap_checkin_notyet(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.sn_can('edit','applicant'), false) then raise exception 'Your account cannot record check-ins.'; end if;
  update public.applicant_checkins set ask = false, reached_at = now() where applicant_id = p_id and step = 1 and ask and done_at is null;
  if not found then raise exception 'This was already answered. Refresh the page.'; end if;
end $$;

-- a mistake is taken back with a reason and stays on file
create or replace function public.ap_checkin_undo(p_try bigint, p_why text) returns void language plpgsql security definer set search_path = public as $$
declare r public.applicant_checkin_tries; w text := btrim(coalesce(p_why,'')); who text := public.ap_reviewer_name(auth.uid());
begin
  if not coalesce(public.sn_can('edit','applicant'), false) then raise exception 'Your account cannot change check-ins.'; end if;
  select * into r from public.applicant_checkin_tries where id = p_try and removed_at is null for update;
  if r.id is null then raise exception 'That entry was not found. Refresh the page.'; end if;
  if r.added_by is distinct from auth.uid() and not coalesce(public.bh_is_lead(), false) then raise exception 'Only the person who recorded this, or leadership, can take it back.'; end if;
  if length(w) < 4 then raise exception 'Give the reason.'; end if;
  update public.applicant_checkin_tries set removed_at = now(), removed_name = who, removed_why = left(w,300) where id = p_try;
  if r.how in ('talked','already') then
    update public.applicant_checkins set done_at = null, done_name = null, moved = false, reached_at = now() where applicant_id = r.applicant_id and step = r.step;
  end if;
  update public.staff_notes set note = left('Recorded by mistake: ' || w, 1500), edits = edits || jsonb_build_array(jsonb_build_object('note', note, 'next_on', next_on, 'at', now(), 'by', who)) where id = r.note_id;
end $$;

-- leadership answers a concern
create or replace function public.ap_checkin_answer(p_id uuid, p_step int, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare w text := btrim(coalesce(p_note,''));
begin
  if not coalesce(public.bh_is_lead(), false) then raise exception 'Only leadership can answer this.'; end if;
  if length(w) < 4 then raise exception 'Write your answer first.'; end if;
  update public.applicant_checkins set answer = left(w,1000), answer_name = public.ap_reviewer_name(auth.uid()), answer_at = now() where applicant_id = p_id and step = p_step and concern is not null;
  if not found then raise exception 'There is nothing to answer here. Refresh the page.'; end if;
end $$;

-- the family: what they may see, and good times to reach them. No notes and no concerns.
create or replace function public.ap_my_checkins(p_id uuid default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a uuid := case when p_id is not null and coalesce(public.sn_can('view','applicant'), false) then p_id else public.ap_my_id() end;
begin
  return coalesce((select jsonb_agg(jsonb_build_object('step', k.step, 'ask', k.ask, 'done_at', k.done_at, 'best_times', k.best_times,
    'tries', coalesce((select jsonb_agg(jsonb_build_object('how', t.how, 'at', t.happened_at) order by t.happened_at desc) from public.applicant_checkin_tries t
       where t.applicant_id = a and t.step = k.step and t.removed_at is null and t.how in ('voicemail','text','none')), '[]'::jsonb)) order by k.step)
    from public.applicant_checkins k where k.applicant_id = a), '[]'::jsonb);
end $$;
create or replace function public.ap_checkin_times(p_step int, p_times text) returns void language plpgsql security definer set search_path = public as $$
declare w text := btrim(coalesce(p_times,''));
begin
  if length(w) < 3 then raise exception 'Tell us a few good days and times.'; end if;
  if length(w) > 300 then raise exception 'Please keep it a little shorter.'; end if;
  update public.applicant_checkins set best_times = w, best_at = now() where applicant_id = public.ap_my_id() and step = p_step and done_at is null;
  if not found then raise exception 'This check-in is already complete.'; end if;
end $$;
revoke all on function public.ap_checkin_add(uuid,int,text,timestamptz,text,text,text), public.ap_checkin_notyet(uuid), public.ap_checkin_undo(bigint,text), public.ap_checkin_answer(uuid,int,text), public.ap_my_checkins(uuid), public.ap_checkin_times(int,text) from public, anon;
grant execute on function public.ap_checkin_add(uuid,int,text,timestamptz,text,text,text), public.ap_checkin_notyet(uuid), public.ap_checkin_undo(bigint,text), public.ap_checkin_answer(uuid,int,text), public.ap_my_checkins(uuid), public.ap_checkin_times(int,text) to authenticated;

-- families already past a point when this starts
insert into public.applicant_checkins(applicant_id, step, ask)
select a.id, 1, lower(btrim(coalesce(a.source,''))) = 'binti' from public.applicants a
 where a.stage in ('inquiry','application','walkthrough','training','homestudy','final')
   and (select count(*) from public.applicant_items i where i.applicant_id = a.id and i.item in ('application','bgc') and i.status in ('submitted','approved')) = 2
on conflict do nothing;
insert into public.applicant_checkins(applicant_id, step)
select a.id, 2 from public.applicants a where a.stage in ('inquiry','application','walkthrough','training','homestudy','final')
   and exists (select 1 from public.applicant_items i where i.applicant_id = a.id and i.item = 'lead_walk1' and i.status = 'approved')
on conflict do nothing;
commit;
notify pgrst, 'reload schema';
select 'applicants-v19 ok' as done, count(*) filter (where step = 1) as at_one, count(*) filter (where ask) as to_ask, count(*) filter (where step = 2) as at_two from public.applicant_checkins;
