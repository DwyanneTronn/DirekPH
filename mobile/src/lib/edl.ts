// Pure EDL logic for the timeline: no React, no network. Mirrors schemas/edl.schema.json and direk/edl.py.
// Every function returns a NEW edl (never mutates) so undo/redo is just keeping old values.

export type Crop = { x?: number; y?: number; scale?: number };
export type Segment = {
  id: string; clip_id: string; in_sec: number; out_sec: number; speed?: number; crop?: Crop;
  transition_in?: 'none' | 'cut' | 'zoom' | 'fade'; role?: 'hook' | 'body' | 'outro';
};
export type Caption = { id: string; start_sec: number; end_sec: number; text: string; style_ref?: string; emphasis_words?: string[] };
export type Music = { track_id: string; start_sec?: number; volume_db?: number; duck_under_speech?: boolean } | null;
export type Overlay = { type: 'text' | 'sticker'; start_sec: number; end_sec: number; content: string; position?: 'top' | 'middle' | 'lower-third' };
export type Edl = {
  edl_version: 1; canvas: { width: 1080; height: 1920; fps: 30 }; segments: Segment[]; captions: Caption[];
  music?: Music; overlays?: Overlay[]; grade: string; brand_profile_id?: string | null;
};
export type ClipDurations = Record<string, number>;

export const MIN_SEG = 0.3;
export const MIN_CAPTION = 0.2;
export const SPEEDS = [0.5, 1, 1.5, 2] as const;
export const SNAP_SECONDS = 0.15;

const r3 = (n: number) => Math.round(n * 1000) / 1000;
export const speedOf = (s: Segment) => s.speed || 1;
export const segDur = (s: Segment) => Math.max(0, (s.out_sec - s.in_sec) / speedOf(s));
export const totalDur = (e: Edl) => e.segments.reduce((a, s) => a + segDur(s), 0);

export function segStarts(e: Edl): number[] {
  let t = 0;
  return e.segments.map(s => { const at = t; t += segDur(s); return at; });
}

/** Which segment is on screen at timeline time t, and where in the source clip that is. */
export function locate(e: Edl, t: number): { index: number; sourceSec: number; segStart: number } {
  const starts = segStarts(e);
  let i = e.segments.length - 1;
  for (let k = 0; k < e.segments.length; k++) {
    if (t < starts[k] + segDur(e.segments[k]) - 1e-9) { i = k; break; }
  }
  i = Math.max(0, i);
  const s = e.segments[i];
  const local = Math.min(Math.max(0, t - starts[i]), segDur(s));
  return { index: i, sourceSec: s.in_sec + local * speedOf(s), segStart: starts[i] };
}

let counter = 0;
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

// ---- keeping captions attached to the footage they were written for ------------------------------------------------

type Span = { start: number; end: number };
function spans(e: Edl): Map<string, Span> {
  const m = new Map<string, Span>();
  const starts = segStarts(e);
  e.segments.forEach((s, i) => m.set(s.id, { start: starts[i], end: starts[i] + segDur(s) }));
  return m;
}

/**
 * After a structural edit, move captions (and overlays) with the segments they sat on. Each time point is mapped
 * linearly from its old segment to the same segment in the new edit. Points on a deleted segment drop the caption.
 */
export function remap(oldE: Edl, newE: Edl): Edl {
  const a = spans(oldE), b = spans(newE);
  const oldList = oldE.segments.map(s => ({ id: s.id, ...a.get(s.id)! }));
  const total = totalDur(newE);
  const mapPoint = (t: number, isEnd: boolean): number | null => {
    const probe = isEnd ? t - 1e-6 : t;
    const seg = oldList.find(x => probe >= x.start - 1e-9 && probe < x.end - 1e-9) ?? (t >= totalDur(oldE) - 1e-6 ? oldList[oldList.length - 1] : undefined);
    if (!seg) return null;
    const nb = b.get(seg.id);
    if (!nb) return null;
    const ratio = seg.end - seg.start > 1e-9 ? (nb.end - nb.start) / (seg.end - seg.start) : 1;
    return nb.start + (t - seg.start) * ratio;
  };
  const move = <T extends { start_sec: number; end_sec: number }>(item: T): T | null => {
    const s = mapPoint(item.start_sec, false), e = mapPoint(item.end_sec, true);
    if (s === null || e === null) return null;
    const ns = r3(Math.max(0, s)), ne = r3(Math.min(total, e));
    return ne - ns >= 0.05 ? { ...item, start_sec: ns, end_sec: ne } : null;
  };
  return {
    ...newE,
    captions: oldE.captions.map(move).filter((c): c is Caption => !!c).sort((x, y) => x.start_sec - y.start_sec),
    overlays: (oldE.overlays ?? []).map(move).filter((o): o is Overlay => !!o),
  };
}

// ---- segment edits -------------------------------------------------------------------------------------------------

const withSegments = (e: Edl, segs: Segment[]): Edl => {
  const next = { ...e, segments: segs.map((s, i) => ({ ...s, role: i === 0 ? 'hook' as const : (s.role === 'hook' ? 'body' as const : s.role) })) };
  return remap(e, next);
};

/** Cut one shot into two at timeline time t. The picture and captions stay exactly as they were. */
export function splitAt(e: Edl, t: number): Edl {
  const { index, sourceSec } = locate(e, t);
  const s = e.segments[index];
  const minSrc = MIN_SEG * speedOf(s);
  if (sourceSec - s.in_sec < minSrc || s.out_sec - sourceSec < minSrc) return e;       // too close to an edge
  const first: Segment = { ...s, out_sec: r3(sourceSec) };
  const second: Segment = { ...s, id: newId('s'), in_sec: r3(sourceSec), transition_in: 'cut', role: 'body' };
  const segs = [...e.segments.slice(0, index), first, second, ...e.segments.slice(index + 1)];
  return { ...e, segments: segs };                                                      // timeline is unchanged
}

export function deleteSegment(e: Edl, id: string): Edl {
  if (e.segments.length <= 1) return e;
  return withSegments(e, e.segments.filter(s => s.id !== id));
}

export function duplicateSegment(e: Edl, id: string): Edl {
  const i = e.segments.findIndex(s => s.id === id);
  if (i < 0) return e;
  const copy: Segment = { ...e.segments[i], id: newId('s'), role: 'body', transition_in: 'cut' };
  return withSegments(e, [...e.segments.slice(0, i + 1), copy, ...e.segments.slice(i + 1)]);
}

export function moveSegment(e: Edl, from: number, to: number): Edl {
  if (from === to || from < 0 || to < 0 || from >= e.segments.length || to >= e.segments.length) return e;
  const segs = [...e.segments];
  const [m] = segs.splice(from, 1);
  segs.splice(to, 0, m);
  return withSegments(e, segs);
}

export function setSpeed(e: Edl, id: string, speed: number): Edl {
  const sp = Math.min(2, Math.max(0.5, speed));
  const next = { ...e, segments: e.segments.map(s => (s.id === id ? { ...s, speed: sp } : s)) };
  return remap(e, next);
}

/** Drag a trim handle: set the in or out point (source seconds). Clamped to the clip and to a minimum length. */
export function trimSegment(e: Edl, id: string, side: 'in' | 'out', sourceSec: number, clipDur: ClipDurations): Edl {
  const s = e.segments.find(x => x.id === id);
  if (!s) return e;
  const max = clipDur[s.clip_id] ?? Infinity;
  const minLen = MIN_SEG * speedOf(s);
  let { in_sec: a, out_sec: b } = s;
  if (side === 'in') a = Math.min(Math.max(0, sourceSec), b - minLen);
  else b = Math.max(Math.min(max, sourceSec), a + minLen);
  const next = { ...e, segments: e.segments.map(x => (x.id === id ? { ...x, in_sec: r3(a), out_sec: r3(b) } : x)) };
  return remap(e, next);
}

export const setGrade = (e: Edl, grade: string): Edl => ({ ...e, grade });

// ---- captions ------------------------------------------------------------------------------------------------------

export const setCaptionText = (e: Edl, id: string, text: string): Edl =>
  ({ ...e, captions: e.captions.map(c => (c.id === id ? { ...c, text: text.slice(0, 200),
    emphasis_words: (c.emphasis_words ?? []).filter(w => words(text).map(x => x.toLowerCase()).includes(w.toLowerCase())) } : c)) });

/** Retime a caption. start/end in timeline seconds; clamped inside the video and at least MIN_CAPTION long. */
export function retimeCaption(e: Edl, id: string, start: number, end: number): Edl {
  const total = totalDur(e);
  return { ...e, captions: e.captions.map(c => {
    if (c.id !== id) return c;
    const s = Math.min(Math.max(0, start), total - MIN_CAPTION);
    const en = Math.min(total, Math.max(end, s + MIN_CAPTION));
    return { ...c, start_sec: r3(s), end_sec: r3(en) };
  }) };
}

export function addCaption(e: Edl, at: number, text = 'New caption'): Edl {
  const total = totalDur(e);
  const start = Math.min(Math.max(0, at), Math.max(0, total - 1));
  const cap: Caption = { id: newId('c'), start_sec: r3(start), end_sec: r3(Math.min(total, start + 1.5)), text, style_ref: 'default', emphasis_words: [] };
  return { ...e, captions: [...e.captions, cap].sort((a, b) => a.start_sec - b.start_sec) };
}

export const deleteCaption = (e: Edl, id: string): Edl => ({ ...e, captions: e.captions.filter(c => c.id !== id) });

export const words = (text: string): string[] => text.match(/[\p{L}\p{N}'’-]+/gu) ?? [];

export function toggleEmphasis(e: Edl, id: string, word: string): Edl {
  const key = word.toLowerCase();
  return { ...e, captions: e.captions.map(c => {
    if (c.id !== id) return c;
    const has = (c.emphasis_words ?? []).some(w => w.toLowerCase() === key);
    return { ...c, emphasis_words: has ? (c.emphasis_words ?? []).filter(w => w.toLowerCase() !== key) : [...(c.emphasis_words ?? []), word].slice(-12) };
  }) };
}

/** "Regenerate captions": swap in new captions (from the server) keeping timeline times valid. */
export function replaceCaptions(e: Edl, caps: Caption[]): Edl {
  const total = totalDur(e);
  const ok = caps.filter(c => c.end_sec > c.start_sec && c.start_sec < total).map(c => ({ ...c, end_sec: Math.min(total, c.end_sec) }));
  return { ...e, captions: ok };
}

// ---- hook ----------------------------------------------------------------------------------------------------------

export type HookOption = { clip_id: string; in_sec: number; out_sec: number; caption: string };

/** Swap the opening shot (and its caption) for one of the AI's alternatives. */
export function replaceHook(e: Edl, h: HookOption): Edl {
  const old = e.segments[0];
  const hook: Segment = { id: newId('s'), clip_id: h.clip_id, in_sec: r3(h.in_sec), out_sec: r3(h.out_sec), speed: 1, transition_in: 'cut', role: 'hook' };
  const next: Edl = { ...e, segments: [hook, ...e.segments.slice(1)] };
  const total = totalDur(next);
  const hookLen = segDur(hook);
  const stripped = remap(e, { ...next, segments: [{ ...hook, id: old.id }, ...e.segments.slice(1)] });   // keep the old id while mapping
  const caps = stripped.captions.filter(c => !(c.style_ref === 'hook'));
  const hookCap: Caption = { id: newId('c'), start_sec: 0, end_sec: r3(Math.min(total, Math.max(MIN_CAPTION, hookLen))), text: h.caption, style_ref: 'hook', emphasis_words: [] };
  return { ...stripped, segments: next.segments, captions: h.caption ? [hookCap, ...caps].sort((a, b) => a.start_sec - b.start_sec) : caps };
}

// ---- music ---------------------------------------------------------------------------------------------------------

export const setMusic = (e: Edl, trackId: string | null): Edl =>
  ({ ...e, music: trackId ? { start_sec: 0, volume_db: -18, duck_under_speech: true, ...(e.music ?? {}), track_id: trackId } : null });
export const setMusicVolume = (e: Edl, db: number): Edl =>
  (e.music ? { ...e, music: { ...e.music, volume_db: Math.min(6, Math.max(-40, Math.round(db))) } } : e);
export const setDuck = (e: Edl, duck: boolean): Edl => (e.music ? { ...e, music: { ...e.music, duck_under_speech: duck } } : e);

// ---- snapping to words ---------------------------------------------------------------------------------------------

export type TranscriptSeg = { start: number; end: number; text: string };

/** Word boundary times (source seconds) for a clip. Segments carry the real timing; words inside are spread evenly. */
export function wordBoundaries(segs: TranscriptSeg[]): number[] {
  const out: number[] = [];
  for (const s of segs) {
    const ws = s.text.trim().split(/\s+/).filter(Boolean);
    if (!ws.length) continue;
    const step = (s.end - s.start) / ws.length;
    for (let i = 0; i <= ws.length; i++) out.push(r3(s.start + i * step));
  }
  return out;
}

/** Snap t to the nearest boundary when within SNAP_SECONDS; reports whether it snapped (for the haptic tick). */
export function snap(t: number, boundaries: number[], within = SNAP_SECONDS): { t: number; snapped: boolean } {
  let best = t, d = within + 1e-9;
  for (const b of boundaries) {
    const dd = Math.abs(b - t);
    if (dd < d) { d = dd; best = b; }
  }
  return d <= within ? { t: best, snapped: best !== t } : { t, snapped: false };
}

// ---- undo / redo ---------------------------------------------------------------------------------------------------

export class History<T> {
  present: T;
  private limit: number;
  private past: T[] = [];
  private future: T[] = [];
  private lastKey: string | null = null;
  private lastAt = 0;
  constructor(present: T, limit = 50) { this.present = present; this.limit = limit; }

  /** Record a new state. Edits with the same `key` within 600ms (slider drags) collapse into one undo step. */
  push(next: T, key: string | null = null, now = Date.now()): T {
    const merge = key !== null && key === this.lastKey && now - this.lastAt < 600;
    if (!merge) {
      this.past.push(this.present);
      if (this.past.length > this.limit) this.past.shift();
    }
    this.present = next; this.future = []; this.lastKey = key; this.lastAt = now;
    return next;
  }
  undo(): T { const p = this.past.pop(); if (p !== undefined) { this.future.push(this.present); this.present = p; } this.lastKey = null; return this.present; }
  redo(): T { const f = this.future.pop(); if (f !== undefined) { this.past.push(this.present); this.present = f; } this.lastKey = null; return this.present; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  get depth() { return this.past.length; }
}

// ---- validation (same rules as direk/edl.py validate) --------------------------------------------------------------

export function validate(e: Edl, clipDur?: ClipDurations): string[] {
  const errs: string[] = [];
  if (e.edl_version !== 1) errs.push('edl_version must be 1');
  if (!e.segments.length) errs.push('at least one segment');
  const ids = new Set<string>();
  for (const s of e.segments) {
    if (ids.has(s.id)) errs.push(`duplicate segment id ${s.id}`);
    ids.add(s.id);
    if (s.out_sec - s.in_sec < 0.2) errs.push(`segment ${s.id} shorter than 0.2s`);
    if (clipDur && !(s.clip_id in clipDur)) errs.push(`segment ${s.id}: unknown clip`);
    if (speedOf(s) < 0.5 || speedOf(s) > 2) errs.push(`segment ${s.id}: speed out of range`);
  }
  const total = totalDur(e);
  for (const c of e.captions) {
    if (c.end_sec <= c.start_sec) errs.push(`caption ${c.id} ends before it starts`);
    if (c.start_sec > total + 0.01) errs.push(`caption ${c.id} starts after the end`);
  }
  return errs;
}
