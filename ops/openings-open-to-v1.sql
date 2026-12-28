-- Dec 28, 2026 (Ms. Orr): a home can be open to any mix of foster care, legal risk and adoption.
begin;
alter table public.home_openings add column if not exists open_to text[] not null default '{foster,legal,adopt}' check (open_to <@ '{foster,legal,adopt}' and cardinality(open_to) > 0);
-- what the family told us in the home assessment. Shown to staff; never used to match or answer a referral.
alter table public.home_openings add column if not exists prefers text[] not null default '{}';
update public.home_openings set open_to = '{legal,adopt}' where adopt_only;
create or replace function public.openings_save(p_rows jsonb) returns int language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0; ot text[]; pf text[]; begin
  if not public.rf_can('edit') then raise exception 'Not allowed'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if not exists (select 1 from public.approved_people where home_label = r->>'home_label' and access = 'caregiver') then raise exception 'Choose a home.'; end if;
    if jsonb_typeof(r->'open_to') = 'array' then select coalesce(array_agg(x), '{}') into ot from (select distinct x from jsonb_array_elements_text(r->'open_to') x where x in ('foster','legal','adopt')) q;
    elsif coalesce((r->>'adopt_only')::boolean,false) then ot := '{legal,adopt}'; else ot := '{foster,legal,adopt}'; end if;
    if cardinality(ot) = 0 then raise exception 'Check at least one thing this home is open to.'; end if;
    select coalesce(array_agg(x order by array_position(array['Open to any child','Black or African American','Hispanic or Latino','White','Asian','American Indian or Alaska Native','Native Hawaiian or Pacific Islander','Biracial or Multiracial'], x)), '{}') into pf from (select distinct x from jsonb_array_elements_text(case when jsonb_typeof(r->'prefers') = 'array' then r->'prefers' else '[]'::jsonb end) x where x = any(array['Open to any child','Black or African American','Hispanic or Latino','White','Asian','American Indian or Alaska Native','Native Hawaiian or Pacific Islander','Biracial or Multiracial'])) q;
    insert into public.home_openings as h (home_label, beds, age_min, age_max, gender, county, adopt_only, open_to, prefers, note, confirmed_at, confirmed_by, confirmed_name)
      values (r->>'home_label', (r->>'beds')::int, (r->>'age_min')::int, (r->>'age_max')::int, r->>'gender', left(btrim(coalesce(r->>'county','')),40), not ('foster' = any(ot)), ot, pf, left(btrim(coalesce(r->>'note','')),200), now(), auth.uid(), public.rf_name())
      on conflict (home_label) do update set beds = excluded.beds, age_min = excluded.age_min, age_max = excluded.age_max, gender = excluded.gender, county = coalesce(nullif(excluded.county,''), h.county), adopt_only = excluded.adopt_only, open_to = excluded.open_to, prefers = case when r ? 'prefers' then excluded.prefers else h.prefers end, note = excluded.note, confirmed_at = now(), confirmed_by = excluded.confirmed_by, confirmed_name = excluded.confirmed_name;
    n := n + 1;
  end loop; return n; end $$;

commit; notify pgrst, 'reload schema';
select (select count(*) from public.home_openings) homes, (select count(*) from public.home_openings where not ('foster' = any(open_to))) no_foster;
