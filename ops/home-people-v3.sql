-- Dec 21, 2026 (Ms. Orr): the eligibility letter is uploaded when staff record the result, and saved to the family's Drive folder with the rest.
-- Run after home-people-v2.sql.
begin;
alter table public.home_people add column if not exists result_files text[] not null default '{}';
alter table public.home_people add column if not exists result_at timestamptz;
alter table public.home_people add column if not exists result_filed_at timestamptz;
grant select (result_files, result_at, result_filed_at) on public.home_people to authenticated;

create or replace function public.hp_refile() returns trigger language plpgsql set search_path = public as $$
begin
  if new.bgc_requested_at is distinct from old.bgc_requested_at then new.checks_filed_at := null; end if;   -- a new copy is saved again
  if new.result_at is distinct from old.result_at then new.result_filed_at := null; end if;
  return new;
end $$;

create or replace function public.hp_letters_ok(p_id uuid, p_files text[]) returns void language plpgsql stable security definer set search_path = public as $$
declare f text;
begin
  if cardinality(p_files) > 10 then raise exception 'Upload at most 10 files.'; end if;
  foreach f in array p_files loop
    if f not like 'staff/home/' || p_id::text || '/%' or not exists (select 1 from storage.objects where bucket_id = 'applicants' and name = f) then raise exception 'Upload the file again.'; end if; end loop;
end $$;
revoke all on function public.hp_letters_ok(uuid,text[]) from public, anon, authenticated;

drop function if exists public.hp_decide(uuid,text,date,text);
create or replace function public.hp_decide(p_id uuid, p_what text, p_on date default null, p_note text default null, p_files text[] default '{}') returns void language plpgsql security definer set search_path = public as $$
declare r public.home_people; t date := public.hp_today(); fs text[] := coalesce(p_files,'{}');
begin
  if public.can_area('edit','families') is not true then raise exception 'Only Benevolent House staff can record this.'; end if;
  select * into r from public.home_people where id = p_id and ended_at is null for update;
  if r.id is null then raise exception 'That person was not found.'; end if;
  if p_what = 'undo' then update public.home_people set cleared_on = null, denied_on = null, decided_at = null, decided_name = null, decided_note = null, result_files = '{}', result_at = null where id = r.id; return; end if;
  if p_what not in ('cleared','denied') then raise exception 'Unknown result'; end if;
  if r.cleared_on is not null or r.denied_on is not null then raise exception 'A result is already recorded. Undo it first.'; end if;
  if p_what = 'cleared' and r.bgc_requested_at is null then raise exception 'Record that the checks were submitted first.'; end if;
  if p_on is null or p_on > t or (r.bgc_requested_on is not null and p_on < r.bgc_requested_on) then raise exception 'Check the date of the results.'; end if;
  if p_what = 'cleared' and cardinality(fs) = 0 then raise exception 'Upload the eligibility letter.'; end if;
  perform public.hp_letters_ok(r.id, fs);
  update public.home_people set cleared_on = case when p_what = 'cleared' then p_on end, denied_on = case when p_what = 'denied' then p_on end, decided_at = now(), decided_name = public.ap_reviewer_name(auth.uid()), decided_note = nullif(left(btrim(coalesce(p_note,'')),500),''),
    result_files = fs, result_at = case when cardinality(fs) > 0 then now() end where id = r.id;
end $$;
revoke all on function public.hp_decide(uuid,text,date,text,text[]) from public, anon;
grant execute on function public.hp_decide(uuid,text,date,text,text[]) to authenticated;

-- add the letter afterward, for example for someone who was approved before the portal
create or replace function public.hp_letter(p_id uuid, p_files text[]) returns void language plpgsql security definer set search_path = public as $$
declare r public.home_people;
begin
  if public.can_area('edit','families') is not true then raise exception 'Only Benevolent House staff can do this.'; end if;
  select * into r from public.home_people where id = p_id and ended_at is null for update;
  if r.id is null or (r.cleared_on is null and r.denied_on is null) then raise exception 'Record the result first.'; end if;
  if cardinality(r.result_files) > 0 then raise exception 'A letter is already on file. Undo the result to replace it.'; end if;
  if coalesce(cardinality(p_files),0) = 0 then raise exception 'Upload the eligibility letter.'; end if;
  perform public.hp_letters_ok(r.id, p_files);
  update public.home_people set result_files = p_files, result_at = now() where id = r.id;
end $$;
revoke all on function public.hp_letter(uuid,text[]) from public, anon;
grant execute on function public.hp_letter(uuid,text[]) to authenticated;
commit;
notify pgrst, 'reload schema';
select 'home-people-v3 ok' as done, has_column_privilege('authenticated','public.home_people','result_files','select') as page_ok, has_function_privilege('anon','public.hp_letter(uuid,text[])','execute') as stranger_can;
