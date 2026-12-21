-- Dec 20, 2026 (Ms. Orr): background checks are run as soon as a family sends a background check consent, so nothing waits.
-- 1. The moment a family sends either background check consent (bgc or hmbgc), Ms. Orr and Haddie are emailed (apply-mail,
--    mode "bgc_ready"). bgc_alerted_at records that the email went out, so it goes once per sending.
-- 2. Staff click "Checks requested" on the Applicants page. That records the date and who did it.
-- 3. Not marked requested after one business day: it is in Haddie's morning email; after two, in Ms. Orr's.
-- If a family sends the form again (it was returned), a new email goes out only if the checks were not requested yet.
-- Run after drive-v2.sql. Adds columns and one function; nothing is removed.

alter table public.applicant_items add column if not exists bgc_alerted_at timestamptz;
alter table public.applicant_items add column if not exists bgc_requested_at timestamptz;
alter table public.applicant_items add column if not exists bgc_requested_name text;

create or replace function public.ap_bgc_resent() returns trigger language plpgsql set search_path = public as $$
begin
  if new.item in ('bgc','hmbgc') and new.status = 'submitted' and old.status is distinct from 'submitted' then
    new.bgc_alerted_at := null;
  end if;
  return new;
end $$;
drop trigger if exists ap_bgc_resent on public.applicant_items;
create trigger ap_bgc_resent before update on public.applicant_items for each row execute function public.ap_bgc_resent();

create or replace function public.ap_bgc_requested(p_id uuid, p_item text, p_undo boolean default false)
returns public.applicant_items language plpgsql security definer set search_path = public as $$
declare r public.applicant_items;
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can record this.'; end if;
  if p_item not in ('bgc','hmbgc') then raise exception 'Unknown item'; end if;
  update public.applicant_items
     set bgc_requested_at = case when p_undo then null else now() end,
         bgc_requested_name = case when p_undo then null else public.ap_reviewer_name(auth.uid()) end
   where applicant_id = p_id and item = p_item returning * into r;
  if r.applicant_id is null then raise exception 'That form has not been sent yet.'; end if;
  return r;
end $$;
revoke execute on function public.ap_bgc_requested(uuid,text,boolean) from public, anon;
grant execute on function public.ap_bgc_requested(uuid,text,boolean) to authenticated;

select 'applicants-v8 ok' as done,
  (select count(*) from public.applicant_items where item in ('bgc','hmbgc') and status in ('submitted','approved')) as consents_on_file;
