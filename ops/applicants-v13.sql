-- Dec 21, 2026 (Ms. Orr): say "frequent visitor", the term licensing uses. Edits the wording inside the live functions and changes nothing else.
do $do$ declare f text; g text; begin
  f := pg_get_functiondef('public.ap_na(uuid,text,text,text,boolean,text)'::regprocedure);
  if position('Not a frequent visitor' in f) = 0 then
    g := replace(f, $q$'No longer visits regularly','Does not visit regularly'$q$, $q$'No longer a frequent visitor','Not a frequent visitor','No longer visits regularly','Does not visit regularly'$q$);
    if g = f then raise exception 'ap_na wording not found'; end if; execute g;
  end if;
  f := pg_get_functiondef('public.ap_verify_gaps(uuid)'::regprocedure);
  if position('household members and frequent visitors' in f) = 0 then
    g := replace(f, 'household members and regular visitors', 'household members and frequent visitors');
    if g = f then raise exception 'ap_verify_gaps wording not found'; end if; execute g;
  end if;
end $do$;
select 'applicants-v13 ok' as done, position('Not a frequent visitor' in pg_get_functiondef('public.ap_na(uuid,text,text,text,boolean,text)'::regprocedure)) > 0 as reasons,
  position('frequent visitors' in pg_get_functiondef('public.ap_verify_gaps(uuid)'::regprocedure)) > 0 as checklist;
