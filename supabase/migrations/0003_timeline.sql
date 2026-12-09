-- Timeline support: autosaved drafts (overwritable, unlike versions) and per-clip transcripts for word snapping.
create table if not exists public.edl_drafts (
  project_id   uuid primary key references public.projects(id) on delete cascade,
  edl          jsonb not null,
  base_version int,
  updated_at   timestamptz not null default now()
);
alter table public.edl_drafts enable row level security;
drop policy if exists drafts_all on public.edl_drafts;
create policy drafts_all on public.edl_drafts for all
  using (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));
drop trigger if exists drafts_touch on public.edl_drafts;
create trigger drafts_touch before update on public.edl_drafts for each row execute function public.touch_updated_at();

-- Written by the worker when it analyses a clip: [{start, end, text}] in clip seconds.
alter table public.clips add column if not exists transcript jsonb;
