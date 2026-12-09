-- Direk v2: brand profiles, versioned EDLs, consent, job inputs + metrics. Additive and safe to re-run.

-- ---------------------------------------------------------------- brand profiles
create table if not exists public.brand_profiles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users(id) on delete cascade,   -- null = built-in preset
  name        text not null check (char_length(name) between 1 and 60),
  source      text not null default 'manual' check (source in ('preset','videos','words','social','manual')),
  config      jsonb not null,
  is_default  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists brand_profiles_user_idx on public.brand_profiles (user_id);
create unique index if not exists brand_profiles_one_default on public.brand_profiles (user_id) where is_default;
create unique index if not exists brand_profiles_preset_name on public.brand_profiles (name) where user_id is null;
drop trigger if exists brand_profiles_touch on public.brand_profiles;
create trigger brand_profiles_touch before update on public.brand_profiles for each row execute function public.touch_updated_at();

alter table public.brand_profiles enable row level security;
drop policy if exists brand_select on public.brand_profiles;
create policy brand_select on public.brand_profiles for select to authenticated using (user_id is null or user_id = auth.uid());
drop policy if exists brand_insert on public.brand_profiles;
create policy brand_insert on public.brand_profiles for insert to authenticated with check (user_id = auth.uid() and source <> 'preset');
drop policy if exists brand_update on public.brand_profiles;
create policy brand_update on public.brand_profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and source <> 'preset');
drop policy if exists brand_delete on public.brand_profiles;
create policy brand_delete on public.brand_profiles for delete to authenticated using (user_id = auth.uid());

alter table public.projects add column if not exists brand_profile_id uuid references public.brand_profiles(id) on delete set null;

-- ---------------------------------------------------------------- EDL versions (append-only)
create table if not exists public.edl_versions (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  version     int  not null check (version >= 1),
  label       text not null,                         -- ai_v1, user_v2, user_v3 ...
  author      text not null check (author in ('ai','user')),
  edl         jsonb not null,
  created_at  timestamptz not null default now(),
  unique (project_id, version)
);
alter table public.edl_versions enable row level security;
drop policy if exists edl_select on public.edl_versions;
create policy edl_select on public.edl_versions for select
  using (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));
-- Users may add user versions only. No update or delete policy: history is never overwritten.
drop policy if exists edl_insert on public.edl_versions;
create policy edl_insert on public.edl_versions for insert
  with check (author = 'user' and exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));

-- ---------------------------------------------------------------- consent + training pairs
create table if not exists public.user_settings (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  improve_direk  boolean not null default false,
  updated_at     timestamptz not null default now()
);
alter table public.user_settings enable row level security;
drop policy if exists settings_all on public.user_settings;
create policy settings_all on public.user_settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- AI-vs-final pairs. Written by the worker only, and only for users who opted in. Users can read and delete.
create table if not exists public.training_pairs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  project_id  uuid references public.projects(id) on delete cascade,
  ai_edl      jsonb not null,
  final_edl   jsonb not null,
  performance jsonb,
  created_at  timestamptz not null default now()
);
alter table public.training_pairs enable row level security;
drop policy if exists pairs_select on public.training_pairs;
create policy pairs_select on public.training_pairs for select to authenticated using (user_id = auth.uid());
drop policy if exists pairs_delete on public.training_pairs;
create policy pairs_delete on public.training_pairs for delete to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------- jobs: new kinds, inputs, metrics
alter table public.jobs alter column project_id drop not null;
alter table public.jobs add column if not exists user_id uuid references auth.users(id) on delete cascade default auth.uid();
alter table public.jobs add column if not exists params jsonb not null default '{}'::jsonb;
alter table public.jobs add column if not exists model text;
alter table public.jobs add column if not exists tokens_in int;
alter table public.jobs add column if not exists tokens_out int;
alter table public.jobs add column if not exists render_seconds numeric(8,2);
alter table public.jobs drop constraint if exists jobs_kind_check;
alter table public.jobs add constraint jobs_kind_check
  check (kind in ('render','reference_style','brand_from_videos','brand_from_words','hook_options','regen_captions'));

drop policy if exists jobs_select on public.jobs;
create policy jobs_select on public.jobs for select
  using (user_id = auth.uid()
         or exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));
drop policy if exists jobs_insert on public.jobs;
create policy jobs_insert on public.jobs for insert
  with check (status = 'queued' and progress = 0 and (user_id is null or user_id = auth.uid())
              and ((project_id is not null and exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()))
                   or (project_id is null and user_id = auth.uid())));

-- ---------------------------------------------------------------- built-in presets (same schema as user profiles)
-- Seeded from the worker (python -m worker.seed_presets) so the JSON lives in one place: direk/brand.py.
