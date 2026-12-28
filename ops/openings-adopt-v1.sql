-- Dec 28, 2026 (Ms. Orr): region does not matter for straight adoption or legal risk, and homes listed for those only are not offered for foster requests.
begin;
alter table public.home_openings add column if not exists adopt_only boolean not null default false;
update public.home_openings set adopt_only = true, note = '' where note = 'Tracker lists this home as adoption or legal risk only';
update public.referral_private set intake_code = left(intake_code, 32) where id = 1;
create or replace function public.openings_save(p_rows jsonb) returns int language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0; begin
  if not public.rf_can('edit') then raise exception 'Not allowed'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if not exists (select 1 from public.approved_people where home_label = r->>'home_label' and access = 'caregiver') then raise exception 'Choose a home.'; end if;
    insert into public.home_openings as h (home_label, beds, age_min, age_max, gender, county, adopt_only, note, confirmed_at, confirmed_by, confirmed_name)
      values (r->>'home_label', (r->>'beds')::int, (r->>'age_min')::int, (r->>'age_max')::int, r->>'gender', left(btrim(coalesce(r->>'county','')),40), coalesce((r->>'adopt_only')::boolean,false), left(btrim(coalesce(r->>'note','')),200), now(), auth.uid(), public.rf_name())
      on conflict (home_label) do update set beds = excluded.beds, age_min = excluded.age_min, age_max = excluded.age_max, gender = excluded.gender, county = coalesce(nullif(excluded.county,''), h.county), adopt_only = excluded.adopt_only, note = excluded.note, confirmed_at = now(), confirmed_by = excluded.confirmed_by, confirmed_name = excluded.confirmed_name;
    n := n + 1;
  end loop; return n; end $$;

commit; notify pgrst, 'reload schema';
select (select count(*) from public.home_openings where adopt_only) adopt_only, (select length(intake_code) from public.referral_private) code_len, 0 task_ok;
