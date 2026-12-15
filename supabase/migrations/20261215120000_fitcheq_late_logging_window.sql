-- FIT-32: a member can log a meal or mark a workout for today and the 3 days before it, and nothing older or in the future.
-- The app already hides the buttons outside that window; this makes the database refuse it too. Trainers and the owner are not limited.
-- "Today" is the gym's day (India), not the server's UTC day.
create function public.fq_today() returns date
language sql stable set search_path = public as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

create function public.fq_in_log_window(d date) returns boolean
language sql stable set search_path = public as $$ select d between public.fq_today() - 3 and public.fq_today() $$;

drop policy fq_dl_write on public.fq_diet_logs;
create policy fq_dl_write on public.fq_diet_logs for all to authenticated
  using (gym_id = (select public.fq_app_gym()) and ((select public.fq_is_staff())
    or (member_id = (select auth.uid()) and public.fq_in_log_window(on_date))))
  with check (gym_id = (select public.fq_app_gym()) and ((select public.fq_is_staff())
    or (member_id = (select auth.uid()) and public.fq_in_log_window(on_date))));

create or replace function public.fq_mark_my_workout(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare d date;
begin
  if p_status not in ('assigned', 'done', 'skipped') then raise exception 'Bad status'; end if;
  select on_date into d from public.fq_workout_assignments where id = p_id and member_id = auth.uid();
  if not found then raise exception 'Workout not found'; end if;
  if not public.fq_in_log_window(d) then raise exception 'Too late to change this workout'; end if;
  update public.fq_workout_assignments set status = p_status, marked_by = auth.uid(), marked_at = now() where id = p_id;
end $$;

-- like the other helpers: signed-in people only
revoke execute on function public.fq_today(), public.fq_in_log_window(date) from anon, public;
grant execute on function public.fq_today(), public.fq_in_log_window(date) to authenticated;
