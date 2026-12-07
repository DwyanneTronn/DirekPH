# Direk worker

Edits videos for the app. It polls Supabase for queued jobs, downloads the clips, transcribes and plans the cut,
renders with FFmpeg (1080x1920, captions, music, grade), uploads the reel and writes a live log back.

It reuses the repo's `direk/` package (`media.py` for FFmpeg, `brain.py` for the AI planning, `ai.py` for Grok).

## Run it

```bash
# one-time (from the repo root)
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
brew install ffmpeg
cp worker/.env.example worker/.env      # fill in SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY

./worker/run.sh
```

It prints `Direk worker ready` and then one line per job. Leave it running while you use the app.

## Try it without the app or Supabase

```bash
.venv/bin/python scripts/smoke-test.py            # 5 presets + reference matching on ./samples, no keys
.venv/bin/python scripts/smoke-test.py fast-cuts  # one preset
.venv/bin/python scripts/smoke-test.py --live     # use the real Grok key (a few API calls)
```

Videos land in `data/smoke/`. Each is checked with ffprobe (1080x1920, has audio, sensible length).

## Does it need to be reachable from the phone?

No. The worker only makes outbound calls to Supabase, so it works behind home Wi-Fi with no tunnel or open port.
It just has to be running somewhere with FFmpeg: your laptop for dev, a small always-on server for real use.

## Job types

| `jobs.kind` | What it does |
| --- | --- |
| `render` | Edits the project's clips in its style (preset, or the confirmed "Your style") |
| `reference_style` | Studies 1-3 reference videos and writes a style card to `projects.custom_style` |

Failures become a friendly `jobs.error`; the full traceback stays in this terminal. A job stuck in `processing`
for more than 20 minutes (worker crashed) is failed on the next start so the user can retry.

## Costs

`jobs.cost_php` records the estimated Grok cost per job (token prices are set in `direk/ai.py` / env).
Demo mode costs nothing.

## Secrets

`worker/.env` holds the service role key and AI keys. It is gitignored. Never copy these into `mobile/`.
