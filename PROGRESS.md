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
