-- Dec 9, 2026: a readable change log, and a reason whenever a home is taken out of service.
-- Run after activity-log.sql. Adds to it; nothing recorded before is changed.

-- 1. Log the records that were not in the change log yet.
do $$ declare t text; begin
  foreach t in array array['placement_items','placement_records','placement_referrals','placement_inventories','time_away','time_away_office','library_docs','paperwork_settings'] loop
    if to_regclass('public.'||t) is not null then
      execute format('drop trigger if exists zz_audit on public.%I', t);
      execute format('create trigger zz_audit after insert or update or delete on public.%I for each row execute function public.audit_row()', t);
    end if;
  end loop;
end $$;

-- Signatures on time away requests, without the private signing link.
create or replace function public.audit_signer() returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.signed_at is distinct from old.signed_at then
      insert into public.audit_log(actor, actor_name, tbl, op, row_key, old_row, new_row, changed)
      values (auth.uid(), coalesce((select full_name from public.profiles where id = auth.uid()), 'System'), 'time_away_signers', 'update', new.id::text, to_jsonb(old) - 'token', to_jsonb(new) - 'token', array['signed_at','signed_how','signed_name']);
    end if;
  exception when others then raise warning 'audit_signer failed: %', sqlerrm;
  end;
  return null;
end $$;
revoke execute on function public.audit_signer() from public, anon, authenticated;
do $$ begin
  if to_regclass('public.time_away_signers') is not null then
    drop trigger if exists zz_audit on public.time_away_signers;
    create trigger zz_audit after update on public.time_away_signers for each row execute function public.audit_signer();
  end if;
end $$;

-- 2. A real reason: at least two words and ten characters.
create or replace function public.is_reason(p text) returns boolean language sql immutable as $$
  select length(btrim(coalesce(p,''))) >= 10 and btrim(p) ~ '[[:alpha:]]{2,}[^[:alpha:]]+[[:alpha:]]{2,}' $$;

-- Enforced by the database, so no screen can skip it. Work done by the system itself (no signed-in person) is not stopped.
create or replace function public.standing_needs_reason() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null or new.standing is null or new.standing not in ('Inactive','Closed','Withdrawn') or public.is_reason(current_setting('bh.standing_note', true)) then return new; end if;
  if tg_op = 'INSERT' then
    -- someone joining a home takes the status that home already has
    if new.access is distinct from 'caregiver' or exists (select 1 from public.approved_people a where (a.home_label = new.home_label or a.email = new.alias_of) and a.access = 'caregiver' and a.standing = new.standing) then return new; end if;
  elsif new.standing is not distinct from old.standing or (new.access is distinct from 'caregiver' and old.access is distinct from 'caregiver') then return new;
  end if;
  raise exception 'Give the reason this home is being marked %.', new.standing;
end $$;
drop trigger if exists zz_reason on public.approved_people;
create trigger zz_reason before insert or update on public.approved_people for each row execute function public.standing_needs_reason();

-- 3. Add the reason afterward, for a home marked inactive before a reason was required. Kept as its own dated entry.
create or replace function public.add_home_reason(p_emails text[], p_note text) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if public.has_perm('manage_families') is not true then raise exception 'Not allowed'; end if;
  if not public.is_reason(p_note) then raise exception 'Give the reason in a few words.'; end if;
  insert into public.standing_history(email, full_name, home_label, old_standing, new_standing, since, note, changed_by)
  select email, full_name, home_label, standing, standing, standing_since, 'Reason for inactive: ' || left(btrim(p_note), 300), auth.uid()
    from public.approved_people where email = any(p_emails) and access = 'caregiver' and standing = 'Inactive' and standing_since is not null;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'That home is not marked Inactive. Refresh the page.'; end if;
  return n;
end $$;

-- Why each inactive home is inactive. asked = marked in the portal by a person, so a reason should be there.
-- History is matched by caregiver email, so renaming a home keeps its reason. Adding a person to an inactive home is not a new change of status.
create or replace function public.inactive_reasons() returns table(emails text[], reason text, by_name text, at timestamptz, asked boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if public.has_perm('manage_families') is not true then raise exception 'Not allowed'; end if;
  return query
  -- a reason added later, or typed with Keep inactive
  with k as (select '^(Reason for inactive: |Kept inactive; review again on [A-Za-z]+ [0-9]+, [0-9]{4}[.] )'::text pre),
  c as (select a.email e, coalesce(nullif(btrim(a.home_label),''), a.email) hk from public.approved_people a where a.access = 'caregiver' and a.standing = 'Inactive'),
  s as (select c.hk, t.* from public.standing_history t join c on c.e = t.email where t.new_standing = 'Inactive'),
  m as (select distinct on (s.hk) s.hk, regexp_replace(btrim(s.note), '^Reason for inactive: ', '') note, s.changed_by, s.changed_at from s
         where s.old_standing is distinct from 'Inactive' and (s.old_standing is not null or s.changed_by is null)
         order by s.hk, s.changed_at desc, (nullif(btrim(s.note),'') is null), s.id desc),
  l as (select distinct on (s.hk) s.hk, regexp_replace(s.note, k.pre, '') note, s.changed_by, s.changed_at from s left join m on m.hk = s.hk cross join k
         where s.old_standing = 'Inactive' and s.note ~ k.pre and public.is_reason(regexp_replace(s.note, k.pre, '')) and s.changed_at >= coalesce(m.changed_at, '-infinity') order by s.hk, s.changed_at desc, s.id desc)
  select h.es, coalesce(l.note, case when m.changed_by is not null then nullif(m.note,'') end),
         (select p.full_name from public.profiles p where p.id = coalesce(l.changed_by, m.changed_by)), coalesce(l.changed_at, m.changed_at), coalesce(m.changed_by is not null, false)
    from (select c.hk, array_agg(c.e) es from c group by c.hk) h left join m on m.hk = h.hk left join l on l.hk = h.hk;
end $$;

-- 4. What the Activity page needs to say things plainly: reasons for status changes, and whose record a number belongs to. Leadership only.
create or replace function public.activity_extra(p_from timestamptz, p_to timestamptz) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if public.my_role() is distinct from 'leadership' then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'reasons', coalesce((select jsonb_agg(jsonb_build_object('email', s.email, 'home', s.home_label, 'at', s.changed_at, 'by', s.changed_by, 'old', s.old_standing, 'new', s.new_standing, 'note', s.note)) from public.standing_history s where s.changed_at >= p_from and s.changed_at < p_to), '[]'::jsonb),
    'kids', coalesce((select jsonb_object_agg(p.id, jsonb_build_array(p.child_name, p.home_label)) from public.placements p), '{}'::jsonb),
    'papers', coalesce((select jsonb_object_agg(w.id, jsonb_build_array(w.kind, w.home_label, w.placement_id)) from public.paperwork w), '{}'::jsonb),
    'away', coalesce((select jsonb_object_agg(t.id, t.home_label) from public.time_away t), '{}'::jsonb));
end $$;
revoke execute on function public.standing_needs_reason(), public.add_home_reason(text[],text), public.inactive_reasons(), public.activity_extra(timestamptz,timestamptz) from public, anon;
grant execute on function public.add_home_reason(text[],text), public.inactive_reasons(), public.activity_extra(timestamptz,timestamptz) to authenticated;
select 'changes-v1 ok' as done;
