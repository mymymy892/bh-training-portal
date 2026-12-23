-- Dec 22, 2026 (Ms. Orr): families applying only for kinship care follow the kinship rules (26 TAC Chapter 749, Subchapter W).
-- Pet vaccination records are not required (749.4559); police service call records always are (749.4503(c)(7)(B)).
-- Same test as kinOnly in apply/ap-items.js. Edits the live function; stops if a line is not found exactly once. Run after applicants-v16.sql.
do $do$
declare d text := pg_get_functiondef('public.ap_verify_gaps(uuid)'::regprocedure); e text[];
begin
  if position('kin boolean' in d) = 0 then
    foreach e slice 1 in array array[
      ['binti boolean;', 'binti boolean; kin boolean;'],
      ['  binti := exists', '  kin := case when jsonb_array_length(case when jsonb_typeof(d->''hhCareType'') = ''array'' then d->''hhCareType'' else ''[]''::jsonb end) > 0
    then not exists (select 1 from jsonb_array_elements_text(d->''hhCareType'') t where t not like ''Kinship%'')
    else coalesce((select kinship from public.applicants where id = p_id), false) end;
  binti := exists'],
      ['if k[1] = any(na) then continue; end if;', 'if k[1] = any(na) or (kin and k[1] = ''up_pets'') then continue; end if;'],
      ['when ''lead_calls'' then exists', 'when ''lead_calls'' then kin or exists'],
      ['expires_on < current_date and', 'expires_on < current_date and not (kin and coalesce(item,'''') = ''up_pets'') and']] loop
      if (length(d) - length(replace(d, e[1], ''))) / length(e[1]) <> 1 then raise exception 'Not found exactly once: %', e[1]; end if;
      d := replace(d, e[1], e[2]);
    end loop;
    execute d;
  end if;
end $do$;
