-- Dec 20, 2026 (Ms. Orr): every applicant item shows who approved or returned it, and when.
-- The portal already records the reviewer's account; this adds their name so it can be shown,
-- filled in automatically whenever an item is reviewed, and for items reviewed before today.
-- Run after applicants-v6.sql. Nothing about any item's status changes.

alter table public.applicant_items add column if not exists reviewed_name text;

create or replace function public.ap_reviewer_name(p_uid uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(a.full_name),''), nullif(btrim(p.full_name),''), p.email)
    from public.profiles p left join public.approved_people a on a.email = lower(p.email) where p.id = p_uid limit 1 $$;
revoke all on function public.ap_reviewer_name(uuid) from public, anon, authenticated;

create or replace function public.ap_set_reviewer() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.reviewed_by is null then new.reviewed_name := null;
  elsif tg_op = 'INSERT' or new.reviewed_by is distinct from old.reviewed_by or new.reviewed_at is distinct from old.reviewed_at then
    new.reviewed_name := public.ap_reviewer_name(new.reviewed_by);
  end if;
  return new; end $$;
drop trigger if exists ap_set_reviewer on public.applicant_items;
create trigger ap_set_reviewer before insert or update on public.applicant_items for each row execute function public.ap_set_reviewer();

-- items reviewed before today (other triggers paused for this one-time fill, so it does not show as new activity)
set session_replication_role = replica;
update public.applicant_items set reviewed_name = public.ap_reviewer_name(reviewed_by) where reviewed_by is not null and reviewed_name is null;
set session_replication_role = origin;

select 'applicants-v7 ok' as done, (select count(*) from public.applicant_items where reviewed_name is not null) as items_with_reviewer;
