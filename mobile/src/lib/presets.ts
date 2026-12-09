// Real renders of each preset on placeholder footage (made by scripts/smoke-test.py), bundled as previews.
export const PRESET_PREVIEW: Record<string, number> = {
  'clean-vlog': require('../../assets/presets/clean-vlog.mp4'),
  'food-closeup': require('../../assets/presets/food-closeup.mp4'),
  'fast-cuts': require('../../assets/presets/fast-cuts.mp4'),
  cinematic: require('../../assets/presets/cinematic.mp4'),
  'taglish-talk': require('../../assets/presets/taglish-talk.mp4'),
};

export const MOODS: { id: 'chill' | 'upbeat' | 'cinematic' | 'none'; label: string }[] = [
  { id: 'chill', label: 'Chill' }, { id: 'upbeat', label: 'Upbeat' }, { id: 'cinematic', label: 'Cinematic' }, { id: 'none', label: 'None' },
];

export const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft', uploading: 'Uploading', queued: 'Queued', processing: 'Processing', done: 'Ready', failed: 'Failed',
};

/** Built-in brand profile name -> bundled preview render. */
export const PRESET_PREVIEW_BY_NAME: Record<string, number> = {
  'Clean Vlog': PRESET_PREVIEW['clean-vlog'], 'Food Close-up': PRESET_PREVIEW['food-closeup'], 'Fast Cuts': PRESET_PREVIEW['fast-cuts'],
  Cinematic: PRESET_PREVIEW.cinematic, 'Taglish Talk': PRESET_PREVIEW['taglish-talk'],
};
