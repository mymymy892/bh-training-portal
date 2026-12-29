-- Dec 29, 2026 (Ms. Orr): the introduction of the family that goes to the child's worker with the home assessment. It is kept, so the next one starts from it.
alter table public.broadcast_families add column if not exists intro text check (length(intro) <= 3000);
grant select (intro) on public.broadcast_families to authenticated;
select count(*) = 1 as ready from information_schema.column_privileges where table_name = 'broadcast_families' and column_name = 'intro' and grantee = 'authenticated' and privilege_type = 'SELECT';
