# Direk — your AI producer (buildathon MVP)

Direk learns a Filipino creator's style, shows them what's trending and how to do it their own way, helps them handle sponsors without selling out, plans the shoot in Taglish, and edits their phone clips into a vertical reel in their look.

It runs on **Grok** (xAI API) and **FFmpeg**. With no API key it runs in **demo mode** with canned Taglish answers, so the whole flow works offline.

## Setup (about 5 minutes)

```bash
# 1. FFmpeg
brew install ffmpeg            # Mac   (Windows: winget install ffmpeg)

# 2. Python 3.10+
cd direk
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# 3. Keys (optional; empty = demo mode)
cp .env.example .env           # paste your XAI_API_KEY from the Setup Bar

# 4. Sample clips + music bed for testing
./scripts/make_samples.sh

# 5. Run (builds the web app the first time, serves on your Wi-Fi)
./scripts/run.sh
```

Captions are burned in with libass. Homebrew's default `ffmpeg` no longer includes it, so install `brew install ffmpeg-full` (Direk uses it automatically). The server warns at startup if captions can't render.

At startup the terminal prints the laptop URL, the phone URL and a QR code. Pages:

| URL | What |
| --- | --- |
| `/` | Landing page with before/after reel and waitlist (saved to `data/direk.db`) |
| `/studio` | The guided Style → Plan → Shoot → Edit studio. Add `?demo=1` for demo mode: saved brand profile (`demo_profile.json`) and clips capped at 10s |
| `/upload/<session>` | Phone page, opened by scanning the QR in the Shoot step |
| `/waitlist/qr` | Big QR to the landing page for the demo table |
| `/classic/` | The original 5-tab UI (trends, sponsor, interview, edit) |

Frontend dev with hot reload: run the server, then `cd web && npm run dev` (proxies `/api` to :8000). The landing page's before/after uses `web/public/demo/` (`raw1-4.mp4`, `reel.mp4`, `reel.jpg`): replace them with your real footage and run `./scripts/run.sh --rebuild`.

## Grok features in the studio

- **Voice interview** (Plan): Grok Voice realtime speech-to-speech (`grok-voice-latest`). The server mints a short-lived client secret, so the key never reaches the browser. Falls back to text chat if voice is unavailable.
- **Cover** (Edit): Grok Imagine (`grok-imagine-image-2.0`, 9:16), prompted from the brand profile. Without a key it makes a styled frame from the hook.
- **Speech-to-text**: Grok's `/v1/stt` is not a drop-in for the OpenAI-style transcription endpoint (it returns word timings, not segments), so the existing transcriber stays. To use Grok anyway, set `XAI_STT_URL=https://api.x.ai/v1/stt`: Direk groups its word timings into caption segments.

## The original flow (5 tabs, now at /classic/)

| Tab | What it does | Grok feature |
| --- | --- | --- |
| 1 · Style mo | Upload 3–5 past videos → brand profile (captions, pacing, hook, tone, Taglish mix, signature moves, "never do") | Vision on keyframes + transcripts |
| 2 · Uso ngayon | What's trending on X now, remixed for *this* creator, with a "relevance" and an "uniquely you" score | Live X + web search (`x_search` tool) |
| 3 · Sponsor | Paste a brand brief → deliverables, must-say items, red flags, questions to ask, integrations that don't feel like ads, a reply draft | Reasoning |
| 4 · Plan the shoot | Taglish interview (max 5 questions) → shot list, hook, script; uses the pinned trend/sponsor | Chat |
| 5 · Edit | Upload raw clips → Grok picks moments → FFmpeg cuts, crops to 1080×1920, adds styled captions, music and loudness normalisation → mp4 + .srt + edit list for CapCut | Vision + FFmpeg |

## If something breaks at the event

- **"Grok returned 404 / model not found"**: change `XAI_MODEL` in `.env` to a model your credits cover (ask at the Setup Bar) and restart.
- **Trends say "live search unavailable"**: the `/v1/responses` + `x_search` call failed, so it fell back to plain Grok. Check the request shape against docs.x.ai → Tools → X Search (`direk/ai.py: search_x`).
- **No captions from speech**: transcription is optional. Add `GROQ_API_KEY`, or set `XAI_STT_URL` to Grok's speech-to-text endpoint. Without either, captions come from the plan's script.
- **Captions look wrong**: edit the profile JSON on tab 1 (font_feel, size, position, casing, colours).
- **Music**: put royalty-free mp3s in `./music`, ideally with a mood in the filename (e.g. `upbeat_pop.mp3`). Direk picks one that matches the creator's mood.

## Files

```
app.py              FastAPI routes + local storage (data/demo/)
direk/ai.py         Grok client, live search, transcription, demo-mode switch
direk/brain.py      Prompts: style, trends, interview, sponsor, edit list (+ demo answers)
direk/media.py      FFmpeg: keyframes, audio, ASS captions, render
static/index.html   The whole mobile-first UI
scripts/make_samples.sh  Placeholder clips + generated music bed
```

Privacy: raw uploads are deleted after analysis/export unless `DIREK_KEEP_RAW=1`. Only keyframes and transcripts are sent to Grok, never full videos.
