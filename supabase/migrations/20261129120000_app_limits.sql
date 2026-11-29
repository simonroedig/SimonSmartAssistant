-- =============================================================================
-- Time limits for apps on the phone (the Android launcher enforces them)
-- =============================================================================
-- A limit: one or more apps whose time adds up (per day, or per visit), and steps –
-- after so many minutes a warning, a wait before going on, or closing the app. The
-- last step can come back every so many minutes. Unlike blocked apps, limits can be
-- changed and deleted: they're a nudge the user sets up for themselves.

create table public.app_limits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- [{ "package": "com.reddit.frontpage", "label": "Reddit" }, …]
  apps jsonb not null check (
    jsonb_typeof(apps) = 'array'
    and jsonb_array_length(apps) between 1 and 30
    and octet_length(apps::text) <= 8000
    and not jsonb_path_exists(
      apps,
      '$[*] ? (!exists(@.package) || @.package.type() != "string" || !(@.package like_regex "^[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+$"))'
    )
  ),
  -- [{ "after": 20, "action": "warn" }, { "after": 40, "action": "wait", "wait": 5 }, …]
  steps jsonb not null check (
    jsonb_typeof(steps) = 'array'
    and jsonb_array_length(steps) between 1 and 10
    and octet_length(steps::text) <= 2000
    and not jsonb_path_exists(
      steps,
      '$[*] ? (!exists(@.after) || @.after.type() != "number" || @.after < 1 || @.after > 1440
        || !exists(@.action) || !(@.action == "warn" || @.action == "wait" || @.action == "close")
        || (@.action == "wait" && (!exists(@.wait) || @.wait.type() != "number" || @.wait < 1 || @.wait > 240)))'
    )
  ),
  -- What adds up: the whole day, or one visit (it ends after a while away).
  counting text not null default 'day' check (counting in ('day', 'visit')),
  -- The last step again every so many minutes (null: once).
  repeat_every integer check (repeat_every between 1 and 1440),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index app_limits_user_idx on public.app_limits (user_id, created_at);

create trigger app_limits_touch before update on public.app_limits
  for each row execute function private.touch_row();

revoke all on table public.app_limits from anon, authenticated;
grant select, insert, update, delete on table public.app_limits to authenticated;

alter table public.app_limits enable row level security;

create policy app_limits_select_own on public.app_limits
  for select to authenticated using ((select auth.uid()) = user_id);
create policy app_limits_insert_own on public.app_limits
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy app_limits_update_own on public.app_limits
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy app_limits_delete_own on public.app_limits
  for delete to authenticated using ((select auth.uid()) = user_id);

alter publication supabase_realtime add table public.app_limits;
