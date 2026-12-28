-- Dec 28, 2026 (Haddie, through Ms. Orr): notes under each line of Needs attention, and how long each line has been waiting.
-- A note never closes, hides or changes a line. Notes are add-only: there is no way to edit or remove one, for anyone, so the history stays whole.
-- attention_seen remembers the first day a line with no date of its own showed on someone's list. Families have no way to read any of this.
begin;
create table if not exists public.attention_notes (
  id bigint generated always as identity primary key,
  item_key text not null check (length(item_key) between 3 and 200),
  title text not null check (length(title) between 1 and 200),
  note text not null check (length(note) between 2 and 1000),
  done_by date,
  added_at timestamptz not null default now(),
  added_by uuid,
  added_name text
);
create index if not exists attention_notes_key on public.attention_notes (item_key);
create table if not exists public.attention_seen (item_key text primary key, first_at timestamptz not null default now(), last_at timestamptz not null default now());
create or replace function public.an_can(p_level text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.can_area(p_level,'families','applicants','renewals','children','paperwork','requests'), false) $$;
revoke all on function public.an_can(text) from public, anon; grant execute on function public.an_can(text) to authenticated;
alter table public.attention_notes enable row level security; alter table public.attention_seen enable row level security;
drop policy if exists attention_notes_read on public.attention_notes; create policy attention_notes_read on public.attention_notes for select to authenticated using ((select public.an_can('view')));
drop policy if exists attention_seen_read on public.attention_seen; create policy attention_seen_read on public.attention_seen for select to authenticated using ((select public.an_can('view')));
revoke all on public.attention_notes, public.attention_seen from public, anon, authenticated;
grant select on public.attention_notes, public.attention_seen to authenticated;
drop trigger if exists zz_audit on public.attention_notes;
create trigger zz_audit after insert or update or delete on public.attention_notes for each row execute function public.audit_row();
create or replace function public.an_locked() returns trigger language plpgsql set search_path = public as $$ begin raise exception 'Saved notes cannot be changed. Add another note.'; end $$;
drop trigger if exists aa_locked on public.attention_notes;
create trigger aa_locked before update or delete on public.attention_notes for each row execute function public.an_locked();
create or replace function public.an_add(p_key text, p_title text, p_note text, p_done_by date) returns void language plpgsql security definer set search_path = public as $$
declare t text := btrim(coalesce(p_note,'')); d date := (now() at time zone 'America/Chicago')::date;
begin
  if not public.an_can('edit') then raise exception 'Your account cannot add notes here.'; end if;
  if length(t) < 2 then raise exception 'Write the note first.'; end if;
  if length(t) > 1000 then raise exception 'That note is too long. Please keep it under 1,000 characters.'; end if;
  if p_done_by is not null and (p_done_by < d or p_done_by > d + 365) then raise exception 'Choose today or a later date.'; end if;
  insert into public.attention_notes (item_key, title, note, done_by, added_by, added_name)
  values (btrim(p_key), left(coalesce(nullif(btrim(p_title),''),'An item'),200), t, p_done_by, auth.uid(), public.ap_reviewer_name(auth.uid()));
end $$;
-- a line that was gone for more than 30 days and comes back starts over
create or replace function public.an_seen(p_keys text[]) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.an_can('view') then return; end if;
  insert into public.attention_seen (item_key) select distinct k from unnest(p_keys[1:300]) k where length(k) between 3 and 200
  on conflict (item_key) do update set first_at = case when attention_seen.last_at < now() - interval '30 days' then now() else attention_seen.first_at end, last_at = now();
end $$;
revoke all on function public.an_add(text,text,text,date), public.an_seen(text[]), public.an_locked() from public, anon;
grant execute on function public.an_add(text,text,text,date), public.an_seen(text[]) to authenticated;
commit;
notify pgrst, 'reload schema';
select (select count(*) from pg_tables where schemaname='public' and tablename in ('attention_notes','attention_seen') and rowsecurity) as tables_locked,
 has_table_privilege('authenticated','public.attention_notes','insert') or has_table_privilege('authenticated','public.attention_notes','update') or has_table_privilege('authenticated','public.attention_notes','delete') as can_write_direct,
 has_table_privilege('anon','public.attention_notes','select') or has_function_privilege('anon','public.an_add(text,text,text,date)','execute') as anon_can;
