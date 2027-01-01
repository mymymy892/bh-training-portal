-- Dec 31, 2026 (Ms. Orr): a written questionnaire for everyone, at any age, then a phone follow-up.
-- 1. Children under 18 who live outside the home can be sent a questionnaire, or fill it out with the family (new kind: minor_child).
-- 2. A home cannot be marked Verified until every person in the home, and every child outside it who is in contact, has a written questionnaire.
--    The family's newest list wins, and a corrected name still matches by email.
-- The live functions are changed line by line, and nothing runs if they are not the version expected. No records change. No one is emailed.
begin;
alter table public.applicant_invites drop constraint if exists applicant_invites_kind_check;
alter table public.applicant_invites add constraint applicant_invites_kind_check check (kind in ('reference','household','adult_child','bgc_person','minor_child'));
do $$
declare src text; p text[]; f regprocedure;
begin
  f := 'public.ap_invite_add(text,text,text,text,text,text,text,text)'::regprocedure; src := pg_get_functiondef(f);
  if src not like '%minor_child%' then
    foreach p slice 1 in array array[['p_kind not in (''reference'',''household'',''adult_child'')','p_kind not in (''reference'',''household'',''adult_child'',''minor_child'')'],
                                     ['p_kind not in (''household'',''adult_child'')','p_kind not in (''household'',''adult_child'',''minor_child'')']] loop
      if length(src) - length(replace(src, p[1], '')) <> length(p[1]) then raise exception 'ap_invite_add is not the version expected: %', p[1]; end if;
      src := replace(src, p[1], p[2]);
    end loop;
    execute src;
  end if;
  f := 'public.ap_invite_together(uuid,jsonb)'::regprocedure; src := pg_get_functiondef(f);
  if src not like '%minor_child%' then
    if length(src) - length(replace(src, 'kind in (''household'',''adult_child'')', '')) <> length('kind in (''household'',''adult_child'')') then raise exception 'ap_invite_together is not the version expected'; end if;
    execute replace(src, 'kind in (''household'',''adult_child'')', 'kind in (''household'',''adult_child'',''minor_child'')');
  end if;
  f := 'public.ap_verify_gaps(uuid)'::regprocedure; src := pg_get_functiondef(f);
  if src not like '%questionnaire-v1%' then
    foreach p slice 1 in array array[
      ['item = ''household_today''), ''{}''::jsonb) into d;', 'item = ''household_today''), ''{}''::jsonb) into d;
  -- questionnaire-v1: the newest list of children outside the home wins; an approval is not an edit
  d := d || coalesce((select jsonb_build_object(''hhAdultKidsGate'', i.data->''hhAdultKidsGate'', ''hhAdultKids'', i.data->''hhAdultKids'') from public.applicant_items i
    where i.applicant_id = p_id and i.item in (''application'',''household_today'',''questionnaire'') and nullif(i.data->>''hhAdultKidsGate'','''') is not null
    order by case when i.reviewed_at is not null and abs(extract(epoch from i.updated_at - i.reviewed_at)) < 5 then i.submitted_at else coalesce(i.updated_at, i.submitted_at) end desc nulls last limit 1), ''{}''::jsonb)
       || coalesce((select jsonb_build_object(''hhMinorKidsGate'', i.data->''hhMinorKidsGate'', ''hhMinorKids'', i.data->''hhMinorKids'') from public.applicant_items i
    where i.applicant_id = p_id and i.item in (''application'',''household_today'',''questionnaire'') and nullif(i.data->>''hhMinorKidsGate'','''') is not null
    order by case when i.reviewed_at is not null and abs(extract(epoch from i.updated_at - i.reviewed_at)) < 5 then i.submitted_at else coalesce(i.updated_at, i.submitted_at) end desc nulls last limit 1), ''{}''::jsonb);'],
      -- everyone in the home, at any age
      [' and (coalesce(x->>''dob'','''') !~ ''^\d{4}-\d{2}-\d{2}$'' or left(x->>''dob'',10) <= to_char(current_date - interval ''3 years'', ''YYYY-MM-DD''))', ''],
      ['''Adult children questionnaires''', '''Questionnaires for children who live elsewhere'''],
      ['(case when d->>''hhAdultKidsGate'' = ''Yes'' and jsonb_typeof(d->''hhAdultKids'') = ''array'' then d->''hhAdultKids'' else ''[]''::jsonb end) x', '((case when d->>''hhAdultKidsGate'' = ''Yes'' and jsonb_typeof(d->''hhAdultKids'') = ''array'' then d->''hhAdultKids'' else ''[]''::jsonb end) || (case when d->>''hhMinorKidsGate'' = ''Yes'' and jsonb_typeof(d->''hhMinorKids'') = ''array'' then d->''hhMinorKids'' else ''[]''::jsonb end)) x'],
      ['v.kind = ''adult_child'' and v.status = ''completed'' and lower(btrim(v.name)) = lower(btrim(x->>''name'')))', 'v.kind in (''adult_child'',''minor_child'') and v.status = ''completed'' and (lower(btrim(v.name)) = lower(btrim(x->>''name'')) or (nullif(btrim(x->>''email''),'''') is not null and lower(btrim(v.email)) = lower(btrim(x->>''email'')))))']] loop
      if length(src) - length(replace(src, p[1], '')) <> length(p[1]) then raise exception 'ap_verify_gaps is not the version expected: %', left(p[1],80); end if;
      src := replace(src, p[1], p[2]);
    end loop;
    execute src;
  end if;
end $$;
commit;
notify pgrst, 'reload schema';
select 'questionnaire-v1 ok' as done, pg_get_functiondef('public.ap_verify_gaps(uuid)'::regprocedure) like '%questionnaire-v1%' as gaps,
  pg_get_functiondef('public.ap_invite_add(text,text,text,text,text,text,text,text)'::regprocedure) like '%minor_child%' as can_add, pg_get_functiondef('public.ap_invite_together(uuid,jsonb)'::regprocedure) like '%minor_child%' as together;
