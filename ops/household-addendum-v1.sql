-- A family added a household member (Ms. Orr, Dec 23, 2026): stays on Haddie's Needs attention list until an addendum is started for the
-- home, or staff say why one is not needed. home_people already keeps every change in the activity history (zz_audit).
alter table public.home_people add column if not exists addendum_ok_at timestamptz, add column if not exists addendum_ok_name text, add column if not exists addendum_ok_note text check (length(addendum_ok_note) <= 300);
grant select (addendum_ok_at, addendum_ok_name, addendum_ok_note) on public.home_people to authenticated;
create or replace function public.hp_no_addendum(p_id uuid, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.can_area('edit','families'), false) then raise exception 'Not allowed'; end if;
  if length(btrim(coalesce(p_note,''))) < 4 then raise exception 'Add a short reason.'; end if;
  update public.home_people set addendum_ok_at = now(), addendum_ok_note = left(btrim(p_note),300), addendum_ok_name = coalesce((select nullif(btrim(full_name),'') from public.profiles where id = auth.uid()),'Staff')
    where id = p_id and role = 'Household member' and addendum_ok_at is null;
  if not found then raise exception 'This was already answered. Refresh the page.'; end if;
end $$;
revoke all on function public.hp_no_addendum(uuid,text) from public, anon, authenticated;
grant execute on function public.hp_no_addendum(uuid,text) to authenticated;
