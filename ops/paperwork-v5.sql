-- Dec 12, 2026 (Ms. Orr): a summary leadership reopens goes straight to be finalized, so the case manager does not re-enter anything.
-- Her answers stay as they are. The reason typed when reopening goes to the writer as the change to make.
-- Other documents reopen to the case manager as before. Run after paperwork-v4.sql.
create or replace function public.pw_lead(p_id bigint, p_what text, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_note),'') = '' then raise exception 'Add the reason.'; end if;
  if p_what = 'reopen' then
    update public.paperwork set status = case when kind in ('closing','transfer','discharge') and not uploaded and status = 'approved' and saved_at is not null then 'writing' else 'changes' end,
      review_note = left(btrim(p_note),1000), approved_at = null, approved_by = null, approved_name = null, closed_at = null, closed_by = null, closed_note = null, by_system = false, alert = null,
      provided_on = null, provided_to = null, provided_entered_at = null, provided_entered_by = null
     where id = p_id and status in ('approved','on_file','cancelled');
  elsif p_what = 'cancel' then
    update public.paperwork set status = 'cancelled', closed_note = left(btrim(p_note),500), closed_at = now(), closed_by = auth.uid()
     where id = p_id and status not in ('approved','cancelled');
  else raise exception 'Unknown step'; end if;
  if not found then raise exception 'That step does not apply to this document.'; end if;
  if p_what = 'cancel' then perform public.pw_untransfer(p_id); end if;
end $$;

-- One discharge summary that was approved and filed before finalizing existed is reopened to be finalized.
-- It keeps the case manager's answers; the earlier Drive copy stays where it is and the new signed copy is filed beside it.
update public.paperwork set status = 'writing', approved_at = null, approved_by = null, approved_name = null, alert = null,
  review_note = null
 where id = 3 and kind = 'discharge' and status = 'approved' and doc is null and not uploaded;

select 'paperwork-v5 ok' as done, (select status from public.paperwork where id = 3) as elizabeth_discharge_status;
