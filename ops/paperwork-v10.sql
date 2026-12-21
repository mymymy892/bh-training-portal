-- Dec 21, 2026 (Ms. Orr): Haddie could not save a CLASS date (12/17) for a closing dated 12/18. CLASS is often updated
-- before the closing or change takes effect, so a CLASS date may now be up to 90 days before the event date. Clearer messages.
-- Replaces public.pw_mark only. Run once in the Supabase SQL editor.
create or replace function public.pw_mark(p_id bigint, p_what text, p_date date, p_to text) returns void language plpgsql security definer set search_path = public as $$
declare w public.paperwork;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  select * into w from public.paperwork where id = p_id for update;
  if not found or w.status = 'cancelled' then raise exception 'Not found'; end if;
  if p_date is null then raise exception 'Add the date.'; end if;
  if p_date > public.pw_today() then raise exception 'That date is after today. Check the date.'; end if;
  -- CLASS is often updated before the closing or change takes effect, so a CLASS date up to 90 days before the event is fine
  if p_what = 'ccr' and p_date < w.event_date - 90 then raise exception 'That date is more than 90 days before the event (%). Check the date.', to_char(w.event_date,'MM/DD/YYYY'); end if;
  if p_what <> 'ccr' and p_date < w.event_date then raise exception 'That date is before the event (%). Check the date.', to_char(w.event_date,'MM/DD/YYYY'); end if;
  if p_what = 'provided' then
    if w.kind <> 'plan72' and w.status not in ('approved','on_file') then raise exception 'The document must be approved first.'; end if;
    if w.kind <> 'plan72' and w.status = 'approved' and p_date < (w.approved_at at time zone 'America/Chicago')::date then raise exception 'It cannot be given out before the day it was approved.'; end if;
    if coalesce(btrim(p_to),'') = '' then raise exception 'Add who received it.'; end if;
    update public.paperwork set provided_on = p_date, provided_to = left(btrim(p_to),200), provided_entered_at = now(), provided_entered_by = auth.uid() where id = p_id;
  elsif p_what = 'ccr' then
    update public.paperwork set ccr_on = p_date, ccr_entered_at = now(), ccr_entered_by = auth.uid() where id = p_id and ccr_due is not null;
    if not found then raise exception 'No report is needed for this document.'; end if;
  else raise exception 'Unknown step'; end if;
end $$;

select 'paperwork-v10 ok' as done;
