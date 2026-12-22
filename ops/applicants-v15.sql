-- Dec 21, 2026 (Ms. Orr): copies of the license or ID and Social Security card arrive with each person's background check form, in case the state's background check unit asks.
-- Run after applicants-v14.sql. The page and email function add the uploads; this keeps the copies with the signed form.
create or replace function public.ap_bgc_done(p_token text, p_path text, p_data jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v public.applicant_invites;
begin
  select * into v from public.applicant_invites where token = p_token and kind = 'bgc_person' for update;
  if v.id is null or v.status = 'cancelled' or v.expires_at < now() then raise exception 'This link is no longer active. Please call Benevolent House at (214) 774-4871.'; end if;
  if v.status = 'completed' then raise exception 'This form was already sent. Thank you!'; end if;
  if p_path not like 'staff/' || v.applicant_id::text || '/%' then raise exception 'Wrong folder'; end if;
  if coalesce(p_data->>'id_file', p_path) not like 'staff/' || v.applicant_id::text || '/%' or coalesce(p_data->>'ss_file', p_path) not like 'staff/' || v.applicant_id::text || '/%' then raise exception 'Wrong folder'; end if;
  update public.applicant_invites set status = 'completed', completed_at = now(), data = p_data || jsonb_build_object('file', p_path) where id = v.id;
  insert into public.applicant_docs (applicant_id, kind, title, received_on, files, uploaded_name)
  values (v.applicant_id, 'other', left('Background check consent and ID: ' || v.name, 160), (now() at time zone 'America/Chicago')::date, array_remove(array[p_path, p_data->>'id_file', p_data->>'ss_file'], null), left(v.name || ' (private link)', 160));
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = v.applicant_id;
  perform public.ap_bgc_sync(v.applicant_id);
  return v.id;
end $$;
revoke all on function public.ap_bgc_done(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.ap_bgc_done(text,text,jsonb) to service_role;
notify pgrst, 'reload schema';
select 'applicants-v15 ok' as done, position('ss_file' in pg_get_functiondef('public.ap_bgc_done(text,text,jsonb)'::regprocedure)) > 0 as copies_kept, has_function_privilege('authenticated','public.ap_bgc_done(text,text,jsonb)','execute') as family_can_finish;
