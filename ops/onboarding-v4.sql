-- Dec 19, 2026 (Ms. Orr): every hire gives the same documents (license, driving record, auto insurance included), whatever the role.
-- Offer letters show the hire's work schedule, and mileage and the cell phone stipend only when they apply.
alter table public.onboarding_hires add column if not exists work_schedule text check (work_schedule is null or length(work_schedule) <= 200);
update public.onboarding_hires set drives_children = true where drives_children = false;
