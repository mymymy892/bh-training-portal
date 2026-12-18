-- the complete Binti file for families moving from Binti: parts and page guide (files live under staff/<id>/binti/, staff only)
alter table public.applicants add column if not exists binti_archive jsonb;
