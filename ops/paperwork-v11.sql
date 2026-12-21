-- Dec 21, 2026 (Ms. Orr): a home going from Inactive back to Active opens its home study addendum in Paperwork by itself,
-- with the reason already filled in. Going forward only: homes that returned to Active before this ran are not touched.
alter table public.paperwork add column if not exists auto boolean not null default false;   -- opened by a status change, not started by staff

create or replace function public.pw_on_active() returns trigger language plpgsql security definer set search_path = public as $$
declare was text := coalesce(old.standing,'Active'); now_ text := coalesce(new.standing,'Active'); d date := coalesce(new.standing_since, public.pw_today());
  why constant text := 'Return to active from inactive'; nid bigint; i date;
begin
  begin
    if new.access is distinct from 'caregiver' or new.alias_of is not null or coalesce(new.caregiver_type,'') = 'Contracted Provider' or coalesce(new.home_label,'') = '' then return null; end if;
    if was = 'Inactive' and now_ = 'Active' and d >= date '2026-12-01' then
      perform pg_advisory_xact_lock(hashtext('pw_on_active:' || new.home_label));   -- both caregivers change together: one addendum per home
      if exists (select 1 from public.paperwork where kind = 'addendum' and home_label = new.home_label and data->>'reason' = why
           and ((status not in ('cancelled','approved','on_file') and abs(event_date - d) <= 14) or (status in ('approved','on_file') and event_date = d))) then return null; end if;
      nid := public.pw_open('addendum', new.home_label, null, d);
      -- a status entered after the fact still gets three business days for the information
      i := greatest(public.pw_info('addendum', d), public.pw_bizadd(public.pw_today(), 3));
      update public.paperwork set auto = true, data = jsonb_build_object('reason', why, 'ccr', 'Yes'), info_due = i, final_due = greatest(final_due, i) where id = nid;
    elsif was = 'Active' and now_ = 'Inactive' then
      -- the change to Active was a mistake and was put back within a day, before anyone worked on the addendum
      update public.paperwork set status = 'cancelled', by_system = true, closed_note = 'The home was changed back to Inactive', closed_at = now(), closed_by = auth.uid()
       where kind = 'addendum' and home_label = new.home_label and auto and status = 'needs_info' and saved_at is null and ccr_on is null and flag_at is null and opened_at > now() - interval '1 day';
    elsif was = 'Active' and now_ = 'Active' and new.standing_since is distinct from old.standing_since and new.standing_since is not null then
      i := greatest(public.pw_info('addendum', d), public.pw_bizadd(public.pw_today(), 3));
      update public.paperwork set event_date = d, info_due = i, final_due = greatest(public.pw_final('addendum', d, false), i),
             ccr_due = case when ccr_due is null or ccr_on is not null then ccr_due else public.pw_bizadd(d, 2) end
       where kind = 'addendum' and home_label = new.home_label and auto and event_date = old.standing_since and status in ('needs_info','changes');
    end if;
  exception when others then raise warning 'pw_on_active: %', sqlerrm;   -- never blocks the status change being saved
  end;
  return null;
end $$;
revoke execute on function public.pw_on_active() from public, anon, authenticated;
create or replace trigger pw_on_active after update of standing, standing_since on public.approved_people for each row execute function public.pw_on_active();
notify pgrst, 'reload schema';
select 'paperwork-v11 ok' as done;
