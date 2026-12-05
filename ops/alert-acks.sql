-- Dec 2026: lets each person read back their own "Got it" acknowledgments on inactive-home alerts,
-- so the acknowledgment follows them across devices. Adds access only; loosens nothing else.
create policy access_log_own_acks on public.access_log for select using (actor = auth.uid() and action = 'alert_ack');
