-- Dec 21, 2026 (Ms. Orr): the Settings page, step 1. Leadership only. Nobody's access changes when this is run.
-- One switch at a time, so two people working at once cannot undo each other's change. Every change is in the permanent log.
create or replace function public.settings_perm(p_email text, p_perm text, p_on boolean) returns text[] language plpgsql security definer set search_path = public as $$
declare r public.approved_people; n text[];
begin
  if not coalesce(public.bh_is_lead(), false) then raise exception 'Only Ms. Orr or Mr. Orr can change this.'; end if;
  if p_perm is null or p_on is null or not (p_perm = any(array['view_training','record_trainings','manage_families','print_records','onboarding'])) then raise exception 'Unknown switch.'; end if;
  select * into r from public.approved_people where lower(email) = lower(p_email) for update;
  if not found or r.access <> 'staff' then raise exception 'Switches are only for staff.'; end if;
  n := array_remove(coalesce(r.permissions, '{}'), p_perm);
  if p_on then n := n || p_perm; end if;
  update public.approved_people set permissions = n where email = r.email;
  return n;
end $$;
create or replace function public.settings_text(p_key text, p_value text) returns void language plpgsql security definer set search_path = public as $$
declare v text := btrim(coalesce(p_value,''));
begin
  if not coalesce(public.bh_is_lead(), false) then raise exception 'Only Ms. Orr or Mr. Orr can change this.'; end if;
  if length(v) > 300 then raise exception 'Keep it under 300 characters.'; end if;
  if p_key = 'after_hours' then update public.portal_settings set value = v, updated_at = now() where key = p_key;
  elsif p_key = 'ceo_cell' then update public.ob_settings set value = v, updated_at = now() where key = p_key;
  else raise exception 'Unknown setting.'; end if;
  if not found then raise exception 'That setting was not found.'; end if;
end $$;
-- who changed staff access or a setting, newest first
create or replace function public.settings_history() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.bh_is_lead(), false) then raise exception 'Not allowed'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.at desc) from (
    select a.at, a.actor_name, a.tbl, a.op, coalesce(a.new_row->>'full_name', a.old_row->>'full_name', a.new_row->>'email', a.old_row->>'email') person, coalesce(a.new_row->>'key', a.old_row->>'key') key,
      a.old_row->'permissions' old_perms, a.new_row->'permissions' new_perms, a.old_row->>'access' old_access, a.new_row->>'access' new_access,
      a.old_row->>'active' old_active, a.new_row->>'active' new_active, a.new_row->>'notices_on' notices_on
    from public.audit_log a
    where a.tbl in ('paperwork_settings','portal_settings','ob_settings','reminder_settings')
       or (a.tbl = 'approved_people' and (a.old_row->>'access' in ('staff','leadership') or a.new_row->>'access' in ('staff','leadership'))
           and (a.op <> 'update' or a.changed && array['permissions','access','active']))
    order by a.at desc limit 60) x), '[]'::jsonb);
end $$;
create or replace trigger zz_audit after insert or update or delete on public.ob_settings for each row execute function public.audit_row();
revoke execute on function public.settings_perm(text,text,boolean), public.settings_text(text,text), public.settings_history() from public, anon;
grant execute on function public.settings_perm(text,text,boolean), public.settings_text(text,text), public.settings_history() to authenticated;
notify pgrst, 'reload schema';
select 'settings ok' as done;
