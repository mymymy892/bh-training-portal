-- Dec 28, 2026 (Ms. Orr, for Ms. Mashburn): the Upload button on a training already on file.
-- Staff who record trainings can add a document where there is none. It never replaces a document, changes a date, or touches their own record (leadership may add their own).
create or replace function public.attach_training_file(p_legacy boolean, p_id text, p_file text) returns void language plpgsql security definer set search_path = public as $$
declare e jsonb := jsonb_build_array(jsonb_build_object('at', now(), 'by', auth.uid(), 'changes', jsonb_build_object('document', jsonb_build_array(null, 'added'))));
  n int; lead boolean := coalesce(public.my_role() = 'leadership', false); mine text;
begin
  if not coalesce(public.has_perm('record_trainings'), false) then raise exception 'Not allowed'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'certificates' and name = p_file) then raise exception 'The file did not upload. Please try again.'; end if;
  if p_legacy then
    select public.bh_norm(a.full_name) into mine from public.profiles p join public.approved_people a on a.email = lower(p.email) where p.id = auth.uid();
    update public.legacy_training set file_path = p_file, edits = coalesce(edits,'[]'::jsonb) || e
      where id = p_id::bigint and file_path is null and not coalesce(voided,false) and p_file like 'records/%' and (lead or public.bh_norm(person_name) <> coalesce(mine,''));
  else
    update public.completions set file_path = p_file, source = case when source = 'live' then 'upload' else source end, edits = coalesce(edits,'[]'::jsonb) || e
      where id = p_id::uuid and file_path is null and not coalesce(voided,false) and source not in ('portal','esign') and p_file like user_id::text || '/%' and (lead or user_id <> auth.uid());
  end if;
  get diagnostics n = row_count; if n = 0 then raise exception 'This training already has a document, or it changed. Refresh the page.'; end if;
end $$;
revoke all on function public.attach_training_file(boolean, text, text) from public, anon;
grant execute on function public.attach_training_file(boolean, text, text) to authenticated;
