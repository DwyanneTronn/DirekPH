"""Clips + style config -> finished reel. No Supabase in here, so scripts/smoke-test.py can run it alone."""
from __future__ import annotations

import subprocess
from pathlib import Path

from direk import ai, brain, media, studio

from . import styles


def _progress(say, pct: int):
    return lambda msg: say(msg, pct)


def make_reel(clip_paths: list[Path], config: dict, *, title: str, length_sec: int, captions: bool,
              mood: str, work: Path, out: Path, music_dir: Path | None, say) -> dict:
    """say(message, progress=None) is how the director's log is fed."""
    config = styles.normalise(config)
    work.mkdir(parents=True, exist_ok=True)
    n = len(clip_paths)

    say(f"Reading {n} clip{'s' if n != 1 else ''}, finding keyframes…", 8)
    analyses = []
    for i, p in enumerate(clip_paths):
        a = studio.analyse_clip(p, work / f"frames_{p.stem}")
        analyses.append(a)
        spoke = bool(a["transcript"].strip())
        say(f"Transcribing {p.name}: " + (f"“{a['transcript'][:50].strip()}…”" if spoke else "no speech, will cut on visuals"),
            8 + int(27 * (i + 1) / n))

    say("Planning the cut with your style…", 38)
    plan = {"title": title, "length_seconds": length_sec, "hook": title,
            "caption_lines": [title] if title else []}
    edl = brain.edit_list(plan, styles.edit_profile(config), analyses)
    if not edl:
        raise RuntimeError("The editor found nothing usable in these clips.")
    if not captions:
        for seg in edl:
            seg["caption"] = ""
    hook = edl[0]
    say(f"Found your hook at {studio.mmss(hook['start'])} in {hook['clip']}", 50)
    say(f"{len(edl)} shots lined up, about {config['shot_seconds']:.1f}s each", 55)

    say(f"Rendering in {len(edl)} cuts…", 60)
    args = styles.render_args(config)
    if captions:
        say(f"Adding captions in your style ({config['caption']['font_feel']}, "
            f"{'word by word' if args['words_per'] == 1 else 'line by line'})…", 70)
    res = media.render(
        edl, {p.name: p for p in clip_paths}, args["style"], work / "render", out,
        music_dir=music_dir if mood else None, music_mood=mood or "", log=None,
        grade=args["grade"], letterbox=args["letterbox"], punch_in=args["punch_in"], words_per=args["words_per"])
    if config["grade"] != "none":
        say(f"Colour grade: {config['grade']}", 90)

    source = sum(a["duration"] for a in analyses)
    cut = max(0.0, source - res["duration"])
    thumb = out.with_suffix(".jpg")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "1", "-i", str(out), "-frames:v", "1",
                    "-vf", "scale=540:-2", str(thumb)], check=False)
    say(f"Done: {res['duration']:.0f}s reel, cut {cut:.0f}s of dead air", 96)
    return {"duration": res["duration"], "hook": {"clip": hook["clip"], "start": hook["start"],
                                                   "caption": hook.get("caption", "")},
            "seconds_cut": round(cut, 1), "clips_used": len({s["clip"] for s in edl}), "clips_total": n,
            "shots": len(edl), "music": res["music"], "thumb": thumb if thumb.exists() else None}


def match_reference(video_paths: list[Path], work: Path, say) -> dict:
    """1-3 example videos -> a 'Your style' card in the same schema as the presets."""
    work.mkdir(parents=True, exist_ok=True)
    videos = []
    for i, p in enumerate(video_paths):
        say(f"Studying reference {i + 1}/{len(video_paths)}…", 15 + 50 * i // len(video_paths))
        a = studio.analyse_clip(p, work / f"frames_{p.stem}")
        videos.append({"name": p.name, "transcript": a["transcript"], "frames": a["frames"]})
    say("Working out your pace, captions and hook…", 70)
    profile = brain.style_profile(videos)
    config = styles.from_profile(profile)
    say("Your style card is ready.", 95)
    return {"name": "Your style", "summary": profile.get("summary", ""), "config": config,
            "signature_moves": profile.get("signature_moves", []), "demo": bool(profile.get("_demo")) or ai.MOCK}
