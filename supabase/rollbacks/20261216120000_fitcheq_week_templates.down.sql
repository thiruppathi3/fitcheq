-- Reverses 20261216120000_fitcheq_week_templates.sql. Meals and workouts already copied onto members stay.
drop function if exists public.fq_apply_templates(uuid, date, int, boolean, uuid, text, uuid);
drop table if exists public.fq_diet_templates, public.fq_workout_templates;
