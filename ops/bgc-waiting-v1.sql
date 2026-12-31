-- Dec 30, 2026 (Haddie, through Ms. Orr): change who we are still waiting on for background checks, without adding a new result.
-- Checking someone opens the step again. Checking no one marks it cleared. Every change is kept with who made it and why. No file or result is removed.
create or replace function public.ap_bgc_waiting(p_id uuid, p_need text[], p_why text) returns void language plpgsql security definer set search_path = public as $$
declare o public.applicant_items; d jsonb; nt text; need text; bad text; w text := btrim(coalesce(p_why,'')); fin boolean;
begin
  if not coalesce(public.can_area('edit','applicants'), false) then raise exception 'Only Benevolent House staff can do this.'; end if;
  if length(w) < 4 then raise exception 'Add a short reason.'; end if;
  select string_agg(rtrim(left(btrim(x),160),'.'), ', ') into need from unnest(p_need) x where length(btrim(coalesce(x,''))) > 0;
  fin := need is null;
  select * into o from public.applicant_items where applicant_id = p_id and item = 'lead_bgc' for update;
  if o.item is null then raise exception 'No results are on file yet. Add the first result instead.'; end if;
  d := coalesce(o.data,'{}'::jsonb);
  if fin then
    if coalesce(cardinality(o.files),0) = 0 then raise exception 'There is no State letter or result on file, so this cannot be marked cleared.'; end if;
    select string_agg(distinct p, ', ') into bad from (select distinct on (lower(p.value)) p.value p, r.v->>'result' res from jsonb_array_elements(coalesce(d->'results','[]'::jsonb)) with ordinality r(v,n), jsonb_array_elements_text(r.v->'people') p(value)
      where r.v->>'removed_at' is null and r.v->>'result' <> 'Other' order by lower(p.value), r.n desc) z where res = 'Not eligible';
    if bad is not null then raise exception 'Background checks cannot be marked cleared. Not eligible: %', bad; end if;
  end if;
  nt := btrim(regexp_replace(coalesce(d->>'notes',''), 'Still needed: .*?\.( Filed|$)', '\1'));
  if not fin then nt := btrim(nt || ' Still needed: ' || need || '.'); end if;
  d := d || jsonb_build_object('notes', nt, 'waits', coalesce(d->'waits','[]'::jsonb) || jsonb_build_array(jsonb_build_object('need', need, 'why', left(w,300), 'by', public.ap_reviewer_name(auth.uid()), 'at', now())));
  if fin then d := d || jsonb_build_object('cleared', (now() at time zone 'America/Chicago')::date); else d := d - 'cleared'; end if;
  update public.applicant_items set status = case when fin then 'approved' else 'submitted' end, data = d, reviewed_at = now(), reviewed_by = auth.uid(), review_note = null, updated_at = now() where applicant_id = p_id and item = 'lead_bgc';
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = p_id;
end $$;
revoke all on function public.ap_bgc_waiting(uuid,text[],text) from public, anon; grant execute on function public.ap_bgc_waiting(uuid,text[],text) to authenticated;
notify pgrst, 'reload schema';
select 'bgc-waiting-v1 ok' as done;
