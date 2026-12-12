-- Dec 11, 2026: service plan meeting invitations sent from the portal (Placements > child > Service plans).
-- One row per invitation sent. The recipients list is the proof for licensing and SSCC auditors that everyone was invited,
-- because the email itself goes to everyone as a hidden copy (BCC) so families never see each other's addresses.
-- Written only by the placement-mail server function; staff with Manage families can read and print it.
create table if not exists public.isp_invites (
  id bigint generated always as identity primary key,
  placement_id bigint not null references public.placements(id) on delete cascade,
  cycle int not null check (cycle between 0 and 19),
  meeting_at timestamptz not null,
  zoom text,
  recipients jsonb not null,           -- [{ "email": "...", "who": "Caseworker" }, ...]
  subject text not null,
  html text not null,
  sent_from text not null,
  sent_to text not null,               -- the visible To line (the case manager)
  sent_at timestamptz not null default now(),
  sent_by uuid,
  sent_by_name text
);
create index if not exists isp_invites_pl on public.isp_invites(placement_id, cycle, sent_at desc);
alter table public.isp_invites enable row level security;
drop policy if exists isp_invites_staff on public.isp_invites;
create policy isp_invites_staff on public.isp_invites for select using (public.has_perm('manage_families'));
grant select on public.isp_invites to authenticated;
