-- Dec 26, 2026 (Ms. Orr): one staff notes tool for the whole portal, with documents attached. ops/item-notes-v1.sql was the first version, for applicants only.
-- scope: applicant (ref = applicant id, topic = item), training (ref = the person's name in small letters, topic = course code),
--        child (ref = placement id, topic = record or item), home (ref = home key, topic = general).
-- A note never approves, waives or closes anything. Closed notes and their files stay in the history. Families have no way to read these.
begin;
create table if not exists public.staff_notes (
  id bigint generated always as identity primary key,
  scope text not null check (scope in ('applicant','training','child','home')),
  ref text not null check (length(ref) between 1 and 160),
  topic text not null default 'general' check (topic ~ '^[A-Za-z0-9_:.-]{1,60}$'),
  title text not null check (length(title) between 1 and 200),
  home_key text not null default '' check (length(home_key) <= 120),
  note text not null check (length(note) between 2 and 1500),
  files text[] not null default '{}' check (cardinality(files) <= 6),
  names text[] not null default '{}',
  added_at timestamptz not null default now(),
  added_by uuid,
  added_name text,
  closed_at timestamptz,
  closed_name text,
  old_id bigint unique
);
create index if not exists staff_notes_ref on public.staff_notes (scope, ref);
create index if not exists staff_notes_home on public.staff_notes (home_key) where home_key <> '';

-- who may read or write a note follows the page it is on
create or replace function public.sn_can(p_level text, p_scope text) returns boolean language sql stable security definer set search_path = public as $$
  select case p_scope
    when 'applicant' then public.can_area(p_level, 'applicants')
    when 'child' then public.can_area(p_level, 'children')
    when 'home' then public.can_area(p_level, 'families')
    when 'training' then public.can_area(p_level, 'families') or public.has_perm(case when p_level = 'edit' then 'record_trainings' else 'view_training' end)
    else false end $$;
revoke all on function public.sn_can(text,text) from public, anon;
grant execute on function public.sn_can(text,text) to authenticated, service_role;

alter table public.staff_notes enable row level security;
drop policy if exists staff_notes_read on public.staff_notes;
create policy staff_notes_read on public.staff_notes for select to authenticated using (
  (scope = 'applicant' and (select public.sn_can('view','applicant'))) or (scope = 'child' and (select public.sn_can('view','child')))
  or (scope = 'home' and (select public.sn_can('view','home'))) or (scope = 'training' and (select public.sn_can('view','training'))));
revoke all on public.staff_notes from anon, authenticated;
grant select on public.staff_notes to authenticated;
grant all on public.staff_notes to service_role;
drop trigger if exists zz_audit on public.staff_notes;
create trigger zz_audit after insert or update or delete on public.staff_notes for each row execute function public.audit_row();

-- the files: private, staff only, and no one can delete or replace one
insert into storage.buckets (id, name, public, file_size_limit) values ('staff-notes','staff-notes',false,15728640)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
drop policy if exists staff_notes_files_read on storage.objects;
create policy staff_notes_files_read on storage.objects for select to authenticated using (bucket_id = 'staff-notes' and public.sn_can('view', split_part(name,'/',1)));
drop policy if exists staff_notes_files_add on storage.objects;
create policy staff_notes_files_add on storage.objects for insert to authenticated with check (bucket_id = 'staff-notes' and public.sn_can('edit', split_part(name,'/',1)));

create or replace function public.sn_add(p_scope text, p_ref text, p_topic text, p_title text, p_home text, p_note text, p_files text[], p_names text[]) returns void language plpgsql security definer set search_path = public as $$
declare t text := btrim(coalesce(p_note,'')); f text[] := coalesce(p_files,'{}'); n text[] := coalesce(p_names,'{}');
begin
  if not coalesce(public.sn_can('edit', p_scope), false) then raise exception 'Your account cannot add notes here.'; end if;
  if length(t) < 2 then raise exception 'Write the note first.'; end if;
  if length(t) > 1500 then raise exception 'That note is too long. Please keep it under 1,500 characters.'; end if;
  if cardinality(f) > 6 then raise exception 'Please attach 6 files or fewer.'; end if;
  if cardinality(f) <> cardinality(n) then raise exception 'Attach the files again.'; end if;
  if exists (select 1 from unnest(f) x where split_part(x,'/',1) <> p_scope or not exists (select 1 from storage.objects o where o.bucket_id = 'staff-notes' and o.name = x)) then raise exception 'The file did not upload. Please try again.'; end if;
  insert into public.staff_notes (scope, ref, topic, title, home_key, note, files, names, added_by, added_name)
  values (p_scope, btrim(p_ref), coalesce(nullif(p_topic,''),'general'), left(coalesce(nullif(btrim(p_title),''),'Note'),200), left(coalesce(p_home,''),120), t, f, n, auth.uid(), public.ap_reviewer_name(auth.uid()));
end $$;
create or replace function public.sn_close(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare s text;
begin
  select scope into s from public.staff_notes where id = p_id;
  if s is null or not public.sn_can('edit', s) then raise exception 'Your account cannot close this note.'; end if;
  update public.staff_notes set closed_at = now(), closed_name = public.ap_reviewer_name(auth.uid()) where id = p_id and closed_at is null;
  if not found then raise exception 'That note was already closed.'; end if;
end $$;
revoke all on function public.sn_add(text,text,text,text,text,text,text[],text[]), public.sn_close(bigint) from public, anon;
grant execute on function public.sn_add(text,text,text,text,text,text,text[],text[]), public.sn_close(bigint) to authenticated;

-- anything written in the applicants-only version earlier today comes along. The old table stays as it was.
insert into public.staff_notes (scope, ref, topic, title, home_key, note, added_at, added_by, added_name, closed_at, closed_name, old_id)
select 'applicant', o.applicant_id::text, o.item, o.item, regexp_replace(lower(split_part(split_part(a.home_label,',',1),'-',1)),'[^a-z]','','g'), o.note, o.added_at, o.added_by, o.added_name, o.removed_at, o.removed_name, o.id
  from public.applicant_item_notes o join public.applicants a on a.id = o.applicant_id on conflict (old_id) do nothing;
create or replace function public.ap_item_note_add(p_id uuid, p_item text, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin raise exception 'The portal was just updated. Please copy your note, refresh the page, and add it again.'; end $$;
create or replace function public.ap_item_note_remove(p_note bigint) returns void language plpgsql security definer set search_path = public as $$
begin raise exception 'The portal was just updated. Please refresh the page.'; end $$;
commit;
select 'staff-notes-v1 ok' as done, (select count(*) from public.staff_notes) as notes;
