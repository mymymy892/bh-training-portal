-- Dec 8, 2026: family_profiles was created without table grants (this project does not grant new tables
-- automatically), so the portal could not read or save any family profile. The row rules (RLS) from
-- family-profile-v1.sql still decide who may see or change each row.
grant select, insert, update, delete on public.family_profiles to authenticated;
grant select, insert, update, delete on public.family_profiles to service_role;
