-- Reverses 20261215120000_fitcheq_late_logging_window.sql
drop policy fq_dl_write on public.fq_diet_logs;
create policy fq_dl_write on public.fq_diet_logs for all to authenticated
  using (gym_id = (select public.fq_app_gym()) and ((select public.fq_is_staff()) or member_id = (select auth.uid())))
  with check (gym_id = (select public.fq_app_gym()) and ((select public.fq_is_staff()) or member_id = (select auth.uid())));

create or replace function public.fq_mark_my_workout(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('assigned', 'done', 'skipped') then raise exception 'Bad status'; end if;
  update public.fq_workout_assignments set status = p_status, marked_by = auth.uid(), marked_at = now()
  where id = p_id and member_id = auth.uid();
  if not found then raise exception 'Workout not found'; end if;
end $$;

drop function public.fq_in_log_window(date);
drop function public.fq_today();
