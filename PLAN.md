# Direk MVP build plan (Expo Go + Supabase + worker)

Decisions made with the owner on 2026-12-07:
- **Theme:** cream "Kape't Gatas" (not the dark film-studio look in the original brief). Film-strip progress bar, blinking REC dot and 9:16 rounded video frames are kept.
- **Backend:** Supabase (auth, Postgres, storage, realtime) + a Python polling worker, as specified.

## What exists today (read from the repo)

| Part | State | Reuse? |
| --- | --- | --- |
| `direk/media.py` | FFmpeg: probe, keyframes, audio extract, ASS/Pillow captions, `render(edl, clips, style, ...)` to 1080x1920 with music bed, `pick_music` | **Yes, unchanged.** This is the worker's render step |
| `direk/ai.py` | Grok client, `transcribe` (Grok STT / Groq Whisper), `chat_json`, mock mode, token and peso tracking | **Yes** |
| `direk/brain.py` | `style_profile` (keyframes -> style), `edit_list` (EDL from plan + style + clips), demo answers | **Yes**: `style_profile` powers "match a reference"; `edit_list` powers the cut |
| `direk/studio.py` | Local sessions, proxies, in-process render jobs, team room | Partly: `make_proxy` idea only. The queue moves to Supabase |
| `app.py` (FastAPI) + `web/` (React) | The web demo and pitch | **Untouched.** Keeps working at :8000 |
| `mobile/` (Expo SDK 58) | Old app that talks to FastAPI directly | **Replaced** by the new flow. Old screens remain in git history on `mobile-mvp` |
| `music/` | one demo lofi track | Reused; more tracks per mood needed |
| `samples/` | clips and past videos | Reused for the smoke test |

## What gets added

```
supabase/
  migrations/0001_init.sql   tables, RLS, storage buckets, realtime, seed presets
worker/
  worker.py                  poll jobs -> download -> analyse -> EDL -> render -> upload
  styles.py                  preset config -> render style dict + EDL guidance
  store.py                   Supabase REST/storage client (service role, httpx only)
  README.md                  one-command run
scripts/smoke-test.py        runs the pipeline on samples/ without the app or Supabase
mobile/                      Expo app (rebuilt)
  src/app/(auth)/...         onboarding, sign-in
  src/app/(app)/...          home, new edit (4 steps), processing, result, profile
  src/lib/supabase.ts        client + auth session (AsyncStorage)
SETUP.md                     manual steps: Google OAuth, Supabase provider, redirect URLs
STATUS.md                    what works / stubbed / known bugs / run steps
```

The worker imports `direk.media`, `direk.ai`, `direk.brain` directly (same repo, same venv). Its `requirements.txt` adds nothing heavy: Supabase is called over `httpx`, which is already a dependency, so there is no extra SDK to break.

## Build order (commit after each)

1. Supabase schema + RLS + seed presets (`supabase/migrations/0001_init.sql`)
2. Worker with one preset, plus `scripts/smoke-test.py` on `samples/` (mock mode, no keys)
3. Mobile: Supabase client + auth (Google via `expo-auth-session`, magic link fallback), protected routes, onboarding
4. Mobile: new-edit flow (clips upload -> style -> options -> submit)
5. Mobile: processing screen (Realtime job log) + result screen (play, save, share)
6. All five presets, then reference-style matching
7. Profile/settings, delete account, polish, SETUP.md, STATUS.md

## Limits and risks

- **I cannot create your Supabase project or Google OAuth client.** Everything that needs them is written and typechecked, but only the render pipeline can be run end to end here (smoke test). Sign-in, RLS and Realtime are untested until you follow SETUP.md.
- **Expo Go + Google OAuth** works through the browser flow (`expo-auth-session`), with the `exp://` redirect URL added to Supabase's allowed list.
- **Deleting an account:** the app removes the user's files via the Storage API, then calls the `delete_my_account()` database function (security definer). No admin key and no server endpoint needed.
- **Fonts:** Space Grotesk and Inter from the brief are dark-theme choices; with the cream kit I'll use Fraunces + Instrument Sans (the web's fonts) via `@expo-google-fonts`.
- **Gradients and blur** from the brief's library list are skipped: the cream kit is flat colour only.
- Raw clips are kept after a render so "Re-edit with another style" works. They are deleted when the user deletes the project or their account.
