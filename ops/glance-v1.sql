-- Dec 9, 2026: Agency at a glance (Staff Dashboard, Today).
-- 1. A home matched for adoption only, not licensed to foster. Counted on its own, never with Active, Inactive or Applicant homes.
alter table public.approved_people add column if not exists adopt_matched boolean not null default false;
create or replace function public.set_home_matched(p_emails text[], p_flag boolean) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_flag is null then raise exception 'Choose yes or no.'; end if;
  update public.approved_people set adopt_matched = p_flag where access = 'caregiver' and email = any(p_emails) and adopt_matched is distinct from p_flag;
  get diagnostics n = row_count;
  return n;
end $$;
-- 2. Fill in a child's placement type, SSCC or level straight from the list, without touching anything else. Null leaves a field alone.
create or replace function public.pl_quick(p_id bigint, p_type text, p_sscc text, p_level text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_type is not null and p_type not in ('Foster','Kinship','Adoptive') then raise exception 'Choose Foster, Kinship or Adoptive.'; end if;
  if p_sscc is not null and p_sscc not in ('TFCN','OCOK','EMPOWER','DFPS','Texans Together','Other') then raise exception 'Choose an SSCC.'; end if;
  if p_level is not null and (btrim(p_level) = '' or length(p_level) > 80) then raise exception 'Enter the level or service package.'; end if;
  -- only fills a blank, so an old screen can never write over an answer saved since
  if exists (select 1 from public.placements where id = p_id and ((p_type is not null and coalesce(btrim(placement_type),'') <> '') or (p_sscc is not null and coalesce(btrim(sscc),'') <> '')
     or (p_level is not null and coalesce(btrim(service_level),'') <> ''))) then raise exception 'Someone already filled this in. Refresh the page.'; end if;
  update public.placements set placement_type = coalesce(p_type, placement_type), sscc = coalesce(p_sscc, sscc), service_level = coalesce(btrim(p_level), service_level), updated_at = now()
   where id = p_id and discharge_date is null;
  if not found then raise exception 'That placement is not open. Refresh the page.'; end if;
end $$;
revoke execute on function public.set_home_matched(text[], boolean), public.pl_quick(bigint, text, text, text) from public, anon;
grant execute on function public.set_home_matched(text[], boolean), public.pl_quick(bigint, text, text, text) to authenticated;
