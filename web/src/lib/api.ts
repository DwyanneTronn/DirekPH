export class ApiError extends Error {}

export async function api<T = any>(path: string, opts: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = opts
  const init: RequestInit = { ...rest }
  if (json !== undefined) {
    init.method = init.method || 'POST'
    init.headers = { 'Content-Type': 'application/json', ...(init.headers || {}) }
    init.body = JSON.stringify(json)
  }
  const r = await fetch(path, init)
  const text = await r.text()
  let data: any = null
  try { data = text ? JSON.parse(text) : null } catch { data = { error: text } }
  if (!r.ok) throw new ApiError(data?.detail || data?.error || `Request failed (${r.status})`)
  return data as T
}

/** Upload files with progress (fetch has no upload progress). */
export function uploadFiles(url: string, files: File[], onProgress?: (pct: number) => void): Promise<any> {
  return new Promise((resolve, reject) => {
    const fd = new FormData()
    files.forEach((f) => fd.append('files', f))
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100))
    xhr.onload = () => {
      let data: any = {}
      try { data = JSON.parse(xhr.responseText) } catch { /* not json */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data)
      else reject(new ApiError(data?.detail || data?.error || `Upload failed (${xhr.status})`))
    }
    xhr.onerror = () => reject(new ApiError('Upload failed. Are you on the same Wi-Fi as the laptop?'))
    xhr.send(fd)
  })
}

export type Status = {
  mock: boolean; model: string; ffmpeg: boolean; lan_url: string
  profile: Profile | null; plan: Plan | null; context: Record<string, any>
}

export type Profile = {
  summary?: string
  caption_style?: { font_feel?: string; size?: string; position?: string; casing?: string; color?: string; highlight_color?: string; emoji_use?: string }
  avg_shot_seconds?: number; hook_pattern?: string; music_mood?: string; tone_of_voice?: string
  language_mix?: Record<string, number>; signature_moves?: string[]; never_do?: string[]
}

export type Shot = { shot: string; seconds?: number; tip?: string }
export type Plan = {
  title?: string; length_seconds?: number; hook?: string; shot_list?: Shot[]; script?: string
  sponsor_moment?: string | null; caption_lines?: string[]
}

export type Clip = { name: string; duration: number; thumb: string; url: string }

export type RenderResult = {
  job: string; video: string; srt: string; edl_url: string; duration: number; music: string | null
  seconds_taken: number; tokens: { calls: number }
  edl: { clip: string; start: number; end: number; purpose?: string; caption?: string }[]
  why: {
    hook: { clip: string; at: string; caption: string }
    raw_seconds: number; kept_seconds: number; seconds_cut: number; shots: number
    clips_used: string[]; clips_total: number
  }
}

export const isDemo = () => {
  const q = new URLSearchParams(location.search).get('demo')
  if (q !== null) sessionStorage.setItem('direk-demo', q === '1' ? '1' : '0')
  return sessionStorage.getItem('direk-demo') === '1'
}
