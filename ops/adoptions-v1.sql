-- Adoptions (Ms. Orr and Mr. Orr, Dec 24, 2026). Staff enter the adoption and upload its papers. Billing, payments, the packet that is sent,
-- and every dollar amount are leadership only: they live in the private money schema and are reached only through adoption_money_*.
-- An upcoming adoption never creates a placement. Nothing is deleted: a match that ends keeps its reason. No rates or contract numbers belong in this file.
create table if not exists public.adoptions (
  id bigint generated always as identity primary key, family text not null, home_label text, kind text not null check (kind in ('foster','straight')),
  sscc text, county text, attorney text, worker text, note text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.adoption_children (
  id bigint generated always as identity primary key, adoption_id bigint not null references public.adoptions(id) on delete restrict,
  placement_id bigint references public.placements(id) on delete restrict, name text not null, dob date, pid text,
  status text not null default 'open' check (status in ('open','hold','ended','final')), reason text, ended_on date,
  selected_on date, placed_on date, court_on date, final_on date, final_name text, final_at timestamptz, log jsonb not null default '[]'::jsonb,
  check ((status = 'final') = (final_on is not null)));
create unique index if not exists adoption_child_once on public.adoption_children(placement_id) where placement_id is not null and status <> 'ended';
create table if not exists public.adoption_docs (
  id bigint generated always as identity primary key, adoption_id bigint not null references public.adoptions(id) on delete restrict,
  child_id bigint references public.adoption_children(id) on delete restrict,
  kind text not null check (kind in ('f2054','agreement','bh_agreement','petition','report','decree','other')),
  path text not null unique, name text not null, by_name text, at timestamptz not null default now(), removed_at timestamptz, removed_name text);
create table if not exists public.adoption_waits (
  adoption_id bigint not null references public.adoptions(id) on delete restrict, kind text not null, who text not null, asked_on date not null, primary key (adoption_id, kind));
create table if not exists public.adoption_opens (id bigint generated always as identity primary key, what text not null, who uuid, who_name text, at timestamptz not null default now());

create table if not exists money.adoption_names (child_id bigint primary key references public.adoption_children(id), new_name text not null);
create table if not exists money.adoption_payers (
  sscc text primary key, contract_no text, days int check (days between 1 and 365), send_to text, needs text[] not null default '{}', note text, updated_at timestamptz not null default now());
create table if not exists money.adoption_rates (
  id bigint generated always as identity primary key, sscc text not null, service text not null check (service in ('88F','88G')), amount numeric(12,2) not null check (amount > 0), eff_from date not null, unique (sscc, service, eff_from));
create table if not exists money.adoption_claims (
  child_id bigint not null references public.adoption_children(id), service text not null check (service in ('88F','88G')),
  status text not null default 'open' check (status in ('open','sent','returned','resent','part','paid','disputed','short','na')),
  amount numeric(12,2), auth_id text, contract_no text, qty int, sent_on date, note text, updated_at timestamptz not null default now(), primary key (child_id, service));
create table if not exists money.adoption_receipts (
  id bigint generated always as identity primary key, child_id bigint not null, service text not null, received_on date not null, amount numeric(12,2) not null check (amount <> 0), note text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), foreign key (child_id, service) references money.adoption_claims(child_id, service));
create table if not exists money.adoption_files (
  id bigint generated always as identity primary key, adoption_id bigint not null references public.adoptions(id), kind text not null check (kind in ('f2016','voucher','checklist','packet')),
  version int, pages int, path text not null unique, name text not null, by_name text, at timestamptz not null default now(), removed_at timestamptz);

do $$ declare t text; begin
  foreach t in array array['public.adoptions','public.adoption_children','public.adoption_docs','public.adoption_waits','public.adoption_opens','money.adoption_names','money.adoption_payers','money.adoption_rates','money.adoption_claims','money.adoption_receipts','money.adoption_files'] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    if t not in ('public.adoption_opens','money.adoption_names') then
      execute format('drop trigger if exists zz_audit on %s', t);
      execute format('create trigger zz_audit after insert or update or delete on %s for each row execute function public.audit_row(''log'')', t);
    end if;
  end loop; end $$;

create or replace function public.adoption_me() returns text language sql stable security definer set search_path = public as $$ select coalesce((select full_name from public.profiles where id = auth.uid()),'Staff') $$;
create or replace function public.adoption_today() returns date language sql stable as $$ select (now() at time zone 'America/Chicago')::date $$;

-- staff side: no amount is ever in this answer. "sent" only says the packet went out for payment.
create or replace function public.adoption_list() returns jsonb language plpgsql stable security definer set search_path = public, money as $$
begin
  if not public.can_area('view','children') then raise exception 'Not allowed'; end if;
  return jsonb_build_object('today', public.adoption_today(), 'lead', public.bh_is_lead(),
    'rows', coalesce((select jsonb_agg(to_jsonb(a) - 'created_by' || jsonb_build_object(
      'children', coalesce((select jsonb_agg(to_jsonb(k) || jsonb_build_object('sent', exists (select 1 from money.adoption_claims c where c.child_id = k.id and c.sent_on is not null)) order by k.id) from public.adoption_children k where k.adoption_id = a.id), '[]'::jsonb),
      'docs', coalesce((select jsonb_agg(to_jsonb(d) - 'path' order by d.at) from public.adoption_docs d where d.adoption_id = a.id and d.removed_at is null), '[]'::jsonb),
      'waits', coalesce((select jsonb_object_agg(w.kind, jsonb_build_object('who', w.who, 'on', w.asked_on)) from public.adoption_waits w where w.adoption_id = a.id), '{}'::jsonb)) order by a.id) from public.adoptions a), '[]'::jsonb),
    'years', coalesce((select jsonb_agg(jsonb_build_object('year', y, 'children', n, 'families', f) order by y desc) from (select extract(year from final_on)::int y, count(*) n, count(distinct adoption_id) f from public.adoption_children where status = 'final' and final_on >= date '2027-01-01' group by 1) z), '[]'::jsonb),
    'kids', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.child_name, 'dob', p.child_dob, 'pid', p.dfps_id, 'home', p.home_label, 'sscc', p.sscc, 'county', p.county) order by p.child_name) from public.placements p where p.discharge_date is null), '[]'::jsonb));
end $$;

create or replace function public.adoption_save(p_what text, p jsonb) returns jsonb language plpgsql security definer set search_path = public, money as $$
declare nid bigint := nullif(p->>'id','')::bigint; k jsonb; c public.adoption_children; d date; f text; t date := public.adoption_today(); pl public.placements;
begin
  if not public.can_area('edit','children') then raise exception 'Not allowed'; end if;
  if p_what = 'family' then
    if coalesce(btrim(p->>'family'),'') = '' then raise exception 'Add the family.'; end if;
    if nid is null then
      if jsonb_array_length(coalesce(p->'children','[]'::jsonb)) = 0 then raise exception 'Add at least one child.'; end if;
      insert into public.adoptions(family, home_label, kind, sscc, county, attorney, worker, note) values (btrim(p->>'family'), nullif(p->>'home_label',''), p->>'kind', nullif(p->>'sscc',''), nullif(btrim(p->>'county'),''), nullif(btrim(p->>'attorney'),''), nullif(btrim(p->>'worker'),''), nullif(btrim(p->>'note'),'')) returning id into nid;
    else update public.adoptions set family = btrim(p->>'family'), home_label = nullif(p->>'home_label',''), kind = p->>'kind', sscc = nullif(p->>'sscc',''), county = nullif(btrim(p->>'county'),''), attorney = nullif(btrim(p->>'attorney'),''), worker = nullif(btrim(p->>'worker'),''), note = nullif(btrim(p->>'note'),''), updated_at = now() where id = nid; end if;
    for k in select * from jsonb_array_elements(coalesce(p->'children','[]'::jsonb)) loop
      if coalesce(btrim(k->>'name'),'') = '' then raise exception 'Add each child''s name.'; end if;
      insert into public.adoption_children(adoption_id, placement_id, name, dob, pid, selected_on) values (nid, nullif(k->>'placement_id','')::bigint, btrim(k->>'name'), nullif(k->>'dob','')::date, nullif(btrim(k->>'pid'),''), coalesce(nullif(p->>'selected_on','')::date, t));
    end loop;
    return jsonb_build_object('id', nid);
  elsif p_what = 'date' then
    f := p->>'field'; d := nullif(p->>'date','')::date;
    if f not in ('selected_on','placed_on','court_on') then raise exception 'Unknown date'; end if;
    select * into c from public.adoption_children where id = nid for update; if not found then raise exception 'That child is not on the list.'; end if;
    if c.status in ('final','ended') then raise exception 'This adoption is finished. Ask Ms. Orr to correct a date.'; end if;
    if f <> 'court_on' and d > t then raise exception 'That date is in the future.'; end if;
    if nullif(to_jsonb(c)->>f,'') is not null and (to_jsonb(c)->>f)::date is distinct from d and length(btrim(coalesce(p->>'why',''))) < 3 then raise exception 'Say why the date changed.'; end if;
    execute format('update public.adoption_children set %I = $1, log = log || $2 where id = $3', f) using d, jsonb_build_object('at', now(), 'by', public.adoption_me(), 'field', f, 'from', to_jsonb(c)->>f, 'to', d, 'why', nullif(btrim(p->>'why'),'')), nid;
  elsif p_what = 'status' then
    if p->>'status' not in ('open','hold','ended') then raise exception 'Unknown status'; end if;
    if p->>'status' <> 'open' and length(btrim(coalesce(p->>'reason',''))) < 3 then raise exception 'Add the reason.'; end if;
    update public.adoption_children set status = p->>'status', reason = nullif(btrim(p->>'reason'),''), ended_on = case when p->>'status' = 'ended' then t end,
      log = log || jsonb_build_object('at', now(), 'by', public.adoption_me(), 'field', 'status', 'from', status, 'to', p->>'status', 'why', nullif(btrim(p->>'reason'),'')) where id = nid and status <> 'final';
    if not found then raise exception 'A finalized adoption cannot be changed here.'; end if;
  elsif p_what = 'finalize' then
    d := nullif(p->>'date','')::date;
    select * into c from public.adoption_children where id = nid for update; if not found then raise exception 'That child is not on the list.'; end if;
    if c.status = 'final' then raise exception 'This adoption is already finalized.'; end if;
    if c.status <> 'open' then raise exception 'Take this child off hold first.'; end if;
    if d is null or d > t then raise exception 'Enter the date the judge signed. It cannot be in the future.'; end if;
    if d < coalesce(c.placed_on, c.selected_on, d) then raise exception 'That date is before the child was placed for adoption.'; end if;
    update public.adoption_children set status = 'final', reason = null, final_on = d, final_name = public.adoption_me(), final_at = now(), log = log || jsonb_build_object('at', now(), 'by', public.adoption_me(), 'field', 'final_on', 'to', d) where id = nid;
    if nullif(btrim(p->>'new_name'),'') is not null then insert into money.adoption_names(child_id, new_name) values (nid, btrim(p->>'new_name')) on conflict (child_id) do update set new_name = excluded.new_name; end if;
    if c.placement_id is not null then
      select * into pl from public.placements where id = c.placement_id;
      if pl.discharge_date is null and d >= pl.placement_date then update public.placements set discharge_date = d, discharge_reason = 'Adoption finalized', updated_at = now() where id = pl.id; end if;
    end if;
  elsif p_what = 'fix_final' then
    if not public.bh_is_lead() then raise exception 'Only Ms. Orr or Mr. Orr can change this date.'; end if;
    d := nullif(p->>'date','')::date; if length(btrim(coalesce(p->>'why',''))) < 3 then raise exception 'Say why the date changed.'; end if; if d > t then raise exception 'That date is in the future.'; end if;
    update public.adoption_children set final_on = d, status = case when d is null then 'open' else 'final' end, log = log || jsonb_build_object('at', now(), 'by', public.adoption_me(), 'field', 'final_on', 'from', final_on, 'to', d, 'why', btrim(p->>'why')) where id = nid and status = 'final';
    if not found then raise exception 'That child is not finalized.'; end if;
  elsif p_what = 'doc' then
    if (p->>'path') !~ '^[0-9]+/[0-9a-f-]{36}\.(pdf|jpg|png)$' or split_part(p->>'path','/',1) <> p->>'adoption_id' then raise exception 'The file did not upload correctly.'; end if;
    if nullif(p->>'child_id','') is not null and not exists (select 1 from public.adoption_children where id = (p->>'child_id')::bigint and adoption_id = (p->>'adoption_id')::bigint) then raise exception 'That child is not in this family.'; end if;
    insert into public.adoption_docs(adoption_id, child_id, kind, path, name, by_name) values ((p->>'adoption_id')::bigint, nullif(p->>'child_id','')::bigint, p->>'kind', p->>'path', left(p->>'name',200), public.adoption_me()) returning id into nid;
  elsif p_what = 'doc_remove' then
    update public.adoption_docs set removed_at = now(), removed_name = public.adoption_me() where id = nid and removed_at is null;
  elsif p_what = 'wait' then
    if nullif(btrim(p->>'who'),'') is null then delete from public.adoption_waits where adoption_id = (p->>'adoption_id')::bigint and kind = p->>'kind';
    else insert into public.adoption_waits(adoption_id, kind, who, asked_on) values ((p->>'adoption_id')::bigint, p->>'kind', left(btrim(p->>'who'),120), coalesce(nullif(p->>'on','')::date, t)) on conflict (adoption_id, kind) do update set who = excluded.who, asked_on = excluded.asked_on; end if;
  else raise exception 'Unknown request'; end if;
  return jsonb_build_object('id', nid);
end $$;

-- opening a file: gives the file's place and writes down who opened it
create or replace function public.adoption_open(p_kind text, p_id bigint) returns jsonb language plpgsql security definer set search_path = public, money as $$
declare r record;
begin
  if p_kind = 'doc' then if not public.can_area('view','children') then raise exception 'Not allowed'; end if;
    select path, name into r from public.adoption_docs where id = p_id and removed_at is null;
  else if not public.bh_is_lead() then raise exception 'Not allowed'; end if; select path, name into r from money.adoption_files where id = p_id; end if;
  if r.path is null then raise exception 'That file is not on file.'; end if;
  insert into public.adoption_opens(what, who, who_name) values (p_kind||':'||p_id, auth.uid(), public.adoption_me());
  return jsonb_build_object('path', r.path, 'name', r.name);
end $$;

-- leadership only: billing, payments, yearly amounts
create or replace function public.adoption_money_get() returns jsonb language plpgsql stable security definer set search_path = public, money as $$
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'payers', coalesce((select jsonb_agg(to_jsonb(p) order by p.sscc) from money.adoption_payers p), '[]'::jsonb),
    'rates', coalesce((select jsonb_agg(to_jsonb(r) order by r.sscc, r.service, r.eff_from desc) from money.adoption_rates r), '[]'::jsonb),
    'claims', coalesce((select jsonb_agg(to_jsonb(c)) from money.adoption_claims c), '[]'::jsonb),
    'receipts', coalesce((select jsonb_agg(to_jsonb(r) - 'created_by' order by r.received_on, r.id) from money.adoption_receipts r), '[]'::jsonb),
    'files', coalesce((select jsonb_agg(to_jsonb(f) - 'path' order by f.id) from money.adoption_files f where f.removed_at is null), '[]'::jsonb),
    'names', coalesce((select jsonb_object_agg(n.child_id, n.new_name) from money.adoption_names n), '{}'::jsonb),
    'years', coalesce((select jsonb_agg(to_jsonb(z) order by z.year desc) from (
      select extract(year from k.final_on)::int as year, count(distinct k.id) as children, count(distinct k.adoption_id) as families,
        coalesce(sum(c.amount) filter (where c.status <> 'na'),0) as billed, coalesce(sum(rc.got),0) as received,
        coalesce(sum(greatest(c.amount - coalesce(rc.got,0),0)) filter (where c.status not in ('na','short','paid')),0) as owed,
        count(*) filter (where c.child_id is null or (c.status = 'open')) as unbilled
      from public.adoption_children k left join money.adoption_claims c on c.child_id = k.id
      left join (select child_id, service, sum(amount) got from money.adoption_receipts group by 1,2) rc on rc.child_id = c.child_id and rc.service = c.service
      where k.status = 'final' and k.final_on >= date '2027-01-01' group by 1) z), '[]'::jsonb));
end $$;

create or replace function public.adoption_money_save(p_what text, p jsonb) returns jsonb language plpgsql security definer set search_path = public, money as $$
declare nid bigint; c money.adoption_claims; got numeric; x jsonb;
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if p_what = 'payer' then
    insert into money.adoption_payers(sscc, contract_no, days, send_to, needs, note) values (p->>'sscc', nullif(btrim(p->>'contract_no'),''), nullif(p->>'days','')::int, nullif(btrim(p->>'send_to'),''), coalesce((select array_agg(v) from jsonb_array_elements_text(p->'needs') v),'{}'), nullif(btrim(p->>'note'),''))
    on conflict (sscc) do update set contract_no = excluded.contract_no, days = excluded.days, send_to = excluded.send_to, needs = excluded.needs, note = excluded.note, updated_at = now();
  elsif p_what = 'rate' then
    insert into money.adoption_rates(sscc, service, amount, eff_from) values (p->>'sscc', p->>'service', (p->>'amount')::numeric, (p->>'eff_from')::date) on conflict (sscc, service, eff_from) do update set amount = excluded.amount;
  elsif p_what = 'rate_remove' then delete from money.adoption_rates where id = (p->>'id')::bigint;
  elsif p_what = 'claim' then
    insert into money.adoption_claims(child_id, service, status, amount, auth_id, contract_no, qty, sent_on, note)
    values ((p->>'child_id')::bigint, p->>'service', coalesce(nullif(p->>'status',''),'open'), nullif(p->>'amount','')::numeric, nullif(btrim(p->>'auth_id'),''), nullif(btrim(p->>'contract_no'),''), nullif(p->>'qty','')::int, nullif(p->>'sent_on','')::date, nullif(btrim(p->>'note'),''))
    on conflict (child_id, service) do update set status = excluded.status, amount = excluded.amount, auth_id = excluded.auth_id, contract_no = excluded.contract_no, qty = excluded.qty, sent_on = excluded.sent_on, note = excluded.note, updated_at = now();
  elsif p_what = 'sent' then
    for x in select * from jsonb_array_elements(p->'claims') loop
      update money.adoption_claims set status = case when status = 'returned' then 'resent' when status = 'open' then 'sent' else status end, sent_on = case when status in ('open','returned') then (p->>'on')::date else sent_on end, updated_at = now() where child_id = (x->>'child_id')::bigint and service = x->>'service';
      if not found then raise exception 'Save the billing details first.'; end if;
    end loop;
  elsif p_what = 'receipt' then   -- a wrong payment is corrected with a second line, never erased
    insert into money.adoption_receipts(child_id, service, received_on, amount, note) values ((p->>'child_id')::bigint, p->>'service', (p->>'received_on')::date, (p->>'amount')::numeric, nullif(btrim(p->>'note'),'')) returning id into nid;
    select * into c from money.adoption_claims where child_id = (p->>'child_id')::bigint and service = p->>'service' for update;
    select coalesce(sum(amount),0) into got from money.adoption_receipts where child_id = c.child_id and service = c.service;
    update money.adoption_claims set status = case when c.status in ('na','short','disputed') then c.status when c.amount is not null and got >= c.amount then 'paid' when got > 0 then 'part' when c.status in ('paid','part') then 'sent' else c.status end, updated_at = now() where child_id = c.child_id and service = c.service;
  elsif p_what = 'file' then
    if (p->>'path') !~ '^[0-9]+/[0-9a-f-]{36}\.(pdf|jpg|png)$' then raise exception 'The file did not upload correctly.'; end if;
    insert into money.adoption_files(adoption_id, kind, version, pages, path, name, by_name) values ((p->>'adoption_id')::bigint, p->>'kind',
      case when p->>'kind' = 'packet' then (select coalesce(max(version),0)+1 from money.adoption_files where adoption_id = (p->>'adoption_id')::bigint and kind = 'packet') end,
      nullif(p->>'pages','')::int, p->>'path', left(p->>'name',200), public.adoption_me()) returning id into nid;
  elsif p_what = 'file_remove' then update money.adoption_files set removed_at = now() where id = (p->>'id')::bigint and kind <> 'packet';
  else raise exception 'Unknown request'; end if;
  return jsonb_build_object('id', nid);
end $$;

revoke all on function public.adoption_me(), public.adoption_today(), public.adoption_list(), public.adoption_save(text,jsonb), public.adoption_open(text,bigint), public.adoption_money_get(), public.adoption_money_save(text,jsonb) from public, anon, authenticated;
grant execute on function public.adoption_list(), public.adoption_save(text,jsonb), public.adoption_open(text,bigint), public.adoption_money_get(), public.adoption_money_save(text,jsonb) to authenticated;

-- private files: papers for staff who work with children; packets, vouchers and Form 2016 for leadership only
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('adoption-docs','adoption-docs',false,15728640,array['application/pdf','image/jpeg','image/png']),
  ('adoption-packets','adoption-packets',false,52428800,array['application/pdf','image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists adoption_docs_read on storage.objects;
create policy adoption_docs_read on storage.objects for select to authenticated using (bucket_id = 'adoption-docs' and public.can_area('view','children'));
drop policy if exists adoption_docs_add on storage.objects;
create policy adoption_docs_add on storage.objects for insert to authenticated with check (bucket_id = 'adoption-docs' and public.can_area('edit','children'));
drop policy if exists adoption_packets_read on storage.objects;
create policy adoption_packets_read on storage.objects for select to authenticated using (bucket_id = 'adoption-packets' and public.bh_is_lead());
drop policy if exists adoption_packets_add on storage.objects;
create policy adoption_packets_add on storage.objects for insert to authenticated with check (bucket_id = 'adoption-packets' and public.bh_is_lead());
select 'adoptions ok' as done;
