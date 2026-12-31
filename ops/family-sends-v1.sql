-- Dec 31, 2026 (Ms. Orr): families send everything through the portal, never by email.
-- 1. "Send a newer copy": an approved applicant item can take a renewed document. It stays approved and the earlier files stay on file.
-- 2. "Send another document": for anything without its own place (proof of address, something Benevolent House asked for).
-- Both wait in family_sends until staff open them, then they are filed, or sent back with a reason. A send never counts as a checklist item.
-- Adds one table and its functions, and one safeguard on ap_set_expirations (at the end). Nothing on file is changed or deleted. Safe to run twice.
begin;
create table if not exists public.family_sends (
  id bigint generated always as identity primary key,
  applicant_id uuid references public.applicants(id) on delete cascade,   -- an applicant family
  home_label text not null,                                               -- or a verified home (applicant_id is empty)
  home_key text,
  kind text not null check (kind in ('newer','address','asked','other')),
  item text check (item is null or item ~ '^up_[a-z0-9_]{2,37}$'),        -- the approved item a newer copy belongs to
  title text not null check (length(title) between 2 and 160),
  note text check (note is null or length(note) <= 500),
  files text[] not null check (cardinality(files) between 1 and 10),
  names text[] not null default '{}',
  dates jsonb not null default '[]'::jsonb,                               -- [{id, label, expires}]: id is the date being renewed, empty for a new one
  status text not null default 'submitted' check (status in ('submitted','filed','returned','replaced','closed')),
  client_key uuid unique,                                                 -- a retry on a weak connection is never saved twice
  submitted_by uuid default auth.uid(),
  submitted_name text,
  submitted_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_name text,
  reviewed_at timestamptz,
  reason text check (reason is null or length(reason) <= 500),
  filed_to text,                                                          -- other, an item (up_...), or doc:<line on the Renewals page>
  filed_title text,
  closed_name text,
  closed_at timestamptz,
  check ((kind = 'newer') = (item is not null)),
  check (kind <> 'newer' or applicant_id is not null)
);
create index if not exists family_sends_open on public.family_sends (status) where status = 'submitted';
create index if not exists family_sends_a on public.family_sends (applicant_id);
create index if not exists family_sends_h on public.family_sends (home_label) where applicant_id is null;
alter table public.family_sends enable row level security;
revoke all on public.family_sends from anon, authenticated;
grant select on public.family_sends to authenticated;
grant all on public.family_sends to service_role;
drop policy if exists family_sends_read on public.family_sends;
create policy family_sends_read on public.family_sends for select to authenticated
  using (case when applicant_id is null then (select public.can_area('view','renewals')) else (select public.can_area('view','applicants')) end);
drop trigger if exists zz_audit on public.family_sends;
create trigger zz_audit after insert or update or delete on public.family_sends for each row execute function public.audit_row();

-- the items that carry expiration dates
create or replace function public.fs_dated(p_item text) returns boolean language sql immutable as $$
  select coalesce(p_item in ('up_cpr','up_vehicle','up_pets','up_id'), false) $$;

-- checks a list of dates: every one is in the future, and every renewed one belongs to this family and this item
create or replace function public.fs_dates_ok(p_app uuid, p_item text, p jsonb) returns void language plpgsql stable security definer set search_path = public as $$
declare r jsonb; d date; t date := (now() at time zone 'America/Chicago')::date;
begin
  if jsonb_typeof(coalesce(p,'[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p,'[]'::jsonb)) > 20 then raise exception 'Too many dates.'; end if;
  for r in select * from jsonb_array_elements(coalesce(p,'[]'::jsonb)) loop
    if length(btrim(coalesce(r->>'label',''))) < 2 or length(r->>'label') > 200 then raise exception 'Say what each date is for.'; end if;
    if nullif(r->>'id','') is not null and not exists (select 1 from public.home_expirations where id = (r->>'id')::bigint and applicant_id = p_app and item = p_item and renewed_by is null) then
      raise exception 'That date was already updated. Please refresh the page.'; end if;
    -- an ID that never expires: no date to check, and an old date for it is retired when it is filed
    if coalesce(r->>'none','') = 'true' then
      if p_item is distinct from 'up_id' then raise exception 'Add the date for %.', r->>'label'; end if;
      continue; end if;
    begin d := (r->>'expires')::date; exception when others then raise exception 'Check the date for %.', r->>'label'; end;
    if d is null then raise exception 'Add the date for %.', r->>'label'; end if;
    if d < t then raise exception 'The date for % has already passed. Please check it.', r->>'label'; end if;
    if d > t + 5500 then raise exception 'The date for % is more than 15 years away. Please check it.', r->>'label'; end if;
  end loop;
  if (select count(*) <> count(distinct x->>'id') from jsonb_array_elements(coalesce(p,'[]'::jsonb)) x where nullif(x->>'id','') is not null) then raise exception 'The same date is listed twice.'; end if;
end $$;

-- a family sends a document. p_place: 'apply' (its application) or 'home' (a verified home's documents page)
create or replace function public.fs_send(p_place text, p_kind text, p_item text, p_title text, p_note text, p_files text[], p_names text[], p_dates jsonb, p_replaces bigint, p_key uuid)
returns bigint language plpgsql security definer set search_path = public as $$
declare a public.applicants; h text; fo text; bk text; f text; nid bigint; me uuid; o public.family_sends;
begin
  if p_key is null then raise exception 'Please refresh the page and try again.'; end if;
  if p_place = 'apply' then
    me := public.ap_my_id();
    if me is null then raise exception 'No application is open for this account.'; end if;
    select * into a from public.applicants where id = me;
    if a.stage in ('verified','withdrawn','denied') then raise exception 'This application is closed. Please call Benevolent House at (214) 774-4871.'; end if;
    h := a.home_label; fo := me::text; bk := 'applicants';
  elsif p_place = 'home' then
    h := public.my_home(); fo := public.fam_folder(); bk := 'family-docs';
    if h is null or fo is null then raise exception 'This page opens once your home is verified.'; end if;
  else raise exception 'Unknown page.'; end if;
  select id into nid from public.family_sends where client_key = p_key and submitted_by = auth.uid();
  if nid is not null then return nid; end if;
  if p_kind is null or p_kind not in ('newer','address','asked','other') then raise exception 'Choose what this document is.'; end if;
  if length(btrim(coalesce(p_title,''))) < 2 then raise exception 'Tell us what the document is.'; end if;
  if coalesce(cardinality(p_files),0) not between 1 and 10 then raise exception 'Choose between 1 and 10 files.'; end if;
  foreach f in array p_files loop
    if f is null or split_part(f,'/',1) <> fo or not exists (select 1 from storage.objects where bucket_id = bk and name = f) then raise exception 'Upload the file first.'; end if;
  end loop;
  if p_kind = 'newer' then
    if p_place <> 'apply' or p_item is null or p_item !~ '^up_' or not exists (select 1 from public.applicant_items where applicant_id = me and item = p_item and status = 'approved') then
      raise exception 'This item is open on your checklist. Please upload the document there.'; end if;
    if not public.fs_dated(p_item) and jsonb_array_length(coalesce(p_dates,'[]'::jsonb)) > 0 then raise exception 'This item does not have dates.'; end if;
    if p_item in ('up_cpr','up_vehicle','up_pets') and jsonb_array_length(coalesce(p_dates,'[]'::jsonb)) = 0 then raise exception 'Add the new date.'; end if;
    perform public.fs_dates_ok(me, p_item, p_dates);
  end if;
  if (select count(*) from public.family_sends where status = 'submitted' and (applicant_id = me or (me is null and applicant_id is null and home_label = h))) >= 20 then
    raise exception 'We are still reviewing the documents you sent. Please call us at (214) 774-4871.'; end if;
  if p_replaces is not null then
    select * into o from public.family_sends where id = p_replaces for update;
    if o.id is null or o.status <> 'returned' or (o.applicant_id is distinct from me) or o.home_label <> h then raise exception 'Please refresh the page and try again.'; end if;
    update public.family_sends set status = 'replaced' where id = o.id;
  end if;
  insert into public.family_sends(applicant_id, home_label, home_key, kind, item, title, note, files, names, dates, client_key, submitted_name)
  values (me, h, case when me is null then public.my_home_key() end, p_kind, case when p_kind = 'newer' then p_item end, left(btrim(p_title),160), nullif(left(btrim(coalesce(p_note,'')),500),''),
          p_files, coalesce(p_names,'{}'), case when p_kind = 'newer' then coalesce(p_dates,'[]'::jsonb) else '[]'::jsonb end, p_key, public.ap_reviewer_name(auth.uid()))
  returning id into nid;
  if me is not null then update public.applicants set last_activity = now(), stalled_alerted_at = null where id = me; end if;
  return nid;
end $$;

-- what a family sees about its own sends. p_app is only for staff looking at a family's page.
create or replace function public.fs_mine(p_place text, p_app uuid default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid; h text; out jsonb;
begin
  if p_place = 'apply' then
    me := case when p_app is not null and public.can_area('view','applicants') then p_app else public.ap_my_id() end;
    if me is null then return '[]'::jsonb; end if;
  else h := public.my_home(); if h is null then return '[]'::jsonb; end if; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'item', x.item, 'title', x.title, 'status', x.status, 'at', x.submitted_at, 'reason', x.reason, 'files', x.files, 'names', x.names, 'dates', x.dates) order by x.id desc), '[]'::jsonb) into out
    from (select * from public.family_sends where status not in ('replaced','closed') and case when me is not null then applicant_id = me else applicant_id is null and home_label = h end order by id desc limit 60) x;
  return out;
end $$;

-- staff file it or send it back. p_to: 'other', an item (up_...), or 'doc:' and a line on the Renewals page
create or replace function public.fs_review(p_id bigint, p_ok boolean, p_to text, p_title text, p_dates jsonb, p_due date, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare s public.family_sends; a public.applicants; o public.applicant_items; g public.home_doc_dates; r jsonb; e public.home_expirations; nid bigint; ar text; nm text;
begin
  select * into s from public.family_sends where id = p_id for update;
  if s.id is null then raise exception 'That document was not found.'; end if;
  ar := case when s.applicant_id is null then 'renewals' else 'applicants' end;
  if not public.can_area('edit', ar) then raise exception 'Only Benevolent House staff can do this.'; end if;
  if s.status <> 'submitted' then raise exception 'This was already reviewed. Please refresh the page.'; end if;
  nm := public.ap_reviewer_name(auth.uid());
  if p_ok is not true then
    if s.applicant_id is not null and exists (select 1 from public.applicants where id = s.applicant_id and stage in ('verified','withdrawn','denied')) then
      raise exception 'This application is no longer open, so the family cannot send it again there. Please call them, or put it on file.'; end if;
    if length(btrim(coalesce(p_reason,''))) < 5 then raise exception 'Tell the family what needs to change.'; end if;
    update public.family_sends set status = 'returned', reason = left(btrim(p_reason),500), reviewed_by = auth.uid(), reviewed_name = nm, reviewed_at = now() where id = p_id;
    return;
  end if;
  if length(btrim(coalesce(p_title,''))) < 2 then raise exception 'Say what the document is.'; end if;
  if s.applicant_id is not null then
    select * into a from public.applicants where id = s.applicant_id for update;
    if p_to = 'other' then
      if s.kind = 'newer' then raise exception 'Choose the item this belongs to.'; end if;
      insert into public.applicant_docs (applicant_id, kind, title, received_on, note, files, uploaded_name)
      values (s.applicant_id, 'other', left(btrim(p_title),160), (s.submitted_at at time zone 'America/Chicago')::date, s.note, s.files, coalesce(s.submitted_name,'The family') || ' (sent through the portal)');
    elsif p_to ~ '^up_' and p_to = any(public.ap_family_items()) then
      if p_to = any(public.ap_na_items(s.applicant_id)) then raise exception 'That item is marked not applicable or waived. Undo that first.'; end if;
      select * into o from public.applicant_items where applicant_id = s.applicant_id and item = p_to for update;
      perform public.fs_dates_ok(s.applicant_id, p_to, p_dates);
      if public.fs_dated(p_to) and p_to <> 'up_id' and o.status = 'approved' and jsonb_array_length(coalesce(p_dates,'[]'::jsonb)) = 0 then raise exception 'Add the new date.'; end if;
      if not public.fs_dated(p_to) and jsonb_array_length(coalesce(p_dates,'[]'::jsonb)) > 0 then raise exception 'This item does not have dates.'; end if;
      -- an approved item stays approved. Anything else waits for the usual review.
      insert into public.applicant_items(applicant_id, item, status, data, files, signers, submitted_at, submitted_by, updated_at)
      values (s.applicant_id, p_to, 'submitted', '{}'::jsonb, s.files, '[]'::jsonb, s.submitted_at, a.email, now())
      on conflict (applicant_id, item) do update set files = coalesce(applicant_items.files,'{}') || excluded.files, data = coalesce(applicant_items.data,'{}'::jsonb) - 'not_applicable',
        status = case when applicant_items.status = 'approved' then 'approved' else 'submitted' end, review_note = null, updated_at = now(),
        submitted_at = case when applicant_items.status = 'approved' then applicant_items.submitted_at else now() end;
      for r in select * from jsonb_array_elements(coalesce(p_dates,'[]'::jsonb)) loop
        e := null;
        if nullif(r->>'id','') is not null then select * into e from public.home_expirations where id = (r->>'id')::bigint for update;
        -- a second copy for the same car or person renews the date already on file instead of adding another
        else select * into e from public.home_expirations where applicant_id = s.applicant_id and item = p_to and renewed_by is null and lower(btrim(label)) = lower(btrim(r->>'label')) order by id desc limit 1 for update; end if;
        if coalesce(r->>'none','') = 'true' then if e.id is not null then update public.home_expirations set renewed_by = id where id = e.id; end if; continue; end if;
        if e.id is not null and e.expires_on = (r->>'expires')::date then continue; end if;
        insert into public.home_expirations(home_label, applicant_id, item, label, expires_on)
        values (case when a.stage = 'verified' then a.home_label else e.home_label end, s.applicant_id, p_to, left(btrim(r->>'label'),200), (r->>'expires')::date) returning id into nid;
        if e.id is not null then update public.home_expirations set renewed_by = nid where id = e.id; end if;
      end loop;
      -- the family's own form shows the dates now on file
      if jsonb_array_length(coalesce(p_dates,'[]'::jsonb)) > 0 then
        update public.applicant_items set data = coalesce(data,'{}'::jsonb) || jsonb_build_object('expirations', (select coalesce(jsonb_agg(jsonb_build_object('label', regexp_replace(label,'^[^:]*: ',''), 'date', expires_on) order by id),'[]'::jsonb)
          from public.home_expirations where applicant_id = s.applicant_id and item = p_to and renewed_by is null)
          || (select coalesce(jsonb_agg(jsonb_build_object('label', regexp_replace(n.l,'^[^:]*: ',''), 'date', '', 'none', true)),'[]'::jsonb) from (
               select x->>'label' as l from jsonb_array_elements(p_dates) x where coalesce(x->>'none','') = 'true'
               union select v->>'label' from jsonb_array_elements(coalesce(o.data->'expirations','[]'::jsonb)) v where coalesce(v->>'none','') = 'true' and not exists
                 (select 1 from jsonb_array_elements(p_dates) y where lower(btrim(regexp_replace(y->>'label','^[^:]*: ',''))) = lower(btrim(v->>'label')))) n(l))) where applicant_id = s.applicant_id and item = p_to;
      end if;
    else raise exception 'Choose where this belongs.'; end if;
    update public.applicants set last_activity = now(), stalled_alerted_at = null where id = s.applicant_id;
  else
    if p_to like 'doc:%' then
      select * into g from public.home_doc_dates where ikey = substr(p_to,5) and home_key = s.home_key order by due desc nulls last limit 1;
      if g.rkey is null then raise exception 'Choose where this belongs.'; end if;
      if cardinality(s.files) > 6 then raise exception 'A renewal can hold up to 6 files. Please file this under Other documents.'; end if;
      perform public.doc_due_ok(p_due);
      update public.doc_uploads set status = 'replaced' where ikey = g.ikey and status in ('submitted','returned');
      insert into public.doc_uploads(home_key, home_label, ikey, item, old_due, files, names, new_due, note, source, status, submitted_by, submitted_name, submitted_at, reviewed_by, reviewed_name, reviewed_at)
      values (g.home_key, s.home_label, g.ikey, g.item, g.due, s.files, s.names, p_due, s.note, 'family', 'accepted', s.submitted_by, s.submitted_name, s.submitted_at, auth.uid(), nm, now());
    elsif p_to is distinct from 'other' then raise exception 'Choose where this belongs.'; end if;
  end if;
  update public.family_sends set status = 'filed', reason = null, filed_to = p_to, filed_title = left(btrim(p_title),160), reviewed_by = auth.uid(), reviewed_name = nm, reviewed_at = now() where id = p_id;
end $$;

-- a document that was sent back and is no longer needed (for example, the family put it on their checklist instead) comes off the family's page.
-- The row, its files and who closed it are kept.
create or replace function public.fs_close(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare s public.family_sends;
begin
  select * into s from public.family_sends where id = p_id for update;
  if s.id is null then raise exception 'That document was not found.'; end if;
  if not public.can_area('edit', case when s.applicant_id is null then 'renewals' else 'applicants' end) then raise exception 'Only Benevolent House staff can do this.'; end if;
  if s.status <> 'returned' then raise exception 'Only a document that was sent back can be closed.'; end if;
  update public.family_sends set status = 'closed', closed_name = public.ap_reviewer_name(auth.uid()), closed_at = now() where id = p_id;
end $$;
revoke execute on function public.fs_close(bigint) from public, anon;
grant execute on function public.fs_close(bigint) to authenticated;

revoke execute on function public.fs_dates_ok(uuid,text,jsonb) from public, anon, authenticated;
revoke execute on function public.fs_send(text,text,text,text,text,text[],text[],jsonb,bigint,uuid), public.fs_mine(text,uuid), public.fs_review(bigint,boolean,text,text,jsonb,date,text) from public, anon;
grant execute on function public.fs_send(text,text,text,text,text,text[],text[],jsonb,bigint,uuid), public.fs_mine(text,uuid), public.fs_review(bigint,boolean,text,text,jsonb,date,text) to authenticated;
-- the family's own date boxes: a safeguard found in review, December 31, 2026
create or replace function public.ap_set_expirations(p_item text, p_rows jsonb) returns int language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id(); r jsonb; n int := 0;
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  if p_item not in ('up_cpr','up_vehicle','up_pets','up_id','up_home_ins') then raise exception 'Unknown item'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 20 then raise exception 'Too many dates'; end if;
  -- once staff approve an item, its dates change only through a newer copy that staff confirm. Earlier, renewed dates are never deleted.
  if exists (select 1 from public.applicant_items where applicant_id = me and item = p_item and status = 'approved') then raise exception 'This item is already approved.'; end if;
  delete from public.home_expirations where applicant_id = me and item = p_item and home_label is null and renewed_by is null;
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.home_expirations(applicant_id, item, label, expires_on) values (me, p_item, left(r->>'label',200), (r->>'expires')::date);
    n := n + 1;
  end loop;
  return n;
end $$;
commit;
notify pgrst, 'reload schema';
select 'family-sends-v1 ok' as done;
