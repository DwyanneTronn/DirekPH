# Direk at the buildathon — Sat Dec 5, 1–7 PM

## The updated idea (one line)

**Direk: a Taglish AI producer that tells Filipino creators what's trending, how to make it their own, how to handle a sponsor, and then edits the reel in their style.**

## What changed from the brief, and why

Your creator conversations turned up two pains the brief didn't cover:

1. **Staying relevant but different.** Your philosophy is the product: *don't reinvent the wheel, take what's trending and make it your own vibe.* That is now tab 2, "Uso ngayon". Grok searches X live (other AI tools can't do this), and every trend comes with a remix built from the creator's signature moves and two scores: *relevance* and *uniquely you*.
2. **Sponsors are hard.** Tab 3 turns a messy brand DM into deliverables, must-say items, red flags (usage rights, payment terms, claims you can't verify), integration ideas rated by how much they feel like an ad, and a reply to send.

The sponsor feature also strengthens the investor story. In the brief, the creator–brand network is phase 2–3. Now creators already bring their brand deals into Direk on day 1, so you learn which brands work with which creators before you build the marketplace.

## Lane: 🗣️ Our languages

Pitch it as *"an AI agent that speaks Taglish the way creators actually do."* The interview, captions, trend remixes and hooks all follow the creator's own English/Tagalog mix, which Grok measures from their past videos.

## How it uses the Grok credits

| Credit | In Direk now | Stretch goal for the afternoon |
| --- | --- | --- |
| Grok (API) | Vision on keyframes, live X search for trends, interview, sponsor breakdown, edit decisions | — |
| Grok Voice | Optional speech-to-text for clips (`XAI_STT_URL`) | **Voice interview**: talk to Direk in Taglish while walking to the shoot, using Grok Voice Agent |
| Grok Build | Use it to build the stretch goals fast at the venue | — |
| Grok Bot | — | **"Direk sa chat"**: a bot that sends a creator 3 trend remixes every morning. Ask at the Setup Bar what Grok Bot can connect to (Telegram/Messenger/X) |

Pick **one** stretch goal. Voice interview demos best for the languages lane.

## Day plan

| Time | Do |
| --- | --- |
| Tonight | Run setup from the README. Test demo mode, then put in a real key if you have one. Shoot 5–6 real clips for a food stop (follow the demo shot list) and pick 3 of your past videos. |
| 1:00–1:30 | Setup Bar: claim credits, get the xAI key, **confirm model names** and what the x_search / speech-to-text endpoints look like. Put them in `.env`. |
| 1:30–3:00 | Run every tab with your real footage and key. Fix whatever breaks (README has a "if something breaks" list). Tune the caption style until the reel looks like you. |
| 3:00–5:00 | One stretch goal (voice interview recommended). |
| 5:00–5:45 | Record a 30-second backup demo video in case the Wi-Fi dies. Freeze the code. |
| 5:45–7:00 | Demo + talk to creators there. Get 3 names for the 5-user test. |

## 3-minute demo script

1. **(20s) Problem.** "Creators here lose their nights editing in CapCut, chase trends that everyone else is already doing, and have no idea how to handle a brand DM. Abroad you'd hire a producer. Here, meet Direk."
2. **(30s) Style.** Show the profile Grok built from 3 of your past videos: Taglish ratio, caption style, signature moves.
3. **(40s) Uso ngayon.** Run live trend search. "It's trending, but here's how *you* would do it." Point at the "uniquely you" score.
4. **(30s) Sponsor.** Paste a real-looking brief, then show the red flags and the integration that rates 3/10 for "feels like an ad".
5. **(30s) Plan + edit.** Answer the interview in Taglish, then upload clips you shot beforehand, and play the finished reel.
6. **(20s) Close.** "Gawa natin, para sa atin. Next 2 weeks: 5 creators, one paying ₱199."

Have a pre-rendered reel ready on screen in case rendering is slow on venue Wi-Fi. Rendering itself runs locally; only the Grok calls need the internet.
