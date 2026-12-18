-- Onboarding v3 (reviewer fixes): staff may only record leadership steps and upload-type items for an open hire,
-- files must be existing uploads in that hire's folder, staff uploads stay inside open hires' folders,
-- offer files are hidden by item as well as by name, and the staff view is a security barrier.

create or replace function public.ob_lead_record(p_email text, p_item text, p_data jsonb, p_files text[], p_done boolean default true)
returns public.onboarding_items language plpgsql security definer set search_path = public as $$
declare r public.onboarding_items; st text := case when p_done then 'approved' else 'submitted' end; em text := lower(p_email);
begin
  if not public.bh_is_lead() then
    if not public.ob_can_staff() or not (p_item ~ '^lead_' or p_item = any(array['resume','education','license','sscard','driving','insurance','cpr','affidavit'])) then
      raise exception 'Only leadership can record this item.'; end if;
    if not exists (select 1 from public.onboarding_hires where email = em and status = 'onboarding') then
      raise exception 'Onboarding is not open for this hire.'; end if;
  end if;
  if p_item !~ '^lead_[a-z0-9_]{2,34}$' and not (p_item = any(public.ob_hire_items())) then raise exception 'Unknown item'; end if;
  if exists (select 1 from unnest(coalesce(p_files,'{}')) f
             where left(f, length(em) + 1) <> em || '/'
                or (p_item <> 'offer' and split_part(f, '/', 2) like 'offer-%')
                or not exists (select 1 from storage.objects o where o.bucket_id = 'onboarding' and o.name = f)) then
    raise exception 'Files must be uploads in this hire''s folder.'; end if;
  insert into public.onboarding_items(email, item, status, data, files, submitted_at, reviewed_at, reviewed_by, updated_at)
  values (em, p_item, st, coalesce(p_data,'{}'::jsonb), coalesce(p_files,'{}'), now(), now(), auth.uid(), now())
  on conflict (email, item) do update set status = st, data = excluded.data, files = excluded.files,
     reviewed_at = now(), reviewed_by = auth.uid(), review_note = null, updated_at = now()
  returning * into r;
  return r;
end $$;

-- Helpers that look past row-level security (the policies below run as the staff member, who cannot see offer rows or the hires table).
create or replace function public.ob_hidden_file(p_name text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.onboarding_items i where i.item = any(public.ob_staff_hidden()) and p_name = any(i.files)) $$;
create or replace function public.ob_open_hire(p_email text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.onboarding_hires h where h.email = p_email and h.status = 'onboarding') $$;
revoke execute on function public.ob_hidden_file(text) from public, anon;
grant execute on function public.ob_hidden_file(text) to authenticated;
revoke execute on function public.ob_open_hire(text) from public, anon;
grant execute on function public.ob_open_hire(text) to authenticated;

drop policy if exists ob_files_staff_read on storage.objects;
create policy ob_files_staff_read on storage.objects for select to authenticated
  using (bucket_id = 'onboarding' and (select public.ob_can_staff())
         and split_part(name, '/', 2) not like 'offer-%'
         and not public.ob_hidden_file(name));
drop policy if exists ob_files_staff_add on storage.objects;
create policy ob_files_staff_add on storage.objects for insert to authenticated
  with check (bucket_id = 'onboarding' and (select public.ob_can_staff())
              and split_part(name, '/', 2) not like 'offer-%'
              and public.ob_open_hire((storage.foldername(name))[1]));

alter view public.onboarding_hires_staff set (security_barrier = true);

-- Naysa's Concentra authorization: name the file so her link opens the authorization itself.
update public.onboarding_items set data = data || jsonb_build_object('authdoc','naysa.kathryn@gmail.com/lead_drug-concentra-authorization.pdf')
 where email = 'naysa.kathryn@gmail.com' and item in ('lead_drug','lead_tb');

select (select count(*) from storage.objects where bucket_id='onboarding' and name ilike '%offer%' and split_part(name,'/',2) not like 'offer-%') odd_offer_files,
       (select count(*) from public.onboarding_items where email='naysa.kathryn@gmail.com' and data ? 'authdoc') authdoc_rows;

-- Table access for signed-in users (approved by Ms. Orr Dec 17, 2026). Row-level security decides whose rows;
-- items and settings are read-only here because every change goes through the protected functions.
grant select, insert, update on public.onboarding_hires to authenticated;
grant select on public.onboarding_items to authenticated;
grant select on public.ob_settings to authenticated;
revoke truncate, references, trigger on public.onboarding_hires, public.onboarding_items, public.ob_settings from authenticated;
revoke all on public.onboarding_hires, public.onboarding_items, public.ob_settings from anon;

-- 2026-12-18: Time Away signer emails. The email function reads and stamps the signer list with the service role.
grant select, update on public.time_away_signers to service_role;
