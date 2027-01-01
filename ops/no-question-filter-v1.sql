-- Jan 1, 2027 (Ms. Orr): "I do not have any questions" and answers like it stay off the Questions list and send no email.
-- Separate from capture_questions: this only stops a NEW line whose whole message says there is no question.
-- Anything with other words in it still comes through. To undo: drop trigger aa_no_question on public.caregiver_questions;
begin;
create or replace function public.is_no_question(p text) returns boolean language sql immutable set search_path = pg_catalog as $$
  with t as (select btrim(regexp_replace(regexp_replace(lower(coalesce(p,'')), '[''’‘`´]', '', 'g'), '[^a-z0-9]+', ' ', 'g')) as s)
  select s ~ ('^(no |nope |ok |okay |none |hi |hello )*'
   || '((i |we )?(really |currently |still |just |personally )?(do not|dont|did not|didnt) (really |currently )?have (any|a) (further |other |more |additional |new )?questions?'
   || '|(i |we )?(really |currently |still |just )?(have|had|got|ive got|weve got) (no|zero) (further |other |more |additional |new )?questions?'
   || '|(there are |there is )?(no|zero|not any) (further |other |more |additional |new )?questions?)'
   || '( (or|and) (any )?(concerns?|comments?))?'
   || '( (at all|so far|yet|currently|today|now|right now|for now|as of now|as of right now|as of today|as of yet|(at|for|in) (this|the) (time|moment|point)|at present))*'
   || '( (for|from) (you|me|us|(our|my|the|your) (case ?(manager|manger|worker)|trainer|agency|team|staff|office|instructor)))?'
   || '( (at all|so far|yet|currently|today|now|right now|for now|as of now|as of right now|(at|for|in) (this|the) (time|moment|point)|at present))*'
   || '( (thank you|thank u|thankyou|thanks|ty|so much|very much|again|maam|ma am|sir|everyone|all|have a (good|great|blessed) (day|night|evening|one)))*$') from t $$;
create or replace function public.skip_no_question() returns trigger language plpgsql set search_path = public as $$
begin if public.is_no_question(new.question) then return null; end if; return new; end $$;
drop trigger if exists aa_no_question on public.caregiver_questions;
create trigger aa_no_question before insert on public.caregiver_questions for each row execute function public.skip_no_question();
revoke all on function public.skip_no_question() from public, anon, authenticated;
revoke all on function public.is_no_question(text) from public, anon, authenticated;
-- the insert comes from capture_questions, which runs as its owner, so no one else needs these
commit;
