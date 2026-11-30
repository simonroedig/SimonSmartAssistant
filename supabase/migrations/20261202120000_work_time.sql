-- =============================================================================
-- Work time: clocking in and out (Home), and an overview per day and week in the
-- planner. A day can have several stretches (out for lunch, back in); a break
-- forgotten to clock goes on top as minutes. A week can get its own "should have
-- been" hours – with holidays and days off that differs from week to week.
-- =============================================================================

create table public.work_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  started_at timestamptz not null,
  -- Still clocked in while empty.
  ended_at timestamptz,
  -- A break not clocked out for, taken off this stretch.
  break_minutes integer not null default 0 check (break_minutes between 0 and 720),
  check (ended_at is null or (ended_at > started_at and ended_at - started_at <= interval '24 hours')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index work_sessions_user_idx on public.work_sessions (user_id, started_at desc);
-- Clocked in once at most.
create unique index work_sessions_one_open on public.work_sessions (user_id) where ended_at is null;

create trigger work_sessions_touch before update on public.work_sessions
  for each row execute function private.touch_row();

revoke all on table public.work_sessions from anon, authenticated;
grant select, insert, update, delete on table public.work_sessions to authenticated;

alter table public.work_sessions enable row level security;

create policy work_sessions_select_own on public.work_sessions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy work_sessions_insert_own on public.work_sessions
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy work_sessions_update_own on public.work_sessions
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy work_sessions_delete_own on public.work_sessions
  for delete to authenticated using ((select auth.uid()) = user_id);

create table public.work_weeks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The week's Monday.
  week date not null check (extract(isodow from week) = 1),
  -- What the week should have had (holidays and days off already taken out).
  target_minutes integer not null check (target_minutes between 0 and 10080),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, week)
);

create trigger work_weeks_touch before update on public.work_weeks
  for each row execute function private.touch_row();

revoke all on table public.work_weeks from anon, authenticated;
grant select, insert, update, delete on table public.work_weeks to authenticated;

alter table public.work_weeks enable row level security;

create policy work_weeks_select_own on public.work_weeks
  for select to authenticated using ((select auth.uid()) = user_id);
create policy work_weeks_insert_own on public.work_weeks
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy work_weeks_update_own on public.work_weeks
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy work_weeks_delete_own on public.work_weeks
  for delete to authenticated using ((select auth.uid()) = user_id);

alter publication supabase_realtime add table public.work_sessions, public.work_weeks;
