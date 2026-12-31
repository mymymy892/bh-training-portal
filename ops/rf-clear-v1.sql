-- Dec 30, 2026 (Haddie, through Ms. Orr): clear an email that was not a referral from the bottom of the Referrals page, or put it back.
-- Only emails already set aside can be cleared. A real referral still needs an answer. Nothing is deleted.
create or replace function public.rf_clear(p_id bigint, p_back boolean default false) returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.rf_can('edit'), false) then raise exception 'Not allowed'; end if;
  update public.referrals set history = coalesce(history,'[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', now(), 'by', public.rf_name(), 'did', case when p_back then 'put back' else 'cleared' end)) where id = p_id and status = 'skipped';
  if not found then raise exception 'This one changed. Refresh the page.'; end if;
end $$;
revoke all on function public.rf_clear(bigint,boolean) from public, anon; grant execute on function public.rf_clear(bigint,boolean) to authenticated;
notify pgrst, 'reload schema';
select 'rf-clear-v1 ok' as done;
