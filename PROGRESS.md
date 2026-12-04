# Direk overnight progress

Decisions that apply to every task (made without asking, per overnight.md):
- **Theme.** TASKS.md #8 says "dark film-studio theme", but the owner later said in chat: no dark backgrounds, no gradients, cream and muted natural colours. The newer instruction wins. The cream restyle is done first as task 0, so every later screenshot uses the final look. Task 8 becomes a polish pass on that theme.
- **Files.** TASKS.md was copied from ../tasks.md into the repo so check-offs are committed with each task. ../tasks.md is updated to match at the end.
- **Spend.** No xAI key is in .env, so every run is in demo mode (canned AI answers, 0 API calls) unless noted.

## Task 0 · Cream restyle (04:13)
- Researched direction: the 2026 reaction against "AI sameness" favours texture, honest flat colour and editorial type over gradients and glows.
- Brand kit "Kape't Gatas": cream paper #F3ECDF, walnut ink #2A241D, terracotta REC #C65A3A, mango #E3B04B, sky #A9C6DD, sage #A3B18A.
- Type: Fraunces (soft serif display), Instrument Sans (body), IBM Plex Mono (timecodes). Bundled with the app so they work offline.
- Hard offset shadows and ink outlines replace glows. The phone frame stays a dark bezel because it is a device, not a background.
- DONE: tokens in web/src/index.css; all components swept; shared Tag/Skeleton/Empty components added. Screenshot script: web/e2e/shots.mjs. API calls: 0.

## Task 1 · Stability + Playwright e2e (04:42)
Plan:
- Measure the demo flow on the real footage in ./samples (iPhone 4K/120fps HEVC, plus one 28 s clip).
- Remove whatever makes it slow, without changing what the edit does.
- Add a Playwright test that drives Style -> Plan -> Shoot -> Edit in demo mode and fails above 90 s or on any console error or 5xx response.

What I found and fixed:
- **Upload conversion (the big one).** Phone clips are 4K/120fps HEVC: decoding 1,200 4K frames per 10 s saturated every CPU core. The first cold run took 122 s.
  - Uploads now become a 1080p/30fps H.264 copy. The Mac's video engine does it with up to 4 jobs at once (five 10 s clips in 16.5 s together, versus about 10 s each). The CPU takes overflow.
  - A proxy cache (data/demo/proxy_cache) makes re-uploaded rehearsal footage instant.
  - Outside demo mode, clips over 120 s are kept as-is.
- **Analysis.** Keyframes and transcript now run right after each upload, so Roll starts cutting at once.
- **Render.** Shots are cut 3 at a time; demo mode uses the ultrafast x264 preset.
- **Laptop uploads.** One request per clip, in parallel. Clip numbering is now locked so parallel uploads can't collide.
- Added ruff (ruff.toml: bug rules only) and fixed its findings: raise-from, an unused import, an unused loop variable.

Result: `cd web && npm run e2e` passes. Cold cache **47.5 s** (upload and convert 23 s, render 18 s), warm **35 s**. The 90 s target is met either way. The 3 GB / 15-minute DJI file is excluded from the default clip set (over 1 GB); demo mode would still cap it to 10 s.

DONE. API calls: 0 (demo mode).

## Task 2 · Landing as "Your AI content team" (04:45)
Plan:
- One shared team roster (web/src/lib/team.ts) so the landing, team room, team page and pitch agree on roles and status.
- Hero becomes "Your AI content team." A "Meet the team" grid shows six roles, LIVE vs PREVIEW, each linking to where it works.
- Replace the colour-card placeholder before/after with real footage.

DONE:
- Director, Producer and Editor are tagged LIVE (solid cards, link to /studio).
- Social Manager, Analyst and Account Manager are tagged PREVIEW (dashed cards, link to /team#…, built in tasks 4–6).
- The landing before/after now uses 4 real phone clips from samples/clips and a demo-mode reel cut from them. Note: this puts the owner's own footage (people visible) on the landing page; swap the files in web/public/demo if that's not wanted.
- /team, /pitch and /brand are registered as app routes.
- e2e passes (40.8 s). API calls: 0.

## Task 3 · Team room (04:47)
Plan:
- Tag every render event with the agent that did it, and add explicit handoff events.
- Replace the Edit step's plain log with a "Team room": the crew row (waiting / working / done) above a live feed.
- Assert the handoffs in the e2e test, and screenshot the finished state from the test, because static page shots can't reach it.

DONE:
- Each event now has `agent` (director/producer/editor) and optional `to`.
  - Director posts the brief from the real plan (title, length, hook) and hands off to Producer.
  - Producer logs each clip's analysis and checks the footage against the shot list, then hands off to Editor with the real clip count and seconds.
  - Editor logs hook, cuts, captions, music and the finished reel.
- Nothing is invented: every line comes from the pipeline, and the handoffs happen at the real stage boundaries.
- e2e asserts both handoffs and the WRAPPED state; it passes in 41 s. Screenshots: screenshots/3-studio-edit-{desktop,mobile}.png. API calls: 0.

## Task 4 · Social Manager (PREVIEW) (04:49)
Plan:
- brain.social_calendar: Grok drafts 8–10 posts over 14 days from the brand profile and today's plan. Demo mode returns a canned calendar, labelled as such.
- API: POST/GET /api/team/social, plus GET /api/team/social.csv (UTF-8 with BOM so Excel shows ₱ and emoji correctly).
- New /team page hosts all three PREVIEW members. Social Manager shows a 14-day grid with a post detail panel.

DONE:
- Calendar starts tomorrow, Manila time. The first post is today's planned video.
- The timing note says the times are general PH engagement windows, not the creator's own analytics (no fake data).
- The UI says Preview and "doesn't post for you yet". Nothing is posted anywhere.
- New e2e test e2e/team.spec.ts checks the draft and the CSV header and row count.
- Playwright now runs tests one at a time (workers: 1), because tests share one server's data.
- Screenshots: screenshots/4-team-*.png. API calls: 0 (a real run is 1 Grok text call per draft).

## Task 5 · Analyst (PREVIEW) (04:51)
Plan:
- A fixture of 10 invented posts (direk/sample_analytics.json), with a "_note" saying they're not real.
- "What's working" is computed in plain Python (by hook, by length, by posting slot), so the insights always match the numbers. Grok isn't used to read the data.
- Grok, or a demo answer, suggests the next 3 videos from that summary.
- UI: a SAMPLE DATA banner, views bars, insight cards and idea cards.

DONE:
- /api/team/analyst and /api/team/analyst/ideas.
- The banner states the numbers are invented and that platform connections aren't built.
- I found the canned demo ideas contradicting the computed insight (they claimed price-question hooks won; first-bite hooks actually do) and fixed the copy.
- e2e checks the sample-data labels and the 3 ideas. 3/3 tests pass.
- Screenshots: screenshots/5-team-*.png. API calls: 0 (a real run is 1 Grok text call per suggestion).

## Task 6 · Account Manager (PREVIEW) (04:54)
Plan:
- brain.account_manager: brand DM in; reply draft, PHP rate-card ranges with usage-rights and exclusivity add-ons, deliverables checklist (relative due dates, owner), red flags and questions out.
- POST /api/team/account; Account Manager section on /team with a "Use a sample DM" helper.
- Rates are presented as starting points, never as market data.

DONE:
- Reply has a Copy button. Deliverables are checkable, with a brand/creator owner tag.
- "Watch out" and "Ask the brand" cards.
- rate_basis is always shown. The demo answer says the numbers are examples, not market data.
- Nothing is sent to the brand.
- Routes are now lazy-loaded: main bundle 501 kB -> 427 kB, phone upload page +3.6 kB.
- e2e: 4/4 pass. Screenshots: screenshots/6-team-*.png. API calls: 0 (a real run is 1 Grok text call per DM).

## Task 7 · /pitch deck (04:57)
Plan:
- Six full-screen slides in the app's design system: problem, AI content team, live demo, why Filipino creators first, business model, roadmap.
- Arrow keys, space or PageUp/PageDown to move, plus a dot navigator. Scroll-snap works on a phone.
- No invented statistics: problems come from the creator interviews in BUILDATHON.md, and claims describe what the app does.

DONE:
- /pitch is lazy-loaded.
- The demo slide has a "Start the live demo" button (/studio?demo=1) and a QR code so the audience can follow along on their phones.
- Pricing (Free / ₱199 Creator / ₱999 Team) is tagged "Proposed pricing". The roadmap's 2-week goals come from BUILDATHON.md (5 creators, one paying ₱199).
- The demo slide's "under a minute" is measured: the cold e2e run takes 47.5 s.
- Mobile: more top padding, and gentle scroll snap (strict on desktop) so tall slides can be read.
- e2e e2e/pitch.spec.ts checks 6 slides, keyboard navigation and the demo button. Screenshots: screenshots/7-pitch-<n>-{desktop,mobile}.png. API calls: 0.

## Task 8 · Polish (05:00)
Plan:
- One theme everywhere (cream, per the user's later instruction that overrides "dark" in tasks.md).
- Loading and empty states on every page, and a mobile check of every route.

DONE:
- Screenshots of every route at 1440 and 390 wide: screenshots/8-*.png (before: 8pre-*).
- /classic (old static UI) moved from dark to the cream palette through its CSS variables. No dark colours or colour gradients remain anywhere; the sprocket-hole dot pattern is the only radial-gradient.
- /classic tab labels were Tagalog ("Style mo", "Uso ngayon"). They are now English, per the "All UI text in English" rule. Creator-voice sample copy (captions, sample DMs) stays Taglish on purpose, because it is content, not UI.
- Loading/empty states: the team pages have skeletons and empty cards; studio steps already had them; lazy routes show a "Rolling…" fallback.
- Lint is clean (0 warnings): routes moved to App.tsx, and the ProfileCard animation now remounts via key instead of resetting state inside an effect.
- e2e 5/5. API calls: 0.

## Task 9 · README (05:01)
DONE:
- README rewritten for the current app: setup (5 commands), demo mode with measured timings, every page, Grok features, tests, troubleshooting, file map.
- 3-minute demo script as a timed table (what to say, what to click), from /pitch through the studio to /team and /waitlist/qr, with a Wi-Fi fallback.
- Checked every claim against the code. Removed the stale libass/ffmpeg-full advice (captions are Pillow overlays now). API calls: 0.

## Extra · Branding (05:05)
DONE:
- BRANDING.md: design principles with sources, 3 cream brand kits (A Kape't Gatas in use, B Golden hour Manila, C Banig), fonts, contrast ratios, a recommendation and a logo idea.
- /brand renders each kit in its own colours and fonts (Instrument Serif, Bricolage Grotesque and DM Serif Display added via Fontsource and lazy-loaded, so only /brand loads them).
- Accessibility fix found while measuring: paper text on terracotta buttons was 4.0:1 (fails AA). Terracotta changed from #C65A3A to #B04C2F (5.0:1) across the app and /classic. Kit C's clay is darkened the same way.
- e2e/brand.spec.ts (3 kits, no gradients). 6/6 tests pass. Screenshots: screenshots/final-*.png and brand-*.png. API calls: 0.
