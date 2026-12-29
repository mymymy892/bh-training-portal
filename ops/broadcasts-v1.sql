-- Adoption broadcasts (Ms. Orr, December 28, 2026). An adoption or legal risk request already comes in as a row in referrals. This adds what a broadcast needs:
-- the deadline, where home studies go (staff only), and one line for each family it was sent to. Families never see the worker's information.
-- Ms. Orr confirmed on December 28, 2026 that Benevolent House may share broadcasts with its verified families.
-- Everything that sends an email goes through the broadcast-mail function. Nothing here sends anything.
begin;
create table if not exists public.broadcasts (
  referral_id bigint primary key references public.referrals(id) on delete cascade,
  due_on date, submit_to text check (submit_to is null or submit_to ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$'), worker_name text check (length(worker_name) <= 100),
  max_studies int check (max_studies between 1 and 10), about text check (length(about) <= 1200), photo_path text, answer_by date,
  closed_at timestamptz, closed_name text, closed_why text, staff_nudged_at timestamptz, saved_at timestamptz not null default now(), saved_name text);
create table if not exists public.broadcast_families (
  id bigint generated always as identity primary key, referral_id bigint not null references public.referrals(id) on delete cascade, home_label text not null,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  state text not null default 'sending' check (state in ('sending','sent')), sent_to text[] not null default '{}', sent_at timestamptz, sent_by uuid, sent_name text, nudged_at timestamptz,
  answer text check (answer in ('yes','no')), answered_at timestamptz, answered_how text,
  study_state text check (study_state in ('sending','sent')), study_sent_at timestamptz, study_by uuid, study_name text, study_to text, study_file text, placements_note text, asked_at timestamptz,
  result text check (result in ('Chosen','Not chosen','Child no longer available','Family withdrew','Not submitted')), result_at timestamptz, result_name text, told_at timestamptz,
  history jsonb not null default '[]', created_at timestamptz not null default now(), unique (referral_id, home_label));
create index if not exists bf_ref on public.broadcast_families (referral_id);
alter table public.broadcasts enable row level security; alter table public.broadcast_families enable row level security;
revoke all on public.broadcasts, public.broadcast_families from public, anon, authenticated;
drop policy if exists bc_read on public.broadcasts; create policy bc_read on public.broadcasts for select to authenticated using ((select public.rf_can('view')));
drop policy if exists bf_read on public.broadcast_families; create policy bf_read on public.broadcast_families for select to authenticated using ((select public.rf_can('view')));
grant select on public.broadcasts to authenticated;
-- every column except the family's private link
grant select (id,referral_id,home_label,state,sent_to,sent_at,sent_name,nudged_at,answer,answered_at,answered_how,study_state,study_sent_at,study_name,study_to,study_file,placements_note,asked_at,result,result_at,result_name,told_at,history,created_at) on public.broadcast_families to authenticated;
grant all on public.broadcasts, public.broadcast_families to service_role;

-- what staff correct on the review card. It can be changed until the broadcast is closed.
create or replace function public.bc_save(p_id bigint, p jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.rf_can('edit') then raise exception 'Not allowed'; end if;
  if not exists (select 1 from public.referrals where id = p_id and kind ~* 'adopt|legal') then raise exception 'This is not an adoption broadcast.'; end if;
  insert into public.broadcasts as b (referral_id, due_on, submit_to, worker_name, max_studies, about, answer_by, photo_path, saved_name)
    values (p_id, nullif(p->>'due_on','')::date, nullif(lower(btrim(p->>'submit_to')),''), left(nullif(btrim(p->>'worker_name'),''),100), nullif(p->>'max_studies','')::int, left(nullif(btrim(p->>'about'),''),1200), nullif(p->>'answer_by','')::date, nullif(p->>'photo_path',''), public.rf_name())
    on conflict (referral_id) do update set due_on = excluded.due_on, submit_to = excluded.submit_to, worker_name = excluded.worker_name, max_studies = excluded.max_studies, about = excluded.about, answer_by = excluded.answer_by,
      photo_path = excluded.photo_path, saved_at = now(), saved_name = excluded.saved_name where b.closed_at is null;
  if not found then raise exception 'This broadcast is closed.'; end if;
end $$;

-- done with this child: no family, the deadline passed, or the child was matched. The tracker gets the outcome.
create or replace function public.bc_close(p_id bigint, p_why text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.rf_can('edit') then raise exception 'Not allowed'; end if;
  if coalesce(p_why,'') not in ('No family is a fit','No family was interested','Another family was chosen','The child is no longer available','Our family was chosen') then raise exception 'Choose the reason.'; end if;
  if p_why <> 'Our family was chosen' and exists (select 1 from public.broadcast_families where referral_id = p_id and answer = 'yes' and study_sent_at is null and result is null) and p_why in ('No family is a fit','No family was interested') then raise exception 'A family said yes. Submit their home study first, or choose a different reason.'; end if;
  insert into public.broadcasts(referral_id, saved_name) values (p_id, public.rf_name()) on conflict do nothing;
  update public.broadcasts set closed_at = now(), closed_name = public.rf_name(), closed_why = p_why where referral_id = p_id and closed_at is null;
  if not found then raise exception 'This broadcast is already closed.'; end if;
  /* when our family is chosen it stays open on the tracker until the child is placed */
  update public.referrals set status = case when p_why = 'Our family was chosen' then 'maybe' when p_why in ('Another family was chosen','The child is no longer available') then 'closed' else 'declined' end,
    reason = case when p_why = 'Our family was chosen' then null when p_why in ('Another family was chosen','The child is no longer available') then 'Child placed elsewhere before decision' else 'No verified home available that matches the need' end,
    decided_at = now(), decided_by = auth.uid(), decided_name = public.rf_name(), history = history || jsonb_build_array(jsonb_build_object('at', now(), 'by', public.rf_name(), 'did', 'broadcast closed', 'reason', p_why))
    where id = p_id and status in ('new','maybe');
end $$;
create or replace function public.bc_reopen(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.rf_can('edit') then raise exception 'Not allowed'; end if;
  if exists (select 1 from public.referrals where id = p_id and status = 'admitted') then raise exception 'This child has been placed.'; end if;
  update public.broadcasts set closed_at = null, closed_name = null, closed_why = null where referral_id = p_id and closed_at is not null; if not found then raise exception 'This broadcast is already open.'; end if;
  update public.referrals set status = 'new', reason = null, decided_at = null, decided_by = null, decided_name = null, history = history || jsonb_build_array(jsonb_build_object('at', now(), 'by', public.rf_name(), 'did', 'broadcast reopened')) where id = p_id;
end $$;
do $g$ declare f record; begin
  for f in select oid::regprocedure n from pg_proc where pronamespace = 'public'::regnamespace and proname in ('bc_save','bc_close','bc_reopen') loop
    execute format('revoke execute on function %s from public, anon', f.n); execute format('grant execute on function %s to authenticated', f.n); end loop; end $g$;

-- the child's photo: private, staff only. The page shrinks it and removes hidden details before saving.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('broadcast-photos','broadcast-photos',false,1048576,array['image/jpeg']) on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists bp_read on storage.objects; create policy bp_read on storage.objects for select to authenticated using (bucket_id = 'broadcast-photos' and (select public.rf_can('view')));
drop policy if exists bp_add on storage.objects; create policy bp_add on storage.objects for insert to authenticated with check (bucket_id = 'broadcast-photos' and (select public.rf_can('edit')));
commit;
notify pgrst, 'reload schema';
select to_regclass('public.broadcasts') is not null as ready;
