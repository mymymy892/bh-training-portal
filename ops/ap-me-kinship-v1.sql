-- Dec 26, 2026 (Ms. Orr): the family page needs to know two things it was not told: whether the family is kinship (kinship-only homes are not asked
-- for pet records, and are asked how many children they care for), and whether the application came from Binti (a short welcome explains what came over).
begin;
drop function if exists public.ap_me();
create or replace function public.ap_me() returns table(id uuid, email text, email2 text, name1 text, name2 text, home_label text,
  phone text, county text, stage text, stage_since timestamptz, timeline_start date, close_date date,
  finished_at timestamptz, finish_choice text, finish_date date, paused_until date, homestudy_status text, homestudy_at timestamptz, paused_count int, kinship boolean, source text)
language sql stable security definer set search_path = public as $$
  select a.id, a.email, a.email2, a.name1, a.name2, a.home_label, a.phone, a.county, a.stage, a.stage_since, a.timeline_start, public.ap_close_date(a),
         a.finished_at, a.finish_choice, a.finish_date, a.paused_until, a.homestudy_status, a.homestudy_at, a.paused_count, a.kinship, a.source
    from public.applicants a where a.id = public.ap_my_id() $$;
revoke execute on function public.ap_me() from public, anon;
grant execute on function public.ap_me() to authenticated;
commit;
notify pgrst, 'reload schema';
select 'ok' as done, has_function_privilege('anon','public.ap_me()','execute') as anon_can, has_function_privilege('authenticated','public.ap_me()','execute') as family_can;
