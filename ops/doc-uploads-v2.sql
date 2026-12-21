-- Dec 21, 2026: a copy filed against a date the Trackers already show (new date = current date) is proof for that date,
-- not a renewal of it, so next cycle's reminders and the family's upload button still work.
create or replace function public.doc_upload_marks() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(md5(ikey||'|'||old_due::text), (submitted_at at time zone 'America/Chicago')::date), '{}'::jsonb)
  from (select ikey, old_due, max(submitted_at) submitted_at from public.doc_uploads where old_due is not null and status in ('submitted','accepted')
    and (status = 'submitted' or new_due is null or date_trunc('month', new_due) > date_trunc('month', old_due)) group by 1,2) x $$;
create or replace function public.doc_mine() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('ikey', x.ikey, 'old_due', x.old_due, 'status', x.status, 'new_due', x.new_due, 'at', x.submitted_at, 'reason', x.reason)), '[]'::jsonb)
  from (select distinct on (ikey) * from public.doc_uploads where home_key = public.my_home_key() and status <> 'replaced'
    and not (status = 'accepted' and old_due is not null and new_due is not null and date_trunc('month', new_due) <= date_trunc('month', old_due)) order by ikey, id desc) x $$;
select public.doc_upload_marks() as marks;
