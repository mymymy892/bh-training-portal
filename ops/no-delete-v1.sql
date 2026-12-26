-- Dec 25, 2026 (Ms. Orr): staff add and save, they never delete. Applicant files and home documents could still be deleted by a staff
-- account behind the scenes (no page ever offered it). This takes that permission away. Nothing already on file changes.
drop policy if exists ap_files_remove on storage.objects;
drop policy if exists home_docs_files_remove on storage.objects;
drop policy if exists home_docs_delete on public.home_docs;
revoke delete, truncate on public.applicants, public.applicant_items, public.applicant_visits, public.home_docs from anon, authenticated;
select 'staff can delete: '||coalesce((select string_agg(tablename||' '||policyname,', ') from pg_policies where schemaname='storage' and cmd='DELETE'),'no files')||'; '||
 coalesce((select string_agg(t,', ') from unnest(array['applicants','applicant_items','applicant_visits','home_docs','child_records','placements','placement_records','drive_items']) t where has_table_privilege('authenticated','public.'||t,'delete')
   and exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=t and p.cmd in ('DELETE','ALL'))),'no records') as done;
