// Pure brand-profile logic (no React, no network). Mirrors schemas/brand_profile.schema.json and direk/brand.py.

export const FONT_FAMILIES = ['Inter', 'Poppins', 'Montserrat', 'Bebas Neue', 'Anton', 'Oswald', 'Playfair Display', 'Lora', 'Caveat', 'Pacifico', 'Space Grotesk', 'DM Sans',
  'Bangers', 'Permanent Marker', 'Righteous', 'Archivo Black', 'Lobster', 'Dancing Script', 'Press Start 2P', 'Roboto Slab', 'Rubik', 'Fredoka', 'Satisfy', 'Baloo 2'] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];

export type BrandCfg = {
  captions: {
    font_family: FontFamily; size: number; weight: number; casing: 'normal' | 'lowercase' | 'UPPERCASE';
    position: 'top' | 'middle' | 'lower-third'; box: boolean; outline: boolean; shadow: boolean; color: string; highlight_color: string;
    animation: 'none' | 'pop' | 'word-by-word' | 'typewriter'; max_words_per_line: number; keep_taglish_spelling: boolean; emoji_use: 'none' | 'some' | 'lots';
  };
  pacing: { avg_shot_sec: number; hook_sec: number; cut_on_beat: boolean; remove_pauses_over_sec: number };
  hook: { pattern: 'question' | 'bold claim' | 'result first' | 'text-on-screen'; examples: string[] };
  music: { mood: 'chill' | 'upbeat' | 'cinematic' | 'none'; energy: number; volume_db: number };
  color: { grade: string; saturation: number; contrast: number };
  voice: { tone_words: string[]; banned_words: string[] };
  brand: { primary_color: string; secondary_color: string; logo_path: string | null; end_card_text: string };
  confidence: Record<string, number>;
  evidence: Record<string, string>;
};

export const DEFAULT_CFG: BrandCfg = {
  captions: { font_family: 'Inter', size: 80, weight: 800, casing: 'normal', position: 'middle', box: false, outline: true, shadow: true,
    color: '#FFFFFF', highlight_color: '#FFD23F', animation: 'pop', max_words_per_line: 4, keep_taglish_spelling: true, emoji_use: 'some' },
  pacing: { avg_shot_sec: 2, hook_sec: 2, cut_on_beat: false, remove_pauses_over_sec: 0.7 },
  hook: { pattern: 'result first', examples: [] },
  music: { mood: 'chill', energy: 3, volume_db: -18 },
  color: { grade: 'none', saturation: 0, contrast: 0 },
  voice: { tone_words: [], banned_words: [] },
  brand: { primary_color: '#B04C2F', secondary_color: '#E3B04B', logo_path: null, end_card_text: '' },
  confidence: {}, evidence: {},
};

export const CHOICES = {
  casing: ['normal', 'lowercase', 'UPPERCASE'], position: ['top', 'middle', 'lower-third'],
  animation: ['none', 'pop', 'word-by-word', 'typewriter'], hook: ['question', 'bold claim', 'result first', 'text-on-screen'],
  mood: ['chill', 'upbeat', 'cinematic', 'none'], grade: ['none', 'warm', 'punchy', 'film'], emoji: ['none', 'some', 'lots'],
} as const;

const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Fill any gap with defaults so a half-made or older profile always renders in the editor. */
export function normaliseCfg(c: unknown): BrandCfg {
  const merge = (base: any, over: any): any => {
    const out: any = Array.isArray(base) ? [...(Array.isArray(over) ? over : base)] : { ...base };
    if (Array.isArray(base)) return out;
    for (const k of Object.keys(base)) {
      if (over && k in over && over[k] !== undefined && over[k] !== null) {
        out[k] = isObj(base[k]) ? merge(base[k], over[k]) : over[k];
      }
    }
    return out;
  };
  const cfg = merge(DEFAULT_CFG, c) as BrandCfg;
  for (const k of ['confidence', 'evidence'] as const) {            // free-form maps: keep whatever keys came in
    const given = isObj(c) ? (c as any)[k] : undefined;
    (cfg as any)[k] = isObj(given) ? { ...given } : {};
  }
  if (!FONT_FAMILIES.includes(cfg.captions.font_family)) cfg.captions.font_family = 'Inter';
  return cfg;
}

/** Set one value by dotted path, e.g. ('captions.color', '#FF0000'). Returns a new config. Editing a field makes it trusted. */
export function setField(cfg: BrandCfg, path: string, value: unknown): BrandCfg {
  const [section, key] = path.split('.');
  const next = { ...cfg, [section]: { ...(cfg as any)[section], [key]: value }, confidence: { ...cfg.confidence, [path]: 1 },
    evidence: { ...cfg.evidence, [path]: 'You set this yourself.' } };
  return next as BrandCfg;
}

export const LOW_CONFIDENCE = 0.5;
export const needsCheck = (cfg: BrandCfg, path: string): boolean => (cfg.confidence[path] ?? 1) < LOW_CONFIDENCE;
export const lowFields = (cfg: BrandCfg): string[] => Object.keys(cfg.confidence).filter(p => cfg.confidence[p] < LOW_CONFIDENCE);

export const applyCasing = (text: string, casing: BrandCfg['captions']['casing']) =>
  casing === 'UPPERCASE' ? text.toUpperCase() : casing === 'lowercase' ? text.toLowerCase() : text;

export const parseList = (s: string): string[] => s.split(/[,\n]/).map(x => x.trim()).filter(Boolean).slice(0, 30);
export const isHex = (s: string) => /^#[0-9a-fA-F]{6}$/.test(s);

// ---- export as a portable skill: SKILL.md + theme.json -------------------------------------------------------------

export function themeJson(name: string, cfg: BrandCfg): string {
  const { confidence: _c, evidence: _e, ...rest } = cfg;
  return JSON.stringify({ direk_brand_profile: 1, name, ...rest }, null, 2);
}

export function skillMd(name: string, cfg: BrandCfg): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my-style';
  const c = cfg.captions, p = cfg.pacing;
  const tone = cfg.voice.tone_words.join(', ') || 'natural';
  return `---
name: ${slug}-video-style
description: Edit short vertical videos in the "${name}" style (${tone}). Use when cutting, captioning or color-grading reels so they match this creator's look.
---

# ${name}: video style

Generated by Direk. Machine-readable values are in \`theme.json\` next to this file; use them as the source of truth.

## Captions
- Font: ${c.font_family} (weight ${c.weight}), ${c.size}px on a 1080x1920 canvas
- Case: ${c.casing}. Position: ${c.position}. Animation: ${c.animation}. Max ${c.max_words_per_line} word(s) per line
- Text colour ${c.color}, highlight colour ${c.highlight_color}
- ${c.outline ? 'Black outline' : 'No outline'}${c.shadow ? ', soft shadow' : ''}${c.box ? ', dark box behind text' : ''}
- Emoji: ${c.emoji_use}. ${c.keep_taglish_spelling ? 'Keep Taglish spelling exactly as spoken.' : 'Use standard spelling.'}

## Pacing
- Average shot ${p.avg_shot_sec}s. Hook ${p.hook_sec}s. ${p.cut_on_beat ? 'Cut on the beat.' : 'Cuts do not need to land on the beat.'}
- Remove pauses longer than ${p.remove_pauses_over_sec}s

## Hook
- Pattern: ${cfg.hook.pattern}
${cfg.hook.examples.map(e => `- Example: "${e}"`).join('\n') || '- (no examples yet)'}

## Music and colour
- Music: ${cfg.music.mood}, energy ${cfg.music.energy}/5, ${cfg.music.volume_db} dB under speech
- Grade: ${cfg.color.grade} (saturation ${cfg.color.saturation >= 0 ? '+' : ''}${cfg.color.saturation}, contrast ${cfg.color.contrast >= 0 ? '+' : ''}${cfg.color.contrast})

## Voice
- Tone: ${tone}
- Never use: ${cfg.voice.banned_words.join(', ') || '(nothing banned)'}

## Brand
- Colours ${cfg.brand.primary_color} / ${cfg.brand.secondary_color}${cfg.brand.end_card_text ? `. End card: "${cfg.brand.end_card_text}"` : ''}
`;
}
