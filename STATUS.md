# Status: Expo Go MVP (as of 2026-12-07)

Branch `combined`. Theme is the cream Kape't Gatas kit (decided with the owner), not the dark theme in the original brief.

## Verified here

| What | How |
| --- | --- |
| Video pipeline for all 5 presets (cut pace, captions, grade, letterbox, punch-in, music) | `scripts/smoke-test.py`: 5 renders, each 1080x1920 with audio, 11-15 s each |
| "Match a reference" produces a style card, and that card renders | same script (demo AI) |
| Schema, limits, idempotent migration | `supabase/tests/run-local.sh` on a throwaway local Postgres |
| Row Level Security: user B cannot see or change user A's projects, clips, references, jobs, profile or files; users cannot fake a finished job; 6-clip, 60 s and 3-reference limits; account deletion cascades | same script (`rls_test.sql`) |
| App compiles, typechecks, bundles for iOS | `npx tsc --noEmit`, `npx expo export --platform ios` |
| No AI keys or service role key in the app | grep of `mobile/` (only the public URL and anon key are read) |
| Web demo still passes its 6 Playwright tests after the merge | `cd web && npm run e2e` |

## NOT verified: needs you (SETUP.md)

I have no Supabase project, Google OAuth client or phone in this environment, so none of this has run for real:

- Google sign-in and email magic link in Expo Go, and session persistence across restarts
- Uploading real clips from a phone to Storage (streamed with `expo-file-system`), upload progress
- Realtime director's log on a real project (a 5 s poll is the fallback if the socket drops)
- Storage policies on real Supabase (the local test used stand-ins for `auth` and `storage`; policies are the standard first-folder-is-user-id pattern)
- Everything on a physical device: layout on small Androids, haptics, Save to Camera Roll, Share
- The real Grok paths: with no `XAI_API_KEY` the worker is in demo mode (canned plan and style; the FFmpeg edit is real)
- The RLS test against your real project (step 2.5 of SETUP.md)

## Stubbed or simplified

- **Preview videos** (onboarding and the style carousel) are real renders of each preset, but on the placeholder sample footage (coloured cards), not real food or vlog footage. Replace `mobile/assets/presets/*.mp4` with renders of real footage.
- **Reorder clips** uses up/down arrows, not drag and drop.
- **Notifications**: in-app only (a banner on Home when a reel finishes while the app is open). No push notifications.
- **Clip compression**: iOS picker exports 720p H.264 to keep uploads fast; Android uploads the original file.
- **Quick zoom** transition is a punch-in on every other shot, not an animated zoom.
- **Colour grades** are simple FFmpeg `eq`/`colorbalance` looks.
- **Taglish transcription** needs a Grok STT or Groq key; without one, edits cut on visuals and captions come from the title.
- Fonts are Fraunces and Instrument Sans (the website's), not the Space Grotesk and Inter from the brief, to match the cream kit. Gradients and blur are skipped by brand rule.

## Known issues and risks

- One worker handles one job at a time. Fine for testing; add workers (each claims jobs atomically) for more users.
- The `exp://**` redirect pattern in SETUP.md is for development only and must be removed before launch.
- Supabase's built-in email sender is rate limited; add SMTP before real users.
- Re-editing a project reuses its uploaded clips and keeps older renders; "Delete" removes the project, its clips and all its renders.
- Raw clips are kept until the project or account is deleted (needed for re-edits).
- Deleting an account removes files through the Storage API first, then calls `delete_my_account()`; if the network drops in the middle, run it again.

## Run it

1. Follow **SETUP.md** (about 30 min, once).
2. `./worker/run.sh` in one terminal.
3. `cd mobile && npx expo start -c` in another; scan the QR with Expo Go.

No Supabase yet? `.venv/bin/python scripts/smoke-test.py` shows the editing pipeline, and the web demo (`./scripts/run.sh`) is unchanged.
