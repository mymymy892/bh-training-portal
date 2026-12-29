-- Dec 29, 2026 (Ms. Orr): the case manager can ask for a change to a visit note even after it is approved and filed. She types the correction on
-- Visit Notes, the case note system writes a corrected draft, and that draft comes back to Ms. Orr to approve again. Every request is kept.
-- Also: a note approved from the email has no decision here, only done_how, so it stayed "writing" after it was filed. It now shows as approved.
create table if not exists public.case_note_changes (
  id bigint generated always as identity primary key, visit_id text not null, from_draft int not null, note text not null,
  asked_at timestamptz not null default now(), asked_by uuid, asked_name text, done_at timestamptz, new_draft int);
create unique index if not exists case_note_changes_one on public.case_note_changes(visit_id) where done_at is null;
alter table public.case_note_changes enable row level security;
revoke all on public.case_note_changes from public, anon, authenticated;
drop trigger if exists zz_audit on public.case_note_changes;
create trigger zz_audit after insert or update or delete on public.case_note_changes for each row execute function public.audit_row();

create or replace function public.cn_ask_change(p_visit text, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare d int; begin
  if not public.sp_can(true) then raise exception 'Not allowed'; end if;
  if length(btrim(coalesce(p_note,''))) < 10 then raise exception 'Say what needs to change.'; end if;
  select max(draft) into d from public.case_notes where visit_id = p_visit;
  if d is null then raise exception 'The finished note is not written yet. Open the note and correct it there.'; end if;
  if exists (select 1 from public.case_note_changes where visit_id = p_visit and done_at is null) then raise exception 'A change is already being made to this note.'; end if;
  insert into public.case_note_changes(visit_id, from_draft, note, asked_by, asked_name) values (p_visit, d, left(btrim(p_note),6000), auth.uid(), public.pw_me()); end $$;
-- the case note system reads the open requests, and closes one after the corrected draft is in the portal
create or replace function public.cn_changes(p_key text) returns jsonb language plpgsql security definer set search_path = public as $$ begin
  if not coalesce(public.pw_key_ok(p_key), false) then raise exception 'Not allowed'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'visit_id',visit_id,'from_draft',from_draft,'note',note,'asked_name',asked_name,'asked_at',asked_at) order by asked_at),'[]') from public.case_note_changes where done_at is null); end $$;
create or replace function public.cn_change_done(p_key text, p_id bigint, p_draft int) returns jsonb language plpgsql security definer set search_path = public as $$ begin
  if not coalesce(public.pw_key_ok(p_key), false) then raise exception 'Not allowed'; end if;
  update public.case_note_changes h set done_at = now(), new_draft = p_draft where id = p_id and done_at is null and p_draft > from_draft
    and exists (select 1 from public.case_notes c where c.visit_id = h.visit_id and c.draft = p_draft);
  if not found then raise exception 'The corrected draft is not in the portal yet, or this request is already closed.'; end if;
  return jsonb_build_object('closed', true); end $$;
create or replace function public.cn_decide(p_visit text, p_draft int, p_ok boolean, p_kind text, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if not p_ok and (coalesce(p_kind,'') not in ('fix','ask') or length(btrim(coalesce(p_note,''))) < 5) then raise exception 'Choose what should happen and describe the change.'; end if;
  if exists (select 1 from public.case_note_changes where visit_id = p_visit and done_at is null) then raise exception 'The case manager asked for a change to this note. A corrected version is on its way to you.'; end if;
  if exists (select 1 from public.case_notes where visit_id = p_visit and draft > p_draft) then raise exception 'A newer draft of this note is waiting. Open that one.'; end if;
  update public.case_notes set decision = case when p_ok then 'Approve' else 'Needs changes' end, change_kind = case when p_ok then null else p_kind end,
    decision_note = case when p_ok then null else left(btrim(p_note),2000) end, decided_at = now(), decided_by = auth.uid(), decided_name = public.pw_me()
   where visit_id = p_visit and draft = p_draft and done_at is null and decision is null;
  if not found then raise exception 'This note was already decided.'; end if;
end $$;
create or replace function public.visit_view() returns jsonb language plpgsql stable security definer set search_path = public as $$ begin
  if not public.sp_can(false) then raise exception 'Not allowed'; end if;
  return jsonb_build_object('synced',(select to_jsonb(s) - 'id' from public.visit_note_sync s),
    'rows',(select coalesce(jsonb_agg(to_jsonb(v) - 'synced_at' || jsonb_build_object('state', case when x.id is not null then 'changes' when v.state in ('writing','signoff','approved') and c.decision is null and c.done_at is null and c.visit_id is not null then 'approval'
        when c.decision = 'Approve' or (c.decision is null and c.done_how = 'Approved and filed') then 'approved' when c.decision is not null and c.done_at is null then 'changes' else v.state end, 'case_manager', p.case_manager, 'draft', c.draft, 'asked', x.id is not null,
        'changes', (select jsonb_agg(jsonb_build_object('note', h.note, 'by', h.asked_name, 'at', h.asked_at, 'done', h.done_at) order by h.asked_at desc) from public.case_note_changes h where h.visit_id = v.visit_id)) order by v.visit_at, v.home, v.child),'[]')
      from public.visit_notes v left join public.placements p on p.id = v.placement_id
      left join lateral (select * from public.case_notes c where c.visit_id = v.visit_id order by draft desc limit 1) c on true
      left join public.case_note_changes x on x.visit_id = v.visit_id and x.done_at is null)); end $$;
revoke all on function public.cn_ask_change(text,text), public.cn_changes(text), public.cn_change_done(text,bigint,int), public.cn_decide(text,int,boolean,text,text), public.visit_view() from public, anon;
grant execute on function public.cn_ask_change(text,text), public.cn_decide(text,int,boolean,text,text), public.visit_view() to authenticated;
grant execute on function public.cn_changes(text), public.cn_change_done(text,bigint,int) to anon;
select 'visit-notes-v2 ok' as done;
