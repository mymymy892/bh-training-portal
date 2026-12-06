-- Log of every automated email sent through the bh-send function (Dec 6, 2026).
create table if not exists public.mail_log (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  source text,
  ref text,
  to_addr text[] not null default '{}',
  cc_addr text[] not null default '{}',
  subject text,
  resend_id text,
  status text not null,
  error text,
  attachments int not null default 0,
  last_event text
);
create index if not exists mail_log_ref on public.mail_log (ref);
create index if not exists mail_log_created on public.mail_log (created_at desc);
alter table public.mail_log enable row level security;
drop policy if exists mail_log_staff_read on public.mail_log;
create policy mail_log_staff_read on public.mail_log for select to authenticated using (public.bh_is_staff());

-- Dec 6, 2026: this project does not expose new tables automatically, so grant explicitly.
grant select, insert, update on public.mail_log to service_role;
grant usage, select on sequence public.mail_log_id_seq to service_role;
grant select on public.mail_log to authenticated;
