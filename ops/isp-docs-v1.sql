-- Dec 30, 2026 (Ms. Orr): supporting documents on the service plan page, and the plan writer reads the portal's own copies.
-- A document added here also goes in the child's file (public.file_add), so Google Drive still gets its copy. Taking one off the plan never deletes it.
create table if not exists public.service_plan_docs (
  id bigint generated always as identity primary key,
  plan_id bigint not null references public.service_plans(id) on delete cascade,
  add_id bigint not null references public.file_adds(id),
  kind text not null check (kind in ('medical','cans','therapy','school','court','level','worker','other')),
  note text, added_by uuid, added_name text, added_at timestamptz not null default now(), removed_at timestamptz, removed_name text);
create unique index if not exists service_plan_docs_one on public.service_plan_docs(plan_id, add_id);
alter table public.service_plan_docs enable row level security;
revoke all on public.service_plan_docs from anon, authenticated;
grant select on public.service_plan_docs to service_role;
drop trigger if exists zz_audit on public.service_plan_docs;
create trigger zz_audit after insert or update or delete on public.service_plan_docs for each row execute function public.audit_row();

-- a name in either order gives the same key, the same way the Files page does it
create or replace function public.sp_nkey(p text) returns text language sql immutable set search_path = public as $$
  select string_agg(w, ' ' order by w collate "C") from (select replace(x,'''','') w from regexp_split_to_table(replace(lower(coalesce(p,'')),'&',' '), '[^a-z0-9'']+') x) q where w <> '' $$;
-- the child's own folder: a confirmed link first, then the one folder with this name. Null when it is not certain.
create or replace function public.sp_child_top(p_placement bigint) returns text language plpgsql stable security definer set search_path = public as $$
declare p public.placements; k text; twin boolean; t text; n int;
begin
  select * into p from public.placements where id = p_placement; if p.id is null then return null; end if;
  k := public.sp_nkey(p.child_name); if k is null then return null; end if;
  twin := exists (select 1 from public.placements x where public.sp_nkey(x.child_name) = k and x.child_dob is not null and p.child_dob is not null and x.child_dob <> p.child_dob);
  select l.top_id into t from public.drive_links l join public.drive_items d on d.id = l.top_id and d.is_top and d.root like '%clients'
    where l.kind = 'child' and (l.subject = k||'|'||coalesce(p.child_dob::text,'') or (not twin and l.subject in (k||'|', p.child_name))) order by (l.subject like '%|%') desc limit 1;
  if t is not null then return t; end if; if twin then return null; end if;
  select count(*), min(id) into n, t from public.drive_items where is_top and root = 'active_clients' and public.sp_nkey(top_title) = k;
  if n = 0 then select count(*), min(id) into n, t from public.drive_items where is_top and root = 'discharged_clients' and public.sp_nkey(top_title) = k; end if;
  return case when n = 1 then t end;
end $$;

create or replace function public.sp_doc_add(p_plan bigint, p_kind text, p_title text, p_note text, p_path text, p_key uuid) returns bigint language plpgsql security definer set search_path = public as $$
declare w public.service_plans; t text; fo text; a bigint; v bigint; pat text; def text;
begin
  w := public.sp_lock(p_plan, false);
  if w.status not in ('open','transcript','extra','questions') then raise exception 'This plan is already being written. Ask Ms. Orr to send it back if a document needs to be added.'; end if;
  select x.a, x.b into pat, def from (values ('medical','medicaldental','Medical Dental Documentation'),('cans','psychological|cans','Psychological ECI CANS'),('therapy','therapynotes','Therapy Notes'),('school','education','Education Documentation'),
    ('court','legal','Legal Documentation'),('level','locauth','LOC Authorizations'),('worker','^placementpaperwork','Placement Paperwork'),('other','^placementpaperwork','Placement Paperwork')) x(k,a,b) where x.k = p_kind;
  if pat is null then raise exception 'Choose what kind of document this is.'; end if;
  t := public.sp_child_top(w.placement_id); if t is null then raise exception 'The portal could not find this child''s file. Please tell Ms. Orr.'; end if;
  select split_part(folder_path,' / ',1) into fo from public.drive_items where top_id = t and not is_folder and regexp_replace(lower(split_part(folder_path,' / ',1)),'[^a-z0-9]','','g') ~ pat group by 1 order by count(*) desc, 1 limit 1;
  a := public.file_add(t, coalesce(fo, def), p_title, p_path, p_key);
  insert into public.service_plan_docs(plan_id, add_id, kind, note, added_by, added_name) values (p_plan, a, p_kind, nullif(left(btrim(coalesce(p_note,'')),500),''), auth.uid(), public.pw_me())
    on conflict (plan_id, add_id) do update set plan_id = excluded.plan_id returning id into v;
  return v;
end $$;
create or replace function public.sp_doc_remove(p_doc bigint) returns void language plpgsql security definer set search_path = public as $$
declare w public.service_plans; n bigint;
begin
  select plan_id into n from public.service_plan_docs where id = p_doc and removed_at is null; if n is null then raise exception 'That document was not found. Refresh the page.'; end if;
  w := public.sp_lock(n, false);
  if w.status not in ('open','transcript','extra','questions') then raise exception 'This plan is already being written.'; end if;
  update public.service_plan_docs set removed_at = now(), removed_name = public.pw_me() where id = p_doc and removed_at is null;
end $$;

-- everything in the portal for this child: what was added to this plan, and the rest of the child's file
create or replace function public.sp_docs_all(p_plan bigint) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare w public.service_plans; t text; s date;
begin
  select * into w from public.service_plans where id = p_plan; if w.id is null then return null; end if;
  t := public.sp_child_top(w.placement_id);
  select max(rec_date) into s from public.placement_records where placement_id = w.placement_id and rec_key ~ '^isp[0-9]+_meeting$' and rec_date < w.meeting_on;
  if s is null then select placement_date into s from public.placements where id = w.placement_id; end if;
  return jsonb_build_object('file_found', t is not null, 'since', s,
    'added', (select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'ref','add:'||a.id,'kind',d.kind,'title',a.title,'note',d.note,'path',a.path,'by',d.added_name,'at',d.added_at) order by d.id),'[]'::jsonb) from public.service_plan_docs d join public.file_adds a on a.id = d.add_id where d.plan_id = p_plan and d.removed_at is null),
    'file', (select coalesce(jsonb_agg(jsonb_build_object('ref',ref,'title',title,'folder',folder_path,'path',path,'changed',at) order by at desc, title),'[]'::jsonb) from (
      select 'copy:'||c.id ref, c.title, c.folder_path, c.path, c.version at from public.file_copies c where c.top_id = t and c.current and c.gone_at is null
      union all select 'add:'||a.id, a.title, a.folder_path, a.path, a.added_at from public.file_adds a where a.top_id = t and a.status <> 'saved' and a.restore_of is null) f
      where not exists (select 1 from public.service_plan_docs d join public.file_adds a on a.id = d.add_id where d.plan_id = p_plan and d.removed_at is null and a.path = f.path)));
end $$;
create or replace function public.sp_docs(p_plan bigint) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare j jsonb;
begin
  if not coalesce(public.sp_can(false),false) then raise exception 'Not allowed'; end if;
  j := public.sp_docs_all(p_plan); if j is null then return null; end if;
  if not coalesce(public.can_area('view','children'),false) then return j || jsonb_build_object('file','[]'::jsonb,'added',(select coalesce(jsonb_agg(x - 'path'),'[]'::jsonb) from jsonb_array_elements(j->'added') x)); end if;
  return jsonb_set(j,'{file}',(select coalesce(jsonb_agg(x),'[]'::jsonb) from jsonb_array_elements(j->'file') x where (x->>'changed')::timestamptz >= (j->>'since')::date));
end $$;
revoke all on function public.sp_nkey(text), public.sp_child_top(bigint), public.sp_docs_all(bigint), public.sp_doc_add(bigint,text,text,text,text,uuid), public.sp_doc_remove(bigint), public.sp_docs(bigint) from public, anon, authenticated;
grant execute on function public.sp_doc_add(bigint,text,text,text,text,uuid), public.sp_doc_remove(bigint), public.sp_docs(bigint) to authenticated;
grant execute on function public.sp_docs_all(bigint) to service_role;
notify pgrst, 'reload schema';
select 'isp-docs-v1 ok' as done;
