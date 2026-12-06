-- Dec 2026: placements v4. Staff choose whether the CANS is due 21 or 30 days after placement (it differs by SSCC and service package).
alter table public.placements add column if not exists cans_days int;
alter table public.placements drop constraint if exists placements_cans_ok;
alter table public.placements add constraint placements_cans_ok check (cans_days is null or cans_days in (21,30));
drop function if exists public.pl_extra(bigint,text,date,date);
create or replace function public.pl_extra(p_id bigint, p_type text, p_isp date, p_psych date, p_cans int) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  update public.placements set placement_type = nullif(p_type,''), isp_due = p_isp, psych_due = p_psych, cans_days = p_cans, updated_at = now() where id = p_id;
end $$;
revoke execute on function public.pl_extra(bigint,text,date,date,int) from public, anon;
grant execute on function public.pl_extra(bigint,text,date,date,int) to authenticated;

create or replace function public.pl_mine() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'child_name', p.child_name, 'child_dob', p.child_dob, 'placement_date', p.placement_date,
    'new_to_care', p.new_to_care, 'removal_date', p.removal_date, 'three_day_needed', p.three_day_needed, 'sscc', p.sscc, 't3c', p.t3c,
    'cw_name', p.cw_name, 'cw_phone', p.cw_phone, 'cw_email', p.cw_email, 'case_manager', p.case_manager, 'seven_day_at', p.seven_day_at,
    'placement_type', p.placement_type, 'isp_due', p.isp_due, 'psych_due', p.psych_due, 'cans_days', p.cans_days, 'service_level', p.service_level,
    'items', (select coalesce(jsonb_object_agg(i.item, jsonb_build_object('done_at', i.done_at, 'has_file', i.file_path is not null, 'note', i.note)), '{}'::jsonb)
              from public.placement_items i where i.placement_id = p.id)) order by p.placement_date desc), '[]'::jsonb)
  from public.placements p
  where public.pl_is_my_home(p.home_label) and p.discharge_date is null $$;

