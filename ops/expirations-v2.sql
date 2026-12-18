-- Staff can correct an expiration date or label (a typo, or a date read wrong from the card).
create or replace function public.exp_edit(p_id bigint, p_label text, p_expires date) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can edit these dates.'; end if;
  if p_expires is null then raise exception 'Enter the date.'; end if;
  if p_label is null or length(trim(p_label)) < 2 or length(p_label) > 200 then raise exception 'Enter what this is for.'; end if;
  update public.home_expirations set label = trim(p_label), expires_on = p_expires,
     reminded_at = case when p_expires > (now() at time zone 'America/Chicago')::date + 30 then null else reminded_at end
   where id = p_id and renewed_by is null;
  if not found then raise exception 'Not found.'; end if;
end $$;
revoke execute on function public.exp_edit(bigint, text, date) from public, anon;
grant execute on function public.exp_edit(bigint, text, date) to authenticated;

-- Staff can remove a row added by mistake (for example, a pet the family no longer has).
create or replace function public.exp_remove(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  delete from public.home_expirations where id = p_id;
end $$;
revoke execute on function public.exp_remove(bigint) from public, anon;
grant execute on function public.exp_remove(bigint) to authenticated;
notify pgrst, 'reload schema';
