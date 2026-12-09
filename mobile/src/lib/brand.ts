// Brand profile + EDL access (Supabase). Row Level Security scopes every query to the signed-in user.
import * as Crypto from 'expo-crypto';
import { BrandCfg, normaliseCfg } from './brandLogic';
import { Job, uploadFile } from './data';
import { supabase } from './supabase';
import type { Caption, Edl, HookOption } from './edl';
import { getLanguage } from './language';

export const SOCIAL_CONNECT_ENABLED = process.env.EXPO_PUBLIC_SOCIAL_CONNECT_ENABLED === 'true';

export type BrandProfile = {
  id: string; user_id: string | null; name: string; source: 'preset' | 'videos' | 'words' | 'social' | 'manual';
  config: BrandCfg; is_default: boolean; created_at: string; updated_at: string;
};

const uid = async () => {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Not signed in.');
  return data.user.id;
};
const wrap = (p: any): BrandProfile => ({ ...p, config: normaliseCfg(p.config) });

/** Presets first, then the user's own, default first. */
export async function listProfiles(): Promise<BrandProfile[]> {
  const { data, error } = await supabase.from('brand_profiles').select('*').order('created_at');
  if (error) throw error;
  const all = (data ?? []).map(wrap);
  return [...all.filter(p => p.is_default), ...all.filter(p => !p.is_default && p.user_id), ...all.filter(p => !p.is_default && !p.user_id)];
}

export async function getProfile(id: string): Promise<BrandProfile> {
  const { data, error } = await supabase.from('brand_profiles').select('*').eq('id', id).single();
  if (error) throw error;
  return wrap(data);
}

export async function createProfile(name: string, config: BrandCfg, source: BrandProfile['source'] = 'manual'): Promise<BrandProfile> {
  const user_id = await uid();
  const { data, error } = await supabase.from('brand_profiles').insert({ user_id, name: name.trim().slice(0, 60) || 'My style', source, config }).select().single();
  if (error) throw error;
  return wrap(data);
}

export async function saveProfile(id: string, patch: { name?: string; config?: BrandCfg }): Promise<void> {
  const { error } = await supabase.from('brand_profiles').update(patch).eq('id', id);
  if (error) throw error;
}

export async function deleteProfile(id: string): Promise<void> {
  const { error } = await supabase.from('brand_profiles').delete().eq('id', id);
  if (error) throw error;
}

/** One default per user: clear the old one first, then set the new one. */
export async function setDefaultProfile(id: string): Promise<void> {
  const user_id = await uid();
  await supabase.from('brand_profiles').update({ is_default: false }).eq('user_id', user_id).eq('is_default', true);
  const { error } = await supabase.from('brand_profiles').update({ is_default: true }).eq('id', id).eq('user_id', user_id);
  if (error) throw error;
}

/** Copy a preset (or any profile) into the user's own list so they can edit it. */
export async function duplicateProfile(p: BrandProfile, name?: string): Promise<BrandProfile> {
  return createProfile(name ?? (p.user_id ? `${p.name} copy` : p.name), p.config, p.user_id ? p.source : 'manual');
}

// ---- profile creation jobs (the worker does the analysis) -------------------------------------------------------------

async function profileJob(kind: 'brand_from_videos' | 'brand_from_words', params: Record<string, unknown>): Promise<Job> {
  const { data, error } = await supabase.from('jobs').insert({ kind, params }).select().single();
  if (error) throw error;
  return data as Job;
}

export const profileFromWords = (text: string, name: string) => profileJob('brand_from_words', { text, name });

/** Uploads 1-5 of the user's videos to their own folder, then asks the worker to study them. */
export async function profileFromVideos(uris: { uri: string; mime: string }[], name: string, onProgress: (p: number) => void): Promise<Job> {
  const user = await uid();
  const paths: string[] = [];
  for (let i = 0; i < uris.length; i++) {
    const ext = (uris[i].uri.split('?')[0].split('.').pop() || 'mp4').toLowerCase().slice(0, 4);
    const path = `${user}/styles/${Crypto.randomUUID()}.${ext}`;
    await uploadFile('references', path, uris[i].uri, uris[i].mime, p => onProgress((i + p) / uris.length));
    paths.push(path);
  }
  return profileJob('brand_from_videos', { paths, name });
}

// ---- EDL versions, drafts, timeline jobs --------------------------------------------------------------------------------

export type EdlVersion = { id: string; project_id: string; version: number; label: string; author: 'ai' | 'user'; edl: Edl; created_at: string };

export async function listEdlVersions(projectId: string): Promise<EdlVersion[]> {
  const { data, error } = await supabase.from('edl_versions').select('*').eq('project_id', projectId).order('version');
  if (error) throw error;
  return (data ?? []) as EdlVersion[];
}

export async function getDraft(projectId: string): Promise<{ edl: Edl; base_version: number | null; updated_at: string } | null> {
  const { data } = await supabase.from('edl_drafts').select('*').eq('project_id', projectId).maybeSingle();
  return (data as any) ?? null;
}

/** Autosave: overwrites the single draft row (versions are never overwritten). */
export async function saveDraft(projectId: string, edl: Edl, baseVersion: number | null): Promise<void> {
  const { error } = await supabase.from('edl_drafts').upsert({ project_id: projectId, edl, base_version: baseVersion }, { onConflict: 'project_id' });
  if (error) throw error;
}

/** Append user_v<n>. Returns the new version number. */
export async function saveEdlVersion(projectId: string, edl: Edl): Promise<number> {
  const versions = await listEdlVersions(projectId);
  const version = (versions.length ? Math.max(...versions.map(v => v.version)) : 0) + 1;
  const { error } = await supabase.from('edl_versions').insert({ project_id: projectId, version, label: `user_v${version}`, author: 'user', edl });
  if (error) throw error;
  return version;
}

export async function exportEdl(projectId: string, edl: Edl): Promise<Job> {
  const version = await saveEdlVersion(projectId, edl);
  await supabase.from('projects').update({ status: 'queued' }).eq('id', projectId);
  const { data, error } = await supabase.from('jobs').insert({ project_id: projectId, kind: 'render', params: { edl_version: version } }).select().single();
  if (error) throw error;
  return data as Job;
}

async function timelineJob(projectId: string, kind: 'hook_options' | 'regen_captions', edl: Edl): Promise<Job> {
  const { data, error } = await supabase.from('jobs').insert({ project_id: projectId, kind, params: { edl, language: await getLanguage() } }).select().single();
  if (error) throw error;
  return data as Job;
}
export async function askPreview(projectId: string, edl: Edl): Promise<Job> {
  const { data, error } = await supabase.from('jobs').insert({ project_id: projectId, kind: 'regen_captions', params: { mode: 'preview', edl, language: await getLanguage() } }).select().single();
  if (error) throw error;
  return data as Job;
}
export const askHookOptions = (projectId: string, edl: Edl) => timelineJob(projectId, 'hook_options', edl);
export const askCaptions = (projectId: string, edl: Edl) => timelineJob(projectId, 'regen_captions', edl);
export type { Caption, HookOption };

export async function getTranscripts(projectId: string): Promise<Record<string, { start: number; end: number; text: string }[]>> {
  const { data } = await supabase.from('clips').select('id, transcript').eq('project_id', projectId);
  const out: Record<string, any[]> = {};
  for (const c of data ?? []) out[c.id] = (c.transcript as any[]) ?? [];
  return out;
}

// ---- consent ---------------------------------------------------------------------------------------------------------

export async function getImproveConsent(): Promise<boolean> {
  const { data } = await supabase.from('user_settings').select('improve_direk').maybeSingle();
  return !!data?.improve_direk;
}
export async function setImproveConsent(on: boolean): Promise<void> {
  const user_id = await uid();
  const { error } = await supabase.from('user_settings').upsert({ user_id, improve_direk: on }, { onConflict: 'user_id' });
  if (error) throw error;
}
export async function countTrainingPairs(): Promise<number> {
  const { count } = await supabase.from('training_pairs').select('id', { count: 'exact', head: true });
  return count ?? 0;
}
export async function deleteTrainingPairs(): Promise<void> {
  const { error } = await supabase.from('training_pairs').delete().eq('user_id', await uid());
  if (error) throw error;
}

/** Uploads a voice-over recording into the user's own folder; returns the storage path the EDL stores. */
export async function uploadVoiceover(uri: string): Promise<string> {
  const user = await uid();
  const ext = (uri.split('?')[0].split('.').pop() || 'm4a').toLowerCase().slice(0, 4);
  const path = `${user}/voiceovers/${Crypto.randomUUID()}.${ext}`;
  await uploadFile('raw-clips', path, uri, ext === 'm4a' ? 'audio/mp4' : 'audio/mpeg', () => {});
  return path;
}
