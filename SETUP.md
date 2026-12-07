# Direk setup: Supabase, Google sign-in, worker

You do these steps once. Nothing here can be done for you: they need your Supabase and Google accounts.
Budget about 30 minutes. Do them in order.

## 1. Create the Supabase project

1. https://supabase.com → **New project**. Pick the region closest to your users (Singapore for the Philippines).
2. **Settings → API**. Copy three values. Keep them straight:

   | Value | Goes in | Safe to ship in the app? |
   | --- | --- | --- |
   | Project URL | `mobile/.env` and `worker/.env` | yes |
   | `anon` public key | `mobile/.env` | yes (Row Level Security protects data) |
   | `service_role` key | `worker/.env` **only** | **never** |

3. `cp mobile/.env.example mobile/.env` and fill in `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
4. `cp worker/.env.example worker/.env` and fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

## 2. Create the tables, storage and presets

1. Supabase → **SQL Editor → New query**.
2. Paste all of `supabase/migrations/0001_init.sql` and **Run**. It is safe to run twice.
3. Check: **Table Editor** shows `profiles, styles, projects, clips, reference_videos, jobs` and `styles` has 5 rows. **Storage** shows the private buckets `raw-clips`, `references`, `renders`.
4. **Database → Replication**: confirm `jobs` is in the `supabase_realtime` publication (the migration adds it).
5. Verify Row Level Security on your real project: paste `supabase/tests/rls_test.sql` into the SQL editor and run it. You should see `RLS OK`. (It rolls back, so it leaves nothing behind.)

## 3. Google sign-in

Direk signs in through the browser (Expo Go cannot use Google's native SDK), so Supabase does the OAuth and you only need **one Web client**.

1. https://console.cloud.google.com → create or pick a project.
2. **APIs & Services → OAuth consent screen**: User type *External*, app name *Direk*, your email as support and developer contact. Add yourself and testers under **Test users** while the app is in testing.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID** → type **Web application**.
   - **Authorized redirect URI**: `https://<your-project-ref>.supabase.co/auth/v1/callback`
     (Supabase shows the exact one under **Authentication → Providers → Google**.)
4. Copy the **Client ID** and **Client secret**.
5. Supabase → **Authentication → Providers → Google** → enable, paste both, save.

## 4. Allowed redirect URLs (this is the step that most often breaks sign-in)

Supabase only sends users back to URLs on its allow-list.
**Authentication → URL Configuration → Redirect URLs**, add:

| For | Add |
| --- | --- |
| Expo Go on your Wi-Fi (dev) | The exact address the sign-in screen prints in dev, e.g. `exp://192.168.1.20:8081/--/auth-callback`. It changes when your laptop's IP changes, so also add the pattern `exp://**` while developing |
| Tunnel mode (`expo start --tunnel`) | `exp://**` covers it |
| Production build (later) | `direk://auth-callback` (the app scheme in `mobile/app.json`) |

Remove `exp://**` before launch. It lets any Expo Go app receive your sign-in tokens.
Set **Site URL** to `direk://auth-callback`.

## 5. Email magic link (fallback)

**Authentication → Providers → Email** is on by default. Supabase's built-in email sender allows only a handful of emails per hour, which is fine for testing. Before inviting real users, add your own SMTP under **Project Settings → Authentication → SMTP**.

The email link opens in the phone's browser/mail app and returns to Expo Go through the redirect URL from step 4, so open the email **on the same phone**.

## 6. Run everything

```bash
# Terminal 1: the worker (edits videos)
./worker/run.sh

# Terminal 2: the app
cd mobile && npm install && npx expo start -c
```

Scan the QR with Expo Go (SDK 58). Sign out of any other Expo account in Expo Go first if it complains about CLI login.

## 7. Check it works

- [ ] Sign-in screen shows a `DEV:` card with the redirect URL, and you added it in step 4
- [ ] "Continue with Google" opens Google, then returns to the Home screen
- [ ] Kill and reopen Expo Go: still signed in
- [ ] New edit → pick 2–3 clips → Clean Vlog → Direk it → the director's log fills in live → the reel plays
- [ ] Sign in as a **second** Google account: it sees an empty Home (no first-user projects)
- [ ] Profile → Delete account removes everything

## AI keys (optional)

With no `XAI_API_KEY` in `worker/.env` the worker runs in **demo mode**: the cut and captions are real FFmpeg work but the plan and transcripts are canned, so every edit is a generic cut of your clips. Add `XAI_API_KEY` (and `GROQ_API_KEY` for Taglish transcription) to get real edit decisions and real "match a reference" results. Keys live only in `worker/.env`.
