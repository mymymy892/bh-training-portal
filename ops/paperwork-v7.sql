-- Dec 17, 2026 (Ms. Orr): forms a case manager has already started are drafted from the file too.
-- Before this, the writer drafted only forms no one had opened, so a form started before the next run stayed nearly blank.
-- Goal: staff only review. Now any form still waiting for information is drafted once from the file.
-- What staff already typed is kept; the draft fills in every answer that is still blank.
-- Run after paperwork-v6.sql. Nothing submitted, approved or on file is changed.

-- 1. The writer drafts a form that is waiting for information, started or not.
create or replace function public.pw_w_draft(p_id bigint, p_rev int, p_data jsonb, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare cur jsonb;
begin
  if jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 120000 then raise exception 'bad data'; end if;
  -- files and the certificate come only from staff
  select coalesce(jsonb_object_agg(k, v),'{}') into p_data from jsonb_each(p_data) e(k,v) where k <> 'cert' and k not like 'f\_%';
  select coalesce(data,'{}') into cur from public.paperwork where id = p_id;
  -- keep every answer staff already gave (anything not blank), fill the rest from the draft
  select p_data || coalesce(jsonb_object_agg(k, v),'{}') into p_data from jsonb_each(coalesce(cur,'{}')) e(k,v)
   where k <> '_from' and not (v = 'null'::jsonb or v = '""'::jsonb or v = '[]'::jsonb or v = '{}'::jsonb
     or (jsonb_typeof(v) = 'string' and btrim(v #>> '{}') = ''));
  update public.paperwork set data = p_data, drafted_at = now(), draft_rev = rev + 1, draft_note = left(p_note,1000)
   where id = p_id and rev = p_rev and status = 'needs_info' and flag_at is null;
  if not found then raise exception 'changed'; end if;
end $$;
revoke all on function public.pw_w_draft(bigint, int, jsonb, text) from public, anon, authenticated;
grant execute on function public.pw_w_draft(bigint, int, jsonb, text) to service_role;

-- 2. A draft that arrives while she has the form open does not block her save, started or not.
--    Her screen did not have the drafted answers, so any answer she left blank keeps the drafted one.
create or replace function public.pw_save(p_id bigint, p_rev int, p_data jsonb, p_submit boolean) returns int language plpgsql security definer set search_path = public as $$
declare w public.paperwork; ns text; mid boolean;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  select * into w from public.paperwork where id = p_id for update;
  if not found then raise exception 'Not found'; end if;
  mid := w.rev is distinct from p_rev and w.draft_rev = w.rev and p_rev = w.rev - 1;
  if w.rev is distinct from p_rev and not mid then raise exception 'Someone else changed this document. Copy anything you just typed, then open it again.'; end if;
  if w.status in ('approved','on_file','cancelled') then raise exception 'This document is finished. Leadership can reopen it.'; end if;
  if w.flag_at is not null then raise exception 'This was marked as a mistake and is waiting for Ms. Orr or Mr. Orr to decide.'; end if;
  if jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 120000 then raise exception 'Could not save that form.'; end if;
  if w.status = 'submitted' then raise exception 'This document is waiting for approval. Leadership can send it back for changes.'; end if;
  if mid then
    select coalesce(w.data,'{}') || coalesce(jsonb_object_agg(k, v),'{}') into p_data from jsonb_each(p_data) e(k,v)
     where not (v = 'null'::jsonb or v = '""'::jsonb or v = '[]'::jsonb or v = '{}'::jsonb or (jsonb_typeof(v) = 'string' and btrim(v #>> '{}') = ''));
  end if;
  ns := case when not p_submit then case when w.status = 'writing' then 'changes' else w.status end else 'writing' end;
  update public.paperwork set data = p_data, saved_at = now(), saved_by = auth.uid(), status = ns, uploaded = false,
    doc = case when p_submit and kind in ('closing','transfer','discharge') then null else doc end,
    ccr_due = case when kind <> 'addendum' then ccr_due when p_data->>'ccr' = 'No' and length(btrim(coalesce(p_data->>'ccr_x',''))) >= 10 then null else public.pw_bizadd(event_date, 2) end,
    first_submitted_at = case when p_submit then coalesce(first_submitted_at, now()) else first_submitted_at end,
    submitted_at = case when p_submit then now() else submitted_at end,
    submitted_by = case when p_submit then auth.uid() else submitted_by end,
    submitted_name = case when p_submit then public.pw_me() else submitted_name end
   where id = p_id;
  return w.rev + 1;
end $$;
revoke all on function public.pw_save(bigint, int, jsonb, boolean) from public, anon;
grant execute on function public.pw_save(bigint, int, jsonb, boolean) to authenticated;

-- 3. Adding a supporting file to a form still waiting for information has it drafted again, started or not.
create or replace function public.pw_file_add(p_id bigint, p_rev int, p_path text, p_name text) returns int language plpgsql security definer set search_path = public as $$
declare w public.paperwork; nr int;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  select * into w from public.paperwork where id = p_id for update;
  if not found or w.status in ('approved','on_file','cancelled') then raise exception 'This document is finished. Leadership can reopen it.'; end if;
  if p_path is null or p_path !~ ('^sup/' || auth.uid()::text || '/PW' || p_id || '-[0-9]+-[0-9]+[.][a-z]+$') or not exists (select 1 from storage.objects where bucket_id = 'paperwork' and name = p_path) then raise exception 'Upload the file first.'; end if;
  if (select count(*) from public.paperwork_files where paperwork_id = p_id and removed_at is null) >= 40 then raise exception 'That is the most files one document can hold.'; end if;
  insert into public.paperwork_files(paperwork_id, path, name, added_by, added_name) values (p_id, p_path, left(coalesce(nullif(btrim(p_name),''),'Document'),200), auth.uid(), public.pw_me());
  nr := w.rev;
  if w.status = 'needs_info' and w.drafted_at is not null then update public.paperwork set drafted_at = null, draft_rev = null where id = p_id; nr := w.rev + 1; end if;
  return case when p_rev = w.rev or (w.draft_rev = w.rev and p_rev = w.rev - 1) then nr else p_rev end;
end $$;
revoke all on function public.pw_file_add(bigint, int, text, text) from public, anon;
grant execute on function public.pw_file_add(bigint, int, text, text) to authenticated;
