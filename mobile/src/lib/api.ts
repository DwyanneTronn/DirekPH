// Talks to the Direk server (the FastAPI app in the repo root).
// Keys for Grok live on the server only; the phone never sees them.
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

export type Settings = { server: string; invite: string; userId: string };

const KEY = 'direk.settings.v1';

/** In Expo Go on the same Wi-Fi, guess the laptop running `expo start` and use port 8000. */
function guessServer(): string {
  const fromEnv = process.env.EXPO_PUBLIC_DIREK_SERVER;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.protocol}//${window.location.hostname}:8000`;
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:8000` : 'http://localhost:8000';
}

function newId() {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = 'p-';
  for (let i = 0; i < 20; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}

let cache: Settings | null = null;

export async function getSettings(): Promise<Settings> {
  if (cache) return cache;
  let saved: Partial<Settings> = {};
  try {
    saved = JSON.parse((await AsyncStorage.getItem(KEY)) || '{}');
  } catch {}
  cache = { server: saved.server || guessServer(), invite: saved.invite || '', userId: saved.userId || newId() };
  await AsyncStorage.setItem(KEY, JSON.stringify(cache)).catch(() => {});
  return cache;
}

export async function saveSettings(s: Partial<Settings>): Promise<Settings> {
  const cur = await getSettings();
  cache = { ...cur, ...s, server: (s.server ?? cur.server).trim().replace(/\/$/, '') };
  await AsyncStorage.setItem(KEY, JSON.stringify(cache));
  return cache;
}

export class ApiError extends Error {
  status: number;
  constructor(msg: string, status: number) {
    super(msg);
    this.status = status;
  }
}

async function headers(): Promise<Record<string, string>> {
  const s = await getSettings();
  return { 'X-Direk-User': s.userId, 'X-Direk-Invite': s.invite };
}

function messageOf(body: any, status: number) {
  return body?.error || (typeof body?.detail === 'string' ? body.detail : null) || `Server error ${status}`;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: any } = {}): Promise<T> {
  const s = await getSettings();
  let res: Response;
  try {
    res = await fetch(s.server + path, {
      method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: { ...(await headers()), ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(`Can't reach the Direk server at ${s.server}. Check Settings and your Wi-Fi.`, 0);
  }
  let body: any = null;
  try {
    body = await res.json();
  } catch {}
  if (!res.ok) throw new ApiError(messageOf(body, res.status), res.status);
  return body as T;
}

export type PickedVideo = { uri: string; name: string; type: string };

/** Multipart upload with progress (fetch has no upload progress, XHR does). */
export async function upload<T = any>(path: string, videos: PickedVideo[], fields: Record<string, string> = {},
  onProgress?: (fraction: number) => void): Promise<T> {
  const s = await getSettings();
  const form = new FormData();
  for (const v of videos) {
    if (Platform.OS === 'web') {
      const blob = await (await fetch(v.uri)).blob();
      form.append('files', blob, v.name);
    } else {
      form.append('files', { uri: v.uri, name: v.name, type: v.type } as any);
    }
  }
  for (const [k, val] of Object.entries(fields)) form.append(k, val);
  const h = await headers();
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', s.server + path);
    for (const [k, v] of Object.entries(h)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    xhr.onerror = () => reject(new ApiError(`Upload failed. Can't reach ${s.server}.`, 0));
    xhr.ontimeout = () => reject(new ApiError('Upload timed out. Try fewer or shorter clips.', 0));
    xhr.onload = () => {
      let body: any = null;
      try { body = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as T);
      else reject(new ApiError(messageOf(body, xhr.status), xhr.status));
    };
    xhr.send(form);
  });
}

export async function fileUrl(path: string) {
  return (await getSettings()).server + path;
}

// ---------------------------------------------------------------- types from the server

export type CaptionStyle = { font_feel?: string; size?: string; position?: string; casing?: string; color?: string; highlight_color?: string; emoji_use?: string };
export type Profile = {
  summary?: string; caption_style?: CaptionStyle; avg_shot_seconds?: number; hook_pattern?: string; music_mood?: string;
  tone_of_voice?: string; language_mix?: { english?: number; tagalog?: number }; signature_moves?: string[]; never_do?: string[];
};
export type Trend = { name: string; why_its_working: string; lifespan: string; remix_title: string; remix_hook: string;
  how_to_make_it_yours: string; difference_score: number; relevance_score: number };
export type Shot = { shot: string; seconds: number; tip: string };
export type Plan = { title: string; length_seconds: number; hook: string; shot_list: Shot[]; script: string; sponsor_moment?: string | null };
export type Sponsor = { brand: string; deliverables: string[]; must_say: string[]; red_flags: string[]; fit_score: number; fit_reason: string;
  integration_ideas: { idea: string; where_in_video: string; feels_like_ad: number }[]; questions_to_ask_brand: string[];
  reply_to_brand: string; disclosure_line: string };
export type Reel = { job: string; video: string; duration: number; music?: string | null; seconds_taken: number; cost_pesos?: number;
  edl: { clip: string; start: number; end: number; purpose: string; caption?: string }[] };
export type Status = { mock: boolean; model: string; profile: Profile | null; context: any; plan: Plan | null; reels_used: number; reels_limit: number };
