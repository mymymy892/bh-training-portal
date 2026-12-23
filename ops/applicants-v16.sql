-- Dec 22, 2026 (Haddie, Ms. Orr): police service call records (lead_calls). Run after applicants-v15.sql.
-- Edits the live functions line by line, because settings-v2 changed them after v1 and v12 were written. Stops if a line is not found exactly once.
-- 1. Removing the last file from the police step really clears it. Every other step keeps its files, as before.
-- 2. When a caregiver says police have come to a home in the past two years, Texas requires the records (26 TAC 749.901(c)(7)(A)),
--    so the home cannot be marked Verified until the step is finished. 3. Families never learn the step exists.
do $do$
declare d text; e text[];
begin
  foreach e slice 1 in array array[
    ['ap_lead_record', 'files = case when array_length(excluded.files,1) > 0', 'files = case when p_item = ''lead_calls'' or array_length(excluded.files,1) > 0'],
    ['ap_verify_gaps', '[''finance'',''Financial statement'']', '[''lead_calls'',''Police service call records''],[''finance'',''Financial statement'']'],
    ['ap_verify_gaps', 'when ''up_vehicle'' then', 'when ''lead_calls'' then exists (select 1 from public.applicant_items where applicant_id = p_id and item = ''bgc'' and (data->>''cg1ServiceGate'' = ''Yes'' or (data->>''cg2ServiceGate'' = ''Yes'' and coalesce(d->>''hhSecond'',''Yes'') = ''Yes'')))
      when ''up_vehicle'' then'],
    ['ap_verify_gaps', 'k[1] not in (''household_today'',''hmbgc''', 'k[1] not in (''lead_calls'',''household_today'',''hmbgc'''],
    ['ap_my_lead_status', 'item ~ ''^lead_''', 'item ~ ''^lead_'' and item <> ''lead_calls''']] loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = e[1];
    if position(e[3] in d) > 0 then continue; end if;
    if (length(d) - length(replace(d, e[2], ''))) / length(e[2]) <> 1 then raise exception 'Not found exactly once in %: %', e[1], e[2]; end if;
    execute replace(d, e[2], e[3]);
  end loop;
end $do$;
notify pgrst, 'reload schema';
select proname, position('lead_calls' in prosrc) > 0 as updated, (length(prosrc) - length(replace(prosrc,'lead_calls',''))) / 10 as times,
  has_function_privilege('anon', oid, 'execute') as anon_can, has_function_privilege('authenticated', oid, 'execute') as signed_in_can
from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ap_lead_record','ap_verify_gaps','ap_my_lead_status') order by 1;
