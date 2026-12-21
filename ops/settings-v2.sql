-- Dec 21, 2026 (Ms. Orr): Settings step 2. Smaller switches beside "Manage families".
-- Nobody's access changes when this runs. "Manage families" still opens everything it opened before; the seven areas are extra choices.
-- An area is saved in approved_people.permissions as 'children:view' (look only) or 'children:edit' (look and change).
-- Anything not listed here still needs the full switch, so a missed spot can only mean less access, never more.
begin;
create or replace function public.can_area(p_level text, variadic p_areas text[]) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select a.access = 'leadership' or (a.access = 'staff' and ('manage_families' = any(a.permissions)
      or exists (select 1 from unnest(p_areas) x where (x||':edit') = any(a.permissions) or (p_level = 'view' and (x||':view') = any(a.permissions)))))
    from public.profiles p join public.approved_people a on a.email = lower(p.email) and a.active where p.id = auth.uid()), false) $$;
revoke execute on function public.can_area(text, text[]) from public, anon;
grant execute on function public.can_area(text, text[]) to authenticated, service_role;

-- the actions (saving, approving, sending): each one now also opens with "view and change" for its own area
do $$
declare m record; f record; d text; n text; rx constant text := '(public\.)?(has_perm\(''manage_families''(::text)?\)|ap_staff\(\)|ta_staff\(\))'; k int; done int := 0; missing text := '';
begin
  for m in select * from (values
    ('families','edit','add_home_reason fix_email keep_home_inactive set_home_adoption set_home_details set_home_kinship set_home_matched set_home_standing cert_issue'),
    ('families','view','inactive_reasons'),
    ('applicants','edit','ap_bgc_requested ap_carry_exp ap_carry_over ap_extend ap_homestudy ap_invite_cancel ap_lead_record ap_review ap_set_stage ap_visit'),
    ('renewals','edit','doc_add doc_note doc_note_end doc_review exp_edit exp_remove exp_renew'),
    ('children','edit','inv_paper inv_reopen inv_review inv_sent inv_sign pl_discharge pl_extra pl_item pl_kinship pl_quick pl_rec_set pl_ref_add pl_ref_done pl_save'),
    ('paperwork','edit','class_save class_skip pw_attach pw_ccr_skip pw_confirm pw_edit_doc pw_file_add pw_file_remove pw_flag pw_mark pw_new pw_on_file pw_save'),
    ('paperwork','view','class_todo pw_sync'),
    ('requests','edit','cc_set ta_decide ta_dfps_ok ta_mark_signed ta_resend ta_staff_log'),
    ('requests','view','ta_staff'),
    ('levels','edit','auth_save auth_void')) v(area, lvl, fns) loop
    for f in select x.name, p.oid from unnest(string_to_array(m.fns,' ')) x(name) left join (pg_proc p join pg_namespace s on s.oid = p.pronamespace and s.nspname = 'public') on p.proname = x.name loop
      if f.oid is null then missing := missing || ' ' || f.name; continue; end if;
      d := pg_get_functiondef(f.oid);
      if d ~ 'can_area\(' then continue; end if;
      if f.name = 'ta_staff' then d := replace(d, 'FUNCTION public.ta_staff()', 'FUNCTION public.@@()'); end if;
      select count(*) into k from regexp_matches(d, rx, 'g');
      if k = 0 then raise exception 'settings-v2: % does not check the families switch the way expected. Nothing was changed.', f.name; end if;
      n := regexp_replace(d, rx, format('public.can_area(%L, %L)', m.lvl, m.area), 'g');
      n := replace(n, 'FUNCTION public.@@()', 'FUNCTION public.ta_staff()');
      execute n; done := done + 1;
    end loop;
  end loop;
  raise notice 'settings-v2 actions updated: %. Not found:%', done, coalesce(nullif(missing,''),' none');
end $$;

-- the records: who may look, and who may change
do $$
declare m record; p record; e text; u text; c text; sql text; done int := 0; missing text := '';
  rx constant text := '\(\s*SELECT (public\.)?(has_perm\(''manage_families''(::text)?\)|ap_staff\(\)) AS \w+\)|(public\.)?has_perm\(''manage_families''(::text)?\)|(public\.)?ap_staff\(\)';
begin
  for m in select * from (values
    -- names, homes and statuses: every area needs these to show who a record belongs to
    ('public','approved_people','approved_read','view','families,applicants,renewals,children,paperwork,requests,levels'),
    ('public','profiles','profiles_read','view','families,applicants,renewals,children,paperwork,requests,levels'),
    ('public','homes','homes_read','view','families,applicants,renewals,children,paperwork,requests,levels'),
    ('public','family_profiles','family_profiles_read','view','families,applicants,children,paperwork'),
    ('public','approved_people','approved_insert','edit','families'), ('public','approved_people','approved_update','edit','families'),
    ('public','profiles','profiles_update','edit','families'), ('public','homes','homes_insert','edit','families'), ('public','homes','homes_update','edit','families'),
    ('public','family_profiles','family_profiles_insert','edit','families'), ('public','family_profiles','family_profiles_update','edit','families'),
    ('public','home_events','home_events_read','view','families'), ('public','home_events','home_events_insert','edit','families'), ('public','home_events','home_events_delete','edit','families'),
    ('public','standing_history','standing_history_read','view','families'), ('public','home_certificates','hc_staff','view','families'),
    ('public','placement_holds','placement_holds_read','view','families,children'),
    ('public','applicants','ap_staff_all','edit','applicants'), ('public','applicant_items','api_staff_all','edit','applicants'), ('public','applicant_invites','inv_staff_all','edit','applicants'),
    ('public','applicant_visits','visits_staff','edit','applicants'), ('public','applicant_stage_log','aplog_staff','view','applicants'), ('public','applicant_birthday_flags','abf_staff','view','applicants'),
    ('storage','objects','ap_files_add','edit','applicants'), ('storage','objects','ap_files_read','view','applicants'), ('storage','objects','ap_files_remove','edit','applicants'),
    ('public','home_expirations','exp_read','view','renewals,applicants'), ('public','home_doc_dates','home_doc_dates_read','view','renewals'), ('public','family_docs','family_docs_read','view','renewals'),
    ('public','doc_notes','doc_notes_read','view','renewals'), ('public','doc_uploads','doc_uploads_read','view','renewals'),
    ('public','home_docs','home_docs_read','view','renewals'), ('public','home_docs','home_docs_insert','edit','renewals'), ('public','home_docs','home_docs_update','edit','renewals'), ('public','home_docs','home_docs_delete','edit','renewals'),
    ('storage','objects','home_docs_files_read','view','renewals'), ('storage','objects','home_docs_files_add','edit','renewals'), ('storage','objects','home_docs_files_remove','edit','renewals'),
    ('storage','objects','fd_read','view','renewals,requests'), ('storage','objects','fd_add_staff','edit','renewals'),
    ('public','placements','placements_staff','view','children,paperwork,levels'), ('public','placement_items','placement_items_staff','view','children'), ('public','placement_records','placement_records_staff','view','children,paperwork'),
    ('public','placement_records_log','placement_records_log_staff','view','children'), ('public','placement_referrals','placement_referrals_staff','view','children'), ('public','placement_inventories','placement_inventories_staff','view','children'),
    ('public','isp_invites','isp_invites_staff','view','children'),
    ('public','paperwork','paperwork_staff','view','paperwork'), ('public','paperwork_edits','paperwork_edits_read','view','paperwork'), ('public','paperwork_files','paperwork_files_staff','view','paperwork'),
    ('public','paperwork_settings','paperwork_settings_read','view','paperwork'), ('public','class_reports','class_reports_read','view','paperwork'),
    ('storage','objects','paperwork_files_read','view','paperwork'), ('storage','objects','paperwork_files_add','edit','paperwork'),
    ('public','childcare_requests','cc_read','view','requests'), ('public','help_requests','help_staff','edit','requests'), ('public','time_away_office','time_away_office_read','view','requests'),
    ('public','child_authorizations','child_auth_staff','view','levels,children'), ('storage','objects','auth_files_read','view','levels'), ('storage','objects','auth_files_add','edit','levels'),
    ('public','drive_sync_runs','drive_sync_runs_read','view','families,children'),
    ('public','drive_items','drive_items_read','drive',''), ('public','drive_links','drive_links_read','link','view'), ('public','drive_links','drive_links_write','link','edit'),
    ('public','drive_links','drive_links_change','link','edit'), ('public','drive_links','drive_links_remove','link','edit')) v(s, t, pol, lvl, areas) loop
    select * into p from pg_policies where schemaname = m.s and tablename = m.t and policyname = m.pol;
    if not found then missing := missing || ' ' || m.pol; continue; end if;
    if coalesce(p.qual,'')||coalesce(p.with_check,'') ~ 'can_area\(' then continue; end if;
    if coalesce(p.qual,'')||coalesce(p.with_check,'') !~ rx then raise exception 'settings-v2: rule % is not worded the way expected. Nothing was changed.', m.pol; end if;
    e := case m.lvl
      -- Drive lists hold both kinds of folder: a family's folder follows Families, a child's folder follows Children
      when 'drive' then '((root like ''homes%'' and (select public.can_area(''view'',''families''))) or (root like ''%clients'' and (select public.can_area(''view'',''children''))) or (select public.has_perm(''manage_families'')))'
      when 'link' then format('((kind = ''home'' and (select public.can_area(%L,''families''))) or (kind = ''child'' and (select public.can_area(%L,''children''))) or (select public.has_perm(''manage_families'')))', m.areas, m.areas)
      else format('(select public.can_area(%L, %s))', m.lvl, (select string_agg(quote_literal(x), ',') from unnest(string_to_array(m.areas, ',')) x)) end;
    u := regexp_replace(p.qual, rx, e, 'g'); c := regexp_replace(p.with_check, rx, e, 'g');
    sql := format('alter policy %I on %I.%I', m.pol, m.s, m.t) || case when u is not null then ' using (' || u || ')' else '' end || case when c is not null then ' with check (' || c || ')' else '' end;
    execute sql; done := done + 1;
    -- a rule that covers looking and changing together needs a separate "look only" rule
    if p.cmd = 'ALL' then
      execute format('drop policy if exists %I on %I.%I', m.pol||'_view', m.s, m.t);
      execute format('create policy %I on %I.%I for select to authenticated using ((select public.can_area(''view'', %L)))', m.pol||'_view', m.s, m.t, m.areas);
    end if;
  end loop;
  raise notice 'settings-v2 rules updated: %. Not found:%', done, coalesce(nullif(missing,''),' none');
end $$;

-- starting an application adds the family to the approved list; staff with "Applicants: view and change" may do that for applicants only
drop policy if exists approved_insert_ap on public.approved_people;
create policy approved_insert_ap on public.approved_people for insert to authenticated with check ((select public.can_area('edit','applicants')) and access = 'caregiver' and standing = 'Applicant' and coalesce(cardinality(permissions),0) = 0);
drop policy if exists approved_update_ap on public.approved_people;
create policy approved_update_ap on public.approved_people for update to authenticated using ((select public.can_area('edit','applicants')) and access = 'caregiver' and standing = 'Applicant')
  with check ((select public.can_area('edit','applicants')) and access = 'caregiver' and standing = 'Applicant' and coalesce(cardinality(permissions),0) = 0);

alter table public.approved_people drop constraint if exists approved_permissions_known;
alter table public.approved_people add constraint approved_permissions_known check (permissions <@ array['view_training','record_trainings','manage_families','print_records','licensing','case_records','reports','billing','discrepancies','onboarding',
  'families:view','families:edit','applicants:view','applicants:edit','renewals:view','renewals:edit','children:view','children:edit','paperwork:view','paperwork:edit','requests:view','requests:edit','levels:view','levels:edit']::text[]);

-- Settings page: set one area for one person. "Manage families" is everything on "view and change"; lowering one area keeps the other six.
create or replace function public.settings_area(p_email text, p_area text, p_level text) returns text[] language plpgsql security definer set search_path = public as $$
declare r public.approved_people; n text[]; areas constant text[] := array['families','applicants','renewals','children','paperwork','requests','levels']; x text;
begin
  if not coalesce(public.bh_is_lead(), false) then raise exception 'Only Ms. Orr or Mr. Orr can change this.'; end if;
  if p_area is null or not (p_area = any(areas)) or p_level is null or p_level not in ('none','view','edit') then raise exception 'Unknown choice.'; end if;
  select * into r from public.approved_people where lower(email) = lower(p_email) for update;
  if not found or r.access <> 'staff' then raise exception 'Switches are only for staff.'; end if;
  n := coalesce(r.permissions, '{}');
  if 'manage_families' = any(n) then
    n := array_remove(n, 'manage_families');
    foreach x in array areas loop n := array_remove(array_remove(n, x||':view'), x||':edit') || (x||':edit'); end loop;
  end if;
  n := array_remove(array_remove(n, p_area||':view'), p_area||':edit');
  if p_level <> 'none' then n := n || (p_area||':'||p_level); end if;
  -- everything back on "view and change" is the full switch again
  if (select bool_and((a||':edit') = any(n)) from unnest(areas) a) then
    foreach x in array areas loop n := array_remove(n, x||':edit'); end loop; n := n || 'manage_families'::text;
  end if;
  update public.approved_people set permissions = n where email = r.email;
  return n;
end $$;
revoke execute on function public.settings_area(text,text,text) from public, anon;
grant execute on function public.settings_area(text,text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
select 'settings-v2 ok' as done;
