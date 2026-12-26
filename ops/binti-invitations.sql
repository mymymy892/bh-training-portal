-- Dec 26, 2026 (Ms. Orr): the 48 held family invitations go out Monday, December 28, 2026, at 8 AM Central (14:00 GMT).
-- Runs again at 8:10 and 8:20; a family already invited is skipped. The function refuses any other day.
-- To stop it before Monday: select cron.unschedule('binti family invitations');
select cron.schedule('binti family invitations','0,10,20 14 28 12 *',$q$select net.http_post(url:='https://vlnkonohruekslfoazzx.supabase.co/functions/v1/apply-mail?mode=binti_batch', headers:=jsonb_build_object('Content-Type','application/json','apikey',(select substring(command from '(sb_publishable_[A-Za-z0-9_-]+)') from cron.job where jobname='applicant stalled check'),'x-cron-token',(select token from public.ap_cron where id=1)), body:='{}'::jsonb, timeout_milliseconds:=150000)$q$);
