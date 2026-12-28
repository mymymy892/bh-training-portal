-- Dec 28, 2026 (Ms. Orr): 1) each opening has the home's county, so only children in our region match. 2) Tasks on Needs attention:
-- leadership adds one for a staff member, it stays until that person checks it off, and leadership sees who finished it and when.
begin;
alter table public.home_openings add column if not exists county text not null default '';
-- each home's county was filled in from the Trackers directly in the database. Family names never go in these files, because this folder is public.
create or replace function public.openings_save(p_rows jsonb) returns int language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0; begin
  if not public.rf_can('edit') then raise exception 'Not allowed'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if not exists (select 1 from public.approved_people where home_label = r->>'home_label' and access = 'caregiver') then raise exception 'Choose a home.'; end if;
    insert into public.home_openings as h (home_label, beds, age_min, age_max, gender, county, note, confirmed_at, confirmed_by, confirmed_name)
      values (r->>'home_label', (r->>'beds')::int, (r->>'age_min')::int, (r->>'age_max')::int, r->>'gender', left(btrim(coalesce(r->>'county','')),40), left(btrim(coalesce(r->>'note','')),200), now(), auth.uid(), public.rf_name())
      on conflict (home_label) do update set beds = excluded.beds, age_min = excluded.age_min, age_max = excluded.age_max, gender = excluded.gender, county = coalesce(nullif(excluded.county,''), h.county), note = excluded.note, confirmed_at = now(), confirmed_by = excluded.confirmed_by, confirmed_name = excluded.confirmed_name;
    n := n + 1;
  end loop; return n; end $$;


create table if not exists public.staff_tasks (id bigint generated always as identity primary key, for_email text not null, title text not null check (length(btrim(title)) between 3 and 160), details text not null default '' check (length(details) <= 2000), go text not null default '', due_on date,
  added_at timestamptz not null default now(), added_by uuid, added_name text, done_at timestamptz, done_by uuid, done_name text, done_note text check (length(done_note) <= 600), removed_at timestamptz, removed_name text);
alter table public.staff_tasks enable row level security; revoke all on public.staff_tasks from public, anon, authenticated; grant select on public.staff_tasks to authenticated;
drop policy if exists staff_tasks_read on public.staff_tasks; create policy staff_tasks_read on public.staff_tasks for select to authenticated using ((select public.bh_is_lead()) or lower(for_email) = lower((select auth.email())));
create or replace function public.task_add(p_for text, p_title text, p_details text, p_due date) returns bigint language plpgsql security definer set search_path = public as $$
declare n bigint; begin if not coalesce(public.bh_is_lead(), false) then raise exception 'Only Ms. Orr or Mr. Orr can add a task.'; end if;
  if not exists (select 1 from public.approved_people where lower(email) = lower(p_for) and active and access in ('staff','leadership')) then raise exception 'Choose a staff member.'; end if;
  if length(btrim(coalesce(p_title,''))) < 3 then raise exception 'Write what needs to be done.'; end if;
  insert into public.staff_tasks(for_email, title, details, due_on, added_by, added_name) values (lower(p_for), left(btrim(p_title),160), left(btrim(coalesce(p_details,'')),2000), p_due, auth.uid(), public.rf_name()) returning id into n; return n; end $$;
create or replace function public.task_done(p_id bigint, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin update public.staff_tasks set done_at = now(), done_by = auth.uid(), done_name = public.rf_name(), done_note = nullif(left(btrim(coalesce(p_note,'')),600),'') where id = p_id and done_at is null and removed_at is null and lower(for_email) = lower(auth.email());
  if not found then raise exception 'Only the person it is for can check this off.'; end if; end $$;
create or replace function public.task_remove(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin if not coalesce(public.bh_is_lead(), false) then raise exception 'Not allowed'; end if; update public.staff_tasks set removed_at = now(), removed_name = public.rf_name() where id = p_id and done_at is null and removed_at is null; if not found then raise exception 'This one is already finished.'; end if; end $$;
revoke execute on function public.task_add(text,text,text,date), public.task_done(bigint,text), public.task_remove(bigint) from public, anon; grant execute on function public.task_add(text,text,text,date), public.task_done(bigint,text), public.task_remove(bigint) to authenticated;
drop trigger if exists zz_audit on public.staff_tasks; create trigger zz_audit after insert or update or delete on public.staff_tasks for each row execute function public.audit_row();
commit; notify pgrst, 'reload schema';
select (select count(*) from public.home_openings where county <> '') counties, (select count(*) from public.staff_tasks) tasks;
