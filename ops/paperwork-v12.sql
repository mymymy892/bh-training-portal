-- Dec 24, 2026 (Ms. Orr): when an approved document is signed and saved to Google Drive, the case manager is emailed the final PDF
-- (Ms. Orr copied) and it stays on her Paperwork list until she selects "Printed and filed". Goal: 3 business days.
-- Only documents emailed from now on are tracked; earlier ones are left alone. Run once in the Supabase SQL editor.
alter table public.paperwork add column if not exists final_mail_at timestamptz;
alter table public.paperwork add column if not exists print_due date;
alter table public.paperwork add column if not exists printed_at timestamptz;
alter table public.paperwork add column if not exists printed_name text;

-- a document that is changed and filed again is emailed again
create or replace function public.pw_reprint() returns trigger language plpgsql set search_path = public as $$
begin
  if new.filed_at is null then new.final_mail_at := null; new.print_due := null; new.printed_at := null; new.printed_name := null; end if;
  return new;
end $$;
drop trigger if exists zy_pw_reprint on public.paperwork;
create trigger zy_pw_reprint before update on public.paperwork for each row execute function public.pw_reprint();

-- the email function claims documents before sending, and gives them back if the email did not go
create or replace function public.pw_w_mailed(p_ids bigint[], p_undo boolean default false) returns setof bigint language plpgsql security definer set search_path = public as $$
begin
  if p_undo then
    return query update public.paperwork set final_mail_at = null, print_due = null where id = any(p_ids) and printed_at is null returning id;
  else
    return query update public.paperwork set final_mail_at = now(), print_due = public.pw_bizadd(public.pw_today(), 3)
      where id = any(p_ids) and status in ('approved','on_file') and filed_at is not null and final_mail_at is null returning id;
  end if;
end $$;
revoke execute on function public.pw_w_mailed(bigint[], boolean) from public, anon, authenticated;
grant execute on function public.pw_w_mailed(bigint[], boolean) to service_role;

create or replace function public.pw_printed(p_id bigint, p_undo boolean default false) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  update public.paperwork set printed_at = case when p_undo then null else now() end, printed_name = case when p_undo then null else public.pw_me() end
   where id = p_id and final_mail_at is not null and (p_undo or printed_at is null);
  if not found then raise exception 'This document is not waiting to be printed.'; end if;
end $$;
revoke execute on function public.pw_printed(bigint, boolean) from public, anon;
grant execute on function public.pw_printed(bigint, boolean) to authenticated;
notify pgrst, 'reload schema';
select 'paperwork-v12 ok' as done, (select count(*) from public.paperwork where final_mail_at is not null) as tracked,
  has_function_privilege('anon','public.pw_printed(bigint,boolean)','execute') as anon_can, has_function_privilege('authenticated','public.pw_w_mailed(bigint[],boolean)','execute') as staff_can_claim;
