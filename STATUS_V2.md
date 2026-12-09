# Direk v2 status

## Verified here (automated)
| Check | Result |
|---|---|
| `pytest tests` (EDL schema/repair/exactness, analysis vs known truth) | 18 pass, 3 skipped (need live key) |
| `npm test` in `mobile/` (timeline ops, undo/redo >= 30, brand logic) | 18 pass |
| `npx tsc --noEmit`, `npx expo export --platform ios` | clean, bundle builds |
| `supabase/tests/run-local.sh` (migrations run twice, RLS for every table) | OK |
| `scripts/e2e_supabase.py` (real Supabase + Gemini, throwaway user) | 36 checks pass |
| `scripts/smoke-test-v2` (3 style videos -> profile -> AI EDL -> edits by the app's own TS code -> Python validate -> render -> ffprobe) | all pass, 1080x1920, length within 0.3s |
| No AI keys in the app | grep of `mobile/` finds none; keys live only in `worker/.env` |

## What works
- EDL v1 as source of truth; append-only `ai_vN`/`user_vN`; autosave drafts; schema validation, one LLM repair, rule-based fallback.
- Brand profiles: 5 presets, from 1-5 uploaded videos (measured numbers beat LLM guesses), from words, "Your style" editor with live caption sample, "Check this" tags with evidence, default/duplicate/delete, export SKILL.md + theme.json.
- Timeline editor (`mobile/src/app/timeline/[id].tsx`): preview, tracks, scrub, pinch/zoom buttons, trim handles snapping to word boundaries, long-press reorder, split/delete/duplicate/speed, caption edit/retime/emphasis/regenerate, 3 hook alternatives, music picker/volume/ducking, undo/redo, autosave, export to the worker.
- "Help improve Direk with my edits" toggle (off by default), stored-pair count, delete button; AI-vs-final pairs saved only when on; per-job metrics.

## Stubbed / not done
- Social connect: UI and flag only, see `SOCIAL_CONNECT.md`.
- Speech transcription needs a Groq key (none set), so word-boundary snapping and transcript-based cuts only work on clips with transcripts.
- Only one bundled music track.
- Old projects made before v2 have no timeline until re-edited (the screen says so).

## NOT tested (needs your phone)
Gestures at 60fps (trim, reorder, pinch, scrub), playback smoothness switching between clips, Google sign-in, uploading real golf clips (Supabase free plan caps files at 50 MB), Save/Share, SKILL.md/theme.json sharing.

## Known risks
- Preview is an approximation: it plays the raw clips, no grade or music.
- Pinch-zoom is untested on device; the +/- buttons are the fallback.
- "Output is bad" from earlier needs specifics from you.

## Run it
`./worker/run.sh`, `cd mobile && npx expo start`, scripts above. Screenshot of a render: `screenshots/v2_render_frame.png`.
