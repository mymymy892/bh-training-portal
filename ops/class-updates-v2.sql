-- Dec 21, 2026 (Ms. Orr): each uploaded home verification report is also saved to the family's Google Drive folder  by the
-- scheduled task "BH Home verification reports: save to Google Drive" (weekdays, midday and evening). These columns only record that it was saved. Uploading a different report puts it back in line to be saved.
alter table public.class_reports add column if not exists filed_at timestamptz;
alter table public.class_reports add column if not exists filed_where text;
create or replace function public.class_refile() returns trigger language plpgsql set search_path = public as $$
begin
  if new.path is distinct from old.path then new.filed_at := null; new.filed_where := null; end if;
  return new;
end $$;
revoke execute on function public.class_refile() from public, anon, authenticated;
create or replace trigger class_refile before update on public.class_reports for each row execute function public.class_refile();
notify pgrst, 'reload schema';
select 'class-updates-v2 ok' as done;
