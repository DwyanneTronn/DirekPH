# Testing Direk

Three levels: demo mode (no key), fake Grok (no credits used), real Grok.

## 1. Demo mode — does the app work at all? (5 min)

```bash
source .venv/bin/activate
./scripts/make_samples.sh                 # once
DIREK_MOCK=1 uvicorn app:app --reload --port 8000
```

Open http://localhost:8000. The badge at the top says **demo mode**. Go through the tabs:

| Tab | Do | You should see |
| --- | --- | --- |
| 1 · Style mo | Upload both files in `samples/past/` → Analyse | A "Your style" card (caption colours, shot length, signature moves) |
| 2 · Uso ngayon | Find trends for me → "Plan a video with this" on any card | 3 trend cards with two scores; jumps to tab 4 with the trend pinned |
| 3 · Sponsor | Paste any brand message → Break it down | Fit score, red flags, ideas, a reply you can copy |
| 4 · Plan the shoot | Answer the 5 questions | A shot list with checkboxes, a hook and a script |
| 5 · Edit | Upload all 5 files in `samples/clips/` → Make my reel | A ~30s vertical video with captions plays, in ~20s |

Click **Start over** on tab 4, or call `curl -X POST localhost:8000/api/reset`, to reset.

## 2. Fake Grok — do the live code paths work? (5 min, no credits)

`tests/fake_xai.py` answers like the xAI API (chat, image input, `/responses` with `x_search`) with canned data.

```bash
# terminal 1
cd tests && uvicorn fake_xai:app --port 9900
# terminal 2
XAI_API_KEY=fake XAI_BASE_URL=http://localhost:9900/v1 uvicorn app:app --port 8000
```

The badge says **live · grok-4.7**. Run the same tabs. The results say "LIVE …", and the trends tab says "Live from X + web via Grok". Open http://localhost:9900/log to see every call the app made and how many images it sent.

## 3. Real Grok — the actual demo (do this first at the Setup Bar)

1. Put your key in `.env`: `XAI_API_KEY=...` (and `DIREK_MOCK=0`).
2. Restart: `uvicorn app:app --reload --port 8000`.
3. Test in this order. Each step tests one thing:
   - **Sponsor** tab first (text only): proves the key and model name work. If it says "model not found", change `XAI_MODEL` in `.env`.
   - **Style mo** with 3 of your real past videos: proves image input works.
   - **Uso ngayon**: the source line should say "Live from X + web via Grok". If it says "live search unavailable", the X search call failed, but the tab still works.
   - **Plan the shoot** in Taglish: check that it replies in Taglish, one question at a time, and ends with a plan.
   - **Edit** with 4–6 real clips (under 2 minutes total).
4. Check the token count under the finished reel. That's your cost per reel.

## Real-footage checklist (what judges will notice)

- [ ] The first 2 seconds are the most interesting shot.
- [ ] Captions don't cover faces or food (if they do, change `position` in the style JSON on tab 1).
- [ ] Taglish captions keep the words you actually said or wrote, not translated.
- [ ] Music is quiet enough to hear your voice.
- [ ] Landscape clips are cropped sensibly (centre crop for now).
- [ ] The whole run takes under 3 minutes.

## Phone test

```bash
uvicorn app:app --host 0.0.0.0 --port 8000
```

On your phone, on the same Wi-Fi, open `http://<laptop IP>:8000`. Find the IP with `ipconfig getifaddr en0` on a Mac. Upload clips straight from your camera roll.
