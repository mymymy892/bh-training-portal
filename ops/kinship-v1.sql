-- Dec 11, 2026: Kinship marker for homes (any status), set like Adoption motivated.
-- A trait, not a status and not the caregiver type: it does not change which trainings a caregiver needs.
alter table public.approved_people add column if not exists kinship boolean not null default false;

create or replace function public.set_home_kinship(p_emails text[], p_flag boolean) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_flag is null then raise exception 'Choose yes or no.'; end if;
  update public.approved_people set kinship = p_flag where access = 'caregiver' and email = any(p_emails) and kinship is distinct from p_flag;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.set_home_kinship(text[], boolean) from public, anon;
grant execute on function public.set_home_kinship(text[], boolean) to authenticated;
