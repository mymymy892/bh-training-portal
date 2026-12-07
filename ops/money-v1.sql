-- Dec 2026: Money (leadership only). Structure only: this file holds no rates, names or amounts.
-- Everything lives in a private "money" schema that the browser cannot reach. The only doors are the
-- public.money_get and public.money_save functions, which refuse anyone who is not leadership (bh_is_lead()).
-- Staff with Manage families can see and add level authorizations (public.child_authorizations), which hold no money.

create schema if not exists money;
revoke all on schema money from public, anon, authenticated;

-- ---------- shared, not secret: one fixed list of levels, and authorizations ----------
create or replace function public.bh_level_code(t text) returns text language sql immutable as $$
  select case
    when t is null or btrim(t) = '' then null
    when t ~* '(therap|thp|tep|treatment)' then 'therapeutic'
    when t ~* 'intens' then 'intense'
    when t ~* '(spec|tier ?3)' then 'specialized'
    when t ~* '(mod|tier ?2)' then 'moderate'
    when t ~* 'standard' then 'standard'
    when t ~* '(basic|baisc|tier ?1)' then 'basic'
    else null end $$;
alter table public.placements add column if not exists level_code text generated always as (public.bh_level_code(service_level)) stored;

create table if not exists public.child_authorizations (
  id bigint generated always as identity primary key,
  dfps_id text not null,
  child_name text not null,
  kind text not null default 'loc' check (kind in ('loc','t3c')),
  level text not null check (level in ('basic','moderate','specialized','intense','standard','therapeutic')),
  label text,
  eff_from date not null,
  eff_to date,
  file_path text,
  note text,
  source text not null default 'portal',
  entered_by uuid default auth.uid(),
  entered_at timestamptz not null default now(),
  voided_at timestamptz, voided_by uuid,
  check (eff_to is null or eff_to >= eff_from)
);
create index if not exists child_auth_child on public.child_authorizations(dfps_id, eff_from);
alter table public.child_authorizations enable row level security;
drop policy if exists child_auth_staff on public.child_authorizations;
create policy child_auth_staff on public.child_authorizations for select using (public.has_perm('manage_families'));
revoke all on public.child_authorizations from anon, authenticated;
grant select on public.child_authorizations to authenticated;

create or replace function public.auth_save(p jsonb) returns bigint language plpgsql security definer set search_path = public as $$
declare nid bigint;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p->>'dfps_id'),'') = '' or coalesce(btrim(p->>'child_name'),'') = '' or nullif(p->>'eff_from','') is null or nullif(p->>'level','') is null then
    raise exception 'Add the child, the level and the effective date.'; end if;
  insert into public.child_authorizations(dfps_id, child_name, kind, level, label, eff_from, eff_to, file_path, note)
  values (btrim(p->>'dfps_id'), btrim(p->>'child_name'), coalesce(nullif(p->>'kind',''),'loc'), p->>'level', left(nullif(btrim(coalesce(p->>'label','')),''),80),
    (p->>'eff_from')::date, nullif(p->>'eff_to','')::date, nullif(p->>'file_path',''), left(nullif(btrim(coalesce(p->>'note','')),''),300))
  returning id into nid;
  return nid;
end $$;
create or replace function public.auth_void(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  update public.child_authorizations set voided_at = now(), voided_by = auth.uid() where id = p_id and voided_at is null;
end $$;
revoke execute on function public.auth_save(jsonb), public.auth_void(bigint) from public, anon;
grant execute on function public.auth_save(jsonb), public.auth_void(bigint) to authenticated;

-- ---------- private tables ----------
create table if not exists money.payers (
  id text primary key check (id ~ '^[a-z0-9_]{2,20}$'),
  name text not null, active boolean not null default true,
  pay_by_day int, respond_days int, dispute_days int,
  discrepancy_how text, statement_where text, contacts text, notes text, sort int not null default 0);
create table if not exists money.payer_counties (
  id bigint generated always as identity primary key,
  payer_id text not null references money.payers(id), county text not null, eff_from date not null, eff_to date);
create table if not exists money.child_payer (
  id bigint generated always as identity primary key,
  dfps_id text not null, payer_id text not null references money.payers(id), eff_from date not null, eff_to date, note text);
create table if not exists money.rate_schedules (
  id bigint generated always as identity primary key,
  payer_id text not null references money.payers(id), name text not null, in_use boolean not null default true,
  eff_from date not null, eff_to date, note text);
create table if not exists money.rates (
  id bigint generated always as identity primary key,
  schedule_id bigint not null references money.rate_schedules(id) on delete cascade,
  level text not null, age_min int not null default 0, age_max int not null default 99,
  daily numeric(10,2) not null, payer_label text);
create table if not exists money.fp_rates (
  id bigint generated always as identity primary key,
  level text not null, daily numeric(10,2) not null, eff_from date not null, eff_to date);
create table if not exists money.statements (
  id bigint generated always as identity primary key,
  payer_id text not null references money.payers(id), service_month date not null,
  kind text not null default 'pre_invoice' check (kind in ('pre_invoice','statement','remittance')),
  received_on date, respond_by date, paid_on date, total numeric(12,2), file_path text, file_name text, note text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now());
create table if not exists money.statement_lines (
  id bigint generated always as identity primary key,
  statement_id bigint not null references money.statements(id) on delete cascade,
  child_name text, pid text, home text, start_date date, end_date date, days int,
  level_label text, rate numeric(10,2), amount numeric(12,2), adjustment text, legal_county text);
create table if not exists money.diff_status (
  statement_id bigint not null references money.statements(id) on delete cascade,
  pid text not null, status text not null default 'open' check (status in ('open','sent','agreed','denied','paid','closed')),
  note text, updated_by uuid, updated_at timestamptz not null default now(), primary key (statement_id, pid));
create table if not exists money.deposits (
  id bigint generated always as identity primary key,
  payer_id text references money.payers(id), received_on date not null, amount numeric(12,2) not null,
  service_month date, note text, created_by uuid default auth.uid(), created_at timestamptz not null default now());
create table if not exists money.correspondence (
  id bigint generated always as identity primary key,
  payer_id text references money.payers(id), service_month date, sent_on timestamptz not null,
  direction text not null check (direction in ('sent','received','note')),
  sender text, recipients text, subject text, summary text,
  files jsonb not null default '[]'::jsonb, reply_by date, answered_on date,
  created_by uuid default auth.uid(), created_at timestamptz not null default now());
create table if not exists money.open_items (
  id bigint generated always as identity primary key,
  title text not null, detail text, owner text, status text not null default 'open' check (status in ('open','waiting','done')),
  due date, created_at timestamptz not null default now(), closed_at timestamptz);
create table if not exists money.ct_runs (
  id bigint generated always as identity primary key,
  service_month date not null, version int not null default 1,
  status text not null default 'draft' check (status in ('draft','waiting_staff','needs_changes','waiting_leadership','approved','sent')),
  full_snapshot jsonb, built_at timestamptz not null default now(), sent_at timestamptz, sent_to text,
  unique (service_month, version));
-- the copy staff review holds no payer rate or revenue, by construction, and lives in its own table
create table if not exists money.ct_staff_snapshot (
  run_id bigint primary key references money.ct_runs(id) on delete cascade, snapshot jsonb not null);
create table if not exists money.ct_approvals (
  id bigint generated always as identity primary key,
  run_id bigint not null references money.ct_runs(id) on delete cascade,
  who uuid not null, who_name text, part text not null check (part in ('staff','leadership')),
  decision text not null check (decision in ('approved','needs_changes')), note text, at timestamptz not null default now());

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'money' loop
    execute format('alter table money.%I enable row level security', t);
    execute format('revoke all on money.%I from public, anon, authenticated', t);
    if to_regproc('public.audit_row') is not null and t not in ('ct_staff_snapshot','ct_runs') then
      execute format('drop trigger if exists zz_audit on money.%I', t);
      execute format('create trigger zz_audit after insert or update or delete on money.%I for each row execute function public.audit_row()', t);
    end if;
  end loop;
end $$;
-- placements and authorizations join the permanent change log, so a changed or late date is always visible to leadership
drop trigger if exists zz_audit on public.placements;
create trigger zz_audit after insert or update or delete on public.placements for each row execute function public.audit_row('welcome_sent_at','welcome_sent_to','welcome_error','records_sent_at','records_sent_to','records_error');
drop trigger if exists zz_audit on public.child_authorizations;
create trigger zz_audit after insert or update or delete on public.child_authorizations for each row execute function public.audit_row();

-- ---------- the day engine (no money in it): day of placement counts, day of discharge does not ----------
create or replace function money.days(p_from date, p_to date)
returns table(placement_id bigint, dfps_id text, child_name text, child_dob date, home_label text, county text,
              placement_date date, discharge_date date, d date, level text, level_src text, auth_id bigint)
language sql stable set search_path = public, money as $$
  select p.id, p.dfps_id, p.child_name, p.child_dob, p.home_label, p.county, p.placement_date, p.discharge_date, g.d::date,
    coalesce(a.level, p.level_code),
    case when a.id is not null then 'auth' when p.level_code is not null then 'placement' else 'none' end, a.id
  from public.placements p
  cross join lateral generate_series(greatest(p.placement_date, p_from)::timestamp,
       least(coalesce(p.discharge_date - 1, p_to), p_to)::timestamp, interval '1 day') g(d)
  left join lateral (select x.id, x.level from public.child_authorizations x
       where x.dfps_id = p.dfps_id and x.voided_at is null and x.eff_from <= g.d::date and (x.eff_to is null or x.eff_to >= g.d::date)
       order by x.eff_from desc, x.id desc limit 1) a on true
  where p.placement_date <= p_to and (p.discharge_date is null or p.discharge_date > p_from) $$;

create or replace function money.payer_for(p_dfps text, p_county text, p_d date) returns text
language sql stable set search_path = money as $$
  select coalesce(
    (select c.payer_id from money.child_payer c where c.dfps_id = p_dfps and c.eff_from <= p_d and (c.eff_to is null or c.eff_to >= p_d) order by c.eff_from desc limit 1),
    (select c.payer_id from money.payer_counties c where lower(c.county) = lower(btrim(coalesce(p_county,''))) and c.eff_from <= p_d and (c.eff_to is null or c.eff_to >= p_d) order by c.eff_from desc limit 1)) $$;

-- one line per child, home, level and rate run. p_money false leaves every payer rate and amount out (the copy staff review).
create or replace function money.lines(p_from date, p_to date, p_money boolean, p_other boolean default false)
returns jsonb language sql stable set search_path = public, money as $$
  with dd as (
    select x.*, money.payer_for(x.dfps_id, x.county, x.d) as payer_id,
           case when x.child_dob is null then null else extract(year from age(x.d, x.child_dob))::int end as age
    from money.days(p_from, p_to) x),
  pr as (
    select dd.*,
      (select f.daily from money.fp_rates f where f.level = dd.level and f.eff_from <= dd.d and (f.eff_to is null or f.eff_to >= dd.d) order by f.eff_from desc limit 1) as fp_rate,
      r.daily as payer_rate, r.payer_label, r.age_min, r.age_max
    from dd left join lateral (
      select rt.daily, rt.payer_label, rt.age_min, rt.age_max from money.rates rt
      where p_money and rt.schedule_id = (select s.id from money.rate_schedules s where s.payer_id = dd.payer_id and s.in_use = (not p_other)
              and s.eff_from <= dd.d and (s.eff_to is null or s.eff_to >= dd.d) order by s.eff_from desc, s.id limit 1)
        and rt.level = dd.level and (dd.age between rt.age_min and rt.age_max or (dd.age is null and rt.age_min = 0 and rt.age_max >= 99))
      order by rt.age_min desc, rt.id limit 1) r on true),
  isl as (
    select pr.*, pr.d - (row_number() over (partition by placement_id, level, level_src, coalesce(auth_id,0), coalesce(payer_id,''), coalesce(payer_rate,-1), coalesce(fp_rate,-1) order by d))::int as grp
    from pr),
  ln as (
    select placement_id, dfps_id, child_name, child_dob, home_label, county, placement_date, discharge_date, level, level_src, auth_id, payer_id,
           payer_rate, payer_label, age_min, age_max, fp_rate, min(d) as start_date, max(d) as end_date, count(*)::int as nights, max(age) as age
    from isl group by placement_id, dfps_id, child_name, child_dob, home_label, county, placement_date, discharge_date, level, level_src, auth_id, payer_id,
           payer_rate, payer_label, age_min, age_max, fp_rate, grp)
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'placement_id', placement_id, 'pid', dfps_id, 'child', child_name, 'home', home_label, 'county', county,
      'placed', placement_date, 'discharged', discharge_date, 'level', level, 'level_src', level_src, 'auth_id', auth_id,
      'payer', payer_id, 'start', start_date, 'end', end_date, 'nights', nights, 'age', age,
      'fp_rate', fp_rate, 'fp_pay', round(fp_rate * nights, 2))
      || case when p_money then jsonb_build_object('rate', payer_rate, 'rate_label', payer_label, 'age_min', age_min, 'age_max', age_max, 'billing', round(payer_rate * nights, 2)) else '{}'::jsonb end)
    order by payer_id nulls last, home_label, child_name, start_date), '[]'::jsonb)
  from ln $$;
revoke execute on function money.days(date,date), money.payer_for(text,text,date), money.lines(date,date,boolean,boolean) from public, anon, authenticated;

-- ---------- the two doors (leadership only) ----------
create or replace function public.money_get(p_what text, p_arg jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, money as $$
declare m date := date_trunc('month', coalesce(nullif(p_arg->>'month','')::date, (now() at time zone 'America/Chicago')::date - 28))::date;
        m2 date := (m + interval '1 month' - interval '1 day')::date;
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if p_what = 'setup' then
    return jsonb_build_object(
      'payers', coalesce((select jsonb_agg(to_jsonb(p) order by p.sort, p.name) from money.payers p), '[]'::jsonb),
      'counties', coalesce((select jsonb_agg(to_jsonb(c) order by c.payer_id, c.county) from money.payer_counties c), '[]'::jsonb),
      'child_payer', coalesce((select jsonb_agg(to_jsonb(c) order by c.dfps_id) from money.child_payer c), '[]'::jsonb),
      'schedules', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('rates', coalesce((select jsonb_agg(to_jsonb(r) order by r.level, r.age_min) from money.rates r where r.schedule_id = s.id), '[]'::jsonb)) order by s.payer_id, s.eff_from desc, s.id) from money.rate_schedules s), '[]'::jsonb),
      'fp_rates', coalesce((select jsonb_agg(to_jsonb(f) order by f.level, f.eff_from desc) from money.fp_rates f), '[]'::jsonb));
  elsif p_what = 'month' then
    return jsonb_build_object('month', m, 'today', (now() at time zone 'America/Chicago')::date,
      'lines', money.lines(m, m2, true, false),
      'other', money.lines(m, m2, true, true),
      'payers', coalesce((select jsonb_agg(to_jsonb(p) order by p.sort, p.name) from money.payers p), '[]'::jsonb),
      'statements', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object(
          'lines', coalesce((select jsonb_agg(to_jsonb(l) order by l.child_name, l.start_date) from money.statement_lines l where l.statement_id = s.id), '[]'::jsonb),
          'status', coalesce((select jsonb_object_agg(d.pid, jsonb_build_object('status', d.status, 'note', d.note, 'at', d.updated_at)) from money.diff_status d where d.statement_id = s.id), '{}'::jsonb))
          order by s.payer_id, s.created_at) from money.statements s where s.service_month = m), '[]'::jsonb),
      'deposits', coalesce((select jsonb_agg(to_jsonb(d) order by d.received_on) from money.deposits d where d.service_month = m), '[]'::jsonb),
      'mail', coalesce((select jsonb_agg(to_jsonb(c) order by c.sent_on) from money.correspondence c where c.service_month = m), '[]'::jsonb),
      'auths', coalesce((select jsonb_agg(to_jsonb(a) order by a.child_name, a.eff_from) from public.child_authorizations a where a.voided_at is null and (a.eff_to is null or a.eff_to >= m - 120)), '[]'::jsonb),
      'late', coalesce((select jsonb_agg(jsonb_build_object('child', p.child_name, 'home', p.home_label, 'what', 'placement', 'event', p.placement_date, 'entered', p.created_at) order by p.created_at desc)
          from public.placements p where p.source = 'portal' and p.placement_date between m and m2 and (p.created_at at time zone 'America/Chicago')::date > p.placement_date + 3), '[]'::jsonb),
      'open_items', coalesce((select jsonb_agg(to_jsonb(o) order by (o.status = 'done'), o.id) from money.open_items o), '[]'::jsonb),
      'ct', (select to_jsonb(r) - 'full_snapshot' || jsonb_build_object('approvals', coalesce((select jsonb_agg(to_jsonb(a) order by a.at) from money.ct_approvals a where a.run_id = r.id), '[]'::jsonb))
             from money.ct_runs r where r.service_month = m order by r.version desc limit 1));
  elsif p_what = 'file' then
    return jsonb_build_object('ok', true);
  end if;
  raise exception 'Unknown request';
end $$;

create or replace function public.money_save(p_what text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, money as $$
declare nid bigint := case when p_what = 'payer' then null else nullif(p->>'id','')::bigint end; del boolean := coalesce((p->>'delete')::boolean, false); l jsonb;
begin
  if not public.bh_is_lead() then raise exception 'Not allowed'; end if;
  if p_what = 'payer' then
    if del then delete from money.payers where id = p->>'id'; return '{}'::jsonb; end if;
    insert into money.payers(id, name, active, pay_by_day, respond_days, dispute_days, discrepancy_how, statement_where, contacts, notes, sort)
    values (p->>'id', p->>'name', coalesce((p->>'active')::boolean, true), nullif(p->>'pay_by_day','')::int, nullif(p->>'respond_days','')::int, nullif(p->>'dispute_days','')::int,
      nullif(p->>'discrepancy_how',''), nullif(p->>'statement_where',''), nullif(p->>'contacts',''), nullif(p->>'notes',''), coalesce(nullif(p->>'sort','')::int, 0))
    on conflict (id) do update set name = excluded.name, active = excluded.active, pay_by_day = excluded.pay_by_day, respond_days = excluded.respond_days,
      dispute_days = excluded.dispute_days, discrepancy_how = excluded.discrepancy_how, statement_where = excluded.statement_where, contacts = excluded.contacts, notes = excluded.notes, sort = excluded.sort;
    return jsonb_build_object('id', p->>'id');
  elsif p_what = 'county' then
    if del then delete from money.payer_counties where id = nid; return '{}'::jsonb; end if;
    if nid is null then insert into money.payer_counties(payer_id, county, eff_from, eff_to) values (p->>'payer_id', initcap(btrim(p->>'county')), (p->>'eff_from')::date, nullif(p->>'eff_to','')::date) returning id into nid;
    else update money.payer_counties set payer_id = p->>'payer_id', county = initcap(btrim(p->>'county')), eff_from = (p->>'eff_from')::date, eff_to = nullif(p->>'eff_to','')::date where id = nid; end if;
  elsif p_what = 'child_payer' then
    if del then delete from money.child_payer where id = nid; return '{}'::jsonb; end if;
    if nid is null then insert into money.child_payer(dfps_id, payer_id, eff_from, eff_to, note) values (btrim(p->>'dfps_id'), p->>'payer_id', (p->>'eff_from')::date, nullif(p->>'eff_to','')::date, nullif(p->>'note','')) returning id into nid;
    else update money.child_payer set dfps_id = btrim(p->>'dfps_id'), payer_id = p->>'payer_id', eff_from = (p->>'eff_from')::date, eff_to = nullif(p->>'eff_to','')::date, note = nullif(p->>'note','') where id = nid; end if;
  elsif p_what = 'schedule' then
    if del then delete from money.rate_schedules where id = nid; return '{}'::jsonb; end if;
    if nid is null then insert into money.rate_schedules(payer_id, name, in_use, eff_from, eff_to, note) values (p->>'payer_id', p->>'name', coalesce((p->>'in_use')::boolean, true), (p->>'eff_from')::date, nullif(p->>'eff_to','')::date, nullif(p->>'note','')) returning id into nid;
    else update money.rate_schedules set name = p->>'name', in_use = coalesce((p->>'in_use')::boolean, true), eff_from = (p->>'eff_from')::date, eff_to = nullif(p->>'eff_to','')::date, note = nullif(p->>'note','') where id = nid; end if;
  elsif p_what = 'rate' then
    if del then delete from money.rates where id = nid; return '{}'::jsonb; end if;
    if nid is null then insert into money.rates(schedule_id, level, age_min, age_max, daily, payer_label) values ((p->>'schedule_id')::bigint, p->>'level', coalesce(nullif(p->>'age_min','')::int, 0), coalesce(nullif(p->>'age_max','')::int, 99), (p->>'daily')::numeric, nullif(p->>'payer_label','')) returning id into nid;
    else update money.rates set level = p->>'level', age_min = coalesce(nullif(p->>'age_min','')::int, 0), age_max = coalesce(nullif(p->>'age_max','')::int, 99), daily = (p->>'daily')::numeric, payer_label = nullif(p->>'payer_label','') where id = nid; end if;
  elsif p_what = 'fp_rate' then
    if del then delete from money.fp_rates where id = nid; return '{}'::jsonb; end if;
    if nid is null then insert into money.fp_rates(level, daily, eff_from, eff_to) values (p->>'level', (p->>'daily')::numeric, (p->>'eff_from')::date, nullif(p->>'eff_to','')::date) returning id into nid;
    else update money.fp_rates set level = p->>'level', daily = (p->>'daily')::numeric, eff_from = (p->>'eff_from')::date, eff_to = nullif(p->>'eff_to','')::date where id = nid; end if;
  elsif p_what = 'statement' then
    if del then delete from money.statements where id = nid; return '{}'::jsonb; end if;
    if nid is null then
      insert into money.statements(payer_id, service_month, kind, received_on, respond_by, paid_on, total, file_path, file_name, note)
      values (p->>'payer_id', date_trunc('month', (p->>'service_month')::date)::date, coalesce(nullif(p->>'kind',''),'pre_invoice'), nullif(p->>'received_on','')::date, nullif(p->>'respond_by','')::date,
        nullif(p->>'paid_on','')::date, nullif(p->>'total','')::numeric, nullif(p->>'file_path',''), nullif(p->>'file_name',''), nullif(p->>'note','')) returning id into nid;
    else
      update money.statements set kind = coalesce(nullif(p->>'kind',''), kind), received_on = nullif(p->>'received_on','')::date, respond_by = nullif(p->>'respond_by','')::date, paid_on = nullif(p->>'paid_on','')::date,
        total = nullif(p->>'total','')::numeric, file_path = coalesce(nullif(p->>'file_path',''), file_path), file_name = coalesce(nullif(p->>'file_name',''), file_name), note = nullif(p->>'note','') where id = nid;
    end if;
    if p ? 'lines' then
      delete from money.statement_lines where statement_id = nid;
      for l in select * from jsonb_array_elements(p->'lines') loop
        insert into money.statement_lines(statement_id, child_name, pid, home, start_date, end_date, days, level_label, rate, amount, adjustment, legal_county)
        values (nid, l->>'child_name', nullif(btrim(l->>'pid'),''), l->>'home', nullif(l->>'start_date','')::date, nullif(l->>'end_date','')::date, nullif(l->>'days','')::int,
          l->>'level_label', nullif(l->>'rate','')::numeric, nullif(l->>'amount','')::numeric, l->>'adjustment', l->>'legal_county');
      end loop;
    end if;
  elsif p_what = 'diff' then
    insert into money.diff_status(statement_id, pid, status, note, updated_by, updated_at) values ((p->>'statement_id')::bigint, p->>'pid', p->>'status', nullif(p->>'note',''), auth.uid(), now())
    on conflict (statement_id, pid) do update set status = excluded.status, note = excluded.note, updated_by = auth.uid(), updated_at = now();
    return '{}'::jsonb;
  elsif p_what = 'deposit' then
    if del then delete from money.deposits where id = nid; return '{}'::jsonb; end if;
    if nid is null then insert into money.deposits(payer_id, received_on, amount, service_month, note) values (nullif(p->>'payer_id',''), (p->>'received_on')::date, (p->>'amount')::numeric, date_trunc('month', nullif(p->>'service_month','')::date)::date, nullif(p->>'note','')) returning id into nid;
    else update money.deposits set payer_id = nullif(p->>'payer_id',''), received_on = (p->>'received_on')::date, amount = (p->>'amount')::numeric, service_month = date_trunc('month', nullif(p->>'service_month','')::date)::date, note = nullif(p->>'note','') where id = nid; end if;
  elsif p_what = 'mail' then
    if del then delete from money.correspondence where id = nid; return '{}'::jsonb; end if;
    if nid is null then insert into money.correspondence(payer_id, service_month, sent_on, direction, sender, recipients, subject, summary, files, reply_by, answered_on)
      values (nullif(p->>'payer_id',''), date_trunc('month', nullif(p->>'service_month','')::date)::date, (p->>'sent_on')::timestamptz, p->>'direction', p->>'sender', p->>'recipients', p->>'subject', p->>'summary', coalesce(p->'files','[]'::jsonb), nullif(p->>'reply_by','')::date, nullif(p->>'answered_on','')::date) returning id into nid;
    else update money.correspondence set payer_id = nullif(p->>'payer_id',''), sent_on = (p->>'sent_on')::timestamptz, direction = p->>'direction', sender = p->>'sender', recipients = p->>'recipients', subject = p->>'subject', summary = p->>'summary',
      files = coalesce(p->'files', files), reply_by = nullif(p->>'reply_by','')::date, answered_on = nullif(p->>'answered_on','')::date where id = nid; end if;
  elsif p_what = 'open_item' then
    if del then delete from money.open_items where id = nid; return '{}'::jsonb; end if;
    if nid is null then insert into money.open_items(title, detail, owner, status, due) values (p->>'title', nullif(p->>'detail',''), nullif(p->>'owner',''), coalesce(nullif(p->>'status',''),'open'), nullif(p->>'due','')::date) returning id into nid;
    else update money.open_items set title = p->>'title', detail = nullif(p->>'detail',''), owner = nullif(p->>'owner',''), status = coalesce(nullif(p->>'status',''),'open'), due = nullif(p->>'due','')::date,
      closed_at = case when p->>'status' = 'done' then coalesce(closed_at, now()) else null end where id = nid; end if;
  else
    raise exception 'Unknown request';
  end if;
  return jsonb_build_object('id', nid);
end $$;
revoke execute on function public.money_get(text, jsonb), public.money_save(text, jsonb) from public, anon;
grant execute on function public.money_get(text, jsonb), public.money_save(text, jsonb) to authenticated;

-- ---------- private files ----------
insert into storage.buckets (id, name, public) values ('money','money',false), ('authorizations','authorizations',false) on conflict (id) do nothing;
drop policy if exists money_files_lead on storage.objects;
create policy money_files_lead on storage.objects for all to authenticated using (bucket_id = 'money' and public.bh_is_lead()) with check (bucket_id = 'money' and public.bh_is_lead());
drop policy if exists auth_files_read on storage.objects;
create policy auth_files_read on storage.objects for select to authenticated using (bucket_id = 'authorizations' and public.has_perm('manage_families'));
drop policy if exists auth_files_add on storage.objects;
create policy auth_files_add on storage.objects for insert to authenticated with check (bucket_id = 'authorizations' and public.has_perm('manage_families'));

select 'ok'::text;
