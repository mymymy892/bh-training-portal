-- Dec 26, 2026 (Haddie, through Ms. Orr): a staff-only notes section under every item in an applicant's file.
-- A note never approves, waives or closes an item. Removed notes stay in the history. Families have no way to read these.
begin;
create table if not exists public.applicant_item_notes (
  id bigint generated always as identity primary key,
  applicant_id uuid not null references public.applicants(id) on delete cascade,
  item text not null check (item ~ '^[a-z0-9_]{2,40}$'),
  note text not null check (length(note) between 2 and 1000),
  added_at timestamptz not null default now(),
  added_by uuid,
  added_name text,
  removed_at timestamptz,
  removed_name text
);
create index if not exists applicant_item_notes_ap on public.applicant_item_notes (applicant_id, item) where removed_at is null;
alter table public.applicant_item_notes enable row level security;
drop policy if exists applicant_item_notes_staff on public.applicant_item_notes;
create policy applicant_item_notes_staff on public.applicant_item_notes for select to authenticated using ((select public.can_area('view','applicants')));
revoke all on public.applicant_item_notes from anon, authenticated;
grant select on public.applicant_item_notes to authenticated;
grant all on public.applicant_item_notes to service_role;
drop trigger if exists zz_audit on public.applicant_item_notes;
create trigger zz_audit after insert or update or delete on public.applicant_item_notes for each row execute function public.audit_row();

create or replace function public.ap_item_note_add(p_id uuid, p_item text, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare t text := btrim(coalesce(p_note,''));
begin
  if not public.can_area('edit','applicants') then raise exception 'Only Benevolent House staff can do this.'; end if;
  if not exists (select 1 from public.applicants where id = p_id) then raise exception 'Applicant not found.'; end if;
  if length(t) < 2 then raise exception 'Write the note first.'; end if;
  if length(t) > 1000 then raise exception 'That note is too long. Please keep it under 1,000 characters.'; end if;
  insert into public.applicant_item_notes (applicant_id, item, note, added_by, added_name) values (p_id, p_item, t, auth.uid(), public.ap_reviewer_name(auth.uid()));
end $$;
create or replace function public.ap_item_note_remove(p_note bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_area('edit','applicants') then raise exception 'Only Benevolent House staff can do this.'; end if;
  update public.applicant_item_notes set removed_at = now(), removed_name = public.ap_reviewer_name(auth.uid()) where id = p_note and removed_at is null;
  if not found then raise exception 'That note was already removed.'; end if;
end $$;
revoke all on function public.ap_item_note_add(uuid,text,text), public.ap_item_note_remove(bigint) from public, anon;
grant execute on function public.ap_item_note_add(uuid,text,text), public.ap_item_note_remove(bigint) to authenticated;
commit;
select 'item-notes-v1 ok' as done;

-- Dec 26, 2026 (Ms. Orr): "Waive", next to "Not applicable". A reason is always required, and who and when are kept.
-- Only items Benevolent House asks for on its own can be waived. Items a Texas rule or law asks for, or that support one, cannot.
begin;
alter table public.applicant_na add column if not exists kind text not null default 'na';
alter table public.applicant_na drop constraint if exists applicant_na_kind;
alter table public.applicant_na add constraint applicant_na_kind check (kind in ('na','waived'));
create or replace function public.ap_waive(p_id uuid, p_item text, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare t text := btrim(coalesce(p_reason,''));
begin
  if not public.can_area('edit','applicants') then raise exception 'Only Benevolent House staff can do this.'; end if;
  if not exists (select 1 from public.applicants where id = p_id) then raise exception 'Applicant not found.'; end if;
  if p_item is null or p_item not in ('up_ssn','up_birth','up_driving','up_education','up_photos','up_family_photo') then raise exception 'This item cannot be waived.'; end if;
  if length(t) < 4 then raise exception 'Say why this is being waived.'; end if;
  insert into public.applicant_na (applicant_id, item, person, was, reason, marked_name, kind) values (p_id, p_item, '', '', left(t,500), public.ap_reviewer_name(auth.uid()), 'waived');
exception when unique_violation then raise exception 'That is already marked not applicable or waived.';
end $$;
revoke all on function public.ap_waive(uuid,text,text) from public, anon;
grant execute on function public.ap_waive(uuid,text,text) to authenticated;
commit;
select 'item-notes and waive ok' as done;
