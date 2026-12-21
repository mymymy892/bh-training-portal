-- Dec 21, 2026 (Ms. Orr): "Checks requested" now records the date the checks were submitted and the printed copy of the
-- submission, uploaded right there. The copy is saved to the family's Drive folder (Background checks) by the hourly task.
-- Replaces ap_bgc_requested with a version that takes the date and the uploaded copies. Run after applicants-v8.sql.

alter table public.applicant_items add column if not exists bgc_requested_on date;
alter table public.applicant_items add column if not exists bgc_req_files text[] not null default '{}';
alter table public.applicant_items add column if not exists bgc_req_filed_at timestamptz;

drop function if exists public.ap_bgc_requested(uuid,text,boolean);
create or replace function public.ap_bgc_requested(p_id uuid, p_item text, p_undo boolean default false, p_on date default null, p_files text[] default '{}')
returns public.applicant_items language plpgsql security definer set search_path = public as $$
declare r public.applicant_items; f text;
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can record this.'; end if;
  if p_item not in ('bgc','hmbgc') then raise exception 'Unknown item'; end if;
  if not p_undo then
    if p_on is null then raise exception 'Add the date the checks were submitted.'; end if;
    if p_on > (now() at time zone 'America/Chicago')::date then raise exception 'That date is after today. Check the date.'; end if;
    if p_on < (now() at time zone 'America/Chicago')::date - 120 then raise exception 'That date is more than 120 days ago. Check the date.'; end if;
    if coalesce(array_length(p_files,1),0) = 0 then raise exception 'Upload the copy of the submission.'; end if;
    foreach f in array p_files loop
      if f not like 'staff/' || p_id::text || '/%' or not exists (select 1 from storage.objects where bucket_id = 'applicants' and name = f) then
        raise exception 'Upload the file again.';
      end if;
    end loop;
  end if;
  update public.applicant_items
     set bgc_requested_at = case when p_undo then null else now() end,
         bgc_requested_on = case when p_undo then null else p_on end,
         bgc_requested_name = case when p_undo then null else public.ap_reviewer_name(auth.uid()) end,
         bgc_req_files = case when p_undo then '{}' else p_files end,
         bgc_req_filed_at = null
   where applicant_id = p_id and item = p_item returning * into r;
  if r.applicant_id is null then raise exception 'That form has not been sent yet.'; end if;
  return r;
end $$;
revoke execute on function public.ap_bgc_requested(uuid,text,boolean,date,text[]) from public, anon;
grant execute on function public.ap_bgc_requested(uuid,text,boolean,date,text[]) to authenticated;

select 'applicants-v9 ok' as done;
