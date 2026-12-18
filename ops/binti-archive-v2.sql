-- one-time upload tickets for the complete Binti file (made by staff in the database, used once, expire in 2 hours)
create table if not exists public.binti_upload_tickets(token text primary key, path text not null, expires_at timestamptz not null, used_at timestamptz, created_at timestamptz default now());
alter table public.binti_upload_tickets enable row level security;
revoke all on public.binti_upload_tickets from anon, authenticated;
grant select, update on public.binti_upload_tickets to service_role;
