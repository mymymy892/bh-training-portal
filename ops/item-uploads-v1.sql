-- Dec 26, 2026 (Haddie, through Ms. Orr): an upload button on every applicant item, and one place to add background check results.
-- Adds one column and four functions, and updates ap_lead_record so a new file is added to the ones on file instead of replacing them.
-- Families never see the background check results or the extra staff files. Nothing is deleted.
begin;
alter table public.applicant_docs add column if not exists item text check (item is null or item ~ '^[a-z0-9_]{2,40}$');

create or replace function public.ap_staff_files_ok(p_id uuid, p_files text[]) returns void language plpgsql stable security definer set search_path = public as $$
declare f text;
begin
  if not public.can_area('edit','applicants') then raise exception 'Only Benevolent House staff can do this.'; end if;
  if not exists (select 1 from public.applicants where id = p_id) then raise exception 'Applicant not found.'; end if;
  if coalesce(cardinality(p_files),0) = 0 then raise exception 'Choose a file.'; end if;
  foreach f in array p_files loop
    if f is null or f not like 'staff/' || p_id::text || '/%' or not exists (select 1 from storage.objects where bucket_id = 'applicants' and name = f) then raise exception 'Upload the file again.'; end if;
  end loop;
end $$;
revoke all on function public.ap_staff_files_ok(uuid,text[]) from public, anon, authenticated;

-- a document the family gave staff (up_ items). It goes on the item itself: approved now, or left waiting for review.
create or replace function public.ap_item_upload(p_id uuid, p_item text, p_files text[], p_note text, p_approve boolean, p_exp jsonb default '[]'::jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare o public.applicant_items; nt text := nullif(left(btrim(coalesce(p_note,'')),500),''); d jsonb;
begin
  perform public.ap_staff_files_ok(p_id, p_files);
  if p_item is null or p_item !~ '^up_' or not (p_item = any(public.ap_family_items())) then raise exception 'Unknown item'; end if;
  if p_item = any(public.ap_na_items(p_id)) then raise exception 'This item is marked not applicable or waived. Undo that first.'; end if;
  select * into o from public.applicant_items where applicant_id = p_id and item = p_item for update;
  d := jsonb_build_object('staff_upload', public.ap_reviewer_name(auth.uid()), 'staff_upload_on', (now() at time zone 'America/Chicago')::date) || case when nt is null then '{}'::jsonb else jsonb_build_object('staff_note', nt) end;
  if o.status = 'approved' then
    update public.applicant_items set files = files || p_files, data = coalesce(data,'{}'::jsonb) || d, updated_at = now() where applicant_id = p_id and item = p_item;
  else
    insert into public.applicant_items(applicant_id, item, status, data, files, signers, submitted_at, submitted_by, reviewed_at, reviewed_by, updated_at)
    values (p_id, p_item, case when p_approve then 'approved' else 'submitted' end, d, p_files, '[]'::jsonb, now(), lower(auth.email()), case when p_approve then now() end, case when p_approve then auth.uid() end, now())
    on conflict (applicant_id, item) do update set status = excluded.status, files = coalesce(applicant_items.files,'{}') || excluded.files, data = (coalesce(applicant_items.data,'{}'::jsonb) - 'not_applicable') || excluded.data,
      submitted_at = now(), submitted_by = excluded.submitted_by, reviewed_at = excluded.reviewed_at, reviewed_by = excluded.reviewed_by, review_note = null, updated_at = now();
    if p_approve and jsonb_array_length(coalesce(p_exp,'[]'::jsonb)) > 0 then perform public.ap_carry_exp(p_id, p_item, p_exp); end if;
  end if;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = p_id;
end $$;
revoke all on function public.ap_item_upload(uuid,text,text[],text,boolean,jsonb) from public, anon;
grant execute on function public.ap_item_upload(uuid,text,text[],text,boolean,jsonb) to authenticated;

-- a staff file kept beside any other item. It never marks the item done.
create or replace function public.ap_item_file(p_id uuid, p_item text, p_title text, p_received date, p_note text, p_files text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.ap_staff_files_ok(p_id, p_files);
  if p_item is null or p_item !~ '^[a-z0-9_]{2,40}$' then raise exception 'Unknown item'; end if;
  if length(btrim(coalesce(p_title,''))) < 2 then raise exception 'Say what the document is.'; end if;
  if p_received is null or p_received > (now() at time zone 'America/Chicago')::date then raise exception 'Check the date received.'; end if;
  insert into public.applicant_docs (applicant_id, kind, item, title, received_on, note, files, uploaded_name)
  values (p_id, 'other', p_item, left(btrim(p_title),160), p_received, nullif(left(btrim(coalesce(p_note,'')),500),''), p_files, public.ap_reviewer_name(auth.uid()));
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = p_id;
end $$;
revoke all on function public.ap_item_file(uuid,text,text,date,text,text[]) from public, anon;
grant execute on function public.ap_item_file(uuid,text,text,date,text,text[]) to authenticated;

-- background check results, for one or more people. p_need: who is still waiting. Empty means everyone came back eligible, and the step is done.
create or replace function public.ap_bgc_result(p_id uuid, p_people text[], p_result text, p_received date, p_note text, p_files text[], p_need text[]) returns void
language plpgsql security definer set search_path = public as $$
declare o public.applicant_items; d jsonb; nt text; need text; fin boolean; today date := (now() at time zone 'America/Chicago')::date; who text[]; bad text;
begin
  perform public.ap_staff_files_ok(p_id, p_files);
  select array_agg(left(btrim(x),160)) into who from unnest(p_people) x where length(btrim(coalesce(x,''))) > 0;
  if coalesce(cardinality(who),0) = 0 then raise exception 'Choose who the results are for.'; end if;
  if p_result is null or p_result not in ('Eligible','Eligible with conditions','Not eligible','Other') then raise exception 'Choose what the results say.'; end if;
  if p_received is null or p_received > today then raise exception 'Check the date received.'; end if;
  select string_agg(rtrim(left(btrim(x),160),'.'), ', ') into need from unnest(p_need) x where length(btrim(coalesce(x,''))) > 0;
  fin := need is null;
  perform 1 from public.applicants where id = p_id for update;
  select * into o from public.applicant_items where applicant_id = p_id and item = 'lead_bgc' for update;
  d := coalesce(o.data,'{}'::jsonb);
  d := jsonb_set(d, '{results}', coalesce(d->'results','[]'::jsonb) || jsonb_build_array(jsonb_build_object('k', replace(gen_random_uuid()::text,'-',''), 'people', to_jsonb(who), 'result', p_result, 'on', p_received,
    'note', nullif(left(btrim(coalesce(p_note,'')),500),''), 'files', to_jsonb(p_files), 'by', public.ap_reviewer_name(auth.uid()), 'at', now())));
  if fin then
    -- the newest answer for each person decides
    select string_agg(distinct p, ', ') into bad from (select distinct on (lower(p.value)) p.value p, r.v->>'result' res from jsonb_array_elements(d->'results') with ordinality r(v,n), jsonb_array_elements_text(r.v->'people') p(value)
      where r.v->>'removed_at' is null and r.v->>'result' <> 'Other' order by lower(p.value), r.n desc) z where res = 'Not eligible';
    if bad is not null then raise exception 'Background checks cannot be marked cleared. Not eligible: %', bad; end if;
  end if;
  nt := btrim(regexp_replace(coalesce(d->>'notes',''), 'Still needed: .*?\.( Filed|$)', '\1'));
  if not fin then nt := btrim(nt || ' Still needed: ' || need || '.'); end if;
  d := d || jsonb_build_object('notes', nt);
  if coalesce(d->>'requested','') = '' then d := d || coalesce((select jsonb_build_object('requested', bgc_requested_on) from public.applicant_items where applicant_id = p_id and item = 'bgc' and bgc_requested_on is not null), '{}'::jsonb); end if;
  if fin then d := d || jsonb_build_object('cleared', p_received); else d := d - 'cleared'; end if;
  insert into public.applicant_items(applicant_id, item, status, data, files, submitted_at, submitted_by, reviewed_at, reviewed_by, updated_at)
  values (p_id, 'lead_bgc', case when fin then 'approved' else 'submitted' end, d, p_files, now(), lower(auth.email()), now(), auth.uid(), now())
  on conflict (applicant_id, item) do update set status = excluded.status, data = excluded.data, files = coalesce(applicant_items.files,'{}') || p_files, reviewed_at = now(), reviewed_by = auth.uid(), review_note = null, updated_at = now();
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = p_id;
end $$;
revoke all on function public.ap_bgc_result(uuid,text[],text,date,text,text[],text[]) from public, anon;
grant execute on function public.ap_bgc_result(uuid,text[],text,date,text,text[],text[]) to authenticated;

-- results added by mistake come off the page. The entry, who took it off and why, and the file are all kept, and the step opens again.
create or replace function public.ap_bgc_result_remove(p_id uuid, p_k text, p_why text) returns void language plpgsql security definer set search_path = public as $$
declare o public.applicant_items; e jsonb; nt text; need text; m text;
begin
  if not public.can_area('edit','applicants') then raise exception 'Only Benevolent House staff can do this.'; end if;
  if length(btrim(coalesce(p_why,''))) < 4 then raise exception 'Add a short reason.'; end if;
  select * into o from public.applicant_items where applicant_id = p_id and item = 'lead_bgc' for update;
  select v into e from jsonb_array_elements(coalesce(o.data->'results','[]'::jsonb)) v where v->>'k' = p_k and v->>'removed_at' is null;
  if e is null then raise exception 'Those results were not found.'; end if;
  nt := coalesce(o.data->>'notes','');
  m := substring(nt from 'Still needed: (.*?)\.(?: Filed|$)');
  select string_agg(rtrim(x,'.'), ', ') into need from jsonb_array_elements_text(e->'people') x where position(lower(rtrim(x,'.')) in lower(coalesce(m,''))) = 0;
  need := concat_ws(', ', nullif(m,''), need);
  nt := btrim(btrim(regexp_replace(nt, 'Still needed: .*?\.( Filed|$)', '\1')) || ' Still needed: ' || need || '.');
  update public.applicant_items set status = 'submitted', updated_at = now(),
    files = coalesce((select array_agg(f order by n) from unnest(files) with ordinality u(f,n) where not (e->'files' ? f)), '{}'),
    data = (data - 'cleared') || jsonb_build_object('notes', nt, 'results', (select jsonb_agg(case when v->>'k' = p_k then v || jsonb_build_object('removed_at', now(), 'removed_by', public.ap_reviewer_name(auth.uid()), 'removed_why', left(btrim(p_why),300)) else v end order by n) from jsonb_array_elements(data->'results') with ordinality r(v,n)))
   where applicant_id = p_id and item = 'lead_bgc';
end $$;
revoke all on function public.ap_bgc_result_remove(uuid,text,text) from public, anon;
grant execute on function public.ap_bgc_result_remove(uuid,text,text) to authenticated;

-- Record / Update: keeps the results and the files already on file. Police call records send their full list each time, so that one still replaces.
create or replace function public.ap_lead_record(p_id uuid, p_item text, p_data jsonb, p_files text[], p_done boolean default true)
returns public.applicant_items language plpgsql security definer set search_path = public as $$
declare r public.applicant_items; st text := case when p_done then 'approved' else 'submitted' end;
begin
  if not public.can_area('edit','applicants') then raise exception 'Only Benevolent House staff can record this.'; end if;
  if p_item !~ '^lead_[a-z0-9_]{2,34}$' and not (p_item = any(public.ap_family_items())) then raise exception 'Unknown item'; end if;
  insert into public.applicant_items(applicant_id, item, status, data, files, submitted_at, submitted_by, reviewed_at, reviewed_by, updated_at)
  values (p_id, p_item, st, coalesce(p_data,'{}'::jsonb), coalesce(p_files,'{}'), now(), lower(auth.email()), now(), auth.uid(), now())
  on conflict (applicant_id, item) do update set status = st, data = coalesce(applicant_items.data,'{}'::jsonb) || excluded.data,
     files = case when p_item = 'lead_calls' then excluded.files when coalesce(array_length(excluded.files,1),0) = 0 then applicant_items.files
       else coalesce(applicant_items.files,'{}') || array(select f from unnest(excluded.files) f where not (f = any(coalesce(applicant_items.files,'{}')))) end,
     reviewed_at = now(), reviewed_by = auth.uid(), review_note = null, updated_at = now()
  returning * into r;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = p_id;
  return r;
end $$;
revoke execute on function public.ap_lead_record(uuid,text,jsonb,text[],boolean) from public, anon;
grant execute on function public.ap_lead_record(uuid,text,jsonb,text[],boolean) to authenticated;
commit;
notify pgrst, 'reload schema';
select 'item-uploads-v1 ok' as done;
