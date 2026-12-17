-- Dec 16, 2026 (Ms. Orr): fewer hand-offs, and one place to approve.
-- 1. A written or finalized document goes straight to leadership for approval. The case manager is no longer asked to read and
--    confirm it first. She is the preparer of record: her name and the date she sent her information go on the signature page.
-- 2. Case notes (monthly post-placement visit notes and seven-day reports) waiting for approval are listed in the portal too,
--    with the draft PDF and Approve / Needs changes buttons. The emails stay. The case note system reads a decision from either place.
-- Run after paperwork-v5.sql. Nothing approved or on file is changed.

-- 1a. When the writer hands a document in, the person who sent the information is the preparer.
create or replace function public.pw_w_document(p_id bigint, p_rev int, p_pdf text, p_docx text, p_doc jsonb) returns void language plpgsql security definer set search_path = public as $$
declare d jsonb := p_doc;
begin
  if p_pdf !~ ('^PW' || p_id || '-[0-9]+\.pdf$') or p_docx !~ ('^PW' || p_id || '-[0-9]+\.docx$') or p_doc is null or jsonb_typeof(p_doc) <> 'object' or length(p_doc::text) > 120000 then raise exception 'bad file'; end if;
  if exists (select 1 from public.paperwork where id = p_id and kind in ('closing','transfer','discharge')) then
    select coalesce(jsonb_object_agg(k, v),'{}') into d from jsonb_each(p_doc) e(k,v) where k <> 'cert' and k not like 'f\_%' and k not like 'send%';
    select d || coalesce(jsonb_object_agg(k, v),'{}') into d from public.paperwork p, jsonb_each(coalesce(p.data,'{}')) e(k,v) where p.id = p_id and (k = 'cert' or k like 'f\_%' or k like 'send%');
  end if;
  update public.paperwork set file_path = p_pdf, docx_path = p_docx, doc = d, status = 'submitted',
    confirmed_at = coalesce(submitted_at, now()), confirmed_by = submitted_by, confirmed_name = submitted_name
   where id = p_id and rev = p_rev and status = 'writing' and flag_at is null;
  if not found then raise exception 'changed'; end if;
end $$;

-- 1b. Documents already waiting for the case manager to read them move straight to approval.
update public.paperwork set confirmed_at = coalesce(submitted_at, now()), confirmed_by = submitted_by, confirmed_name = submitted_name
 where status = 'submitted' and doc is not null and not uploaded and confirmed_at is null;

-- 2. Case notes waiting for approval.
create table if not exists public.case_notes (
  visit_id text not null,            -- the child's Visit ID, e.g. V-20261214-BURNETT-SR
  draft int not null default 1,      -- 1 for the first draft, then 2, 3 ...
  child text not null,               -- first name and last initial only
  home text not null,
  visit_date date not null,
  report text not null default 'monthly' check (report in ('monthly','seven')),
  look_at text not null default '',  -- the "What to look at" lines from the approval email
  no_change text not null default '',
  pdf_path text not null,
  posted_at timestamptz not null default now(),
  decision text check (decision in ('Approve','Needs changes')),
  change_kind text check (change_kind in ('fix','ask')),
  decision_note text,
  decided_at timestamptz, decided_by uuid, decided_name text,
  done_at timestamptz,               -- the case note system acted on it (or it was handled from the email)
  done_how text,
  primary key (visit_id, draft)
);
alter table public.case_notes enable row level security;
drop policy if exists case_notes_lead on public.case_notes;
create policy case_notes_lead on public.case_notes for select to authenticated using ((select public.bh_is_lead()));
revoke all on public.case_notes from anon, authenticated;
grant select on public.case_notes to authenticated;
grant select, insert, update, delete on public.case_notes to service_role;
drop trigger if exists zz_audit on public.case_notes;
create trigger zz_audit after insert or update or delete on public.case_notes for each row execute function public.audit_row();

insert into storage.buckets (id, name, public) values ('casenotes','casenotes',false) on conflict (id) do nothing;
drop policy if exists casenotes_read on storage.objects;
create policy casenotes_read on storage.objects for select to authenticated using (bucket_id = 'casenotes' and (select public.bh_is_lead()));

-- Leadership decides from the portal. Only the newest draft of a note can be decided, and only until the system has acted on it.
create or replace function public.cn_decide(p_visit text, p_draft int, p_ok boolean, p_kind text, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if not p_ok and (coalesce(p_kind,'') not in ('fix','ask') or length(btrim(coalesce(p_note,''))) < 5) then raise exception 'Choose what should happen and describe the change.'; end if;
  if exists (select 1 from public.case_notes where visit_id = p_visit and draft > p_draft) then raise exception 'A newer draft of this note is waiting. Open that one.'; end if;
  update public.case_notes set decision = case when p_ok then 'Approve' else 'Needs changes' end, change_kind = case when p_ok then null else p_kind end,
    decision_note = case when p_ok then null else left(btrim(p_note),2000) end, decided_at = now(), decided_by = auth.uid(), decided_name = public.pw_me()
   where visit_id = p_visit and draft = p_draft and done_at is null and decision is null;
  if not found then raise exception 'This note was already decided.'; end if;
end $$;
revoke all on function public.cn_decide(text,int,boolean,text,text) from public, anon;
grant execute on function public.cn_decide(text,int,boolean,text,text) to authenticated;

select 'paperwork-v6 ok' as done,
  (select count(*) from public.paperwork where status = 'submitted' and doc is not null and not uploaded and confirmed_at is null) as still_waiting_to_read;
