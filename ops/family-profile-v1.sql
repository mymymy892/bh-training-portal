-- Dec 7, 2026: Family Profile. Each home's address, home phone and emergency contact,
-- each caregiver's cell phone, second email addresses, and fixing a mistyped email.

alter table public.approved_people add column if not exists phone text;

create table if not exists public.family_profiles (
  home_label text primary key,
  street text, city text, state text default 'TX', zip text, county text,
  home_phone text,
  emergency_name text, emergency_relation text, emergency_phone text,
  notes text,
  updated_by uuid default auth.uid(),
  updated_at timestamptz default now()
);
alter table public.family_profiles enable row level security;
drop policy if exists family_profiles_read on public.family_profiles;
create policy family_profiles_read on public.family_profiles for select to authenticated
  using ((select public.has_perm('view_training')) or (select public.has_perm('manage_families')));
drop policy if exists family_profiles_insert on public.family_profiles;
create policy family_profiles_insert on public.family_profiles for insert to authenticated
  with check ((select public.has_perm('manage_families')));
drop policy if exists family_profiles_update on public.family_profiles;
create policy family_profiles_update on public.family_profiles for update to authenticated
  using ((select public.has_perm('manage_families'))) with check ((select public.has_perm('manage_families')));
drop policy if exists family_profiles_delete on public.family_profiles;
create policy family_profiles_delete on public.family_profiles for delete to authenticated
  using ((select public.my_role()) = 'leadership');

create or replace function public.family_profiles_stamp() returns trigger language plpgsql as $$
begin new.updated_by := auth.uid(); new.updated_at := now(); return new; end $$;
drop trigger if exists family_profiles_stamp on public.family_profiles;
create trigger family_profiles_stamp before insert or update on public.family_profiles for each row execute function public.family_profiles_stamp();
drop trigger if exists zz_audit on public.family_profiles;
create trigger zz_audit after insert or update or delete on public.family_profiles for each row execute function public.audit_row();

-- Fix a mistyped email for someone who has never signed in. Someone who has signed in
-- keeps their email (their records are tied to it); add the new address as a second email instead.
create or replace function public.fix_email(p_old text, p_new text)
returns void language plpgsql security definer set search_path = public as $$
declare o text := lower(trim(p_old)); n text := lower(trim(p_new)); r public.approved_people;
begin
  if not public.has_perm('manage_families') then raise exception 'Not allowed'; end if;
  if n !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Enter a valid email'; end if;
  select * into r from public.approved_people where email = o;
  if r.email is null then raise exception 'That person is not on the list'; end if;
  if (r.access <> 'caregiver' or coalesce(array_length(r.permissions,1),0) > 0) and public.my_role() <> 'leadership' then raise exception 'Only leadership can change a staff email'; end if;
  if exists (select 1 from public.approved_people where email = n) then raise exception 'That email is already on the list'; end if;
  if exists (select 1 from auth.users where lower(email) = o and email_confirmed_at is not null) or exists (select 1 from public.profiles where lower(email) = o) then
    raise exception 'This person has already signed in with this email, so it stays. Add the new address as a second email instead.'; end if;
  update public.approved_people set email = n, updated_by = auth.uid(), updated_at = now() where email = o;
  update public.approved_people set alias_of = n where alias_of = o;
  update public.standing_history set email = n where email = o;
end $$;
revoke all on function public.fix_email(text, text) from public, anon;
grant execute on function public.fix_email(text, text) to authenticated;
