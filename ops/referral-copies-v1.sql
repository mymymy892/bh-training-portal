-- the same placement email can reach several inboxes; the extra copies are remembered here so they are never shown twice (December 28, 2026)
alter table public.referrals add column if not exists other_copies text[] not null default '{}';
