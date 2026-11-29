-- =============================================================================
-- Blocked sections inside apps (the Android launcher enforces them)
-- =============================================================================
-- A part of an app the user would rather stay out of – YouTube Shorts, Snapchat's
-- Spotlight – recognised by markers: names of the screen's parts ("id:reel_recycler")
-- or the name of a picked tab ("sel:Spotlight"), learned on the phone. No screen
-- content is stored. When the screen shows enough of them, the phone closes the app
-- (or goes back).

create table public.section_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  package text not null check (package ~ '^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$' and char_length(package) <= 200),
  label text not null default '' check (char_length(label) <= 200),
  name text not null check (char_length(name) between 1 and 60),
  markers jsonb not null check (
    jsonb_typeof(markers) = 'array'
    and jsonb_array_length(markers) between 1 and 60
    and octet_length(markers::text) <= 8000
    and not jsonb_path_exists(markers, '$[*] ? (@.type() != "string" || !(@ like_regex "^(id|sel):.{1,120}$"))')
  ),
  -- Close the app (home screen) or just go back.
  action text not null default 'home' check (action in ('home', 'back')),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index section_blocks_user_idx on public.section_blocks (user_id, created_at);

create trigger section_blocks_touch before update on public.section_blocks
  for each row execute function private.touch_row();

revoke all on table public.section_blocks from anon, authenticated;
grant select, insert, update, delete on table public.section_blocks to authenticated;

alter table public.section_blocks enable row level security;

create policy section_blocks_select_own on public.section_blocks
  for select to authenticated using ((select auth.uid()) = user_id);
create policy section_blocks_insert_own on public.section_blocks
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy section_blocks_update_own on public.section_blocks
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy section_blocks_delete_own on public.section_blocks
  for delete to authenticated using ((select auth.uid()) = user_id);

alter publication supabase_realtime add table public.section_blocks;
