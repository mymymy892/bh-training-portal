-- Dec 21, 2026 (Ms. Orr): forms and ID copies from "People in your home and approved helpers" are also saved to the family's Google Drive folder,
-- by the same scheduled task that saves the home verification reports. These columns record what was saved. Run after home-people-v1.sql.
alter table public.home_people add column if not exists form_filed_at timestamptz;
alter table public.home_people add column if not exists checks_filed_at timestamptz;
alter table public.home_people add column if not exists filed_where text;
grant select (form_filed_at, checks_filed_at, filed_where) on public.home_people to authenticated;
create or replace function public.hp_refile() returns trigger language plpgsql set search_path = public as $$
begin
  if new.bgc_requested_at is distinct from old.bgc_requested_at then new.checks_filed_at := null; end if;   -- a new submission copy is saved again
  return new;
end $$;
drop trigger if exists hp_refile on public.home_people;
create trigger hp_refile before update on public.home_people for each row execute function public.hp_refile();
select 'home-people-v2 ok' as done, has_column_privilege('authenticated','public.home_people','form_filed_at','select') as page_ok, has_column_privilege('authenticated','public.home_people','token','select') as page_sees_link;
