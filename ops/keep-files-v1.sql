-- Dec 31, 2026 (Ms. Mashburn, through Ms. Orr): when a family sends a returned document again, the files already on it stay.
-- Before this, the earlier files came off the list (they were never deleted from storage). Families did not remove anything.
-- 1. An uploaded document (up_ items) can gain files, but a file only comes off when staff remove it with a reason.
-- 2. Files that already came off the list are added to that item's history, where staff can open them and put them back.
-- Nothing is deleted, no status changes, and no family is emailed.
begin;
create or replace function public.ap_keep_files() returns trigger language plpgsql set search_path = public as $$
declare lost text[];
begin
  select array_agg(f order by n) into lost from unnest(coalesce(old.files,'{}')) with ordinality u(f,n)
   where not (f = any(coalesce(new.files,'{}'))) and not exists (select 1 from jsonb_array_elements(coalesce(new.removed_files,'[]'::jsonb)) x where x->>'path' = f);
  if lost is not null then new.files := lost || coalesce(new.files,'{}'); end if;
  return new;
end $$;
drop trigger if exists ap_keep_files on public.applicant_items;
-- named to run before ap_unfile, so Drive filing sees the full list
create trigger ap_keep_files before update on public.applicant_items for each row when (new.item like 'up\_%' and new.files is distinct from old.files) execute function public.ap_keep_files();

with gone as (
  select i.applicant_id, i.item, o.name, o.created_at from public.applicant_items i join storage.objects o on o.bucket_id = 'applicants' and o.name like i.applicant_id::text || '/' || replace(i.item,'_','\_') || '-%'
   where i.item like 'up\_%' and not (o.name = any(coalesce(i.files,'{}')))
     and not exists (select 1 from jsonb_array_elements(coalesce(i.removed_files,'[]'::jsonb)) x where x->>'path' = o.name)
     and not exists (select 1 from public.family_sends s where o.name = any(s.files))
), g as (select applicant_id, item, jsonb_agg(jsonb_build_object('path', name, 'why', 'Uploaded earlier by the family. It came off the list when they sent this item again.', 'by', 'Portal', 'at', created_at) order by created_at, name) j from gone group by 1,2)
update public.applicant_items i set removed_files = coalesce(i.removed_files,'[]'::jsonb) || g.j from g where i.applicant_id = g.applicant_id and i.item = g.item;
commit;
select 'keep-files-v1 ok' as done, (select count(*) from public.applicant_items where removed_files::text like '%came off the list when they sent%') as items_with_earlier_files,
  (select count(*) from public.applicant_items i, jsonb_array_elements(i.removed_files) x where x->>'by' = 'Portal') as files_found;
