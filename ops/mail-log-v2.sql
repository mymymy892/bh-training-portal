-- Sent Emails tab (Dec 8, 2026): keep the full email so staff can open it and send it again.
-- Run this BEFORE deploying the updated email functions.
alter table public.mail_log add column if not exists html text;
alter table public.mail_log add column if not exists payload jsonb;        -- from, reply_to, bcc, text (server only; never sent to the browser)
alter table public.mail_log add column if not exists resent_of bigint references public.mail_log(id) on delete set null;
alter table public.mail_log add column if not exists resent_by text;
alter table public.mail_log add column if not exists private boolean not null default false;  -- leadership only
alter table public.mail_log add column if not exists no_resend text;       -- 'link' (private signing link) or 'attachment'
alter table public.mail_log add column if not exists att_names text[];
alter table public.mail_log add column if not exists search_text text;
create index if not exists mail_log_resent_of on public.mail_log (resent_of);

create or replace function public.mail_log_search() returns trigger language plpgsql as $$
begin
  new.search_text := lower(coalesce(new.subject,'') || ' ' || array_to_string(coalesce(new.to_addr,'{}'),' ') || ' ' || array_to_string(coalesce(new.cc_addr,'{}'),' '));
  return new;
end $$;
drop trigger if exists mail_log_search on public.mail_log;
create trigger mail_log_search before insert or update of subject, to_addr, cc_addr on public.mail_log for each row execute function public.mail_log_search();
update public.mail_log set subject = subject where search_text is null;

-- Who can see a sent email:
--   leadership sees every email;
--   other staff see an email unless it is marked private, or it went only to leadership
--   (the hidden archive mailbox does not count as a recipient).
create or replace function public.mail_row_visible(p_private boolean, p_to text[], p_cc text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select public.bh_is_lead()
      or (public.bh_is_staff() and not coalesce(p_private,false) and exists (
            select 1 from unnest(coalesce(p_to,'{}') || coalesce(p_cc,'{}')) a
            where lower(a) <> 'benevolenthouse.2016@gmail.com'
              and not exists (select 1 from public.approved_people l where l.access = 'leadership' and lower(l.email) = lower(a))))
$$;
drop function if exists public.mail_row_visible(text[], text[]);
revoke execute on function public.mail_row_visible(boolean, text[], text[]) from public, anon;
grant execute on function public.mail_row_visible(boolean, text[], text[]) to authenticated;

drop policy if exists mail_log_staff_read on public.mail_log;
create policy mail_log_staff_read on public.mail_log for select to authenticated
  using (public.mail_row_visible(private, to_addr, cc_addr));

-- The browser may read every column except payload (hidden copies and reply-to stay on the server).
revoke select on public.mail_log from authenticated;
grant select (id, created_at, source, ref, to_addr, cc_addr, subject, resend_id, status, error, attachments, last_event,
              html, resent_of, resent_by, private, no_resend, att_names, search_text) on public.mail_log to authenticated;
revoke all on public.mail_log from anon;
revoke insert, update, delete, truncate, references, trigger on public.mail_log from authenticated;
