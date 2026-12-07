# Direk: your AI content team

Direk is an AI content team for Filipino creators. The **Director** learns your style and plans the shoot with you (by voice, in Taglish). The **Producer** checks your phone clips. The **Editor** cuts them into a captioned vertical reel in your look. Three more team members are in **Preview**: Social Manager (posting calendar), Analyst ("what's working") and Account Manager (brand deals).

**Phone app (React Native / Expo):** see [MOBILE.md](MOBILE.md) to run it on your iPhone or send it to friends.

It runs on **Grok** (xAI API) and **FFmpeg**. With no API key it runs in **demo mode**: canned answers, real video editing, no API spend.

## Setup (about 5 minutes)

```bash
# 1. Tools: FFmpeg, Python 3.10+, Node 20+
brew install ffmpeg node

# 2. Python 3.10+
git clone https://github.com/DwyanneTronn/DirekPH.git
cd DirekPH
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# 3. Keys (optional; leave XAI_API_KEY empty for demo mode)
cp .env.example .env

# 4. Run: builds the web app the first time, serves on your Wi-Fi at :8000
./scripts/run.sh             # add --rebuild after changing anything in web/
```

The terminal prints the laptop URL, the phone URL and a QR code. Phone and laptop must be on the same Wi-Fi.

Captions: Homebrew's default `ffmpeg` has no libass, so Direk draws captions as images (Pillow) and overlays them. It works with the plain `ffmpeg`, and `ffmpeg-full` is not needed. On a Mac, proxies are made with the VideoToolbox hardware encoder, so 4K/120fps phone clips are fine.

## Demo mode

Open **`/studio?demo=1`**. Demo mode:

- loads a saved brand profile (`demo_profile.json`), so you can skip uploading past videos
- caps each clip at 10 s and uses the fastest encoder settings, so a reel renders in well under a minute
- uses canned Director/Producer answers when there is no `XAI_API_KEY`. The video is still really cut, captioned and rendered by FFmpeg.

Measured on an M-series MacBook with real 4K phone clips: first run 47 s end to end, warm runs 35–41 s (proxies are cached in `data/demo/proxy_cache`).

Put your own footage in `samples/clips/` (raw clips) and `samples/past/` (past videos for the style step). The landing page's before/after uses `web/public/demo/`.

## Pages

| URL | What |
| --- | --- |
| `/` | Landing: "Your AI content team", before/after reel, waitlist (`data/direk.db`) |
| `/studio` | Style → Plan → Shoot → Edit, with the team room showing Director → Producer → Editor handoffs live |
| `/upload/<session>` | Phone upload page (scan the QR in the Shoot step) |
| `/team` | Preview team members: Social Manager, Analyst (sample data), Account Manager |
| `/pitch` | Six-slide pitch deck. Arrow keys or space to move |
| `/waitlist/qr` | Big QR to the landing page, for the demo table |
| `/classic/` | The original 5-tab UI (trends, sponsor, interview, edit) |

## Grok features

- **Voice planning** (Plan): Grok Voice realtime (`grok-voice-latest`). The server mints a short-lived client secret, so the API key never reaches the browser. Falls back to text chat.
- **Vision + reasoning**: style profile from keyframes and transcripts, shot list, edit decisions, team-member drafts.
- **Cover** (Edit): Grok Imagine (`grok-imagine-image-2.0`, 9:16). Without a key, a styled frame from the hook.
- **Speech-to-text**: Grok's `/v1/stt` returns word timings, not segments. Set `XAI_STT_URL=https://api.x.ai/v1/stt` and Direk groups the words into caption lines.

Only keyframes and transcripts go to Grok, never full videos. Raw uploads are deleted after export unless `DIREK_KEEP_RAW=1`.

## 3-minute demo script

Before going on: run `./scripts/run.sh`, open `/pitch` on the projector and `/studio?demo=1` in a second tab. Have 3–5 clips on your phone, and check that the phone is on the same Wi-Fi.

| Time | Say | Do |
| --- | --- | --- |
| 0:00 | "Filipino creators are a one-person studio. They shoot in minutes, then lose the night editing, chasing trends and answering brand DMs alone." | `/pitch` slide 1 |
| 0:20 | "Direk is an AI content team. Director, Producer and Editor are live today; the other three are previews." | Slide 2 |
| 0:35 | "Let me show you." | Slide 3 → **Start the live demo** |
| 0:40 | "Step one, Direk already knows my style: captions, pacing, how I open, how much Taglish." | Style step: point at the brand profile → Next |
| 1:00 | "Step two, I plan by talking to the Director." | Plan: say one line (or type), then show the checkable shot list |
| 1:25 | "Step three, I shoot on my phone and scan this." | Shoot: scan the QR, upload 3 clips; they appear on the laptop |
| 1:50 | "Now watch the team work." | Edit: the team room shows Director → Producer → Editor handoffs live |
| 2:20 | "Done, in my style, with why each cut was made. Want another opening? One tap." | Play the reel, open "Why this edit", tap **New hook** |
| 2:40 | "After the reel, the team keeps going: a posting calendar, what's working, and a reply to a brand DM with a rate card." | `/team`, scroll the three previews |
| 2:55 | "Join the waitlist." | `/waitlist/qr` |

If the Wi-Fi fails: in the Shoot step, click **Add from this laptop** and pick the clips there.

## Tests and checks

```bash
cd web
npm run e2e        # Playwright: demo flow under 90 s, team pages, pitch deck
npm run lint       # oxlint
npm run shots -- <name> / /team    # screenshots to ../screenshots at desktop + mobile
cd .. && .venv/bin/ruff check app.py direk
```

## If something breaks at the event

- **"Grok returned 404 / model not found"**: set `XAI_MODEL` in `.env` to a model your credits cover, then restart.
- **Phone can't open the upload page**: phone and laptop must be on the same Wi-Fi, and venue Wi-Fi sometimes blocks device-to-device traffic. Use a phone hotspot for both, or upload from the laptop.
- **Trends say "live search unavailable"**: the `x_search` call failed, so it fell back to plain Grok (`direk/ai.py: search_x`).
- **Music**: put royalty-free mp3s in `./music`, with a mood in the filename (e.g. `upbeat_pop.mp3`).

## Files

```
app.py              FastAPI routes, sessions, SSE job events, waitlist, SPA routing
direk/ai.py         Grok client (chat, vision, voice tokens, images, STT), demo-mode switch
direk/brain.py      Prompts and demo answers: style, plan, edit list, team members
direk/studio.py     Sessions, proxies (VideoToolbox), render jobs, team-room events, covers
direk/media.py      FFmpeg: keyframes, cuts, caption overlays, render
web/                Vite + React + Tailwind front end (pages/, components/, e2e/)
static/index.html   The original 5-tab UI (/classic/)
```

Design notes and brand kit options: see `BRANDING.md`, or `/brand` in the app.

Testing: see [TESTING.md](TESTING.md) (demo mode, fake Grok, real Grok).

Privacy: raw uploads are deleted after analysis/export unless `DIREK_KEEP_RAW=1`. Only keyframes and transcripts are sent to Grok, never full videos.
