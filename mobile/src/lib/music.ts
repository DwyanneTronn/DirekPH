// Bundled royalty-free tracks the worker can mix in (files in /music, mood = first word of the file name).
export type Track = { id: string; title: string; mood: 'chill' | 'upbeat' | 'cinematic' };
export const TRACKS: Track[] = [
  { id: 'chill_lofi_demo', title: 'Chill lofi', mood: 'chill' },
];
