-- Dec 31, 2026 (Ms. Orr): two caregivers can work on the same form at the same time without erasing each other.
-- A save now sends only the answers that person changed (p_set), what those answers were when they last saw them (p_base), and any that no longer apply (p_gone).
-- If both changed the same written answer, both are kept. Nothing here changes a saved answer, signs anything or emails anyone.
create or replace function public.ap_draft_merge(p_old jsonb, p_base jsonb, p_new jsonb) returns jsonb language plpgsql immutable set search_path = public as $$
declare o text; b text; n text;
begin
  if p_old is null or p_old = 'null'::jsonb or p_old = p_new or p_old = coalesce(p_base,'null'::jsonb) then return p_new; end if;
  if jsonb_typeof(p_old) = 'string' and jsonb_typeof(p_new) = 'string' then
    o := p_old#>>'{}'; n := p_new#>>'{}'; b := coalesce(p_base#>>'{}','');
    if btrim(o) = '' then return p_new; end if;
    if length(b) > 0 and position(b in o) > 0 then return to_jsonb(overlay(o placing n from position(b in o) for length(b))); end if;
    if position(o in n) > 0 then return p_new; end if;
    if position(n in o) > 0 then return p_old; end if;
    return to_jsonb(o || E'\n\n' || n);
  end if;
  if jsonb_typeof(p_old) = 'array' and jsonb_typeof(p_new) = 'array' then
    return p_new || coalesce((select jsonb_agg(x) from jsonb_array_elements(p_old) x
      where not (p_new @> jsonb_build_array(x)) and not (case when jsonb_typeof(p_base) = 'array' then p_base else '[]'::jsonb end @> jsonb_build_array(x))), '[]'::jsonb);
  end if;
  return p_new;
end $$;
create or replace function public.ap_draft(p_item text, p_set jsonb, p_base jsonb, p_gone text[], p_long text[], p_fill jsonb default '{}'::jsonb) returns public.applicant_items
language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id(); a public.applicants; r public.applicant_items; d jsonb; k text; v jsonb;
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  select * into a from public.applicants where id = me for update;  -- one save at a time for a family
  if a.stage in ('verified','withdrawn','denied') then raise exception 'This application is closed. Please call Benevolent House at (214) 774-4871.'; end if;
  if not (p_item = any(public.ap_family_items())) or p_item = 'esign' then raise exception 'Unknown item'; end if;
  if p_item = any(public.ap_final_items()) and public.ap_stage_order(a.stage) < public.ap_stage_order('final') then raise exception 'This opens at your final walk-through.'; end if;
  if jsonb_typeof(coalesce(p_set,'{}'::jsonb)) <> 'object' or jsonb_typeof(coalesce(p_base,'{}'::jsonb)) <> 'object' or jsonb_typeof(coalesce(p_fill,'{}'::jsonb)) <> 'object' then raise exception 'That did not save.'; end if;
  select * into r from public.applicant_items where applicant_id = me and item = p_item;
  if r.status in ('approved','submitted','signing') then return r; end if;  -- already sent or signed: nothing is changed, and the page shows the latest
  -- p_fill: answers the page filled in from the application. They are kept only where nothing is saved yet.
  d := ((coalesce(p_fill,'{}'::jsonb) - array['bh_note','not_applicable','by_link']) || coalesce(r.data,'{}'::jsonb)) - coalesce(p_gone,'{}');
  for k, v in select * from jsonb_each(coalesce(p_set,'{}'::jsonb)) loop
    if k in ('bh_note','not_applicable','by_link') then continue; end if;
    d := jsonb_set(d, array[k], case when k = any(coalesce(p_long,'{}')) then public.ap_draft_merge(d->k, p_base->k, v) else v end, true);
  end loop;
  if not public.ap_private_ok(d) then raise exception 'Private numbers are kept only in the signed PDF.'; end if;
  if pg_column_size(d) > 200000 then raise exception 'That is too much to save at once.'; end if;
  insert into public.applicant_items(applicant_id, item, status, data, files, signers, submitted_at, submitted_by, updated_at)
  values (me, p_item, 'draft', d, '{}', '[]'::jsonb, now(), lower(auth.email()), now())
  on conflict (applicant_id, item) do update set status = case when applicant_items.status = 'returned' then 'returned' else 'draft' end,
     data = excluded.data, submitted_by = excluded.submitted_by, updated_at = now()
  returning * into r;
  update public.applicants set last_activity = now(), stalled_alerted_at = null, updated_at = now() where id = me;
  return r;
end $$;
revoke execute on function public.ap_draft(text, jsonb, jsonb, text[], text[], jsonb) from public, anon;
grant execute on function public.ap_draft(text, jsonb, jsonb, text[], text[], jsonb) to authenticated;
notify pgrst, 'reload schema';
select 'draft-merge-v1 ok' as done, has_function_privilege('authenticated','public.ap_draft(text,jsonb,jsonb,text[],text[],jsonb)','execute') as families_can_save,
  has_function_privilege('anon','public.ap_draft(text,jsonb,jsonb,text[],text[],jsonb)','execute') as signed_out_can_save;
