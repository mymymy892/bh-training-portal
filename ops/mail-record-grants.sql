-- Dec 23, 2026 (approved by Ms. Orr): the email sender (server role only) may record what it sent.
-- Without these, placement emails went out but the portal still said "not sent", and a service plan meeting invitation
-- would have been sent with no saved proof of who was invited. Staff and family access is unchanged.
grant update (welcome_sent_at, welcome_sent_to, welcome_error, records_sent_at, records_sent_to, records_error) on public.placements to service_role;
grant select, insert on public.isp_invites to service_role;
grant select, insert, update on public.placement_records to service_role;
grant select, insert on public.placement_records_log to service_role;
-- Caregiver question alerts (approved by Ms. Orr the same day): the sender may read new questions and mark them as emailed.
grant select on public.caregiver_questions to service_role;
grant update (alerted_at, attempts, last_error) on public.caregiver_questions to service_role;
