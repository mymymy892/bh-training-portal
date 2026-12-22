-- Dec 21, 2026 (Ms. Orr): a household member, frequent visitor or helper who is 18 or older can get their own background check form by email.
-- The family (or staff) sends it, the person fills it out and signs on a private link, and Ms. Orr and Haddie are emailed as each one arrives.
-- The Social Security and license numbers go only into the signed PDF, saved in the staff folder. The family sees "Sent", "Opened" or "Completed", never the answers.
-- Run after applicants-v13.sql.
begin;
alter table public.applicant_invites drop constraint if exists applicant_invites_kind_check;
alter table public.applicant_invites add constraint applicant_invites_kind_check check (kind in ('reference','household','adult_child','bgc_person'));
alter table public.applicant_invites add column if not exists bgc_alerted_at timestamptz;
alter table public.applicant_invites add column if not exists bgc_requested_at timestamptz;
alter table public.applicant_invites add column if not exists bgc_requested_on date;
alter table public.applicant_invites add column if not exists bgc_requested_name text;
alter table public.applicant_invites add column if not exists bgc_req_files text[] not null default '{}';
create unique index if not exists applicant_invites_bgc_one on public.applicant_invites (applicant_id, lower(name)) where kind = 'bgc_person' and status <> 'cancelled';

-- everyone who needs a check (not marked "not applicable") and where their form stands
create or replace function public.ap_bgc_people(p_id uuid) returns table(person text, was text, linked boolean, done boolean, asked boolean)
language sql stable security definer set search_path = public as $$
  select n.person, n.was,
    exists (select 1 from public.applicant_invites v where v.applicant_id = p_id and v.kind = 'bgc_person' and v.status <> 'cancelled' and lower(btrim(v.name)) = lower(n.person)),
    exists (select 1 from public.applicant_invites v where v.applicant_id = p_id and v.kind = 'bgc_person' and v.status = 'completed' and lower(btrim(v.name)) = lower(n.person))
      or exists (select 1 from public.applicant_items i, jsonb_each_text(case when jsonb_typeof(i.data) = 'object' then i.data else '{}'::jsonb end) e
           where i.applicant_id = p_id and i.item = 'hmbgc' and i.status in ('submitted','approved') and e.key ~ '^hm\d+Name$' and lower(btrim(e.value)) = lower(n.person)),
    exists (select 1 from public.applicant_invites v where v.applicant_id = p_id and v.kind = 'bgc_person' and lower(btrim(v.name)) = lower(n.person))
  from public.ap_check_people(p_id) n
  where not exists (select 1 from public.applicant_na x where x.applicant_id = p_id and x.item = 'hmbgc' and x.undone_at is null and lower(x.person) = lower(n.person) and x.was = n.was) $$;
revoke all on function public.ap_bgc_people(uuid) from public, anon, authenticated;
grant execute on function public.ap_bgc_people(uuid) to service_role;

-- who is still missing: someone who was sent a link and has not finished, or whose link was removed and who is not on the family's form
create or replace function public.ap_bgc_missing(p_id uuid) returns text language sql stable security definer set search_path = public as $$
  select string_agg(person, ', ') from public.ap_bgc_people(p_id) where asked and not done $$;
revoke all on function public.ap_bgc_missing(uuid) from public, anon, authenticated;

create or replace function public.ap_bgc_invite(p_person text, p_email text, p_id uuid default null) returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid; a public.applicants; em text := nullif(lower(btrim(coalesce(p_email,''))),''); pn text; ws text; dn boolean; ln boolean; rel text; nid uuid; db text; old int;
begin
  if p_id is not null then
    if public.can_area('edit', 'applicants') is not true then raise exception 'Only Benevolent House staff can do this.'; end if;
    me := p_id;
  else me := public.ap_my_id(); end if;
  if me is null then raise exception 'No application is open for this account.'; end if;
  select * into a from public.applicants where id = me;
  if a.id is null or a.stage in ('verified','withdrawn','denied') then raise exception 'This application is closed.'; end if;
  if em is null or em !~ '^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]{2,}$' then raise exception 'Please enter a valid email address.'; end if;
  if em = lower(a.email) or em = lower(coalesce(a.email2,'')) then raise exception 'Please use the other person''s own email address.'; end if;
  select b.person, b.was, b.done, b.linked into pn, ws, dn, ln from public.ap_bgc_people(me) b where lower(b.person) = lower(btrim(coalesce(p_person,''))) limit 1;
  if pn is null then raise exception 'That person is not listed on the application.'; end if;
  if ln then raise exception 'They already have a link. Use Resend.'; end if;
  if dn then raise exception 'Their form was already sent to Benevolent House.'; end if;
  db := split_part(ws, '|', 2);
  if db ~ '^\d{4}-\d{2}-\d{2}$' and db > to_char((now() at time zone 'America/Chicago')::date - interval '18 years', 'YYYY-MM-DD') then
    raise exception 'A parent signs for anyone under 18, so please fill out that form in the portal.'; end if;
  select count(*) into old from public.applicant_invites where applicant_id = me and kind = 'bgc_person' and lower(name) = lower(pn);
  if old >= 5 then raise exception 'This form has been sent to that person several times. Please call us at (214) 774-4871.'; end if;
  rel := case when ws like 'member|%' then 'Household member' else coalesce(
    (select nullif(x->>'role','') from public.applicant_items i, jsonb_array_elements(case when jsonb_typeof(i.data->'hhVisitors') = 'array' then i.data->'hhVisitors' else '[]'::jsonb end) x
      where i.applicant_id = me and i.item in ('application','household_today') and lower(btrim(x->>'name')) = lower(pn) order by i.item desc limit 1), 'Frequent visitor') end;
  insert into public.applicant_invites (applicant_id, kind, name, email, relation, mode) values (me, 'bgc_person', left(pn,120), em, rel, 'link') returning id into nid;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = me;
  return nid;
end $$;
revoke all on function public.ap_bgc_invite(text,text,uuid) from public, anon;
grant execute on function public.ap_bgc_invite(text,text,uuid) to authenticated;

-- when each person who needs a check has sent their own form, the item is ready for staff to review
create or replace function public.ap_bgc_sync(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.ap_bgc_people(p_id) where linked and done) or exists (select 1 from public.ap_bgc_people(p_id) where not done) then return; end if;
  insert into public.applicant_items (applicant_id, item, status, data, files, signers, submitted_at, updated_at)
  select p_id, 'hmbgc', 'submitted', '{"by_link":true}'::jsonb, '{}', coalesce(jsonb_agg(jsonb_build_object('name', v.name, 'at', v.completed_at)), '[]'::jsonb), now(), now()
    from public.applicant_invites v where v.applicant_id = p_id and v.kind = 'bgc_person' and v.status = 'completed'
  on conflict (applicant_id, item) do update set status = 'submitted', data = excluded.data, files = '{}', signers = excluded.signers, submitted_at = now(), updated_at = now(), review_note = null
    where applicant_items.status in ('draft','returned');
end $$;
revoke all on function public.ap_bgc_sync(uuid) from public, anon, authenticated;

-- called only by the email function, after it has saved the signed PDF in the staff folder
create or replace function public.ap_bgc_done(p_token text, p_path text, p_data jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v public.applicant_invites;
begin
  select * into v from public.applicant_invites where token = p_token and kind = 'bgc_person' for update;
  if v.id is null or v.status = 'cancelled' or v.expires_at < now() then raise exception 'This link is no longer active. Please call Benevolent House at (214) 774-4871.'; end if;
  if v.status = 'completed' then raise exception 'This form was already sent. Thank you!'; end if;
  if p_path not like 'staff/' || v.applicant_id::text || '/%' then raise exception 'Wrong folder'; end if;
  update public.applicant_invites set status = 'completed', completed_at = now(), data = p_data || jsonb_build_object('file', p_path) where id = v.id;
  insert into public.applicant_docs (applicant_id, kind, title, received_on, files, uploaded_name)
  values (v.applicant_id, 'other', left('Background check consent: ' || v.name, 160), (now() at time zone 'America/Chicago')::date, array[p_path], left(v.name || ' (private link)', 160));
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = v.applicant_id;
  perform public.ap_bgc_sync(v.applicant_id);
  return v.id;
end $$;
revoke all on function public.ap_bgc_done(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.ap_bgc_done(text,text,jsonb) to service_role;

-- staff: the checks for this person were submitted (date and copy), or undo
create or replace function public.ap_person_checks(p_invite uuid, p_undo boolean default false, p_on date default null, p_files text[] default '{}') returns void language plpgsql security definer set search_path = public as $$
declare v public.applicant_invites; f text; t date := (now() at time zone 'America/Chicago')::date;
begin
  if public.can_area('edit', 'applicants') is not true then raise exception 'Only Benevolent House staff can record this.'; end if;
  select * into v from public.applicant_invites where id = p_invite and kind = 'bgc_person' and status = 'completed' for update;
  if v.id is null then raise exception 'That form has not been sent yet.'; end if;
  if p_undo then
    update public.applicant_docs set removed_at = now(), removed_name = public.ap_reviewer_name(auth.uid()), removed_why = 'Submission record cleared'
     where applicant_id = v.applicant_id and removed_at is null and files = v.bgc_req_files;
    update public.applicant_invites set bgc_requested_at = null, bgc_requested_on = null, bgc_requested_name = null, bgc_req_files = '{}' where id = v.id;
    return;
  end if;
  if v.bgc_requested_at is not null then raise exception 'That is already recorded.'; end if;
  if p_on is null then raise exception 'Add the date the checks were submitted.'; end if;
  if p_on > t then raise exception 'That date is after today. Check the date.'; end if;
  if p_on < t - 120 then raise exception 'That date is more than 120 days ago. Check the date.'; end if;
  if coalesce(cardinality(p_files),0) = 0 then raise exception 'Upload the copy of the submission.'; end if;
  foreach f in array p_files loop
    if f not like 'staff/' || v.applicant_id::text || '/%' or not exists (select 1 from storage.objects where bucket_id = 'applicants' and name = f) then raise exception 'Upload the file again.'; end if;
  end loop;
  update public.applicant_invites set bgc_requested_at = now(), bgc_requested_on = p_on, bgc_requested_name = public.ap_reviewer_name(auth.uid()), bgc_req_files = p_files where id = v.id;
  insert into public.applicant_docs (applicant_id, kind, title, received_on, files, uploaded_name)
  values (v.applicant_id, 'other', left('Background check submission: ' || v.name, 160), p_on, p_files, public.ap_reviewer_name(auth.uid()));
end $$;
revoke all on function public.ap_person_checks(uuid,boolean,date,text[]) from public, anon;
grant execute on function public.ap_person_checks(uuid,boolean,date,text[]) to authenticated;

-- staff: something on a finished form needs to be corrected. The first copy stays on file, and the person can be sent a new form.
create or replace function public.ap_person_redo(p_invite uuid) returns void language plpgsql security definer set search_path = public as $$
declare v public.applicant_invites;
begin
  if public.can_area('edit', 'applicants') is not true then raise exception 'Only Benevolent House staff can do this.'; end if;
  select * into v from public.applicant_invites where id = p_invite and kind = 'bgc_person' and status = 'completed' for update;
  if v.id is null then raise exception 'That form is not finished yet.'; end if;
  if exists (select 1 from public.applicant_items where applicant_id = v.applicant_id and item = 'hmbgc' and status = 'approved') then raise exception 'This item is approved. Reopen it first.'; end if;
  update public.applicant_invites set status = 'cancelled' where id = v.id;
  update public.applicant_items set status = 'draft', updated_at = now() where applicant_id = v.applicant_id and item = 'hmbgc' and status = 'submitted' and data->>'by_link' = 'true';
end $$;
revoke all on function public.ap_person_redo(uuid) from public, anon;
grant execute on function public.ap_person_redo(uuid) to authenticated;

-- marking someone not applicable, or taking them off the application, turns off a link they have not finished
create or replace function public.ap_bgc_na_sync() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.item = 'hmbgc' and new.undone_at is null then
    update public.applicant_invites set status = 'cancelled' where applicant_id = new.applicant_id and kind = 'bgc_person' and status in ('new','sent','opened') and lower(btrim(name)) = lower(new.person);
    perform public.ap_bgc_sync(new.applicant_id);
  end if;
  return null;
end $$;
drop trigger if exists ap_bgc_na_sync on public.applicant_na;
create trigger ap_bgc_na_sync after insert on public.applicant_na for each row execute function public.ap_bgc_na_sync();

create or replace function public.ap_bgc_item_sync() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.item in ('application','household_today') and new.status in ('submitted','approved') then
    update public.applicant_invites v set status = 'cancelled' where v.applicant_id = new.applicant_id and v.kind = 'bgc_person' and v.status in ('new','sent','opened')
      and not exists (select 1 from public.ap_check_people(new.applicant_id) n where lower(n.person) = lower(btrim(v.name)));
    perform public.ap_bgc_sync(new.applicant_id);
  end if;
  return null;
end $$;
drop trigger if exists ap_bgc_item_sync on public.applicant_items;
create trigger ap_bgc_item_sync after insert or update on public.applicant_items for each row execute function public.ap_bgc_item_sync();

-- the form cannot be approved while someone who was sent a link has not finished
create or replace function public.ap_bgc_approve_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare m text;
begin
  if new.item = 'hmbgc' and new.status = 'approved' and old.status is distinct from 'approved' then
    m := public.ap_bgc_missing(new.applicant_id);
    if m is not null then raise exception 'Still waiting on a background check form for: %.', m; end if;
  end if;
  return new;
end $$;
drop trigger if exists ap_bgc_approve_guard on public.applicant_items;
create trigger ap_bgc_approve_guard before update on public.applicant_items for each row execute function public.ap_bgc_approve_guard();

-- two small additions inside functions that are already live: private answers can never be sent the reference way, and Verified waits on these forms
do $do$ declare f text; g text; begin
  f := pg_get_functiondef('public.ap_invite_submit(text,jsonb)'::regprocedure);
  if position('bgc_person' in f) = 0 then
    g := replace(f, 'if v.status = ''completed'' then raise', 'if v.kind = ''bgc_person'' then raise exception ''Please refresh the page and try again.''; end if;' || chr(10) || '  if v.status = ''completed'' then raise');
    if g = f then raise exception 'ap_invite_submit is not what was expected'; end if; execute g;
  end if;
  f := pg_get_functiondef('public.ap_verify_gaps(uuid)'::regprocedure);
  if position('ap_bgc_missing' in f) = 0 then
    g := replace(f, 'for r in select label from public.home_expirations', 'if public.ap_bgc_missing(p_id) is not null then miss := miss || (''Background check form: '' || public.ap_bgc_missing(p_id)); end if;' || chr(10) || '  for r in select label from public.home_expirations');
    if g = f then raise exception 'ap_verify_gaps is not what was expected'; end if; execute g;
  end if;
end $do$;
commit;
notify pgrst, 'reload schema';
select 'applicants-v14 ok' as done, (select count(*) from public.applicant_invites where kind = 'bgc_person') as links,
  has_function_privilege('anon','public.ap_bgc_invite(text,text,uuid)','execute') as anon_can_invite,
  has_function_privilege('authenticated','public.ap_bgc_done(text,text,jsonb)','execute') as family_can_finish;
