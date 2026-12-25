-- Dec 24, 2026 (Ms. Orr): homeowner's or renter's insurance is not required by 26 TAC Chapter 749, so it is no longer asked for
-- on the application, tracked as a renewal, or shown to families. Copies already received stay where they are.
-- Dates applicants entered are kept in a private history table, not lost.
create table if not exists public.home_expirations_retired (like public.home_expirations, retired_at timestamptz not null default now(), retired_why text);
alter table public.home_expirations_retired enable row level security;
revoke all on public.home_expirations_retired from anon, authenticated;
grant all on public.home_expirations_retired to service_role;
do $$ declare cols text; begin
  select string_agg(quote_ident(column_name), ',') into cols from information_schema.columns where table_schema='public' and table_name='home_expirations';
  execute format('insert into public.home_expirations_retired(%s, retired_why) select %s, ''Home insurance no longer collected'' from public.home_expirations where item = ''up_home_ins''', cols, cols);
  delete from public.home_expirations where item = 'up_home_ins';
end $$;
-- the nightly copy of the Trackers can no longer bring it back
create or replace function public.skip_home_ins() returns trigger language plpgsql set search_path = public as $$
begin if new.item ~* 'home\s*-?\s*owner|renter|up_home_ins' then return null; end if; return new; end $$;
drop trigger if exists skip_home_ins on public.family_docs;
create trigger skip_home_ins before insert on public.family_docs for each row execute function public.skip_home_ins();
drop trigger if exists skip_home_ins on public.home_doc_dates;
create trigger skip_home_ins before insert on public.home_doc_dates for each row execute function public.skip_home_ins();
drop trigger if exists skip_home_ins on public.home_expirations;
create trigger skip_home_ins before insert on public.home_expirations for each row execute function public.skip_home_ins();
delete from public.family_docs where item ~* 'home\s*-?\s*owner|renter';
delete from public.home_doc_dates where item ~* 'home\s*-?\s*owner|renter';
-- drop it from the live rules (application list, "not applicable", dates, and what must be done before Verified)
do $$ declare r record; f text; g text; begin
  for r in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' and p.proname <> 'skip_home_ins' and p.prosrc like '%up_home_ins%' loop
    f := pg_get_functiondef(r.oid);
    g := replace(replace(replace(f, $q$['up_home_ins','Homeowner''s or renter''s insurance'],$q$, ''), $q$'up_home_ins',$q$, ''), $q$,'up_home_ins'$q$, '');
    if g like '%up_home_ins%' then raise exception 'Check % by hand', r.proname; end if;
    execute g;
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'no-home-insurance ok' as result,
  (select count(*) from public.home_expirations_retired) as kept_dates,
  (select count(*) from public.family_docs where item ~* 'owner|renter') as family_left,
  (select count(*) from public.home_doc_dates where item ~* 'owner|renter') as staff_left,
  (select count(*) from public.home_expirations where item = 'up_home_ins') as app_left,
  (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosrc like '%up_home_ins%' and p.proname <> 'skip_home_ins') as rules_left;
