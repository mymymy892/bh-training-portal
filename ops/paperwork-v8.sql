-- Dec 20, 2026 (Ms. Orr): staff and leadership change a finished document right in the portal, in one step.
-- Edit, Save. The portal keeps the earlier wording, rebuilds the PDF and Word copies at the next hourly run,
-- and sends a document that was already approved back for approval when staff changed it.
-- When Ms. Orr or Mr. Orr changes an approved document, it stays approved with their signature and that day's date
-- (unless they were the preparer, then the other leader approves it, the same rule as approving).
-- Only the wording of a document the writer built can be edited this way (not documents completed on paper).
-- Run after paperwork-v7.sql. Nothing already approved or filed is changed by running this.

alter table public.paperwork add column if not exists rebuild_at timestamptz;  -- saved changes waiting for new PDF and Word copies
alter table public.paperwork add column if not exists edited_at timestamptz;
alter table public.paperwork add column if not exists edited_name text;

-- Every edit, with the wording before and after, so nothing changes quietly.
create table if not exists public.paperwork_edits (
  id bigint generated always as identity primary key,
  paperwork_id bigint not null references public.paperwork(id) on delete cascade,
  edited_at timestamptz not null default now(),
  edited_by uuid default auth.uid(),
  edited_name text,
  status_before text,
  approved_name_before text,
  old_doc jsonb,
  new_doc jsonb,
  old_pdf text,
  old_docx text,
  back_for_approval boolean not null default false
);
create index if not exists paperwork_edits_doc on public.paperwork_edits(paperwork_id, edited_at desc);
alter table public.paperwork_edits enable row level security;
drop policy if exists paperwork_edits_read on public.paperwork_edits;
create policy paperwork_edits_read on public.paperwork_edits for select to authenticated using ((select public.has_perm('manage_families')));
revoke all on public.paperwork_edits from anon, authenticated;
grant select on public.paperwork_edits to authenticated;
grant select, insert, update, delete on public.paperwork_edits to service_role;
drop trigger if exists zz_audit on public.paperwork_edits;
create trigger zz_audit after insert or update or delete on public.paperwork_edits for each row execute function public.audit_row();

-- Save changed wording. The keys and the kind of each answer stay the same; only values change.
create or replace function public.pw_edit_doc(p_id bigint, p_rev int, p_doc jsonb) returns text language plpgsql security definer set search_path = public as $$
declare w public.paperwork; lead boolean := coalesce(public.bh_is_lead(), false); back boolean := false; k text;
begin
  if not (lead or public.has_perm('manage_families')) then raise exception 'Not allowed'; end if;
  w := public.pw_lock(p_id, p_rev);
  if w.doc is null or w.uploaded or w.file_path is null or w.status not in ('submitted','approved') or w.flag_at is not null then
    raise exception 'This document cannot be edited here.'; end if;
  if p_doc is null or jsonb_typeof(p_doc) <> 'object' or length(p_doc::text) > 120000 then raise exception 'Something is wrong with the changes. Open the document again.'; end if;
  -- the same answers, of the same kinds
  if (select coalesce(array_agg(x order by x), '{}') from jsonb_object_keys(p_doc) x) <> (select coalesce(array_agg(x order by x), '{}') from jsonb_object_keys(w.doc) x) then
    raise exception 'Something is wrong with the changes. Open the document again.'; end if;
  for k in select jsonb_object_keys(w.doc) loop
    if jsonb_typeof(w.doc->k) <> 'null' and jsonb_typeof(p_doc->k) <> 'null' and jsonb_typeof(w.doc->k) <> jsonb_typeof(p_doc->k) then
      raise exception 'Something is wrong with the changes. Open the document again.'; end if;
  end loop;
  if p_doc::text ~ '[–—]' then raise exception 'Please use a comma, a period or the word "to" in place of the long dash.'; end if;
  if p_doc = w.doc then raise exception 'Nothing was changed.'; end if;
  back := w.status = 'approved' and not (lead and w.confirmed_by is distinct from auth.uid());
  insert into public.paperwork_edits(paperwork_id, edited_name, status_before, approved_name_before, old_doc, new_doc, old_pdf, old_docx, back_for_approval)
    values (p_id, public.pw_me(), w.status, w.approved_name, w.doc, p_doc, w.file_path, w.docx_path, back);
  update public.paperwork set doc = p_doc, rebuild_at = now(), edited_at = now(), edited_name = public.pw_me(), filed_at = null,
    status = case when back then 'submitted' else status end,
    approved_at = case when back then null when status = 'approved' then now() else approved_at end,
    approved_by = case when back then null when status = 'approved' then auth.uid() else approved_by end,
    approved_name = case when back then null when status = 'approved' then public.pw_me() else approved_name end
   where id = p_id;
  return case when back then 'back' when w.status = 'approved' then 'signed' else 'saved' end;
end $$;
revoke all on function public.pw_edit_doc(bigint,int,jsonb) from public, anon;
grant execute on function public.pw_edit_doc(bigint,int,jsonb) to authenticated;

-- The writer hands in the rebuilt copies (wording unchanged).
create or replace function public.pw_w_rebuilt(p_id bigint, p_rev int, p_pdf text, p_docx text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_pdf !~ ('^PW' || p_id || '-[0-9]+\.pdf$') or p_docx !~ ('^PW' || p_id || '-[0-9]+\.docx$') then raise exception 'bad file names'; end if;
  update public.paperwork set file_path = p_pdf, docx_path = p_docx, rebuild_at = null
   where id = p_id and rev = p_rev and rebuild_at is not null and status in ('submitted','approved');
  if not found then raise exception 'changed'; end if;
end $$;
revoke all on function public.pw_w_rebuilt(bigint,int,text,text) from public, anon, authenticated;
grant execute on function public.pw_w_rebuilt(bigint,int,text,text) to service_role;

-- Approving waits until the copies show the saved changes (same as paperwork-v4, plus that check).
create or replace function public.pw_review(p_id bigint, p_rev int, p_ok boolean, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if not p_ok and coalesce(btrim(p_note),'') = '' then raise exception 'Add a note saying what to change.'; end if;
  perform public.pw_lock(p_id, p_rev);
  if p_ok and exists (select 1 from public.paperwork where id = p_id and rebuild_at is not null) then raise exception 'The document is being updated with the saved changes. It will be ready to approve within the hour.'; end if;
  if p_ok and exists (select 1 from public.paperwork where id = p_id and doc is not null and not uploaded and confirmed_at is null) then raise exception 'The case manager reads and confirms this one first.'; end if;
  if p_ok and exists (select 1 from public.paperwork where id = p_id and doc is not null and not uploaded and confirmed_by = auth.uid()) then raise exception 'You confirmed this one as the preparer, so the other leader approves it.'; end if;
  update public.paperwork set confirmed_at = case when p_ok then confirmed_at end, confirmed_by = case when p_ok then confirmed_by end, confirmed_name = case when p_ok then confirmed_name end,
    status = case when p_ok and uploaded then 'on_file' when p_ok then 'approved' when not uploaded and (doc is not null or kind in ('closing','transfer','discharge')) then 'writing' else 'changes' end,
    file_path = case when not p_ok and not uploaded and (doc is not null or kind in ('closing','transfer','discharge')) then null else file_path end,
    rebuild_at = case when p_ok then rebuild_at end,
    review_note = case when p_ok then null else left(btrim(p_note),1000) end,
    approved_at = case when p_ok then now() end, approved_by = case when p_ok then auth.uid() end, approved_name = case when p_ok then public.pw_me() end
   where id = p_id and status = 'submitted';
  if not found then raise exception 'This document is not waiting for approval.'; end if;
end $$;

select 'paperwork-v8 ok' as done;
