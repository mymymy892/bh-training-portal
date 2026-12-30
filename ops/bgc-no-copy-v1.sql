-- Dec 29, 2026 (Ms. Orr): "Checks submitted" can be recorded without the copy of the submission, with the reason why.
-- It stays on Ms. Orr's list until the copy is added or leadership says it is okay without it. The eligibility letter step does not change.
begin;
alter table public.applicant_items add column if not exists bgc_nocopy jsonb;
alter table public.applicant_invites add column if not exists bgc_nocopy jsonb;
alter table public.home_people add column if not exists bgc_nocopy jsonb;
grant select (bgc_nocopy) on public.home_people to authenticated;

create or replace function public.bgc_no_copy(p_kind text, p_id uuid, p_item text, p_on date, p_why text) returns void language plpgsql security definer set search_path = public as $$
declare w text := btrim(coalesce(p_why,'')); t date := (now() at time zone 'America/Chicago')::date; who text := public.ap_reviewer_name(auth.uid()); j jsonb; ap uuid; hm uuid; n int;
begin
  if p_kind not in ('item','person','helper') then raise exception 'Unknown record.'; end if;
  if public.can_area('edit', case when p_kind = 'helper' then 'families' else 'applicants' end) is not true then raise exception 'Only Benevolent House staff can record this.'; end if;
  if p_on is null then raise exception 'Add the date the checks were submitted.'; end if;
  if p_on > t then raise exception 'That date is after today. Check the date.'; end if;
  if p_on < t - 1830 then raise exception 'That date is more than 5 years ago. Check the date.'; end if;
  if length(w) < 4 then raise exception 'Say why there is no copy.'; end if;
  j := jsonb_build_object('why', left(w,400), 'by', who, 'at', now());
  if p_kind = 'item' then
    if p_item not in ('bgc','hmbgc') then raise exception 'Unknown item'; end if;
    update public.applicant_items set bgc_requested_at = coalesce(bgc_requested_at, now()), bgc_requested_on = p_on, bgc_requested_name = coalesce(bgc_requested_name, who), bgc_nocopy = j
     where applicant_id = p_id and item = p_item and status in ('submitted','approved') and cardinality(bgc_req_files) = 0;
  elsif p_kind = 'person' then
    update public.applicant_invites set bgc_requested_at = now(), bgc_requested_on = p_on, bgc_requested_name = who, bgc_nocopy = j
     where id = p_id and kind = 'bgc_person' and status = 'completed' and bgc_requested_at is null;
  else
    update public.home_people set bgc_requested_at = now(), bgc_requested_on = p_on, bgc_requested_name = who, bgc_nocopy = j
     where id = p_id and status = 'completed' and ended_at is null and bgc_requested_at is null;
  end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'This could not be recorded. The form may not be in yet, or this was already recorded. Refresh the page.'; end if;
end $$;

-- the copy turned up later
create or replace function public.bgc_add_copy(p_kind text, p_id uuid, p_files text[]) returns void language plpgsql security definer set search_path = public as $$
declare v public.applicant_invites; r public.home_people; f text; pre text;
begin
  if p_kind not in ('person','helper') then raise exception 'Unknown record.'; end if;
  if public.can_area('edit', case when p_kind = 'helper' then 'families' else 'applicants' end) is not true then raise exception 'Only Benevolent House staff can record this.'; end if;
  if coalesce(cardinality(p_files),0) = 0 then raise exception 'Upload the copy of the submission.'; end if;
  if p_kind = 'person' then
    select * into v from public.applicant_invites where id = p_id and kind = 'bgc_person' and bgc_requested_at is not null and cardinality(bgc_req_files) = 0 for update;
    if v.id is null then raise exception 'This already has a copy, or the checks are not recorded yet. Refresh the page.'; end if;
    pre := 'staff/' || v.applicant_id::text || '/%';
  else
    select * into r from public.home_people where id = p_id and bgc_requested_at is not null and cardinality(bgc_req_files) = 0 for update;
    if r.id is null then raise exception 'This already has a copy, or the checks are not recorded yet. Refresh the page.'; end if;
    pre := 'staff/home/' || r.id::text || '/%';
  end if;
  foreach f in array p_files loop
    if f not like pre or not exists (select 1 from storage.objects where bucket_id = 'applicants' and name = f) then raise exception 'Upload the file again.'; end if;
  end loop;
  if p_kind = 'person' then
    update public.applicant_invites set bgc_req_files = p_files where id = v.id;
    insert into public.applicant_docs (applicant_id, kind, title, received_on, files, uploaded_name)
    values (v.applicant_id, 'other', left('Background check submission: ' || v.name, 160), v.bgc_requested_on, p_files, public.ap_reviewer_name(auth.uid()));
  else
    update public.home_people set bgc_req_files = p_files, checks_filed_at = null where id = r.id;
  end if;
end $$;

-- leadership: okay without the copy
create or replace function public.bgc_copy_ok(p_kind text, p_id uuid, p_item text, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare j jsonb := jsonb_build_object('ok_by', public.ap_reviewer_name(auth.uid()), 'ok_at', now(), 'ok_note', left(btrim(coalesce(p_note,'')),400)); n int;
begin
  if not coalesce(public.bh_is_lead(), false) then raise exception 'Only leadership can do this.'; end if;
  if p_kind = 'item' then update public.applicant_items set bgc_nocopy = bgc_nocopy || j where applicant_id = p_id and item = p_item and bgc_nocopy is not null;
  elsif p_kind = 'person' then update public.applicant_invites set bgc_nocopy = bgc_nocopy || j where id = p_id and bgc_nocopy is not null;
  elsif p_kind = 'helper' then update public.home_people set bgc_nocopy = bgc_nocopy || j where id = p_id and bgc_nocopy is not null;
  else raise exception 'Unknown record.'; end if;
  get diagnostics n = row_count; if n = 0 then raise exception 'That was not found. Refresh the page.'; end if;
end $$;
revoke all on function public.bgc_no_copy(text,uuid,text,date,text), public.bgc_add_copy(text,uuid,text[]), public.bgc_copy_ok(text,uuid,text,text) from public, anon;
grant execute on function public.bgc_no_copy(text,uuid,text,date,text), public.bgc_add_copy(text,uuid,text[]), public.bgc_copy_ok(text,uuid,text,text) to authenticated;
commit;
notify pgrst, 'reload schema';
select 'bgc-no-copy ok' as done;
