// Bundled royalty-free tracks the worker can mix in (files in /music; made by scripts/make_music.py).
export type Track = { id: string; title: string; mood: 'chill' | 'upbeat' | 'cinematic' };
export const TRACKS: Track[] = [
  { id: 'chill_lofi_warm', title: 'Warm lofi', mood: 'chill' },
  { id: 'chill_morning', title: 'Slow morning', mood: 'chill' },
  { id: 'chill_lofi_demo', title: 'Chill lofi', mood: 'chill' },
  { id: 'upbeat_pop_day', title: 'Pop day', mood: 'upbeat' },
  { id: 'upbeat_energy', title: 'Energy', mood: 'upbeat' },
  { id: 'cinematic_rise', title: 'Rising', mood: 'cinematic' },
  { id: 'cinematic_calm', title: 'Calm', mood: 'cinematic' },
];
