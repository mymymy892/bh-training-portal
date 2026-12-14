-- Dec 13, 2026 (Ms. Orr): Individual Training Plan (YFT indicator M502.01).
-- 1) Caregivers can save a plan signed on screen (source 'esign', 0 hours), like Form 2759.
-- 2) The plan dates already on the Trackers are brought in so each caregiver's next plan is due a year after the last one.

drop policy completions_insert_own on public.completions;
create policy completions_insert_own on public.completions for insert to authenticated with check (
  ((user_id = auth.uid()) and ((select public.my_role()) <> 'none') and (source = any (array['portal','live','upload'])) and verified_by is null)
  or ((user_id = auth.uid()) and ((select public.my_role()) <> 'none') and source = 'esign' and course_code = any (array['F2759','ITP']) and verified_by is null)
  or ((select public.has_perm('record_trainings')) and (user_id <> auth.uid() or (select public.my_role()) = 'leadership') and (source = any (array['live','upload'])))
);

insert into public.legacy_training (person_name, course_code, course_title, completed_on, hours, source)
select v.* from (values
('Jonathan Gibson','ITP','Individual Training Plan','2026-07-11'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Steven Honora Jr.','ITP','Individual Training Plan','2026-07-11'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Sara Kunnemann','ITP','Individual Training Plan','2026-07-17'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Billie Jackson','ITP','Individual Training Plan','2026-02-03'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Jordan Anderson','ITP','Individual Training Plan','2026-03-09'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Haylee Anderson','ITP','Individual Training Plan','2026-03-09'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Nicholas Odle','ITP','Individual Training Plan','2026-11-04'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Taylor Odle','ITP','Individual Training Plan','2026-11-04'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Ja''Quan Nichols','ITP','Individual Training Plan','2026-08-12'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Breana Nichols','ITP','Individual Training Plan','2026-08-12'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Samuel Da Silva','ITP','Individual Training Plan','2026-03-04'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Abigail Delarosa','ITP','Individual Training Plan','2026-03-04'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Shanoka Watson','ITP','Individual Training Plan','2026-01-08'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Ashley Worthington','ITP','Individual Training Plan','2026-02-08'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Edrea Peel','ITP','Individual Training Plan','2026-02-04'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Justin McMahan','ITP','Individual Training Plan','2026-01-31'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Nicole McMahan','ITP','Individual Training Plan','2026-01-31'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Michael Bryant','ITP','Individual Training Plan','2026-04-26'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Erika Bryant','ITP','Individual Training Plan','2026-04-26'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Jason Holland','ITP','Individual Training Plan','2026-05-20'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Anejor Holland','ITP','Individual Training Plan','2026-05-31'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Robert Burnett','ITP','Individual Training Plan','2026-07-11'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Anna Burnett','ITP','Individual Training Plan','2026-07-11'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Jeremy Burt','ITP','Individual Training Plan','2026-08-11'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Joy Burt','ITP','Individual Training Plan','2026-08-11'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Christopher Ford','ITP','Individual Training Plan','2026-08-02'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Alyssa Ford','ITP','Individual Training Plan','2026-08-02'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('William Mangum','ITP','Individual Training Plan','2026-10-20'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Makayla Mangum','ITP','Individual Training Plan','2026-10-20'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Daniel Duran','ITP','Individual Training Plan','2026-10-13'::date,0,'Benevolent House Trackers (checked 12/13/2026)'),
('Angelique Duran','ITP','Individual Training Plan','2026-10-13'::date,0,'Benevolent House Trackers (checked 12/13/2026)')
) as v(person_name, course_code, course_title, completed_on, hours, source)
where not exists (select 1 from public.legacy_training l where l.course_code = 'ITP' and public.bh_norm(l.person_name) = public.bh_norm(v.person_name) and l.completed_on = v.completed_on);
