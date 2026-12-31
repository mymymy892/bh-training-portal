-- May we text you? (Ms. Orr, Dec 31, 2026). Each caregiver on an application chooses, with the cell number the choice is for.
-- Every choice is kept with the exact wording, the time and the sign-in it came from. The newest one counts. It is optional and never holds up an application.
begin;
create table if not exists public.text_choices (id bigint generated always as identity primary key, applicant_id uuid not null references public.applicants(id) on delete cascade,
  role text not null check (role in ('Caregiver 1','Caregiver 2')), name text not null default '' check (length(name) <= 120), ok boolean not null, cell text not null default '' check (cell = '' or cell ~ '^\d{10}$'),
  wording text not null check (length(wording) <= 600), at timestamptz not null default now(), by_email text not null default '');
create index if not exists text_choices_app on public.text_choices (applicant_id, id desc);
alter table public.text_choices enable row level security;
revoke all on public.text_choices from public, anon, authenticated; grant select on public.text_choices to authenticated;
drop policy if exists text_choices_read on public.text_choices;
create policy text_choices_read on public.text_choices for select to authenticated using ((select public.can_area('view','applicants')) or applicant_id = (select public.ap_my_id()));
create or replace function public.ap_text_set(p_role text, p_name text, p_ok boolean, p_cell text) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.ap_my_id(); a public.applicants; d text := regexp_replace(coalesce(p_cell,''),'\D','','g');
begin
  if me is null then raise exception 'No application is open for this account.'; end if;
  select * into a from public.applicants where id = me;
  if a.stage in ('withdrawn','denied') then raise exception 'This application is closed. Please call Benevolent House at (214) 774-4871.'; end if;
  if p_role is null or p_role not in ('Caregiver 1','Caregiver 2') or p_ok is null then raise exception 'Choose yes or no.'; end if;
  if length(d) = 11 and left(d,1) = '1' then d := substr(d,2); end if;
  if p_ok and d !~ '^[2-9]\d{9}$' then raise exception 'Enter a 10-digit cell number.'; end if;
  if (select count(*) from public.text_choices where applicant_id = me and at > now() - interval '1 day') >= 20 then raise exception 'Please call Benevolent House at (214) 774-4871.'; end if;
  insert into public.text_choices (applicant_id, role, name, ok, cell, wording, by_email) values (me, p_role, left(btrim(coalesce(p_name,'')),120), p_ok, case when d ~ '^\d{10}$' then d else '' end,
    'Benevolent House may text me about my application, trainings and appointments. Message and data rates may apply. I can reply STOP at any time. This is optional.', lower(coalesce(auth.email(),'')));
end $$;
revoke all on function public.ap_text_set(text,text,boolean,text) from public, anon; grant execute on function public.ap_text_set(text,text,boolean,text) to authenticated;
commit;
notify pgrst, 'reload schema';
select has_table_privilege('anon','public.text_choices','select') as anon_can_read, has_function_privilege('authenticated','public.ap_text_set(text,text,boolean,text)','execute') as family_can;
