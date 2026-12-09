"""Direk's producer logic: style profile, trend remix, interview, sponsor fit, edit list.

Each function calls Grok, or returns a demo answer when ai.MOCK is on.
"""
from __future__ import annotations

import json
from pathlib import Path

from . import ai

VOICE = (
    "You are Direk, an AI producer for Filipino content creators aged 18-26 who make "
    "day-in-the-life vlogs and food content. You talk like a supportive kuya/ate producer: "
    "short, warm, practical. Match the user's language: if they write Taglish, reply in "
    "natural Taglish (the way Manila Gen Z actually types, not textbook Tagalog); if English, "
    "reply in English. Core philosophy: don't reinvent the wheel. Take what's trending and "
    "make it the creator's own vibe, so they stay relevant but still different."
)

# ---------------------------------------------------------------- 1. style

STYLE_SCHEMA = """{
  "summary": "one-line description of this creator's vibe",
  "caption_style": {"font_feel": "bold|clean|playful|elegant|minimal|handwritten",
                    "size": "small|medium|large", "position": "top|center|bottom",
                    "casing": "upper|lower|sentence", "color": "#RRGGBB",
                    "highlight_color": "#RRGGBB", "emoji_use": "none|some|lots"},
  "avg_shot_seconds": 1.8,
  "hook_pattern": "what happens in their first 2 seconds",
  "music_mood": "e.g. chill lofi, upbeat pop",
  "tone_of_voice": "how they talk",
  "language_mix": {"english": 0.5, "tagalog": 0.5},
  "signature_moves": ["recurring things only this creator does"],
  "never_do": ["things that would feel off-brand"]
}"""


def style_profile(videos: list[dict]) -> dict:
    """videos: [{name, transcript, frames: [Path]}]"""
    if ai.MOCK:
        return demo_style()
    content = [{"type": "text", "text":
                "These are keyframes (1 every ~2s) and transcripts from a creator's past videos. "
                "Study their editing style and return their brand profile as JSON in this shape:\n"
                + STYLE_SCHEMA}]
    for v in videos:
        content.append({"type": "text", "text": f"\n--- Video {v['name']} transcript: {v['transcript'][:1500] or '(no speech)'}"})
        content += [ai.image_part(f) for f in v["frames"][:6]]
    return ai.chat_json(VOICE, content)


# ---------------------------------------------------------------- 2. trends

def trends(niche: str, profile: dict, pasted: str = "") -> dict:
    """What's trending now, and how THIS creator should remix each one."""
    if ai.MOCK:
        return demo_trends(niche)
    ask = (
        f"Niche: {niche}. Audience: Filipino 18-26.\n"
        "Find 5 formats, sounds, hooks or memes trending RIGHT NOW on X/TikTok/IG Reels that a "
        "Filipino creator in this niche could use this week. Prefer PH-specific trends. "
        "For each, say why it's working."
    )
    found, cites, source = "", [], "pasted"
    if pasted.strip():
        found = pasted
    else:
        try:
            found, cites = ai.search_x(ask)
            source = "grok_live_search"
        except ai.AIError:
            found = ai.chat([{"role": "system", "content": VOICE}, {"role": "user", "content": ask}])
            source = "grok_knowledge"
    remix = ai.chat_json(VOICE, (
        "Creator brand profile:\n" + json.dumps(profile, ensure_ascii=False) +
        "\n\nTrends found:\n" + found +
        "\n\nFor each trend, design a remix that keeps what makes the trend work but makes it "
        "unmistakably THIS creator (use their signature moves, tone, language mix; avoid their never_do). "
        'Return {"trends": [{"name", "why_its_working", "lifespan": "days|weeks", '
        '"remix_title", "remix_hook", "how_to_make_it_yours", "difference_score": 1-10, '
        '"relevance_score": 1-10}]}. difference_score = how distinct from everyone else doing it.'
    ))
    remix["source"] = source
    remix["citations"] = cites
    return remix


# ---------------------------------------------------------------- 3. interview

INTERVIEW_RULES = (
    "Run a quick pre-shoot interview. Ask ONE short question at a time, max 5 questions total: "
    "what today's video is about, the vibe, who it's for, must-have moments, and length (15/30/60s). "
    "If a trend remix or sponsor is in context, build around it. When you have enough (or after 5 "
    "answers), reply with ONLY a ```json block shaped like: "
    '{"done": true, "title": "...", "length_seconds": 30, "hook": "line for the first 2 seconds", '
    '"shot_list": [{"shot": "what to film", "seconds": 3, "tip": "phone framing tip"}], '
    '"script": "short voiceover/caption script in the creator\'s language mix", '
    '"sponsor_moment": "where and how the sponsor appears, or null", "caption_lines": ["..."]}. '
    "Shot list: 6-12 shots. Until then, reply with just your next question (plain text, no JSON)."
)


def interview(messages: list[dict], profile: dict, context: dict, force: bool = False) -> dict:
    """messages: chat so far [{role, content}]. Returns {reply} or {plan}.

    force=True asks for the final plan now (used after a voice interview).
    """
    if ai.MOCK:
        return demo_interview(messages, context, force)
    if force:
        messages = messages + [{"role": "user", "content":
                                "That's everything. Give me the final plan now as the ```json block."}]
    sys = (VOICE + "\n" + INTERVIEW_RULES + "\nCreator profile: " + json.dumps(profile, ensure_ascii=False)
           + "\nContext (trend remix / sponsor brief): " + json.dumps(context, ensure_ascii=False))
    text = ai.chat([{"role": "system", "content": sys}] + messages, model=ai.FAST_MODEL)
    if '"done"' in text:
        try:
            return {"plan": ai.extract_json(text)}
        except ai.AIError:
            pass
    return {"reply": text.strip()}


def voice_instructions(profile: dict, context: dict) -> str:
    """System prompt for the Grok Voice interview (spoken, so no JSON)."""
    return (VOICE + "\nYou are speaking out loud. Keep every turn to one or two short sentences. "
            "Run a quick pre-shoot interview: ask ONE question at a time, max 5 questions: what today's "
            "video is about, the vibe, who it's for, must-have moments, and length (15, 30 or 60 seconds). "
            "If a trend remix or sponsor is in context, build around it. When you have enough, say a "
            "one-line summary of the video and tell them to tap 'Make my shot list'. Never read out JSON."
            "\nCreator profile: " + json.dumps(profile, ensure_ascii=False)
            + "\nContext (trend remix / sponsor brief): " + json.dumps(context, ensure_ascii=False))


# ---------------------------------------------------------------- 4. sponsor

def sponsor_fit(brief: str, profile: dict) -> dict:
    """Turn a brand brief into an integration that doesn't feel like an ad."""
    if ai.MOCK:
        return demo_sponsor()
    return ai.chat_json(VOICE, (
        "Creator brand profile:\n" + json.dumps(profile, ensure_ascii=False) +
        "\n\nSponsor brief (pasted from the brand's email/DM):\n" + brief +
        "\n\nHelp the creator handle this sponsor without losing their audience's trust. Return "
        '{"brand": "...", "deliverables": ["..."], "must_say": ["exact claims/hashtags/disclosures"], '
        '"red_flags": ["unclear usage rights, exclusivity, payment terms, unrealistic claims..."], '
        '"fit_score": 1-10, "fit_reason": "...", '
        '"integration_ideas": [{"idea": "...", "where_in_video": "...", "feels_like_ad": 1-10}], '
        '"questions_to_ask_brand": ["..."], '
        '"reply_to_brand": "a short, professional reply the creator can send, in English", '
        '"disclosure_line": "e.g. #ad / Paid partnership with ..."}'
    ))


# ---------------------------------------------------------------- 5. edit list

def _emoji_rule(profile: dict) -> str:
    use = ((profile.get("caption_style") or {}).get("emoji_use") or "some").lower()
    return {"none": "Never use emoji in captions.",
            "lots": "End nearly every caption with 1-2 fitting emoji (e.g. ⛳🔥💪), real unicode emoji, never :shortcodes:.",
            }.get(use, "End about one in three captions with a single fitting emoji, real unicode emoji, never :shortcodes:.")


def edit_list(plan: dict, profile: dict, clips: list[dict], avoid_hooks: list[dict] | None = None) -> list[dict]:
    """clips: [{name, duration, transcript_segments, frames: [Path]}] -> EDL.

    avoid_hooks: earlier hook segments ({clip,start,end}) to steer away from ("New hook").
    """
    if ai.MOCK:
        return demo_edl(plan, profile, clips, len(avoid_hooks or []))
    target = int(plan.get("length_seconds") or 30)
    content = [{"type": "text", "text": (
        "You are editing a vertical reel. Plan:\n" + json.dumps(plan, ensure_ascii=False) +
        "\nStyle profile:\n" + json.dumps(profile, ensure_ascii=False) +
        f"\nTarget length: {target}s (stay within +-15%). Average shot length should be near "
        f"{profile.get('avg_shot_seconds', 2)}s. The FIRST segment is the hook: the strongest, most "
        "visual or surprising moment. Cut dead air. " + _emoji_rule(profile) + " Captions short (max ~8 words), in the creator's "
        "language mix and casing. Return JSON: "
        '{"segments": [{"clip": "<file name>", "start": 0.0, "end": 2.0, "purpose": "hook|story|payoff|sponsor|outro", '
        '"caption": "...", "emphasis": ["one or two key words from the caption"]}]}\n'
        f"The hook segment should be about {profile.get('hook_seconds', 2)}s. Follow the hook pattern and tone in the style profile; "
        f"never use these words: {profile.get('banned_words') or 'none'}.\n"
        "Clips follow (keyframe filenames include the timestamp in seconds):")}]
    if avoid_hooks:
        content[0]["text"] += ("\nThe creator wants a DIFFERENT hook. Do not open with any of these moments: "
                               + json.dumps(avoid_hooks, ensure_ascii=False))
    for c in clips:
        content.append({"type": "text", "text":
                        f"\n--- {c['name']} ({c['duration']:.1f}s). Speech: "
                        + json.dumps(c["transcript_segments"][:40], ensure_ascii=False)})
        for f in c["frames"][:5]:
            content.append({"type": "text", "text": f"frame {f.stem}"})
            content.append(ai.image_part(f))
    data = ai.chat_json(VOICE + "\n" + ai.language_rule(), content)
    segs = data.get("segments", data if isinstance(data, list) else [])
    return [s for s in segs if s.get("clip") in {c["name"] for c in clips}]


# ================================================================ demo answers

def demo_style() -> dict:
    return {
        "summary": "Chill Katipunan student vlogger: cozy cafés, quick cuts, deadpan Taglish captions",
        "caption_style": {"font_feel": "bold", "size": "medium", "position": "center", "casing": "lower",
                          "color": "#FFFFFF", "highlight_color": "#FFD23F", "emoji_use": "some"},
        "avg_shot_seconds": 1.6,
        "hook_pattern": "Opens on the food or a POV shot with a one-line question caption",
        "music_mood": "chill lofi",
        "tone_of_voice": "deadpan, self-aware, a little kilig",
        "language_mix": {"english": 0.55, "tagalog": 0.45},
        "signature_moves": ["'rate ko 'to' score at the end", "slow-mo first bite", "jeep/LRT commute b-roll"],
        "never_do": ["shouting hooks", "fake reactions", "long intros"],
        "_demo": True,
    }


def demo_trends(niche: str) -> dict:
    return {"source": "demo", "citations": [], "trends": [
        {"name": "'Tell me you're from ___ without telling me'", "why_its_working": "Instant in-group identity, easy to stitch",
         "lifespan": "weeks", "remix_title": "Tell me you're a Katip student without telling me",
         "remix_hook": "pov: 3 cafés, 1 thesis, 0 progress", "how_to_make_it_yours":
         "Use your commute b-roll + deadpan captions; end with your 'rate ko 'to' score for the day",
         "difference_score": 8, "relevance_score": 9},
        {"name": "₱100 budget food challenge", "why_its_working": "Relatable money pressure; comments argue about prices",
         "lifespan": "weeks", "remix_title": "₱100 lang, saan aabot sa Maginhawa?",
         "remix_hook": "₱100. tatlong stalls. let's see", "how_to_make_it_yours":
         "Slow-mo first bite at every stop, running total as your highlight-colour caption",
         "difference_score": 6, "relevance_score": 9},
        {"name": "Silent vlog with on-screen text only", "why_its_working": "Watchable on mute, very rewatchable",
         "lifespan": "days", "remix_title": "silent study date (pero may kape)",
         "remix_hook": "no talking. just vibes and deadlines", "how_to_make_it_yours":
         "Lowercase captions with your dry humour carry the story; lofi bed",
         "difference_score": 7, "relevance_score": 7},
    ]}


DEMO_QUESTIONS = [
    "G! Ano'ng ganap today? What's the video about?",
    "Anong vibe gusto mo — chill, kilig, chaotic, or aesthetic?",
    "Para kanino 'to? Who should feel seen watching it?",
    "Any must-have moments? Yung shot na hindi pwedeng mawala.",
    "Last na: 15, 30, or 60 seconds?",
]


def demo_interview(messages: list[dict], context: dict, force: bool = False) -> dict:
    answers = [m for m in messages if m["role"] == "user"]
    if len(answers) < len(DEMO_QUESTIONS) and not force:
        return {"reply": DEMO_QUESTIONS[len(answers)]}
    topic = answers[0]["content"] if answers else "café day"
    sponsor = (context or {}).get("sponsor") or None
    return {"plan": {
        "done": True, "title": topic[:60], "length_seconds": 30,
        "hook": "pov: ₱100 lang pero main character pa rin",
        "shot_list": [
            {"shot": "Close-up of the food/drink, first bite in slow-mo", "seconds": 2, "tip": "Phone at 0.5x, near window light"},
            {"shot": "Walking in, POV from your eyes", "seconds": 2, "tip": "Hold phone chest height, walk slow"},
            {"shot": "Menu / price board", "seconds": 1.5, "tip": "Steady 1 second, for the price caption"},
            {"shot": "Ordering, hands only", "seconds": 1.5, "tip": "Over-the-shoulder"},
            {"shot": "Reaction after first bite, deadpan face", "seconds": 2, "tip": "Front cam, eye level"},
            {"shot": "Detail texture shot (cheese pull / steam / pour)", "seconds": 2, "tip": "Get close, tap to focus"},
            {"shot": "Wide shot of the place", "seconds": 1.5, "tip": "Corner of the room, 0.5x"},
            {"shot": "Your 'rate ko 'to' score on fingers", "seconds": 2, "tip": "Front cam, smile at the end"},
        ],
        "script": "₱100 lang dala ko. Unang stop... grabe. Okay hindi ako umiiyak, ikaw umiiyak. Rate ko 'to: 9/10.",
        "sponsor_moment": (f"Natural mention of {sponsor} at the ordering shot" if sponsor else None),
        "caption_lines": ["₱100 lang dala ko", "unang stop", "okay hindi ako umiiyak", "rate ko 'to: 9/10"],
    }}


def demo_sponsor() -> dict:
    return {
        "brand": "Kape Kalye (demo)",
        "deliverables": ["1 TikTok reel 30-45s", "3 IG stories with link sticker"],
        "must_say": ["'new Ube Cold Foam'", "#KapeKalyePH", "Paid partnership disclosure"],
        "red_flags": ["Usage rights not stated (ask: how long can they run it as an ad?)",
                      "Payment terms missing", "'Must mention it's the best in Manila' is a claim you can't verify"],
        "fit_score": 8, "fit_reason": "Café content is already your lane; ube fits your aesthetic",
        "integration_ideas": [
            {"idea": "Make it your study-date drink in a 'silent study date' remix", "where_in_video": "hook shot + payoff", "feels_like_ad": 3},
            {"idea": "₱100 challenge stop #2, honest 'rate ko 'to' score", "where_in_video": "middle", "feels_like_ad": 4},
        ],
        "questions_to_ask_brand": ["What's the fee and payment date?", "How long are usage rights?", "Any exclusivity period?"],
        "reply_to_brand": "Hi! Thanks for reaching out, I'd love to feature the Ube Cold Foam. Before I confirm: could you share the fee, payment timeline, usage-rights period and any exclusivity? I'd do it in my usual café-day format so it feels natural to my audience.",
        "disclosure_line": "Paid partnership with Kape Kalye #KapeKalyePH",
        "_demo": True,
    }


def demo_edl(plan: dict, profile: dict, clips: list[dict], variant: int = 0) -> list[dict]:
    target = float(plan.get("length_seconds") or 30)
    shot = float(profile.get("avg_shot_seconds") or 2.0)
    lines = plan.get("caption_lines") or [plan.get("hook", "")]
    segs, t, i = [], 0.0, 0
    offsets = {c["name"]: 0.0 for c in clips}
    clips = clips[variant % len(clips):] + clips[:variant % len(clips)]   # "New hook": open on another clip
    while t < target and i < 60:
        c = clips[i % len(clips)]
        start = offsets[c["name"]]
        if start + 0.5 > c["duration"]:
            start = 0.0
        end = min(start + (shot * 1.4 if i == 0 else shot), c["duration"])
        offsets[c["name"]] = end
        cap = plan.get("hook", "") if i == 0 else (lines[(i - 1) % len(lines)] if i % 2 == 1 else "")
        segs.append({"clip": c["name"], "start": round(start, 2), "end": round(end, 2),
                     "purpose": "hook" if i == 0 else "story", "caption": cap})
        t += end - start
        i += 1
    return segs


# ================================================================ PREVIEW team members

SOCIAL_SCHEMA = """{"posts": [{"date": "YYYY-MM-DD", "time": "19:30", "platform": "TikTok|Instagram Reels|Facebook Reels",
  "format": "reel|carousel|story", "idea": "what the post is", "caption": "caption in the creator's voice",
  "hashtags": ["#..."]}], "timing_note": "one line on why these times"}"""


def social_calendar(profile: dict, plan: dict | None, start: str, days: int = 14) -> dict:
    """PREVIEW Social Manager: a 2-week posting calendar. Nothing is posted anywhere."""
    if ai.MOCK:
        return demo_social(profile, plan, start, days)
    return ai.chat_json(VOICE, (
        f"Draft a {days}-day posting calendar starting {start} (Asia/Manila) for this creator. "
        "8-10 posts, mixing reels with a few carousels/stories, spread so they never post twice a day. "
        "Times in 24h Manila time; prefer common Filipino engagement windows (lunch 11:30-13:00, "
        "evening 19:00-22:00, weekend mornings) and say in timing_note that these are general patterns, "
        "not the creator's own analytics. Captions in their language mix and casing; 3-6 hashtags each, "
        "mixing broad PH tags with niche ones. If a plan is given, the first post is that video.\n"
        f"Profile: {json.dumps(profile, ensure_ascii=False)}\nPlan: {json.dumps(plan or {}, ensure_ascii=False)}\n"
        f"Return JSON: {SOCIAL_SCHEMA}"))


def demo_social(profile: dict, plan: dict | None, start: str, days: int = 14) -> dict:
    from datetime import date, timedelta
    d0 = date.fromisoformat(start)
    slots = [(0, "19:30", "TikTok", "reel"), (1, "12:00", "Instagram Reels", "story"), (2, "20:00", "TikTok", "reel"),
             (4, "19:00", "Instagram Reels", "carousel"), (5, "09:30", "TikTok", "reel"), (7, "20:30", "TikTok", "reel"),
             (8, "12:15", "Facebook Reels", "reel"), (10, "19:30", "Instagram Reels", "carousel"),
             (12, "10:00", "TikTok", "reel"), (13, "20:00", "TikTok", "reel")]
    ideas = [
        (plan or {}).get("title") or "₱100 budget food crawl",
        "behind the scenes: how I plan a shoot", "silent study date (pero may kape)",
        "rate ko 'to: 3 cafés along Katipunan", "pov: last jeep home + midnight merienda",
        "₱100 challenge part 2: Maginhawa edition", "reply to comments: your café recs, tested",
        "my 5 go-to orders, ranked", "day in my life: thesis week", "monthly recap: best bites",
    ]
    lower = (profile.get("caption_style") or {}).get("casing") == "lower"
    posts = []
    for (off, t, plat, fmt), idea in zip(slots, ideas, strict=False):
        if off >= days:
            break
        cap = f"{idea} — rate ko 'to sa dulo 👀"
        posts.append({"date": (d0 + timedelta(days=off)).isoformat(), "time": t, "platform": plat, "format": fmt,
                      "idea": idea, "caption": cap.lower() if lower else cap,
                      "hashtags": ["#foodtiktokph", "#manilaeats", "#katipunan", "#budgetfoodph", "#dayinmylife"][: 3 + off % 3]})
    return {"posts": posts, "_demo": True,
            "timing_note": "Demo answer. Times follow common Filipino engagement windows (lunch, 7-10pm, weekend "
                           "mornings), not your own analytics."}


SAMPLE_ANALYTICS = Path(__file__).with_name("sample_analytics.json")


def analytics_summary() -> dict:
    """PREVIEW Analyst: 'what's working', computed from the SAMPLE data (plain maths, no AI)."""
    data = json.loads(SAMPLE_ANALYTICS.read_text())
    posts = data["posts"]
    for p in posts:
        eng = p["likes"] + p["comments"] + p["shares"] + p["saves"]
        p["engagement_pct"] = round(100 * eng / p["views"], 1)

    def avg(rows, key):
        return round(sum(r[key] for r in rows) / len(rows)) if rows else 0

    def group(key_fn):
        out: dict[str, list] = {}
        for p in posts:
            out.setdefault(key_fn(p), []).append(p)
        return sorted(({"label": k, "posts": len(v), "avg_views": avg(v, "views"), "avg_watch_pct": avg(v, "avg_watch_pct")}
                       for k, v in out.items()), key=lambda g: -g["avg_views"])

    by_hook = group(lambda p: p["hook"])
    by_length = group(lambda p: "under 40s" if p["length_s"] < 40 else "40s and longer")
    by_slot = group(lambda p: "lunch (11-14h)" if 11 <= int(p["time"][:2]) < 14 else
                    "evening (19-23h)" if 19 <= int(p["time"][:2]) < 23 else "morning / other")
    best = max(posts, key=lambda p: p["views"])
    worst = min(posts, key=lambda p: p["views"])
    insights = [
        {"title": f"\"{by_hook[0]['label']}\" hooks win",
         "detail": f"{by_hook[0]['avg_views']:,} average views vs {by_hook[-1]['avg_views']:,} for "
                   f"\"{by_hook[-1]['label']}\" openers."},
        {"title": f"Keep it {by_length[0]['label']}",
         "detail": f"{by_length[0]['avg_views']:,} avg views and {by_length[0]['avg_watch_pct']}% watched, vs "
                   f"{by_length[-1]['avg_views']:,} and {by_length[-1]['avg_watch_pct']}% for {by_length[-1]['label']}."},
        {"title": f"Post in the {by_slot[0]['label'].split(' (')[0]}",
         "detail": f"{by_slot[0]['label']} posts average {by_slot[0]['avg_views']:,} views."},
    ]
    return {"sample": True, "note": data["_note"], "posts": posts, "by_hook": by_hook, "by_length": by_length,
            "by_slot": by_slot, "best": best["title"], "worst": worst["title"], "insights": insights}


def next_ideas(profile: dict, summary: dict) -> list[dict]:
    """Three next video ideas built on what's working (in the preview, from SAMPLE data)."""
    if ai.MOCK:
        return [
            {"title": "₱100 challenge part 3: Binondo", "why": "Your ₱100 series is the most consistent thing you make: every price-question post passed 120k views.",
             "hook": "₱100. binondo. kaya ba?", "length_s": 32},
            {"title": "I tried the ₱25 taho everyone's lining up for", "why": "First-bite hooks are your top openers (173k avg views, ~71% watched); a cheap viral item adds the price angle.",
             "hook": "first bite, then the verdict", "length_s": 28},
            {"title": "rate ko 'to: 3 lunch spots under ₱150 near UP", "why": "Short ranked lists at lunch time perform; keep it under 40s.",
             "hook": "3 spots. ₱150. one winner", "length_s": 35},
        ]
    data = ai.chat_json(VOICE, (
        "From this creator's performance summary, suggest their next 3 videos. Build on what works, avoid what "
        "doesn't, keep it in their style. Return JSON {\"ideas\": [{\"title\", \"why\", \"hook\", \"length_s\"}]}.\n"
        f"Profile: {json.dumps(profile, ensure_ascii=False)}\n"
        f"Summary: {json.dumps({k: summary[k] for k in ('by_hook', 'by_length', 'by_slot', 'best', 'worst', 'insights')}, ensure_ascii=False)}"))
    return data.get("ideas", [])[:3]


ACCOUNT_SCHEMA = """{"brand": "...", "summary": "one line: what they want",
  "reply": "ready-to-send reply in the creator's voice: thank them, confirm interest, quote the rate card, ask the open questions",
  "rate_card": [{"item": "1 TikTok reel (30-45s)", "price_php": "₱12,000-18,000", "note": "why / what's included"}],
  "rate_basis": "one line on what the rates assume",
  "deliverables": [{"item": "what to deliver", "due": "when, relative to posting date", "owner": "creator|brand"}],
  "red_flags": ["..."], "questions": ["..."]}"""


def account_manager(brief: str, profile: dict) -> dict:
    """PREVIEW Account Manager: brand DM -> reply draft, rate card, deliverables checklist. Nothing is sent."""
    if ai.MOCK:
        return demo_account()
    return ai.chat_json(VOICE, (
        "You are the creator's account manager. Read this brand DM/brief. Draft the reply (in their language mix), "
        "a rate card with PHP price RANGES for each deliverable plus add-ons for usage rights and exclusivity, and a "
        "deliverables checklist with due dates relative to the posting date (brief, script approval, draft, revisions, "
        "posting, insights report). Base rates on the creator's niche and apparent size; say in rate_basis that these "
        "are starting points to adjust, not market data. Flag risky terms (usage rights, payment terms, exclusivity, "
        "unverifiable claims, disclosure).\n"
        f"Profile: {json.dumps(profile, ensure_ascii=False)}\nBrand message:\n{brief}\nReturn JSON: {ACCOUNT_SCHEMA}"))


def demo_account() -> dict:
    s = demo_sponsor()
    return {
        "brand": s["brand"], "summary": "1 TikTok reel + 3 IG stories for the new Ube Cold Foam, posted this month",
        "reply": ("Hi Kape Kalye team! Thanks for thinking of me, I'd love to feature the Ube Cold Foam. "
                  "My rates for this package: 1 TikTok reel (30-45s) ₱12,000-18,000, 3 IG stories with link "
                  "sticker ₱4,500. Paid-ad usage is +30% per 30 days. Before we lock it in: what's the timeline, "
                  "payment terms, and is there any exclusivity? I'd shoot it in my usual café-day format so it "
                  "feels natural to my audience. Salamat!"),
        "rate_card": [
            {"item": "1 TikTok reel (30-45s)", "price_php": "₱12,000-18,000", "note": "Concept, shoot, edit, 1 revision round"},
            {"item": "Cross-post to IG Reels", "price_php": "+₱5,000", "note": "Same video, native upload"},
            {"item": "3 IG stories with link sticker", "price_php": "₱4,500", "note": "Posted the same day as the reel"},
            {"item": "Paid-ad usage rights", "price_php": "+30% per 30 days", "note": "Brand runs your video as an ad"},
            {"item": "Category exclusivity", "price_php": "+20% per 30 days", "note": "No other café brands in that window"},
        ],
        "rate_basis": "Demo answer: example starting points for a mid-size PH food creator, not market data. Adjust to your audience and past deals.",
        "deliverables": [
            {"item": "Signed agreement + 50% downpayment", "due": "Before shooting", "owner": "brand"},
            {"item": "Brand brief, product and must-say list", "due": "D-10", "owner": "brand"},
            {"item": "Concept + script for approval", "due": "D-7", "owner": "creator"},
            {"item": "Draft video for review (1 revision round)", "due": "D-3", "owner": "creator"},
            {"item": "Post reel + 3 stories with #ad / Paid partnership tag", "due": "D-day", "owner": "creator"},
            {"item": "Insights report (views, reach, saves)", "due": "D+7", "owner": "creator"},
            {"item": "Final 50% payment", "due": "D+15", "owner": "brand"},
        ],
        "red_flags": s["red_flags"], "questions": s["questions_to_ask_brand"], "_demo": True,
    }


def fix_edl(bad: dict, errors: list[str], clip_info: list[dict]) -> dict | None:
    """One chance for the model to repair an EDL that failed validation. Returns None if it cannot."""
    if ai.MOCK:
        return None
    try:
        data = ai.chat_json(VOICE, [{"type": "text", "text": (
            "This edit decision list failed validation. Fix ONLY what the errors say and return the full corrected JSON, "
            "same structure, no commentary.\nErrors:\n" + "\n".join(errors[:12]) +
            "\nClips (id, duration seconds):\n" + json.dumps(clip_info) + "\nEDL:\n" + json.dumps(bad))}])
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def hook_options(clips: list[dict], current_hook: dict | None, profile: dict, n: int = 3) -> list[dict]:
    """Three alternative openings: [{clip_id, in_sec, out_sec, caption}]. clips: [{id, name, duration, transcript_segments, frames}].
    Falls back to rule-based picks (different strong-looking moments, caption from speech) if the model is unavailable."""
    def rule_based() -> list[dict]:
        picks = []
        spots = [(c, f) for c in clips for f in (0.25, 0.5, 0.75)]
        for c, f in spots:
            if len(picks) >= n:
                break
            at = round(c["duration"] * f, 2)
            if current_hook and current_hook["clip_id"] == c["id"] and abs(current_hook["in_sec"] - at) < 1.0:
                continue
            seg = next((t for t in c.get("transcript_segments", []) if t["start"] <= at <= t["end"] + 0.5), None)
            picks.append({"clip_id": c["id"], "in_sec": at, "out_sec": round(min(c["duration"], at + float(profile.get("hook_seconds", 2))), 2),
                          "caption": (seg["text"].strip() if seg else "wait for it")[:60]})
        return picks
    if ai.MOCK:
        return rule_based()
    content = [{"type": "text", "text": (
        f"Pick {n} DIFFERENT opening moments for a vertical reel (hook about {profile.get('hook_seconds', 2)}s) and write a hook caption for each. "
        f"Hook pattern: {profile.get('hook_pattern')}. Tone: {profile.get('tone_words')}. Never use: {profile.get('banned_words') or 'none'}. "
        f"Avoid the current hook: {json.dumps(current_hook)}. Return JSON "
        '{"options": [{"clip_id": "<id>", "in_sec": 0.0, "out_sec": 2.0, "caption": "..."}]}. Clips follow (frame names carry timestamps):')}]
    for c in clips:
        content.append({"type": "text", "text": f"\n--- clip_id {c['id']} ({c['duration']:.1f}s). Speech: {json.dumps(c.get('transcript_segments', [])[:30], ensure_ascii=False)}"})
        for f in c["frames"][:5]:
            content.append({"type": "text", "text": f"frame {f.stem}"})
            content.append(ai.image_part(f))
    try:
        data = ai.chat_json(VOICE + "\n" + ai.language_rule(), content)
        out = []
        by_id = {c["id"]: c for c in clips}
        for o in (data.get("options") if isinstance(data, dict) else data) or []:
            c = by_id.get(o.get("clip_id"))
            if not c:
                continue
            a = max(0.0, float(o.get("in_sec", 0)))
            b = min(c["duration"], float(o.get("out_sec", a + 2)))
            if b - a >= 0.5:
                out.append({"clip_id": c["id"], "in_sec": round(a, 2), "out_sec": round(b, 2), "caption": str(o.get("caption", ""))[:80]})
        return out[:n] or rule_based()
    except Exception:
        return rule_based()


def regen_captions(edl: dict, transcripts: dict[str, list[dict]], profile: dict) -> list[dict]:
    """New captions for the CURRENT cut, timed on the final timeline. Falls back to speech-based captions."""
    from . import edl as edlmod
    from .media import chunk_caption
    starts = edlmod.segment_starts(edl)

    def from_speech() -> list[dict]:
        caps: list[dict] = []
        for i, s in enumerate(edl["segments"]):
            speed = float(s.get("speed", 1) or 1)
            for t in transcripts.get(s["clip_id"], []):
                a, b = max(t["start"], s["in_sec"]), min(t["end"], s["out_sec"])
                if b - a < 0.3:
                    continue
                t0 = starts[i] + (a - s["in_sec"]) / speed
                for c in chunk_caption(t["text"].strip(), t0, starts[i] + (b - s["in_sec"]) / speed, 4):
                    caps.append({"id": f"c{len(caps) + 1}", "start_sec": round(c["start"], 3), "end_sec": round(c["end"], 3), "text": c["text"],
                                 "style_ref": "hook" if i == 0 and not caps else "default", "emphasis_words": []})
        return caps
    if ai.MOCK:
        return from_speech()
    segs = [{"index": i, "clip_id": s["clip_id"], "timeline_start": round(starts[i], 2), "timeline_end": round(starts[i] + edlmod.seg_duration(s), 2),
             "speech": [t for t in transcripts.get(s["clip_id"], []) if t["end"] > s["in_sec"] and t["start"] < s["out_sec"]][:12]} for i, s in enumerate(edl["segments"])]
    try:
        data = ai.chat_json(VOICE + "\n" + ai.language_rule(), [{"type": "text", "text": (
            "Write fresh on-screen captions for this cut. Timeline seconds are final video time. Match the creator's voice. Short (max ~8 words), "
            f"first caption is the hook. {'Never use emoji.' if (profile.get('caption_style') or {}).get('emoji_use') == 'none' else 'Emoji are OK sparingly.'} "
            f"Tone: {profile.get('tone_words')}. Never use: {profile.get('banned_words') or 'none'}. Return JSON "
            '{"captions": [{"start_sec": 0.0, "end_sec": 2.0, "text": "...", "emphasis": ["key word"]}]}. Shots:\n' + json.dumps(segs, ensure_ascii=False))}])
        caps = []
        for c in (data.get("captions") if isinstance(data, dict) else data) or []:
            a, b = float(c.get("start_sec", 0)), float(c.get("end_sec", 0))
            if b - a >= 0.2 and str(c.get("text", "")).strip():
                caps.append({"id": f"c{len(caps) + 1}", "start_sec": round(a, 3), "end_sec": round(b, 3), "text": str(c["text"]).strip()[:200],
                             "style_ref": "hook" if not caps else "default",
                             "emphasis_words": [w for w in (c.get("emphasis") or []) if isinstance(w, str)][:6]})
        return caps or from_speech()
    except Exception:
        return from_speech()
