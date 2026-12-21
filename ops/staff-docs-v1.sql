-- Dec 21, 2026 (Ms. Orr): staff see every active home's document dates in the portal (Renewals tab and each family's page).
-- The Trackers stay the source. The nightly copy (ops/docs_sync.py, paperwork-writer "docs_sync") fills this table with
-- every item: far-off dates, blanks (missing) and items marked not needed. Staff only. The family page keeps using family_docs.
create table if not exists public.home_doc_dates (
  rkey text primary key,
  home_key text not null,             -- the home's last name, letters only, same rule as family_docs
  home text not null,
  item text not null,
  state text not null check (state in ('dated','missing','unreadable','not_needed')),
  due date,
  note text,                          -- the Trackers wording when there is no usable date
  reminded_on date,                   -- newest "Dates Reminders Sent" entry that belongs to this due date
  uploaded_on date,                   -- newest upload the family sent for this item, for any due date
  awaiting boolean not null default false,  -- uploaded, and the Trackers still show the old date
  pos int not null default 0,
  synced_at timestamptz not null default now(),
  constraint home_doc_dates_due check ((state = 'dated') = (due is not null))
);
create index if not exists home_doc_dates_home on public.home_doc_dates (home_key, pos);
alter table public.home_doc_dates enable row level security;
drop policy if exists home_doc_dates_read on public.home_doc_dates;
create policy home_doc_dates_read on public.home_doc_dates for select to authenticated
  using ((select public.has_perm('manage_families')));
revoke all on public.home_doc_dates from anon, authenticated;
grant select on public.home_doc_dates to authenticated;
grant select, insert, update, delete on public.home_doc_dates to service_role;
notify pgrst, 'reload schema';
select 'staff-docs ok' as done;
