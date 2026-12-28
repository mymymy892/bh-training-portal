-- Dec 28, 2026 (Ms. Orr): HHSC Form 2954 is its own signed step in the family application. Run before the pages that use it are published.
-- 1. The step is one a family may send. 2. A home cannot be marked Verified without it. 3. It can never be sent with the calls question or a description left empty.
begin;
do $do$
declare d text; e text[];
begin
  foreach e slice 1 in array array[
    ['ap_family_items', '''hmbgc'',''finance''', '''hmbgc'',''fvd'',''finance'''],
    ['ap_verify_gaps', '[''lead_calls'',''Police service call records'']', '[''fvd'',''Family violence calls disclosure (Form 2954)''],[''lead_calls'',''Police service call records'']']] loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = e[1];
    if position(e[3] in d) > 0 then continue; end if;
    if (length(d) - length(replace(d, e[2], ''))) / length(e[2]) <> 1 then raise exception 'Not found exactly once in %: %', e[1], e[2]; end if;
    execute replace(d, e[2], e[3]);
  end loop;
end $do$;
create or replace function public.fvd_complete() returns trigger language plpgsql set search_path = public as $$
declare c jsonb;
begin
  if new.item <> 'fvd' or new.status not in ('submitted','signing') then return new; end if;
  if new.data ? 'staff_upload' or new.data ? 'carried_over' then return new; end if;
  if new.data->>'fvGate' = 'No' then return new; end if;
  if coalesce(new.data->>'fvGate','') <> 'Yes' then raise exception 'Please answer the question about calls to your home.'; end if;
  if jsonb_typeof(new.data->'fvCalls') is distinct from 'array' or jsonb_array_length(new.data->'fvCalls') = 0 then raise exception 'Please tell us about each call.'; end if;
  for c in select * from jsonb_array_elements(new.data->'fvCalls') loop
    if btrim(coalesce(c->>'date','')) = '' or btrim(coalesce(c->>'street','')) = '' or btrim(coalesce(c->>'why','')) = '' then raise exception 'Please finish each call you listed.'; end if;
  end loop;
  return new;
end $$;
drop trigger if exists fvd_complete on public.applicant_items;
create trigger fvd_complete before insert or update on public.applicant_items for each row execute function public.fvd_complete();
commit; notify pgrst, 'reload schema';
select 'fvd' = any(public.ap_family_items()) as family_can_send, (select position('fvd' in prosrc) > 0 from pg_proc where proname = 'ap_verify_gaps' and pronamespace = 'public'::regnamespace) as needed_to_verify;
