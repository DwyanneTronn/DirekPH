// All reads and writes to Supabase. Row Level Security keeps every query scoped to the signed-in user.
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase';

export const LIMITS = { clips: 6, clipSeconds: 60, references: 3 } as const;

export type StyleConfig = {
  shot_seconds: number;
  caption: { mode: 'line' | 'word'; font_feel: string; size: string; position: string; casing: string; color: string; highlight_color: string };
  transition: string; music_mood: string; hook_rule: string; grade: string; letterbox?: boolean;
};
export type Style = { id: string; name: string; description: string; config: StyleConfig; sort: number };
export type CustomStyle = { name: string; summary: string; config: StyleConfig; signature_moves?: string[]; demo?: boolean };

export type ProjectStatus = 'draft' | 'uploading' | 'queued' | 'processing' | 'done' | 'failed';
export type Project = {
  id: string; user_id: string; title: string; status: ProjectStatus; style_id: string | null; reference_mode: boolean;
  custom_style: CustomStyle | null; target_length_sec: 15 | 30 | 60; captions: boolean;
  music_mood: 'chill' | 'upbeat' | 'cinematic' | 'none'; created_at: string;
  brand_profile_id: string | null; caption_color: string | null; highlight_color: string | null; emoji_use: 'none' | 'some' | 'lots' | null;
};
export type Clip = { id: string; project_id: string; storage_path: string; duration_sec: number; order: number };
export type RefVideo = { id: string; project_id: string; storage_path: string };
export type LogLine = { time: string; message: string };
export type JobResult = {
  duration?: number; seconds_cut?: number; clips_used?: number; clips_total?: number; shots?: number; music?: string | null;
  preview_path?: string; options?: any[]; captions?: any[];
  style_name?: string; thumb_path?: string | null; hook?: { clip: string; start: number; caption: string }; style?: CustomStyle;
};
export type Job = {
  id: string; project_id: string; kind: 'render' | 'reference_style'; status: 'queued' | 'processing' | 'done' | 'failed';
  progress: number; log: LogLine[]; output_path: string | null; result: JobResult | null; error: string | null; created_at: string;
};

/** Turns database/storage errors into sentences a creator can act on. */
export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as any).message) : String(e);
  if (/at most 6 clips/i.test(msg)) return 'You can add up to 6 clips per edit.';
  if (/at most 3 reference/i.test(msg)) return 'You can add up to 3 reference videos.';
  if (/Network request failed|Failed to fetch|timed out/i.test(msg)) return 'No connection. Check your internet and try again.';
  if (/JWT|not authenticated|401/i.test(msg)) return 'Your session expired. Please sign in again.';
  return msg || 'Something went wrong. Please try again.';
}

const uid = async () => {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Not signed in.');
  return data.user.id;
};

// ------------------------------------------------------------------ styles + projects

export async function getStyles(): Promise<Style[]> {
  const { data, error } = await supabase.from('styles').select('*').order('sort');
  if (error) throw error;
  return data as Style[];
}

export async function createProject(p: Partial<Project> = {}): Promise<Project> {
  const user_id = await uid();
  const { data, error } = await supabase.from('projects').insert({ user_id, status: 'uploading', ...p }).select().single();
  if (error) throw error;
  return data as Project;
}

export const renameProject = (id: string, title: string) => updateProject(id, { title: title.trim() || 'Untitled edit' });

export async function updateProject(id: string, patch: Partial<Project>): Promise<Project> {
  const { data, error } = await supabase.from('projects').update(patch).eq('id', id).select().single();
  if (error) throw error;
  return data as Project;
}

export async function getProject(id: string): Promise<Project> {
  const { data, error } = await supabase.from('projects').select('*').eq('id', id).single();
  if (error) throw error;
  return data as Project;
}

export type ProjectCard = Project & { job: Job | null; thumb: string | null };

/** Home grid: finished/active projects, newest first, each with its latest job and a signed thumbnail URL. */
export async function listProjects(): Promise<ProjectCard[]> {
  const { data: projects, error } = await supabase.from('projects').select('*')
    .not('status', 'in', '(draft,uploading)').order('created_at', { ascending: false });
  if (error) throw error;
  if (!projects?.length) return [];
  const { data: jobs } = await supabase.from('jobs').select('*').eq('kind', 'render')
    .in('project_id', projects.map(p => p.id)).order('created_at', { ascending: false });
  const latest = new Map<string, Job>();
  for (const j of (jobs ?? []) as Job[]) if (!latest.has(j.project_id)) latest.set(j.project_id, j);
  // The newest *finished* job supplies the thumbnail, even while a re-edit is processing.
  const doneJob = new Map<string, Job>();
  for (const j of (jobs ?? []) as Job[]) if (j.status === 'done' && !doneJob.has(j.project_id)) doneJob.set(j.project_id, j);
  const paths = [...doneJob.values()].map(j => j.result?.thumb_path).filter(Boolean) as string[];
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await supabase.storage.from('renders').createSignedUrls(paths, 3600);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }
  return (projects as Project[]).map(p => ({
    ...p, job: latest.get(p.id) ?? null,
    thumb: urls.get(doneJob.get(p.id)?.result?.thumb_path ?? '') ?? null,
  }));
}

// ------------------------------------------------------------------ clips + references

export async function listClips(projectId: string): Promise<Clip[]> {
  const { data, error } = await supabase.from('clips').select('*').eq('project_id', projectId).order('order');
  if (error) throw error;
  return data as Clip[];
}

export async function listRefs(projectId: string): Promise<RefVideo[]> {
  const { data, error } = await supabase.from('reference_videos').select('*').eq('project_id', projectId);
  if (error) throw error;
  return data as RefVideo[];
}

export const newPath = async (projectId: string, uri: string) => {
  const ext = (uri.split('?')[0].split('.').pop() || 'mp4').toLowerCase().slice(0, 4);
  return `${await uid()}/${projectId}/${Crypto.randomUUID()}.${ext}`;
};

/** Streams a local file to Storage (never loads a whole video into memory) and reports progress 0..1. */
export async function uploadFile(bucket: 'raw-clips' | 'references', path: string, uri: string, mime: string,
                                 onProgress?: (p: number) => void): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Not signed in.');
  const task = FileSystem.createUploadTask(`${SUPABASE_URL}/storage/v1/object/${bucket}/${path}`, uri, {
    httpMethod: 'POST',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY, 'Content-Type': mime, 'x-upsert': 'true' },
  }, p => onProgress?.(p.totalBytesExpectedToSend ? p.totalBytesSent / p.totalBytesExpectedToSend : 0));
  const res = await task.uploadAsync();
  if (!res || res.status >= 300) throw new Error(`Upload failed (${res?.status ?? 'no response'}). Check your connection and try again.`);
}

export async function addClip(projectId: string, storage_path: string, duration_sec: number, order: number): Promise<Clip> {
  const { data, error } = await supabase.from('clips').insert({ project_id: projectId, storage_path, duration_sec, order }).select().single();
  if (error) throw error;
  return data as Clip;
}

export async function addReference(projectId: string, storage_path: string): Promise<RefVideo> {
  const { data, error } = await supabase.from('reference_videos').insert({ project_id: projectId, storage_path }).select().single();
  if (error) throw error;
  return data as RefVideo;
}

export async function saveClipOrder(clips: { id: string }[]) {
  await Promise.all(clips.map((c, i) => supabase.from('clips').update({ order: i }).eq('id', c.id)));
}

export async function removeClip(c: Clip) {
  await supabase.storage.from('raw-clips').remove([c.storage_path]);
  const { error } = await supabase.from('clips').delete().eq('id', c.id);
  if (error) throw error;
}

export async function removeRef(r: RefVideo) {
  await supabase.storage.from('references').remove([r.storage_path]);
  const { error } = await supabase.from('reference_videos').delete().eq('id', r.id);
  if (error) throw error;
}

// ------------------------------------------------------------------ jobs

export async function createJob(projectId: string, kind: Job['kind'] = 'render', params: Record<string, unknown> = {}): Promise<Job> {
  const { data, error } = await supabase.from('jobs').insert({ project_id: projectId, kind, params }).select().single();
  if (error) throw error;
  return data as Job;
}

export async function latestJob(projectId: string, kind: Job['kind'] = 'render', status?: Job['status']): Promise<Job | null> {
  let q = supabase.from('jobs').select('*').eq('project_id', projectId).eq('kind', kind);
  if (status) q = q.eq('status', status);
  const { data, error } = await q.order('created_at', { ascending: false }).limit(1);
  if (error) throw error;
  return (data?.[0] as Job) ?? null;
}

export async function getJob(id: string): Promise<Job> {
  const { data, error } = await supabase.from('jobs').select('*').eq('id', id).single();
  if (error) throw error;
  return data as Job;
}

/** Live updates for one job (Realtime), plus a slow poll as a safety net if the socket drops. */
export function watchJob(id: string, onJob: (j: Job) => void): () => void {
  const channel = supabase.channel(`job-${id}-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'jobs', filter: `id=eq.${id}` },
      payload => onJob(payload.new as Job))
    .subscribe();
  const poll = setInterval(() => { getJob(id).then(onJob).catch(() => {}); }, 5000);
  return () => { clearInterval(poll); supabase.removeChannel(channel); };
}

/** Any job of this user finishing (for the "your reel is ready" banner on Home). */
export function watchAllJobs(onJob: (j: Job) => void): () => void {
  const channel = supabase.channel(`my-jobs-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'jobs' }, payload => onJob(payload.new as Job))
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

export async function signedUrl(bucket: 'renders' | 'raw-clips' | 'references', path: string, seconds = 3600): Promise<string> {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, seconds);
  if (error || !data) throw error ?? new Error('Could not open that file.');
  return data.signedUrl;
}

// ------------------------------------------------------------------ delete

async function removeFolder(bucket: string, prefix: string) {
  const { data } = await supabase.storage.from(bucket).list(prefix, { limit: 1000 });
  const files: string[] = [];
  for (const f of data ?? []) {
    if (f.id) files.push(`${prefix}/${f.name}`);          // a file
    else await removeFolder(bucket, `${prefix}/${f.name}`); // a folder (project)
  }
  if (files.length) await supabase.storage.from(bucket).remove(files);
}

export async function deleteProject(projectId: string) {
  const user = await uid();
  for (const b of ['raw-clips', 'references', 'renders']) await removeFolder(b, `${user}/${projectId}`);
  const { error } = await supabase.from('projects').delete().eq('id', projectId);
  if (error) throw error;
}

/** Removes every file, then the account itself (database function), then signs out. */
export async function deleteAccount() {
  const user = await uid();
  for (const b of ['raw-clips', 'references', 'renders']) await removeFolder(b, user);
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw error;
  await supabase.auth.signOut();
}

export async function countEdits(): Promise<number> {
  const { count } = await supabase.from('projects').select('id', { count: 'exact', head: true }).eq('status', 'done');
  return count ?? 0;
}
