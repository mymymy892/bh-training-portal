-- Dec 20, 2026 (Ms. Orr): a new family starting an application is not a help request. The notice no longer goes to
-- Help Requests; new families show on the Applicants page, and the welcome email already copies leadership and Haddie.
-- Same as ap-self-start-v1.sql without that notice. Old notices of this kind are marked handled.
create or replace function public.ap_self_start(p_name1 text, p_name2 text, p_email2 text, p_phone text, p_county text,
  p_interest text, p_source text, p_greeting text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me text := lower(auth.email()); e2 text := nullif(lower(trim(coalesce(p_email2,''))),'');
  n1 text := trim(coalesce(p_name1,'')); n2 text := nullif(trim(coalesce(p_name2,'')),'');
  ln1 text; ln2 text; fn1 text; fn2 text; lbl text; rid uuid; kin boolean; ad boolean; intr text;
begin
  if me is null then raise exception 'Please sign in first.'; end if;
  if array_length(regexp_split_to_array(n1, '\s+'), 1) < 2 then raise exception 'Please enter your full name.'; end if;
  if e2 is not null and (e2 !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or e2 = me) then raise exception 'Please check the second email address.'; end if;
  if e2 is not null and n2 is null then raise exception 'Please enter the second caregiver''s name too.'; end if;
  if exists (select 1 from public.applicants where me in (lower(email), lower(coalesce(email2,'')))
             or (e2 is not null and e2 in (lower(email), lower(coalesce(email2,''))))) then
    raise exception 'There is already an application with that email. Please call Benevolent House at (214) 774-4871.'; end if;
  if exists (select 1 from public.approved_people where lower(email) in (me, coalesce(e2,'')) and (access <> 'caregiver' or (active and coalesce(standing,'') not in ('Applicant','Withdrawn','')))) then
    raise exception 'That email already has a Benevolent House account. Please call Benevolent House at (214) 774-4871.'; end if;
  intr := case when p_interest in ('Foster care','Foster care with a goal of adoption','Adoption only','Kinship care','Transfer from another agency') then p_interest else 'Foster care' end;
  kin := intr = 'Kinship care'; ad := intr ~* 'adoption';
  ln1 := (regexp_split_to_array(n1,'\s+'))[array_length(regexp_split_to_array(n1,'\s+'),1)]; fn1 := split_part(n1,' ',1);
  if n2 is not null then ln2 := (regexp_split_to_array(n2,'\s+'))[array_length(regexp_split_to_array(n2,'\s+'),1)]; fn2 := split_part(n2,' ',1);
    lbl := case when ln1 = ln2 then ln1||', '||fn1||' and '||fn2 else ln1||' and '||ln2||', '||fn1||' and '||fn2 end;
  else lbl := ln1||', '||fn1; end if;
  insert into public.applicants(email, email2, name1, name2, home_label, phone, county, interest, source, kinship, adoption_motivated, has_second, greeting, stage, stage_notified)
  values (me, e2, left(n1,120), left(n2,120), left(lbl,160), left(nullif(trim(coalesce(p_phone,'')),''),40), left(nullif(trim(coalesce(p_county,'')),''),60), intr,
          left(coalesce(nullif(trim(coalesce(p_source,'')),''),'Website'),120), kin, ad, n2 is not null, left(coalesce(nullif(trim(coalesce(p_greeting,'')),''), n1),120), 'inquiry', 'inquiry')
  returning id into rid;
  insert into public.approved_people(email, full_name, home_label, caregiver_type, access, active, standing, kinship, adoption_motivated)
  select x.e, x.n, lbl, case when kin then 'Kinship Caregiver' when intr = 'Adoption only' then 'Adoptive Parent' else 'Foster and Adoptive Caregiver' end, 'caregiver', true, 'Applicant', kin, ad
    from (values (me, n1), (e2, n2)) x(e, n) where x.e is not null
  on conflict (email) do update set active = true, home_label = excluded.home_label, standing = 'Applicant', kinship = excluded.kinship, adoption_motivated = excluded.adoption_motivated;
  return rid;
end $$;
revoke execute on function public.ap_self_start(text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.ap_self_start(text,text,text,text,text,text,text,text) to authenticated;

update public.help_requests set status = 'answered', answered_at = now(), answered_by = 'Benevolent House',
  answer = 'New-family notice. New families show on the Applicants page.'
 where status = 'open' and page = '/apply/ (new family)';

select 'ap-self-start-v2 ok' as done;
