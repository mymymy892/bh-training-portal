-- Dec 25, 2026 (Ms. Orr): paperwork put on file for a child in the portal is copied into the child's Google Drive folder.
-- A small script in the Benevolent House Google account (ops/child-drive.gs.txt) asks child_drive_feed what still needs a copy,
-- gets each file from the child-file function (ops/child-file.ts.txt), saves it, and reports back with child_drive_done.
create table if not exists public.child_drive (
  record_id bigint primary key references public.child_records(id) on delete cascade,
  status text not null check (status in ('saved','by hand','check')),
  note text check (length(note) <= 300),
  files text[] not null default '{}',      -- Google Drive ids of the copies
  by_name text,
  at timestamptz not null default now()
);
create table if not exists public.child_drive_sync (id int primary key default 1 check (id = 1), key_hash text, ran_at timestamptz, problem text);
insert into public.child_drive_sync(id) values (1) on conflict do nothing;
alter table public.child_drive enable row level security;
alter table public.child_drive_sync enable row level security;
revoke all on public.child_drive, public.child_drive_sync from anon, authenticated;
grant select on public.child_drive to authenticated;
grant all on public.child_drive, public.child_drive_sync to service_role;
drop policy if exists child_drive_read on public.child_drive;
create policy child_drive_read on public.child_drive for select to authenticated using ((select public.can_area('view','children')));

create or replace function public.child_drive_key_ok(p_key text) returns boolean language sql stable security definer set search_path = public, extensions as $$
  select length(coalesce(p_key,'')) >= 40 and exists (select 1 from public.child_drive_sync where id = 1 and key_hash = encode(extensions.digest(p_key,'sha256'),'hex')) $$;

-- a child's name with its words in order, the same way the Files page (admin/files.js) matches a child to a folder
create or replace function public.child_nkey(n text) returns text language sql immutable set search_path = public as $$
  select coalesce(string_agg(w, ' ' order by w collate "C"), '') from (select replace(x, '''', '') w from regexp_split_to_table(lower(coalesce(n,'')), '[^a-z0-9'']+') x) y where w <> '' $$;

-- only what is on file and has no copy yet. "same" is true when two different children share a name, so the script never guesses.
create or replace function public.child_drive_feed(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.child_drive_key_ok(p_key) then raise exception 'Not allowed'; end if;
  return (with pl as (select id, child_name, child_dob, discharge_date, public.child_nkey(child_name) nk from public.placements)
    select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'child',u.child_name,'dob',u.child_dob,'in_care',u.in_care,'kind',u.kind,'other',u.other_kind,'key',u.rec_key,'visit',u.visit_date,'files',u.files,'same',u.same,
      'folder',(select l.top_id from public.drive_links l where l.kind = 'child' and (l.subject = u.nk||'|'||coalesce(u.child_dob::text,'') or (not u.same and l.subject = u.child_name)) order by l.subject = u.child_name limit 1)) order by u.pos), '[]'::jsonb)
    from (select c.id, p.child_name, p.child_dob, p.nk, c.kind, c.other_kind, c.rec_key, c.visit_date, to_jsonb(c.files) files,
        exists (select 1 from pl q where q.nk = p.nk and q.discharge_date is null and (q.child_dob = p.child_dob or q.child_dob is null or p.child_dob is null)) in_care,
        exists (select 1 from pl q where q.nk = p.nk and q.child_dob <> p.child_dob) same,
        row_number() over (order by d.record_id is not null, d.at, c.reviewed_at, c.id) pos
      from public.child_records c join pl p on p.id = c.placement_id left join public.child_drive d on d.record_id = c.id
      where c.status = 'accepted' and (d.record_id is null or d.status = 'check') order by pos limit 15) u);
end $$;

-- which stored file to hand over: only for the private function, only with the key, only while a copy is still needed
create or replace function public.child_drive_file(p_key text, p_id bigint, p_n int) returns text language plpgsql stable security definer set search_path = public as $$
begin
  if not public.child_drive_key_ok(p_key) then return null; end if;
  return (select c.files[p_n] from public.child_records c left join public.child_drive d on d.record_id = c.id where c.id = p_id and c.status = 'accepted' and (d.record_id is null or d.status = 'check'));
end $$;

-- the script's report. p_rows: [{id, status: saved | check, note, files: [Drive ids]}]
create or replace function public.child_drive_done(p_key text, p_rows jsonb, p_problem text) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.child_drive_key_ok(p_key) then raise exception 'Not allowed'; end if;
  if jsonb_typeof(coalesce(p_rows,'[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_rows,'[]'::jsonb)) > 50 then raise exception 'Bad rows'; end if;
  insert into public.child_drive(record_id, status, note, files)
    select c.id, x->>'status', left(x->>'note',300), array(select jsonb_array_elements_text(coalesce(x->'files','[]'::jsonb)))
      from jsonb_array_elements(coalesce(p_rows,'[]'::jsonb)) x join public.child_records c on c.id = (x->>'id')::bigint and c.status = 'accepted' where x->>'status' in ('saved','check')
    on conflict (record_id) do update set status = excluded.status, note = excluded.note, files = excluded.files, at = now() where public.child_drive.status = 'check';
  get diagnostics n = row_count;
  update public.child_drive_sync set ran_at = now(), problem = nullif(left(btrim(p_problem),300),'') where id = 1;
  return n;
end $$;

-- staff saved it in Drive themselves
create or replace function public.child_drive_by_hand(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_area('edit','children') then raise exception 'Only Benevolent House staff can do this.'; end if;
  if not exists (select 1 from public.child_records where id = p_id and status = 'accepted') then raise exception 'This is not on file. Please refresh the page.'; end if;
  insert into public.child_drive(record_id, status, by_name) values (p_id, 'by hand', public.doc_me())
    on conflict (record_id) do update set status = 'by hand', note = null, by_name = excluded.by_name, at = now() where public.child_drive.status = 'check';
end $$;
revoke execute on function public.child_nkey(text), public.child_drive_key_ok(text), public.child_drive_feed(text), public.child_drive_file(text,bigint,int), public.child_drive_done(text,jsonb,text), public.child_drive_by_hand(bigint) from public, anon, authenticated;
grant execute on function public.child_drive_feed(text), public.child_drive_done(text,jsonb,text) to anon;
grant execute on function public.child_drive_file(text,bigint,int) to service_role;
grant execute on function public.child_drive_by_hand(bigint) to authenticated;
notify pgrst, 'reload schema';
select 'child-drive ok' as done;
