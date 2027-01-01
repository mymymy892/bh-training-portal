-- read only: uploaded files that came off an applicant item's list (see keep-files-v1.sql)
with gone as (
  select a.home_label, i.item, i.status, i.reviewed_at, o.name, o.created_at from public.applicant_items i join public.applicants a on a.id = i.applicant_id join storage.objects o on o.bucket_id = 'applicants' and o.name like i.applicant_id::text || '/' || replace(i.item,'_','\_') || '-%'
   where i.item like 'up\_%' and not (o.name = any(coalesce(i.files,'{}')))
     and not exists (select 1 from jsonb_array_elements(coalesce(i.removed_files,'[]'::jsonb)) x where x->>'path' = o.name)
     and not exists (select 1 from public.family_sends s where o.name = any(s.files)))
select json_build_object('gone',(select json_agg(z) from (select home_label, item, status, count(*) n, min(created_at) first, max(created_at) last from gone group by 1,2,3 order by 1,2) z),
 'triggers',(select json_agg(tgname order by tgname) from pg_trigger where tgrelid='public.applicant_items'::regclass and not tgisinternal),
 'functions_that_set_files',(select json_agg(proname) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and prosrc ~ 'applicant_items' and prosrc ~ 'files *=')) as r;
