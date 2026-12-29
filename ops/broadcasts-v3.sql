-- Dec 29, 2026 (Ms. Orr): the attachment of an adoption broadcast is on the broadcast itself, for staff, so no one has to open an inbox.
-- Files are saved by the referral-mail function when the email comes in, or added by staff. Families never see them and they are never sent out.
begin;
alter table public.referrals add column if not exists files jsonb not null default '[]';
insert into storage.buckets (id, name, public, file_size_limit) values ('broadcast-files','broadcast-files',false,26214400) on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
drop policy if exists bcf_read on storage.objects; create policy bcf_read on storage.objects for select to authenticated using (bucket_id = 'broadcast-files' and (select public.rf_can('view')));
drop policy if exists bcf_add on storage.objects; create policy bcf_add on storage.objects for insert to authenticated with check (bucket_id = 'broadcast-files' and (select public.rf_can('edit')));
create or replace function public.bc_file_add(p_id bigint, p_path text, p_name text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.rf_can('edit'), false) then raise exception 'Not allowed'; end if;
  if split_part(coalesce(p_path,''),'/',1) <> p_id::text or not exists (select 1 from storage.objects where bucket_id = 'broadcast-files' and name = p_path) then raise exception 'The file did not upload. Please try again.'; end if;
  update public.referrals set files = files || jsonb_build_array(jsonb_build_object('path', p_path, 'name', left(coalesce(nullif(btrim(p_name),''),'Attachment'),150), 'by', public.rf_name(), 'at', now()))
    where id = p_id and kind ~* 'adopt|legal' and jsonb_array_length(files) < 12;
  if not found then raise exception 'This broadcast cannot take another file.'; end if;
end $$;
revoke all on function public.bc_file_add(bigint,text,text) from public, anon; grant execute on function public.bc_file_add(bigint,text,text) to authenticated;
commit;
notify pgrst, 'reload schema';
select 'broadcasts-v3 ok' as done;
