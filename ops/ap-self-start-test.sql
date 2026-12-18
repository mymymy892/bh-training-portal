do $$ declare rid uuid; n int; e text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid()::text, 'email', 'zz-self@example.com', 'role','authenticated')::text, true);
  set local role authenticated;
  rid := public.ap_self_start('Dana Rowan','Chris Rowan','zz-self2@example.com','2145551212','Ellis','Foster care','Website','Mr. and Mrs. Rowan');
  reset role;
  select count(*) into n from public.approved_people where email in ('zz-self@example.com','zz-self2@example.com') and standing='Applicant';
  begin set local role authenticated; perform public.ap_self_start('Dana Rowan',null,null,'2145551212','Ellis','Foster care','Website','Ms. Rowan'); e:='dup allowed'; exception when others then e:='dup blocked'; end;
  reset role;
  raise exception 'RESULT id=% people=% % label=% stage=%', rid is not null, n, e, (select home_label from public.applicants where id=rid), (select stage from public.applicants where id=rid);
end $$;
