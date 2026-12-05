-- Dec 2026: lets each person read back their own "Got it" acknowledgments on inactive-home alerts,
-- so the acknowledgment follows them across devices. Adds access only; loosens nothing else.
create policy access_log_own_acks on public.access_log for select using (actor = auth.uid() and action = 'alert_ack');

-- The access_log guard trigger only accepts known activity names; add alert_ack to its list.
CREATE OR REPLACE FUNCTION public.guard_access_log() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$ begin if current_user not in ('authenticated','anon') then return new; end if; new.actor := auth.uid(); new.at := now(); new.target := left(new.target, 200); if new.action not in ('sign_in','visit','course_done','open_admin','view_person','view_preview','view_file','record_live','verify','edit_record','approve_add','approve_edit','site_edit','site_delete','question_answered','view_activity','alert_ack') then raise exception 'Unknown activity'; end if; return new; end $function$;
