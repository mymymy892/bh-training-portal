-- Dec 30, 2026 (Haddie, Ms. Orr): staff can enter or correct an applicant family's address, and take a duplicate upload off an item.
-- The address is kept on the family's record, so a signed application is never changed. A removed file is never deleted: it stays in
-- storage and in the item's history with the reason, and it can be put back.
begin;
alter table public.applicants add column if not exists address jsonb;      -- {street, city, zip, by, at}, entered by staff
alter table public.applicant_items add column if not exists removed_files jsonb not null default '[]'::jsonb;  -- [{path, why, by, at}]

create or replace function public.ap_set_address(p_id uuid, p_street text, p_city text, p_zip text, p_county text) returns void language plpgsql security definer set search_path = public as $$
declare s text := btrim(coalesce(p_street,'')); ci text := btrim(coalesce(p_city,'')); z text := btrim(coalesce(p_zip,'')); co text := nullif(btrim(regexp_replace(coalesce(p_county,''),'\s+county$','','i')),'');
begin
  if not coalesce(public.can_area('edit','applicants'), false) then raise exception 'Your account cannot change this.'; end if;
  if length(s) not between 4 and 160 or length(ci) not between 2 and 80 then raise exception 'Enter the street address and the city.'; end if;
  if z !~ '^\d{5}(-\d{4})?$' then raise exception 'Enter a 5-digit ZIP code.'; end if;
  if length(co) > 60 then raise exception 'Check the county.'; end if;
  update public.applicants set address = jsonb_build_object('street', s, 'city', ci, 'zip', z, 'by', public.ap_reviewer_name(auth.uid()), 'at', now()), county = coalesce(co, county), updated_at = now() where id = p_id;
  if not found then raise exception 'That family was not found. Refresh the page and try again.'; end if;
end $$;

create or replace function public.ap_file_remove(p_id uuid, p_item text, p_path text, p_why text) returns void language plpgsql security definer set search_path = public as $$
declare r public.applicant_items; w text := btrim(coalesce(p_why,''));
begin
  if not coalesce(public.can_area('edit','applicants'), false) then raise exception 'Your account cannot change this.'; end if;
  if p_item !~ '^up_[a-z0-9_]+$' then raise exception 'Only uploaded documents can be removed. A signed form stays as it is.'; end if;
  if length(w) < 4 then raise exception 'Say why it is being removed.'; end if;
  select * into r from public.applicant_items where applicant_id = p_id and item = p_item for update;
  if r.item is null or not (p_path = any(r.files)) then raise exception 'That file is no longer on this item. Refresh the page.'; end if;
  if cardinality(r.files) < 2 then raise exception 'This is the only file here. Use Return to ask the family for a new one.'; end if;
  update public.applicant_items set files = array_remove(r.files, p_path), updated_at = now(),
    removed_files = r.removed_files || jsonb_build_array(jsonb_build_object('path', p_path, 'why', left(w,300), 'by', public.ap_reviewer_name(auth.uid()), 'at', now())) where applicant_id = p_id and item = p_item;
end $$;

create or replace function public.ap_file_restore(p_id uuid, p_item text, p_path text) returns void language plpgsql security definer set search_path = public as $$
declare r public.applicant_items;
begin
  if not coalesce(public.can_area('edit','applicants'), false) then raise exception 'Your account cannot change this.'; end if;
  select * into r from public.applicant_items where applicant_id = p_id and item = p_item for update;
  if r.item is null or not exists (select 1 from jsonb_array_elements(r.removed_files) x where x->>'path' = p_path) then raise exception 'That file was already put back. Refresh the page.'; end if;
  update public.applicant_items set files = case when p_path = any(r.files) then r.files else r.files || p_path end, updated_at = now(),
    removed_files = coalesce((select jsonb_agg(x) from jsonb_array_elements(r.removed_files) x where x->>'path' <> p_path), '[]'::jsonb) where applicant_id = p_id and item = p_item;
end $$;
revoke all on function public.ap_set_address(uuid,text,text,text,text), public.ap_file_remove(uuid,text,text,text), public.ap_file_restore(uuid,text,text) from public, anon;
grant execute on function public.ap_set_address(uuid,text,text,text,text), public.ap_file_remove(uuid,text,text,text), public.ap_file_restore(uuid,text,text) to authenticated;
commit;
notify pgrst, 'reload schema';
select 'applicant-address-files-v1 ok' as done;
