-- FIT-123: a member or trainer asks, inside the app, to have their account deleted. The owner then removes the account with the
-- existing Remove (the fitcheq-admin-users function, unchanged) or ignores the request. Nothing is deleted by this table.
--   pending: the person sees a red banner and the owner sees a label on their list.
--   ignored: the person sees a one-time notice and taps "Got it", which deletes the row; they may ask again later.
-- Removing the login deletes the profile and, with it, the request.
create table public.fq_deletion_requests (
  profile_id uuid primary key references public.fq_profiles(id) on delete cascade,
  gym_id uuid not null references public.fq_gyms(id) on delete cascade,
  role public.fq_role not null check (role in ('member', 'trainer')),
  requested_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'ignored')),
  ignored_at timestamptz
);
create index fq_deletion_requests_gym_id_idx on public.fq_deletion_requests(gym_id);

alter table public.fq_deletion_requests enable row level security;

-- the person (member or trainer, not the owner) asks for themselves only, and always as pending
create policy fq_dr_insert on public.fq_deletion_requests for insert to authenticated
  with check (profile_id = (select auth.uid()) and gym_id = (select public.fq_app_gym())
    and role = (select public.fq_app_role_of_me()) and status = 'pending');
-- the person sees their own request; the owner sees the gym's requests (a trainer sees none of other people's)
create policy fq_dr_read on public.fq_deletion_requests for select to authenticated
  using (gym_id = (select public.fq_app_gym()) and ((select public.fq_is_admin()) or profile_id = (select auth.uid())));
-- the owner ignores a pending request; nobody can withdraw one
create policy fq_dr_ignore on public.fq_deletion_requests for update to authenticated
  using (gym_id = (select public.fq_app_gym()) and (select public.fq_is_admin()) and status = 'pending')
  with check (gym_id = (select public.fq_app_gym()) and (select public.fq_is_admin()) and status = 'ignored');
-- "Got it": the person clears their own request, only once the owner has ignored it
create policy fq_dr_ack on public.fq_deletion_requests for delete to authenticated
  using (profile_id = (select auth.uid()) and status = 'ignored');

-- column-level grants keep each side to its own fields
revoke all on public.fq_deletion_requests from anon, authenticated;
grant select on public.fq_deletion_requests to authenticated;
grant insert (profile_id, gym_id, role) on public.fq_deletion_requests to authenticated;
grant update (status, ignored_at) on public.fq_deletion_requests to authenticated;
grant delete on public.fq_deletion_requests to authenticated;
