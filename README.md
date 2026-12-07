# Direk — your AI producer (buildathon MVP)

**Phone app (React Native / Expo):** see [MOBILE.md](MOBILE.md) to run it on your iPhone or send it to friends.

Direk learns a Filipino creator's style, shows them what's trending and how to do it their own way, helps them handle sponsors without selling out, plans the shoot in Taglish, and edits their phone clips into a vertical reel in their look.

It runs on **Grok** (xAI API) and **FFmpeg**. With no API key it runs in **demo mode** with canned Taglish answers, so the whole flow works offline.

## Setup (about 5 minutes)

```bash
# 1. FFmpeg
brew install ffmpeg            # Mac   (Windows: winget install ffmpeg)

# 2. Python 3.10+
git clone https://github.com/DwyanneTronn/DirekPH.git
cd DirekPH
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# 3. Keys (optional; empty = demo mode)
cp .env.example .env           # paste your XAI_API_KEY from the Setup Bar

# 4. Sample clips + music bed for testing
./scripts/make_samples.sh

# 5. Run
uvicorn app:app --reload --port 8000
```

Open http://localhost:8000 on your laptop. To use it on your phone, connect it to the same Wi-Fi, run with `--host 0.0.0.0`, and open `http://<laptop-ip>:8000`.

## The flow (5 tabs)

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

Testing: see [TESTING.md](TESTING.md) (demo mode, fake Grok, real Grok).

Privacy: raw uploads are deleted after analysis/export unless `DIREK_KEEP_RAW=1`. Only keyframes and transcripts are sent to Grok, never full videos.
