# Direk on your phone (React Native / Expo)

The phone app lives in `mobile/`. It talks to the Direk server (the Python app in the repo root), which does the Grok calls and the FFmpeg editing. **Your Grok key stays on the server; it is never in the app.**

```
iPhone app (mobile/)  ──HTTP──▶  Direk server (app.py)  ──▶  Grok API
                                       └── FFmpeg renders the reel
```

There are three ways to run it, from easiest to App Store.

---

## 1. Test on your own phone (same Wi-Fi as your laptop)

**One-time setup**
- On your iPhone, install **Expo Go** from the App Store.
- On your laptop: Node 20+ and the server setup from README.md (Python, FFmpeg).

**Every time**

Terminal 1, the server (note `--host 0.0.0.0` so your phone can reach it):
```bash
source .venv/bin/activate
uvicorn app:app --host 0.0.0.0 --port 8000
```

Terminal 2, the app:
```bash
cd mobile
npm install          # first time only
npx expo start
```

Scan the QR code with your iPhone camera; it opens in Expo Go. The app automatically points at your laptop on port 8000. If the strip at the top is red, tap **Settings** and enter `http://YOUR-LAPTOP-IP:8000` (on a Mac: `ipconfig getifaddr en0`).

If Expo Go says the project needs a newer or older SDK, update Expo Go from the App Store. This project uses **Expo SDK 58**.

## 2. Send it to friends

Friends aren't on your Wi-Fi, so they need two things: a **server they can reach** and **the app**.

### a) A server friends can reach

| Option | Cost | Good for |
| --- | --- | --- |
| **Cloudflare quick tunnel** from your laptop: `cloudflared tunnel --url http://localhost:8000` | Free | A weekend test. Only works while your laptop is on. Gives you an `https://….trycloudflare.com` address. |
| **Host the server** with the included `Dockerfile` on Render, Railway or Fly.io | ~₱300–1,500/month | The 2-week test. Always on. Add a persistent disk mounted at `/data`. |

On the server, set these (in `.env` or the host's environment settings):
```
XAI_API_KEY=...                 # your Grok key
DIREK_INVITE_CODES=tara,kaibigan # only people with a code can use it
DIREK_REELS_PER_MONTH=20        # keeps your Grok bill small
```

### b) The app

**Quickest (Expo Go, your laptop must be running):**
```bash
cd mobile
npx expo start --tunnel
```
Send friends the QR or link. They install Expo Go, open the link, then enter your server address and invite code in **Settings**.

**Proper test builds (no laptop needed; this is also the path to the App Store):**
```bash
npm install -g eas-cli
cd mobile
eas login                      # free Expo account
# put your hosted server address in eas.json (EXPO_PUBLIC_DIREK_SERVER)
eas build -p android --profile preview   # Android: gives a link to an installable APK, free
eas build -p ios --profile preview       # iPhone: needs an Apple Developer account (USD 99/year)
```
For iPhone friends, the usual route is **TestFlight**: `eas build -p ios --profile production`, then `eas submit -p ios`, then add their emails as testers in App Store Connect. They install TestFlight and get your app.

## 3. Launching on the App Store later

What's already set up:
- Bundle id `ph.direk.app` (change it in `mobile/app.json` before your first build if you want another)
- Photo-library permission messages (reading videos, saving reels)
- Dark interface, portrait only, iPhone only
- Production build profile in `mobile/eas.json`

What you'll still need:
- [ ] **Apple Developer Program** membership (USD 99/year) in your name or your company's (the Singapore entity?)
- [ ] **Your own app icon and splash screen** (replace the files in `mobile/assets/`)
- [ ] **HTTPS server** with a real domain (Apple blocks plain http outside local testing)
- [ ] **Privacy policy page**: you upload personal videos; say they're deleted after editing (already the default)
- [ ] **App Privacy answers** in App Store Connect: videos and user content collected, not used for tracking
- [x] **A way to delete your data** in the app (Apple requires it if people have accounts): Settings → "Delete everything, reels too".
- [ ] **Payments**: Apple requires in-app purchase for digital subscriptions sold inside an iOS app (Apple takes 15–30%). Plan your ₱ prices with that in mind, or sell plans on the web (GCash via PayMongo) and keep the app free to download. Check Apple's current rules for your case.
- [ ] Screenshots, description, age rating, review notes (include a demo invite code for Apple's reviewer)

## What's in the app

| Tab | What it does |
| --- | --- |
| Style | Pick 3–5 past videos from your camera roll → your style profile. Tweak caption position, casing, size, highlight colour. |
| Uso | What's trending for your niche, and how to do it your way. "Plan a video with this" pins it to the interview. |
| Sponsor | Paste a brand DM → what they want, red flags, ways to feature them, a reply to send. |
| Plan | Taglish interview → shot list you can tick off on set, hook and script. |
| Edit | Pick clips → upload with progress → Direk edits in the background → watch, **Save to Photos**, **Share**. Past reels are listed below. |
| Settings | Server address, invite code, test connection, clear your data. |

## Troubleshooting

- **Red strip "Can't reach the Direk server"**: check the server is running with `--host 0.0.0.0`, both devices are on the same Wi-Fi, and the address in Settings is right. Some school and office Wi-Fi blocks devices from talking to each other: use a phone hotspot or the Cloudflare tunnel.
- **"Invite code needed"**: enter one of the codes from `DIREK_INVITE_CODES` in Settings.
- **Upload is slow**: phone videos are big. Pick fewer or shorter clips; the server limit is `DIREK_MAX_UPLOAD_MB` (default 400).
- **"You've made N reels this month"**: raise `DIREK_REELS_PER_MONTH` on the server.

## Developing

```bash
cd mobile
npm run typecheck        # TypeScript
npx expo start --web     # quick look in a browser (camera roll = file picker)
```
Expo's own servers were blocked where this was built, so packages were installed at the versions listed in Expo SDK 58's compatibility list. On your laptop, `npx expo install --check` confirms they match.
