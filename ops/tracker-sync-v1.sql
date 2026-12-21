-- Dec 21, 2026 (Ms. Orr): when a family or staff member finishes a training, or staff put a renewed document on file,
-- the Benevolent House Trackers update on their own. A small script in the Benevolent House Google account
-- (ops/tracker-sync.gs.txt) asks tracker_feed for what the portal has, changes the Trackers, and reports back with tracker_ack.
-- The Today page shows what came in and whether the Trackers were updated.
create table if not exists public.tracker_log (
  ref text primary key,               -- c:<completion id>, l:<earlier record id>, d:<document upload id>
  status text not null check (status in ('updated','current','check')),
  detail text check (length(detail) <= 300),
  old_due date, new_due date,
  at timestamptz not null default now()
);
create table if not exists public.tracker_sync (id int primary key default 1 check (id = 1), key_hash text, ran_at timestamptz, updated int not null default 0, problem text);
insert into public.tracker_sync(id) values (1) on conflict do nothing;
alter table public.tracker_log enable row level security;
alter table public.tracker_sync enable row level security;
revoke all on public.tracker_log, public.tracker_sync from anon, authenticated;
grant select on public.tracker_log to authenticated;
grant all on public.tracker_log, public.tracker_sync to service_role;
drop policy if exists tracker_log_read on public.tracker_log;
create policy tracker_log_read on public.tracker_log for select to authenticated using ((select public.has_perm('view_training')) or (select public.ap_staff()));

create or replace function public.tracker_key_ok(p_key text) returns boolean language sql stable security definer set search_path = public, extensions as $$
  select length(coalesce(p_key,'')) >= 40 and exists (select 1 from public.tracker_sync where id = 1 and key_hash = encode(extensions.digest(p_key,'sha256'),'hex')) $$;

-- every person's training dates and every document on file. Names, training codes and dates only.
create or replace function public.tracker_feed(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.tracker_key_ok(p_key) then raise exception 'Not allowed'; end if;
  return jsonb_build_object('people', (
    with main as (select lower(email) email, btrim(full_name) nm from public.approved_people where active and alias_of is null and coalesce(btrim(full_name),'') <> '' and coalesce(caregiver_type,'') not in ('Contracted Provider','Contracted Billing')),
    mails as (select email, nm from main union select lower(a.email), m.nm from public.approved_people a join main m on lower(a.alias_of) = m.email where a.active),
    one as (select lower(regexp_replace(nm,'\s+',' ','g')) k from main group by 1 having count(*) = 1),
    recs as (
      select m.nm, 'c:'||c.id ref, c.course_code code, (c.completed_at at time zone 'America/Chicago')::date d, c.source in ('live','upload') staff
        from mails m join public.profiles p on lower(p.email) = m.email join public.completions c on c.user_id = p.id where not coalesce(c.voided,false)
      union all
      select m.nm, 'l:'||l.id, l.course_code, l.completed_on, l.source = 'staff entry'
        from main m join one on one.k = lower(regexp_replace(m.nm,'\s+',' ','g')) join public.legacy_training l on lower(regexp_replace(btrim(l.person_name),'\s+',' ','g')) = one.k where not coalesce(l.voided,false))
    select coalesce(jsonb_agg(jsonb_build_object('n', nm, 'r', r)), '[]'::jsonb) from (select nm, jsonb_agg(jsonb_build_array(ref, code, d, staff)) r from recs where d is not null group by nm) x),
   'docs', (select coalesce(jsonb_agg(jsonb_build_object('ref','d:'||id,'ikey',ikey,'item',item,'old_due',old_due,'new_due',new_due)), '[]'::jsonb)
      from (select distinct on (ikey) * from public.doc_uploads where status = 'accepted' and new_due is not null order by ikey, id desc) u
      where not exists (select 1 from public.tracker_log t where t.ref = 'd:'||u.id and t.status <> 'check')));
end $$;

create or replace function public.tracker_ack(p_key text, p_rows jsonb, p_problem text) returns int language plpgsql security definer set search_path = public as $$
declare n int := 0;
begin
  if not public.tracker_key_ok(p_key) then raise exception 'Not allowed'; end if;
  if jsonb_typeof(coalesce(p_rows,'[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_rows,'[]'::jsonb)) > 2000 then raise exception 'Bad rows'; end if;
  insert into public.tracker_log(ref, status, detail, old_due, new_due)
    select x->>'ref', x->>'status', left(x->>'detail',300), nullif(x->>'old_due','')::date, nullif(x->>'new_due','')::date from jsonb_array_elements(coalesce(p_rows,'[]'::jsonb)) x
    on conflict (ref) do update set status = excluded.status, detail = excluded.detail, old_due = excluded.old_due, new_due = excluded.new_due, at = now()
      where public.tracker_log.status = 'check' or excluded.status = 'updated';
  select count(*) into n from jsonb_array_elements(coalesce(p_rows,'[]'::jsonb)) x where x->>'status' = 'updated';
  update public.tracker_sync set ran_at = now(), updated = n, problem = nullif(left(btrim(p_problem),300),'') where id = 1;
  return n;
end $$;
create or replace function public.tracker_status() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.has_perm('view_training') or public.ap_staff()) then return null; end if;
  return (select jsonb_build_object('ran_at', ran_at, 'problem', problem) from public.tracker_sync where id = 1);
end $$;
revoke execute on function public.tracker_key_ok(text), public.tracker_feed(text), public.tracker_ack(text,jsonb,text), public.tracker_status() from public, anon, authenticated;
grant execute on function public.tracker_feed(text), public.tracker_ack(text,jsonb,text) to anon;
grant execute on function public.tracker_status() to authenticated;
notify pgrst, 'reload schema';
select 'tracker-sync ok' as done;
