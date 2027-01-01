-- Dec 31, 2026 (Ms. Orr): the home study questionnaire asks again about children who live outside the home, with their contact details.
-- A home cannot be marked Verified until each adult child on the family's newest list has answered. A corrected name still matches by email.
-- Two lines of ap_verify_gaps change. No records change, and no one is emailed.
do $$
declare src text := pg_get_functiondef('public.ap_verify_gaps(uuid)'::regprocedure);
  a text := 'item = ''household_today''), ''{}''::jsonb) into d;';
  b text := 'v.kind = ''adult_child'' and v.status = ''completed'' and lower(btrim(v.name)) = lower(btrim(x->>''name'')))';
begin
  if src like '%questionnaire-v1%' then return; end if;
  if (length(src) - length(replace(src, a, ''))) <> length(a) or (length(src) - length(replace(src, b, ''))) <> length(b) then raise exception 'ap_verify_gaps is not the version expected'; end if;
  src := replace(src, a, a || '
  -- questionnaire-v1: the newest list of adult children wins; an approval is not an edit
  d := d || coalesce((select jsonb_build_object(''hhAdultKidsGate'', i.data->''hhAdultKidsGate'', ''hhAdultKids'', i.data->''hhAdultKids'') from public.applicant_items i
    where i.applicant_id = p_id and i.item in (''application'',''household_today'',''questionnaire'') and nullif(i.data->>''hhAdultKidsGate'','''') is not null
    order by case when i.reviewed_at is not null and abs(extract(epoch from i.updated_at - i.reviewed_at)) < 5 then i.submitted_at else coalesce(i.updated_at, i.submitted_at) end desc nulls last limit 1), ''{}''::jsonb);');
  src := replace(src, b, 'v.kind = ''adult_child'' and v.status = ''completed'' and (lower(btrim(v.name)) = lower(btrim(x->>''name'')) or (nullif(btrim(x->>''email''),'''') is not null and lower(btrim(v.email)) = lower(btrim(x->>''email'')))))');
  execute src;
end $$;
select 'questionnaire-v1 ok' as done, pg_get_functiondef('public.ap_verify_gaps(uuid)'::regprocedure) like '%questionnaire-v1%' as live;
