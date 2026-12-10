-- Dec 9, 2026, after the second independent review.
-- 0. Cancelling a transfer, either way, returns its files and state report to the closing it replaced.
create or replace function public.pw_untransfer(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare t public.paperwork; k bigint;
begin
  select * into t from public.paperwork where id = p_id and kind = 'transfer' and status = 'cancelled';
  if not found then return; end if;
  perform public.pw_home(t.home_label);
  select id into k from public.paperwork where kind = 'closing' and home_label = t.home_label and status in ('needs_info','changes') order by id desc limit 1;
  if k is null then return; end if;
  update public.paperwork_files set paperwork_id = k where paperwork_id = p_id;
  if t.ccr_on is not null then update public.paperwork set ccr_on = t.ccr_on, ccr_entered_at = t.ccr_entered_at, ccr_entered_by = t.ccr_entered_by where id = k and ccr_on is null; end if;
end $$;
-- Old notes do not follow a document into its next step.
create or replace function public.pw_tidy() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status in ('approved','on_file') and old.status is distinct from new.status then new.alert := null; end if;
  if new.status in ('writing','submitted') and old.status in ('needs_info','changes') then new.flag_answer := null; end if;
  return new; end $$;
drop trigger if exists pw_tidy on public.paperwork;
create trigger pw_tidy before update of status on public.paperwork for each row execute function public.pw_tidy();
-- 1. "Agree, it is not needed" is refused when the document or the state report is still required.
create or replace function public.pw_flag_decide(p_id bigint, p_rev int, p_agree boolean, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare w public.paperwork;
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  w := public.pw_lock(p_id, p_rev);
  if w.flag_at is null or w.status in ('approved','on_file','cancelled') then raise exception 'There is nothing to decide here.'; end if;
  if p_agree then
    if w.flag_why like '%different date' then raise exception 'This is still needed. Correct the date in the portal, then keep it due.'; end if;
    if w.kind = 'discharge' and w.flag_why = 'The child moved to another Benevolent House home' then raise exception 'A summary is still needed when a child moves to another home. 26 TAC 749.1251(d).'; end if;
    if w.flag_why = 'The home is inactive, not closed' and w.ccr_on is null then raise exception 'Going inactive is also reported to Child Care Regulation. Record the date it was reported first.'; end if;
    update public.paperwork set status = 'cancelled', closed_note = left('Opened in error. ' || w.flag_why || ': ' || w.flag_note || coalesce(' (' || w.flag_name || ')',''),500), closed_at = now(), closed_by = auth.uid(), flag_at = null where id = p_id;
    perform public.pw_untransfer(p_id);
  else
    update public.paperwork set flag_at = null, flag_answer = left(coalesce(nullif(btrim(p_note),''),'This is still needed.'),1000) where id = p_id;
  end if;
end $$;
-- 2. Every new round gets its own notices, including "kept due".
create or replace function public.pw_round() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    delete from public.paperwork_notices where paperwork_id = new.id and (what in ('read','review','write') or (what = 'info' and new.status in ('changes','needs_info')) or (what = 'give' and old.status in ('approved','on_file')));
  end if;
  if new.flag_at is distinct from old.flag_at then
    delete from public.paperwork_notices where paperwork_id = new.id and (what = 'flag' or (new.flag_at is null and what in ('info','write')));
  end if;
  return null; end $$;
-- 3. The date a summary was given belongs on the Drive copy, so recording or correcting it files the copy again.
create or replace function public.pw_refile() returns trigger language plpgsql set search_path = public as $$
begin
  if new.kind in ('discharge','transfer') and new.status = 'approved' and new.filed_at is not null and (new.provided_on, new.provided_to) is distinct from (old.provided_on, old.provided_to) then new.filed_at := null; end if;
  return new; end $$;
drop trigger if exists pw_refile on public.paperwork;
create trigger pw_refile before update of provided_on, provided_to on public.paperwork for each row execute function public.pw_refile();
-- 4. Adding a file can no longer hide that someone else saved the form.
drop function if exists public.pw_file_add(bigint, text, text);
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
  if w.status = 'needs_info' and w.saved_at is null and w.drafted_at is not null then update public.paperwork set drafted_at = null, draft_rev = null where id = p_id; nr := w.rev + 1; end if;
  -- the same allowance pw_save makes: a draft that arrived while the form was open is not someone else's change
  return case when p_rev = w.rev or (w.saved_at is null and w.draft_rev = w.rev and p_rev = w.rev - 1) then nr else p_rev end;
end $$;
-- 5. A corrected placement form always reaches the admission assessment, or says so on it.
create or replace function public.pw_on_plan72() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.paperwork set data = new.data, status = 'writing', first_submitted_at = coalesce(first_submitted_at, now()), submitted_at = new.submitted_at, submitted_by = new.submitted_by, submitted_name = new.submitted_name,
      review_note = case when doc is not null then 'The placement information was corrected. Update the document to match.' end
   where kind = 'admission' and placement_id = new.placement_id and saved_at is null and not uploaded and status in ('needs_info','writing','submitted') and (doc is not null or file_path is null);
  update public.paperwork set alert = 'The placement information was changed. Check that this document still matches.'
   where kind = 'admission' and placement_id = new.placement_id and alert is null and (status in ('approved','on_file','changes') or (status <> 'cancelled' and (saved_at is not null or uploaded or (doc is null and file_path is not null))));
  return null;
end $$;
-- 6. Closing to transfer: refuse a date that does not fit the closing, and carry the work already done.
create or replace function public.pw_new(p_kind text, p_home text, p_date date) returns bigint language plpgsql security definer set search_path = public as $$
declare nid bigint; k public.paperwork;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if p_kind not in ('addendum','transfer') then raise exception 'Unknown document'; end if;
  if p_date is null or p_date > public.pw_today() then raise exception 'Add the date (not a future date).'; end if;
  if not exists (select 1 from public.approved_people where home_label = p_home and access = 'caregiver') then raise exception 'Choose a home.'; end if;
  if p_kind = 'transfer' then
    select * into k from public.paperwork where kind = 'closing' and home_label = p_home and status in ('needs_info','changes') order by event_date desc limit 1 for update;
    if k.id is not null and not (k.event_date between p_date - 10 and p_date + 60) then raise exception 'That date does not fit this closing (%). Check the date of the written request.', to_char(k.event_date,'FMMM/FMDD/YYYY'); end if;
  end if;
  nid := public.pw_open(p_kind, p_home, null, p_date);
  if nid is null then raise exception 'That document is already open for this home and date.'; end if;
  if k.id is not null then
    update public.paperwork set ccr_due = k.ccr_due, ccr_on = k.ccr_on, ccr_entered_at = k.ccr_entered_at, ccr_entered_by = k.ccr_entered_by,
      data = k.data, drafted_at = k.drafted_at, draft_note = k.draft_note, saved_at = k.saved_at, saved_by = k.saved_by where id = nid;
    update public.paperwork_files set paperwork_id = nid where paperwork_id = k.id;
    update public.paperwork set status = 'cancelled', by_system = true, closed_note = 'Replaced by the transfer summary', closed_at = now(), closed_by = auth.uid()
     where kind = 'closing' and home_label = p_home and status in ('needs_info','changes') and event_date between p_date - 10 and p_date + 60;
  end if;
  if p_kind = 'transfer' then perform public.pw_home(p_home); end if;
  return nid;
end $$;
-- 7. Correcting a home to Inactive no longer erases a state report that has not been made yet.
create or replace function public.pw_home(p_home text) returns void language plpgsql security definer set search_path = public as $$
declare d date; still int; w public.paperwork;
begin
  if coalesce(p_home,'') = '' then return; end if;
  select count(*) filter (where coalesce(standing,'Active') not in ('Closed','Withdrawn')), max(standing_since) filter (where standing = 'Closed') into still, d
    from public.approved_people where home_label = p_home and access = 'caregiver' and alias_of is null and coalesce(caregiver_type,'') <> 'Contracted Provider';
  if still > 0 or d is null then      -- the home is open (or reopened)
    update public.paperwork set status = 'cancelled', by_system = true, closed_note = 'The home was reopened', closed_at = now(), closed_by = auth.uid()
     where kind = 'closing' and home_label = p_home and status not in ('approved','on_file','cancelled')
       and not (flag_at is not null and flag_why = 'The home is inactive, not closed' and ccr_on is null);
    update public.paperwork set ended = true where kind = 'closing' and home_label = p_home and not ended and status in ('approved','on_file','cancelled');
    return;
  end if;
  if d < date '2026-11-01' then return; end if;
  -- a transfer summary takes the place of the closing summary, and carries the report to Child Care Regulation
  if exists (select 1 from public.paperwork where kind = 'transfer' and home_label = p_home and status <> 'cancelled' and event_date between d - 60 and d + 10) then
    update public.paperwork set ccr_due = public.pw_bizadd(d, 2) where kind = 'transfer' and home_label = p_home and status <> 'cancelled' and event_date between d - 60 and d + 10 and ccr_due is null;
    return;
  end if;
  select * into w from public.paperwork where kind = 'closing' and home_label = p_home and status not in ('approved','on_file','cancelled') order by id desc limit 1;
  if w.id is not null then
    if w.event_date <> d then update public.paperwork set event_date = d, info_due = public.pw_info('closing', d), final_due = public.pw_final('closing', d, false), ccr_due = public.pw_bizadd(d, 2),
      status = case when status = 'submitted' then 'needs_info' else status end where id = w.id; end if;
    return;
  end if;
  select * into w from public.paperwork where kind = 'closing' and home_label = p_home and status in ('approved','on_file') and not ended order by id desc limit 1;
  if w.id is not null then
    if w.event_date <> d then update public.paperwork set alert = 'The closing date was changed to ' || to_char(d,'MM/DD/YYYY') || ' after this document was finished.' where id = w.id and alert is null; end if;
    return;
  end if;
  select * into w from public.paperwork where kind = 'closing' and home_label = p_home and status = 'cancelled' and event_date = d order by id desc limit 1;
  if w.id is not null then
    if w.by_system or w.ended then update public.paperwork set status = 'needs_info', by_system = false, ended = false, closed_note = null, closed_at = null, closed_by = null where id = w.id; end if;
    return;      -- leadership marked this closing as not needed
  end if;
  perform public.pw_open('closing', p_home, null, d);
end $$;
-- 8. The same when leadership cancels it directly.
create or replace function public.pw_lead(p_id bigint, p_what text, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_note),'') = '' then raise exception 'Add the reason.'; end if;
  if p_what = 'reopen' then
    update public.paperwork set status = 'changes', review_note = left(btrim(p_note),1000), approved_at = null, approved_by = null, approved_name = null, closed_at = null, closed_by = null, closed_note = null, by_system = false, alert = null,
      provided_on = null, provided_to = null, provided_entered_at = null, provided_entered_by = null
     where id = p_id and status in ('approved','on_file','cancelled');
  elsif p_what = 'cancel' then
    update public.paperwork set status = 'cancelled', closed_note = left(btrim(p_note),500), closed_at = now(), closed_by = auth.uid()
     where id = p_id and status not in ('approved','cancelled');
  else raise exception 'Unknown step'; end if;
  if not found then raise exception 'That step does not apply to this document.'; end if;
  -- cancelling a transfer brings back the closing summary it replaced
  if p_what = 'cancel' then perform public.pw_untransfer(p_id); end if;
end $$;
do $$ declare f record; begin
  for f in select oid::regprocedure n, proname from pg_proc where pronamespace = 'public'::regnamespace and proname in ('pw_flag_decide','pw_file_add','pw_new','pw_round','pw_refile','pw_on_plan72','pw_home','pw_lead','pw_untransfer','pw_tidy') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.n);
    if f.proname in ('pw_flag_decide','pw_file_add','pw_new','pw_lead') then execute format('grant execute on function %s to authenticated', f.n); end if;
  end loop; end $$;
