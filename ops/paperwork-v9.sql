-- Dec 20, 2026 (Ms. Orr): CLASS dates in one place, and a way to say an addendum did not need a CLASS update.
-- An addendum written before the CLASS question was added was assumed to need one. Staff can now record
-- "No CLASS update needed" with a short reason; the reason, who entered it and when are kept on the document.
-- Closings and transfers always need the CLASS update (26 TAC 749.933(a)), so they take a date only.
-- Run after paperwork-v8.sql.

alter table public.paperwork add column if not exists ccr_skip_note text;
alter table public.paperwork add column if not exists ccr_skip_name text;
alter table public.paperwork add column if not exists ccr_skip_at timestamptz;

create or replace function public.pw_ccr_skip(p_id bigint, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare w public.paperwork;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  select * into w from public.paperwork where id = p_id for update;
  if not found or w.status = 'cancelled' then raise exception 'Not found'; end if;
  if w.kind <> 'addendum' then raise exception 'A closing or transfer is always updated in CLASS. Enter the date it was updated.'; end if;
  if w.ccr_due is null or w.ccr_on is not null then raise exception 'This addendum is not waiting for a CLASS date.'; end if;
  if length(btrim(coalesce(p_note,''))) < 10 then raise exception 'Add a short reason, for example: household change only, verification did not change.'; end if;
  update public.paperwork set ccr_due = null, ccr_skip_note = left(btrim(p_note),500), ccr_skip_name = public.pw_me(), ccr_skip_at = now() where id = p_id;
end $$;
revoke all on function public.pw_ccr_skip(bigint,text) from public, anon;
grant execute on function public.pw_ccr_skip(bigint,text) to authenticated;

select 'paperwork-v9 ok' as done;
