-- Applicant portal v6 (Dec 18, 2026): carrying over work a family already finished in Binti.
-- Staff mark an item complete, with the Binti copy attached if they have it. The family sees it as approved.
create or replace function public.ap_carry_over(p_id uuid, p_item text, p_files text[], p_note text)
returns public.applicant_items language plpgsql security definer set search_path = public as $$
declare r public.applicant_items; f text;
begin
  if not public.ap_staff() then raise exception 'Only Benevolent House staff can do this.'; end if;
  if not (p_item = any(public.ap_family_items() || array['references','household_q','adult_q'])) then raise exception 'Unknown item'; end if;
  foreach f in array coalesce(p_files,'{}') loop
    if f not like 'staff/' || p_id::text || '/%' or not exists (select 1 from storage.objects where bucket_id = 'applicants' and name = f) then raise exception 'Upload the file first.'; end if;
  end loop;
  insert into public.applicant_items(applicant_id, item, status, data, files, signers, submitted_at, submitted_by, reviewed_at, reviewed_by, updated_at)
  values (p_id, p_item, 'approved', jsonb_build_object('carried_over', 'Binti', 'note', nullif(trim(coalesce(p_note,'')),'')), coalesce(p_files,'{}'), '[]'::jsonb,
          now(), lower(auth.email()), now(), auth.uid(), now())
  on conflict (applicant_id, item) do update set status = 'approved', files = applicant_items.files || excluded.files,
     data = applicant_items.data || excluded.data, reviewed_at = now(), reviewed_by = auth.uid(), review_note = null, updated_at = now()
  returning * into r;
  update public.applicants set last_activity = now(), stalled_alerted_at = null where id = p_id;
  return r;
end $$;
revoke execute on function public.ap_carry_over(uuid,text,text[],text) from public, anon;
grant execute on function public.ap_carry_over(uuid,text,text[],text) to authenticated;
notify pgrst, 'reload schema';
