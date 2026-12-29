-- Dec 29, 2026 (Haddie, Ms. Orr): calls with an applicant family can carry the date of the next planned call, and a call can be corrected.
-- A correction keeps the earlier wording, who changed it and when. Every other staff note still cannot be edited.
begin;
alter table public.staff_notes add column if not exists next_on date, add column if not exists edits jsonb not null default '[]';

create or replace function public.sn_call_date(p_next date) returns void language plpgsql stable set search_path = public as $$
declare d date := (now() at time zone 'America/Chicago')::date;
begin
  if p_next is null then return; end if;
  if p_next < d then raise exception 'The next call date has already passed. Choose today or later.'; end if;
  if p_next > d + 30 then raise exception 'Choose a next call date within 30 days.'; end if;
end $$;
revoke all on function public.sn_call_date(date) from public, anon, authenticated;

create or replace function public.sn_call_add(p_ref text, p_home text, p_note text, p_next date) returns void language plpgsql security definer set search_path = public as $$
declare t text := btrim(coalesce(p_note,''));
begin
  if not coalesce(public.sn_can('edit','applicant'), false) then raise exception 'Your account cannot record calls.'; end if;
  if not exists (select 1 from public.applicants where id::text = btrim(p_ref)) then raise exception 'That family was not found. Refresh the page and try again.'; end if;
  if length(t) < 2 then raise exception 'Write about the call first.'; end if;
  if length(t) > 1500 then raise exception 'That note is too long. Please keep it under 1,500 characters.'; end if;
  if t ~ '^Next planned call' and p_next is null then raise exception 'Choose the date of the next call.'; end if;
  perform public.sn_call_date(p_next);
  insert into public.staff_notes (scope, ref, topic, title, home_key, note, next_on, added_by, added_name)
  values ('applicant', btrim(p_ref), 'call', 'Call to the family', left(coalesce(p_home,''),120), t, p_next, auth.uid(), public.ap_reviewer_name(auth.uid()));
end $$;

create or replace function public.sn_call_edit(p_id bigint, p_note text, p_next date) returns void language plpgsql security definer set search_path = public as $$
declare n public.staff_notes; t text := btrim(coalesce(p_note,''));
begin
  if not coalesce(public.sn_can('edit','applicant'), false) then raise exception 'Your account cannot edit calls.'; end if;
  select * into n from public.staff_notes where id = p_id and scope = 'applicant' and topic = 'call' for update;
  if n.id is null then raise exception 'That call was not found.'; end if;
  if n.added_by is distinct from auth.uid() and not coalesce(public.bh_is_lead(), false) then raise exception 'Only the person who recorded this call, or leadership, can edit it.'; end if;
  if length(t) < 2 then raise exception 'Write about the call first.'; end if;
  if length(t) > 1500 then raise exception 'That note is too long. Please keep it under 1,500 characters.'; end if;
  if t ~ '^Next planned call' and p_next is null then raise exception 'Choose the date of the next call.'; end if;
  if t = n.note and p_next is not distinct from n.next_on then raise exception 'Nothing was changed.'; end if;
  if p_next is distinct from n.next_on then perform public.sn_call_date(p_next); end if;
  update public.staff_notes set note = t, next_on = p_next,
    edits = edits || jsonb_build_array(jsonb_build_object('note', n.note, 'next_on', n.next_on, 'at', now(), 'by', public.ap_reviewer_name(auth.uid()))) where id = p_id;
end $$;
revoke all on function public.sn_call_add(text,text,text,date), public.sn_call_edit(bigint,text,date) from public, anon;
grant execute on function public.sn_call_add(text,text,text,date), public.sn_call_edit(bigint,text,date) to authenticated;
commit;
notify pgrst, 'reload schema';
select 'staff-notes-v2 ok' as done;
