# Morning report

Branch `demo-upgrade`, 15 commits ahead of `main`, nothing pushed. All 9 tasks are done and checked off in both `TASKS.md` and your `../tasks.md`. Each task is its own commit, so any one can be reverted on its own.

## Try it (2 commands)

```bash
./scripts/run.sh --rebuild        # then open the laptop URL it prints
cd web && npm run e2e             # 6 tests, about 50 s
```

Then open, in this order: `/pitch` → **Start the live demo** → `/team` → `/brand`.

## Screenshots to look at first

1. `screenshots/final-landing-desktop.png`: landing, "Your AI content team"
2. `screenshots/e2e-studio-edit-desktop.png`: a finished reel with the team room
3. `screenshots/7-pitch-1-desktop.png` to `7-pitch-6-desktop.png`: the deck
4. `screenshots/final-team-desktop.png`: the three Preview members
5. `screenshots/brand-brand-desktop.png`: the three brand kits
6. Any `*-mobile.png` for the phone layout

## Done

| # | What | Commit |
| --- | --- | --- |
| 1 | Demo flow on real 4K phone clips: first run 47 s, warm runs 35–41 s (target was under 90 s); Playwright test | cd2b88f |
| 2 | Landing: six team cards, 3 LIVE + 3 PREVIEW | f2effdb |
| 3 | Team room: Director → Producer → Editor handoffs, driven by real render-job events | 1204df4 |
| 4 | Social Manager (Preview): 2-week calendar, CSV export, nothing posted | a4561cf |
| 5 | Analyst (Preview): "What's working" on clearly labelled SAMPLE DATA, plus 3 next ideas | faa4418 |
| 6 | Account Manager (Preview): DM → reply, PHP rate card, deliverables checklist, red flags | 7319802 |
| 7 | `/pitch`: 6 slides, keyboard navigation, live demo button and follow-along QR | 19cb603 |
| 8 | Polish: cream theme everywhere (including `/classic`), English UI labels, 0 lint warnings | 0d4becd |
| 9 | README with setup, demo mode and a timed 3-minute demo script | 4fe7498 |
| + | `BRANDING.md` and `/brand`: design research with sources, 3 cream brand kits, contrast checks | 5958243 |

Decisions I made without asking (all logged in `PROGRESS.md`):

- **Cream instead of the "dark film-studio theme"** in task 8, because you asked for no dark backgrounds after `tasks.md` was written.
- **Terracotta darkened** from `#C65A3A` to `#B04C2F`: white text on the old colour failed WCAG AA (4.0:1, now 5.0:1).
- **Analyst insights are computed in code, not by AI**, so the numbers on screen always match the claims. Only the "next 3 ideas" use Grok.
- **Rates and pricing are labelled**: the rate card says "starting points, not market data"; the pitch's ₱199/₱999 tiers say "Proposed pricing".
- **No invented statistics** in `/pitch`: the problems come from your creator interviews (BUILDATHON.md).

API spend overnight: **0 calls**. Everything ran in demo mode (`DIREK_MOCK=1`). A real run costs about 1 Grok text call per team-member action.

## Not done / blocked

- **Spend limits in the xAI and Gemini consoles**: I didn't set them, because that means signing in to your accounts and changing billing settings. That's for you to do, and you asked about a free option instead. Short answer:
  - **Gemini**: Direk never calls Gemini, so it can't spend anything there. If you use a Gemini key elsewhere, a key in a Google AI Studio project **with no billing account attached** stays on the free tier and can't be charged. Check this under AI Studio → API keys / Billing.
  - **xAI**: if your team pays with prepaid credits and **auto top-up is off**, you can't spend more than you have loaded. That is effectively a hard limit. Check which billing mode you're on, and any spending-limit setting, at console.x.ai → Billing. xAI has run free-credit programmes before; whether one is open now is something to check in the console (I haven't verified it).
  - Direk's demo mode needs no key at all, so the free version of the demo works today.
- **Real Grok paths are untested**: there is no `XAI_API_KEY` in `.env`, so voice planning, Grok Imagine covers, Grok STT and the live answers from the three Preview members have only run with canned answers. Test them once with a key before demo day.
- **A real phone scanning the QR** was not tested physically. Uploads were tested from the browser and in Playwright.

## Known issues

- Venue Wi-Fi often blocks phone-to-laptop traffic. Fallback: a phone hotspot for both devices, or **Add from this laptop** in the Shoot step. This is in the README.
- The Social Manager's "best times" are general Filipino engagement windows, not the creator's own analytics, and the UI says so.
- Minor: the main JS bundle is 427 kB (Framer Motion and React). The phone upload page itself loads only 3.6 kB extra.
- `screenshots/` is committed (62 files). Delete or `.gitignore` it before merging if you don't want images in the repo.
