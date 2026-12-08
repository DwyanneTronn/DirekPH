-- Direk MVP schema. Run in the Supabase SQL editor (or `supabase db push`).
-- Every table has Row Level Security: users see only their own rows.
-- The worker uses the service role key, which bypasses RLS.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url   text,
  created_at   timestamptz not null default now()
);

-- Create the profile on first sign-in (Google gives a name + avatar in user metadata).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- styles
create table if not exists public.styles (
  id          text primary key,
  name        text not null,
  description text not null,
  preview_url text,
  config      jsonb not null,
  sort        int  not null default 0
);

-- ---------------------------------------------------------------- projects
create table if not exists public.projects (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  title             text not null default 'Untitled edit',
  status            text not null default 'draft'
                    check (status in ('draft','uploading','queued','processing','done','failed')),
  style_id          text references public.styles(id),
  reference_mode    boolean not null default false,
  custom_style      jsonb,                      -- "Your style" card made from the reference videos
  target_length_sec int  not null default 30 check (target_length_sec in (15, 30, 60)),
  captions          boolean not null default true,
  music_mood        text not null default 'chill'
                    check (music_mood in ('chill','upbeat','cinematic','none')),
  created_at        timestamptz not null default now()
);
create index if not exists projects_user_idx on public.projects (user_id, created_at desc);

-- ---------------------------------------------------------------- clips + references
create table if not exists public.clips (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects(id) on delete cascade,
  storage_path text not null,
  duration_sec numeric(7,2) not null check (duration_sec > 0 and duration_sec <= 60.5),
  "order"      int not null default 0
);
create index if not exists clips_project_idx on public.clips (project_id, "order");

create table if not exists public.reference_videos (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects(id) on delete cascade,
  storage_path text not null
);
create index if not exists refs_project_idx on public.reference_videos (project_id);

-- MVP limits, enforced in the database so no client can bypass them.
create or replace function public.enforce_clip_limit() returns trigger
language plpgsql as $$
begin
  if (select count(*) from public.clips where project_id = new.project_id) >= 6 then
    raise exception 'A project can have at most 6 clips.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists clips_limit on public.clips;
create trigger clips_limit before insert on public.clips for each row execute function public.enforce_clip_limit();

create or replace function public.enforce_ref_limit() returns trigger
language plpgsql as $$
begin
  if (select count(*) from public.reference_videos where project_id = new.project_id) >= 3 then
    raise exception 'A project can have at most 3 reference videos.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists refs_limit on public.reference_videos;
create trigger refs_limit before insert on public.reference_videos for each row execute function public.enforce_ref_limit();

-- ---------------------------------------------------------------- jobs
create table if not exists public.jobs (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  kind        text not null default 'render' check (kind in ('render','reference_style')),
  status      text not null default 'queued'
              check (status in ('queued','processing','done','failed')),
  progress    int  not null default 0 check (progress between 0 and 100),
  log         jsonb not null default '[]'::jsonb,   -- [{time, message}]
  output_path text,
  result      jsonb,                                  -- "Why this edit": hook, seconds cut, clips used
  error       text,
  cost_php    numeric(8,2) not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists jobs_queue_idx on public.jobs (status, created_at);
create index if not exists jobs_project_idx on public.jobs (project_id, created_at desc);

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists jobs_touch on public.jobs;
create trigger jobs_touch before update on public.jobs for each row execute function public.touch_updated_at();

-- Live progress in the app (Realtime respects RLS, so users only get their own jobs).
do $$ begin
  alter publication supabase_realtime add table public.jobs;
exception when duplicate_object then null; end $$;
alter table public.jobs replica identity full;

-- ---------------------------------------------------------------- Row Level Security
alter table public.profiles         enable row level security;
alter table public.styles           enable row level security;
alter table public.projects         enable row level security;
alter table public.clips            enable row level security;
alter table public.reference_videos enable row level security;
alter table public.jobs             enable row level security;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select using (id = auth.uid());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists styles_read on public.styles;
create policy styles_read on public.styles for select to authenticated using (true);

drop policy if exists projects_all on public.projects;
create policy projects_all on public.projects for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Child tables: allowed when the parent project belongs to the user.
drop policy if exists clips_all on public.clips;
create policy clips_all on public.clips for all
  using (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));

drop policy if exists refs_all on public.reference_videos;
create policy refs_all on public.reference_videos for all
  using (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));

-- Users can read their jobs and queue a new one; only the worker (service role) updates them.
drop policy if exists jobs_select on public.jobs;
create policy jobs_select on public.jobs for select
  using (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));
drop policy if exists jobs_insert on public.jobs;
create policy jobs_insert on public.jobs for insert
  with check (status = 'queued' and progress = 0
              and exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));

-- ---------------------------------------------------------------- Storage
-- Files live at <bucket>/<user_id>/<project_id>/<file>; the first folder must be the user's id.
insert into storage.buckets (id, name, public) values
  ('raw-clips',  'raw-clips',  false),
  ('references', 'references', false),
  ('renders',    'renders',    false)
on conflict (id) do nothing;

drop policy if exists "own raw clips" on storage.objects;
create policy "own raw clips" on storage.objects for all to authenticated
  using (bucket_id = 'raw-clips' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'raw-clips' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "own references" on storage.objects;
create policy "own references" on storage.objects for all to authenticated
  using (bucket_id = 'references' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'references' and (storage.foldername(name))[1] = auth.uid()::text);

-- Renders are written by the worker; users may only read (signed URLs) and delete their own.
drop policy if exists "read own renders" on storage.objects;
create policy "read own renders" on storage.objects for select to authenticated
  using (bucket_id = 'renders' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "delete own renders" on storage.objects;
create policy "delete own renders" on storage.objects for delete to authenticated
  using (bucket_id = 'renders' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------- Preset styles
-- config schema (same one the "match a reference" step must produce):
--   shot_seconds   average seconds per shot
--   caption        {mode: line|word, font_feel, size, position, casing, color, highlight_color, emoji_use}
--   transition     hard_cut | quick_zoom
--   music_mood     chill | upbeat | cinematic | none
--   hook_rule      what the first 2 seconds must do
--   grade          none | warm | punchy | film
--   letterbox      bool
insert into public.styles (id, name, description, sort, config) values
('clean-vlog', 'Clean Vlog', 'Calm pace, white lower-third captions, soft warm grade.', 1, '{
  "shot_seconds": 2.5,
  "caption": {"mode":"line","font_feel":"clean","size":"medium","position":"bottom","casing":"sentence","color":"#FFFFFF","highlight_color":"#FFFFFF","emoji_use":"none"},
  "transition": "hard_cut", "music_mood": "chill",
  "hook_rule": "Open on the most inviting wide shot with a one-line caption.",
  "grade": "warm", "letterbox": false}'),
('food-closeup', 'Food Close-up', 'Slow on the food, big bold captions with a yellow keyword highlight.', 2, '{
  "shot_seconds": 3.0,
  "caption": {"mode":"line","font_feel":"bold","size":"large","position":"center","casing":"upper","color":"#FFFFFF","highlight_color":"#FFD23F","emoji_use":"some"},
  "transition": "hard_cut", "music_mood": "chill",
  "hook_rule": "Open on the tastiest close-up (steam, cheese pull, first bite).",
  "grade": "warm", "letterbox": false}'),
('fast-cuts', 'Fast Cuts', 'Shots of about a second, word-by-word pop captions, punchy colour.', 3, '{
  "shot_seconds": 1.0,
  "caption": {"mode":"word","font_feel":"bold","size":"large","position":"center","casing":"upper","color":"#FFFFFF","highlight_color":"#FF5A5F","emoji_use":"some"},
  "transition": "quick_zoom", "music_mood": "upbeat",
  "hook_rule": "Open mid-action in the first second, no intro.",
  "grade": "punchy", "letterbox": false}'),
('cinematic', 'Cinematic', 'Longer shots, minimal captions, film grade with optional letterbox.', 4, '{
  "shot_seconds": 4.0,
  "caption": {"mode":"line","font_feel":"clean","size":"small","position":"bottom","casing":"lower","color":"#F3ECDF","highlight_color":"#F3ECDF","emoji_use":"none"},
  "transition": "hard_cut", "music_mood": "cinematic",
  "hook_rule": "Open on the most beautiful static or slow-moving frame.",
  "grade": "film", "letterbox": true}'),
('taglish-talk', 'Taglish Talk', 'Talking-head friendly, word-by-word captions that keep Taglish as spoken.', 5, '{
  "shot_seconds": 2.0,
  "caption": {"mode":"word","font_feel":"bold","size":"medium","position":"center","casing":"as_spoken","color":"#FFFFFF","highlight_color":"#FFD23F","emoji_use":"some"},
  "transition": "hard_cut", "music_mood": "upbeat",
  "hook_rule": "Open on the strongest spoken line, trimmed to start right on the first word.",
  "grade": "none", "letterbox": false}')
on conflict (id) do update set name = excluded.name, description = excluded.description,
  config = excluded.config, sort = excluded.sort;

-- ---------------------------------------------------------------- Account deletion
-- The app first deletes the user's files through the Storage API (so nothing is orphaned), then calls
-- this. Deleting the auth user cascades to profiles, projects, clips, references and jobs.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------------
-- Creator's own caption choices (override the style). Safe to re-run.
alter table public.projects add column if not exists caption_color   text check (caption_color   ~ '^#[0-9A-Fa-f]{6}$');
alter table public.projects add column if not exists highlight_color text check (highlight_color ~ '^#[0-9A-Fa-f]{6}$');
alter table public.projects add column if not exists emoji_use       text check (emoji_use in ('none','some','lots'));
