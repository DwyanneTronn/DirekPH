# Direk v2 plan: brand profiles + simple timeline

Source: `../DirekIt_prompt.md`. Works on branch `combined`. Each step ends with a test and a commit.

## What exists (reused, not rewritten)
- `direk/media.py` FFmpeg render (cut, grade, captions as PNG overlays, music), `direk/studio.py` clip analysis, `direk/brain.py` LLM calls, `direk/ai.py` client (Gemini via OpenAI-compatible API, retry + fallback).
- `worker/` polls Supabase `jobs`, renders, uploads. `supabase/migrations/0001_init.sql` (profiles, styles, projects, clips, reference_videos, jobs, RLS, storage).
- `mobile/` Expo app: onboarding, sign-in, home, new edit (4 steps), processing, result, profile.

## Deliberate deviations from the prompt (flag, decided by owner earlier)
1. **Theme stays cream "Kape't Gatas"**, not dark. The owner chose it in this project; the prompt's dark tokens are not used.
2. **OCR**: tesseract is not installed on this Mac. On-screen caption text/position is read by the vision LLM from keyframes; pytesseract is used when present. Measured numbers (shot length via PySceneDetect, audio energy) override LLM guesses as specified.
3. **Social connect** is UI + flag + `SOCIAL_CONNECT.md` only (needs TikTok/Instagram app review that cannot be done here).
4. **Timeline gestures** are written for Expo Go (gesture-handler + Reanimated) and verified by typecheck + bundle export + unit tests of the pure EDL logic. They cannot be run on a physical phone from here: that is the owner's test.

## Steps (in order)
1. EDL schema v1 + `direk/edl.py` (validate, legacy converter, versioning rules) + **`render_edl`** (speed, crop, transitions, captions with emphasis, music volume/ducking, overlays, grade). Worker renders EDLs.
2. Brand profile schema + 5 presets + validation + conversion to render settings. Migration `0002` (brand_profiles, edl_versions, user_settings, job metrics).
3. Profile from uploaded videos (keyframes, PySceneDetect, audio energy, transcript, vision LLM, measured numbers win).
4. Profile from words (LLM fills schema, low confidence for unknowns).
5. AI first cut produces an EDL using the profile; schema validation, one LLM repair, rule-based fallback.
6. "Your style" screen (live caption sample, editable fields, check-this tags, multiple profiles, default, Export style as SKILL.md + theme.json).
7. Timeline: view + playback, trim/reorder/split/delete/duplicate/speed, captions editing, hook alternatives, music, undo/redo (30) + autosave, export to worker.
8. Social-connect UI behind `SOCIAL_CONNECT_ENABLED`, `SOCIAL_CONNECT.md`.
9. Data consent toggle + per-job metrics (model, tokens, cost, render time).
10. `samples/style/`, `samples/clips/` (5 raw), `scripts/smoke-test-v2`, RLS tests extended, `STATUS_V2.md`.

## Migration plan
`0002_v2.sql` is additive and idempotent. Old projects keep working: a converter turns the old `(style, options)` into an EDL on first open. Old renders are untouched.
