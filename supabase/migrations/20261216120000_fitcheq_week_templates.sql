-- Named week templates for diets and workouts, and one function that copies them onto a member's days.
-- A template is a whole week (Monday to Sunday) that is not tied to any date. Applying it copies its rows into fq_member_meals and
-- fq_workout_assignments, so editing a member's day never changes the template, and editing a template never changes a member.
-- Additive only: fq_diet_plans and fq_diet_items stay for older app versions. Down script: supabase/rollbacks/20261216120000_fitcheq_week_templates.down.sql

create table public.fq_diet_templates (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.fq_gyms(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  -- both diets: [{ "diet_type": "veg", "day": 0, "meal": "breakfast", "items": "Idli x3", "kcal": 300, "protein_g": null }, ...]; day 0 = Monday
  meals jsonb not null default '[]'::jsonb check (jsonb_typeof(meals) = 'array'),
  created_by uuid references public.fq_profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create unique index fq_diet_templates_name_key on public.fq_diet_templates(gym_id, lower(name));

create table public.fq_workout_templates (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.fq_gyms(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  -- one entry per training day, a day with no entry is a rest day: [{ "day": 0, "title": "Push", "exercises": [...], "note": null, "workout_id": null }, ...]
  days jsonb not null default '[]'::jsonb check (jsonb_typeof(days) = 'array'),
  created_by uuid references public.fq_profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create unique index fq_workout_templates_name_key on public.fq_workout_templates(gym_id, lower(name));

alter table public.fq_diet_templates enable row level security;
alter table public.fq_workout_templates enable row level security;

-- the gym's owner and trainers only; members see what was copied onto their own days
create policy fq_dt_staff on public.fq_diet_templates for all to authenticated
  using (gym_id = (select public.fq_app_gym()) and (select public.fq_is_staff()))
  with check (gym_id = (select public.fq_app_gym()) and (select public.fq_is_staff()));
create policy fq_wt_staff on public.fq_workout_templates for all to authenticated
  using (gym_id = (select public.fq_app_gym()) and (select public.fq_is_staff()))
  with check (gym_id = (select public.fq_app_gym()) and (select public.fq_is_staff()));

revoke all on public.fq_diet_templates, public.fq_workout_templates from anon;
grant select, insert, update, delete on public.fq_diet_templates, public.fq_workout_templates to authenticated;

-- Copies a diet template, a workout template or both onto a member, for p_days days from p_from, all or nothing.
--   p_replace false: a day that already has any meal keeps its meals; a day that already has any workout keeps it.
--   p_replace true:  a day takes the template's meals and workout (a rest day removes the workout). Meals the member or staff have
--                    ticked, and workouts marked done or skipped, are kept. A weekday the diet template leaves empty is not touched.
-- security invoker: the caller's own row-level security applies to every read and write.
create function public.fq_apply_templates(p_member uuid, p_from date, p_days int, p_replace boolean,
  p_diet uuid default null, p_diet_type text default null, p_workout uuid default null) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_gym uuid; v_meals jsonb; v_week jsonb; v_entry jsonb; v_date date; v_day int; v_rows int;
  n_meal_days int := 0; n_workout_days int := 0;
begin
  if not public.fq_is_staff() then raise exception 'Only the owner and trainers can apply a template'; end if;
  select gym_id into v_gym from public.fq_members where profile_id = p_member and gym_id = public.fq_app_gym();
  if v_gym is null then raise exception 'Member not found'; end if;
  if p_from is null or p_days is null or p_days < 1 or p_days > 28 then raise exception 'Choose between 1 and 28 days'; end if;
  if p_diet is null and p_workout is null then raise exception 'Choose a template'; end if;
  if p_diet is not null then
    if p_diet_type is null or p_diet_type not in ('veg', 'nonveg') then raise exception 'Diet must be veg or nonveg'; end if;
    select meals into v_meals from public.fq_diet_templates where id = p_diet and gym_id = v_gym;
    if not found then raise exception 'Diet template not found'; end if;
  end if;
  if p_workout is not null then
    select days into v_week from public.fq_workout_templates where id = p_workout and gym_id = v_gym;
    if not found then raise exception 'Workout template not found'; end if;
  end if;

  for i in 0 .. p_days - 1 loop
    v_date := p_from + i;
    v_day := extract(isodow from v_date)::int - 1;

    if p_diet is not null
      and exists (select 1 from jsonb_array_elements(v_meals) x where x->>'diet_type' = p_diet_type and (x->>'day')::int = v_day)
      and (p_replace or not exists (select 1 from public.fq_member_meals where member_id = p_member and on_date = v_date)) then
      if p_replace then
        delete from public.fq_member_meals mm where mm.member_id = p_member and mm.on_date = v_date
          and not exists (select 1 from public.fq_diet_logs l where l.member_id = p_member and l.on_date = v_date and l.meal = mm.meal);
      end if;
      insert into public.fq_member_meals (gym_id, member_id, on_date, meal, items, kcal, protein_g, updated_by)
        select v_gym, p_member, v_date, x->>'meal', x->>'items', (x->>'kcal')::int, (x->>'protein_g')::int, auth.uid()
        from jsonb_array_elements(v_meals) x where x->>'diet_type' = p_diet_type and (x->>'day')::int = v_day
        on conflict (member_id, on_date, meal) do nothing;
      get diagnostics v_rows = row_count;
      if v_rows > 0 then n_meal_days := n_meal_days + 1; end if;
    end if;

    if p_workout is not null then
      if p_replace then
        delete from public.fq_workout_assignments where member_id = p_member and on_date = v_date and status = 'assigned';
      end if;
      select x into v_entry from jsonb_array_elements(v_week) x where (x->>'day')::int = v_day limit 1;
      if v_entry is not null and not exists (select 1 from public.fq_workout_assignments where member_id = p_member and on_date = v_date) then
        insert into public.fq_workout_assignments (gym_id, member_id, on_date, workout_id, title, exercises, note, assigned_by)
          values (v_gym, p_member, v_date,
            (select id from public.fq_workouts where id = (v_entry->>'workout_id')::uuid and gym_id = v_gym),   -- it may have left the library since
            v_entry->>'title', coalesce(v_entry->'exercises', '[]'::jsonb), v_entry->>'note', auth.uid());
        n_workout_days := n_workout_days + 1;
      end if;
    end if;
  end loop;
  return jsonb_build_object('meal_days', n_meal_days, 'workout_days', n_workout_days);
end $$;

revoke execute on function public.fq_apply_templates(uuid, date, int, boolean, uuid, text, uuid) from anon, public;
grant execute on function public.fq_apply_templates(uuid, date, int, boolean, uuid, text, uuid) to authenticated;

-- the weekly diet templates made so far become named ones ("Week of 7 Dec 2026"), veg and non-veg of a week together
insert into public.fq_diet_templates (gym_id, name, meals, created_by, updated_at)
select p.gym_id, 'Week of ' || to_char(p.week_start, 'FMDD Mon YYYY'),
  jsonb_agg(jsonb_build_object('diet_type', p.diet_type, 'day', i.day, 'meal', i.meal, 'items', i.items, 'kcal', i.kcal, 'protein_g', i.protein_g) order by p.diet_type, i.day, i.meal),
  (array_agg(p.created_by))[1], max(p.updated_at)
from public.fq_diet_plans p join public.fq_diet_items i on i.plan_id = p.id
group by p.gym_id, p.week_start;
