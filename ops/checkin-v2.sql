-- Friday summary, Level of Care list (Ms. Orr, Dec 28, 2026): lets the case note summary read, from the portal check-in, which reviews
-- were reported as submitted, and which new authorizations are on file. Read only. Its own key opens nothing else.
create or replace function public.checkin_levels(p_key text) returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if encode(digest(coalesce(p_key,''),'sha256'),'hex') <> '7ae95a66257e66d5d386b65c4c358ded2b1a2210a6a2a372b52ec60d766dfe8b' then raise exception 'Not allowed'; end if;
  return jsonb_build_object('ok', true,
    'answers', coalesce((select jsonb_agg(jsonb_build_object('child', l->>'child', 'until', l->>'until', 'on', (c.submitted_at at time zone 'America/Chicago')::date,
        'date', (select nullif(a->>'date','') from jsonb_array_elements(coalesce(c.answers->'levels','[]'::jsonb)) a where a->>'key' = l->>'key' limit 1)) order by c.week desc)
      from (select * from public.checkins where submitted_at is not null order by week desc limit 12) c, jsonb_array_elements(coalesce(c.snapshot->'levels','[]'::jsonb)) l), '[]'::jsonb),
    'auths', coalesce((select jsonb_agg(jsonb_build_object('child', child_name, 'from', eff_from, 'to', eff_to)) from public.child_authorizations where voided_at is null and eff_from > current_date - 400), '[]'::jsonb));
end $$;
revoke all on function public.checkin_levels(text) from public, authenticated;
grant execute on function public.checkin_levels(text) to anon;
select 'levels ok' as done;
