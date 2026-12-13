-- Dec 12, 2026 (Ms. Orr): closing, transfer and discharge summaries are finalized before anyone signs, the way the post-placement notes are.
-- The case manager's answers stay as entered (data). The writer cleans them up, completes them from the file and hands in the
-- finalized answers (doc, same keys) with a Word and PDF copy. The case manager reads and confirms, then leadership approves.
-- Run after paperwork-v3.sql. Nothing already approved or on file is changed.

-- 1. Sending a summary sends it to be finalized.
create or replace function public.pw_save(p_id bigint, p_rev int, p_data jsonb, p_submit boolean) returns int language plpgsql security definer set search_path = public as $$
declare w public.paperwork; ns text;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  select * into w from public.paperwork where id = p_id for update;
  if not found then raise exception 'Not found'; end if;
  if w.rev is distinct from p_rev and not (w.saved_at is null and w.draft_rev = w.rev and p_rev = w.rev - 1) then raise exception 'Someone else changed this document. Copy anything you just typed, then open it again.'; end if;
  if w.status in ('approved','on_file','cancelled') then raise exception 'This document is finished. Leadership can reopen it.'; end if;
  if w.flag_at is not null then raise exception 'This was marked as a mistake and is waiting for Ms. Orr or Mr. Orr to decide.'; end if;
  if jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 120000 then raise exception 'Could not save that form.'; end if;
  if w.status = 'submitted' then raise exception 'This document is waiting for approval. Leadership can send it back for changes.'; end if;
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

-- 2. The writer hands in any document. For a summary, the uploaded files and the certificate always come from staff's answers.
create or replace function public.pw_w_document(p_id bigint, p_rev int, p_pdf text, p_docx text, p_doc jsonb) returns void language plpgsql security definer set search_path = public as $$
declare d jsonb := p_doc;
begin
  if p_pdf !~ ('^PW' || p_id || '-[0-9]+\.pdf$') or p_docx !~ ('^PW' || p_id || '-[0-9]+\.docx$') or p_doc is null or jsonb_typeof(p_doc) <> 'object' or length(p_doc::text) > 120000 then raise exception 'bad file'; end if;
  if exists (select 1 from public.paperwork where id = p_id and kind in ('closing','transfer','discharge')) then
    select coalesce(jsonb_object_agg(k, v),'{}') into d from jsonb_each(p_doc) e(k,v) where k <> 'cert' and k not like 'f\_%' and k not like 'send%';
    select d || coalesce(jsonb_object_agg(k, v),'{}') into d from public.paperwork p, jsonb_each(coalesce(p.data,'{}')) e(k,v) where p.id = p_id and (k = 'cert' or k like 'f\_%' or k like 'send%');
  end if;
  update public.paperwork set file_path = p_pdf, docx_path = p_docx, doc = d, status = 'submitted', confirmed_at = null, confirmed_by = null, confirmed_name = null
   where id = p_id and rev = p_rev and status = 'writing' and flag_at is null;
  if not found then raise exception 'changed'; end if;
end $$;

-- 3. A summary leadership sends back goes to the writer with the note, like the written documents.
create or replace function public.pw_review(p_id bigint, p_rev int, p_ok boolean, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if not p_ok and coalesce(btrim(p_note),'') = '' then raise exception 'Add a note saying what to change.'; end if;
  perform public.pw_lock(p_id, p_rev);
  if p_ok and exists (select 1 from public.paperwork where id = p_id and doc is not null and not uploaded and confirmed_at is null) then raise exception 'The case manager reads and confirms this one first.'; end if;
  if p_ok and exists (select 1 from public.paperwork where id = p_id and doc is not null and not uploaded and confirmed_by = auth.uid()) then raise exception 'You confirmed this one as the preparer, so the other leader approves it.'; end if;
  update public.paperwork set confirmed_at = case when p_ok then confirmed_at end, confirmed_by = case when p_ok then confirmed_by end, confirmed_name = case when p_ok then confirmed_name end,
    status = case when p_ok and uploaded then 'on_file' when p_ok then 'approved' when not uploaded and (doc is not null or kind in ('closing','transfer','discharge')) then 'writing' else 'changes' end,
    file_path = case when not p_ok and not uploaded and (doc is not null or kind in ('closing','transfer','discharge')) then null else file_path end,
    review_note = case when p_ok then null else left(btrim(p_note),1000) end,
    approved_at = case when p_ok then now() end, approved_by = case when p_ok then auth.uid() end, approved_name = case when p_ok then public.pw_me() end
   where id = p_id and status = 'submitted';
  if not found then raise exception 'This document is not waiting for approval.'; end if;
end $$;

-- 3b. A closing that is being finalized can still become a transfer (second review, Dec 12, 2026): the same as v3, with 'writing' added.
create or replace function public.pw_untransfer(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare t public.paperwork; k bigint;
begin
  select * into t from public.paperwork where id = p_id and kind = 'transfer' and status = 'cancelled';
  if not found then return; end if;
  perform public.pw_home(t.home_label);
  select id into k from public.paperwork where kind = 'closing' and home_label = t.home_label and status in ('needs_info','changes','writing') order by id desc limit 1;
  if k is null then return; end if;
  update public.paperwork_files set paperwork_id = k where paperwork_id = p_id;
  if t.ccr_on is not null then update public.paperwork set ccr_on = t.ccr_on, ccr_entered_at = t.ccr_entered_at, ccr_entered_by = t.ccr_entered_by where id = k and ccr_on is null; end if;
end $$;
create or replace function public.pw_new(p_kind text, p_home text, p_date date) returns bigint language plpgsql security definer set search_path = public as $$
declare nid bigint; k public.paperwork;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_kind not in ('addendum','transfer') then raise exception 'Unknown document'; end if;
  if p_date is null or p_date > public.pw_today() then raise exception 'Add the date (not a future date).'; end if;
  if not exists (select 1 from public.approved_people where home_label = p_home and access = 'caregiver') then raise exception 'Choose a home.'; end if;
  if p_kind = 'transfer' then
    select * into k from public.paperwork where kind = 'closing' and home_label = p_home and status in ('needs_info','changes','writing') order by event_date desc limit 1 for update;
    if k.id is not null and not (k.event_date between p_date - 10 and p_date + 60) then raise exception 'That date does not fit this closing (%). Check the date of the written request.', to_char(k.event_date,'FMMM/FMDD/YYYY'); end if;
  end if;
  nid := public.pw_open(p_kind, p_home, null, p_date);
  if nid is null then raise exception 'That document is already open for this home and date.'; end if;
  if k.id is not null then
    update public.paperwork set ccr_due = k.ccr_due, ccr_on = k.ccr_on, ccr_entered_at = k.ccr_entered_at, ccr_entered_by = k.ccr_entered_by,
      data = k.data, drafted_at = k.drafted_at, draft_note = k.draft_note, saved_at = k.saved_at, saved_by = k.saved_by where id = nid;
    update public.paperwork_files set paperwork_id = nid where paperwork_id = k.id;
    update public.paperwork set status = 'cancelled', by_system = true, closed_note = 'Replaced by the transfer summary', closed_at = now(), closed_by = auth.uid()
     where kind = 'closing' and home_label = p_home and status in ('needs_info','changes','writing') and event_date between p_date - 10 and p_date + 60;
  end if;
  if p_kind = 'transfer' then perform public.pw_home(p_home); end if;
  return nid;
end $$;

-- 4. Summaries already waiting for approval that were never finalized go to be finalized now.
update public.paperwork set status = 'writing'
 where kind in ('closing','transfer','discharge') and status = 'submitted' and doc is null and not uploaded and flag_at is null;

select 'paperwork-v4 ok' as done, (select count(*) from public.paperwork where kind in ('closing','transfer','discharge') and status = 'writing') as summaries_to_finalize;
