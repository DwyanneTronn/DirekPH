"""Clips + brand profile -> EDL -> finished reel. No Supabase in here, so scripts can run it alone."""
from __future__ import annotations

import subprocess
import time
from pathlib import Path

from direk import ai, brain, media, studio
from direk import brand as brandmod
from direk import edl as edlmod
from direk import render_edl

from . import styles


def analyse(clip_paths: list[Path], work: Path, say) -> list[dict]:
    n = len(clip_paths)
    say(f"Reading {n} clip{'s' if n != 1 else ''}, finding keyframes…", 8)
    out = []
    for i, p in enumerate(clip_paths):
        a = studio.analyse_clip(p, work / f"frames_{p.stem}")
        out.append(a)
        spoke = bool(a["transcript"].strip())
        say(f"Transcribing {p.name}: " + (f"“{a['transcript'][:50].strip()}…”" if spoke else "no speech, will cut on visuals"),
            8 + int(27 * (i + 1) / n))
    return out


def plan_edl(analyses: list[dict], cfg: dict, *, title: str, length_sec: int, captions: bool, clip_ids: dict[str, str],
             mood: str, music_dir: Path | None, brand_profile_id: str | None, say) -> tuple[dict, str]:
    """The AI first cut as a validated EDL. Returns (edl, how) where how is 'ai', 'ai+repair' or 'fallback'."""
    durs = {clip_ids[a["name"]]: a["duration"] for a in analyses if a["name"] in clip_ids}
    plan = {"title": title, "length_seconds": length_sec, "hook": title, "caption_lines": [title] if title else []}
    say("Planning the cut with your style…", 38)
    how, edl = "ai", None
    try:
        legacy = brain.edit_list(plan, brandmod.edit_profile(cfg), analyses)
        edl = edlmod.from_legacy(legacy, clip_ids, clip_durations=durs, brand_profile_id=brand_profile_id,
                                 words_per=brandmod.words_per_caption(cfg), quick_zoom=cfg["pacing"]["avg_shot_sec"] < 1.3,
                                 grade=cfg["color"]["grade"])
    except Exception as exc:                                 # noqa: BLE001 - a model failure must not fail the job
        say("The AI plan failed, retrying once…", 40)
        print("edit_list failed:", exc, flush=True)
    errs = edlmod.validate(edl, durs) if edl else ["no edl"]
    if errs and edl:
        fixed = brain.fix_edl(edl, errs, [{"id": k, "duration": v} for k, v in durs.items()])
        if fixed:
            fixed = edlmod.repair(fixed, durs)
            if not edlmod.validate(fixed, durs):
                edl, errs, how = fixed, [], "ai+repair"
    if errs or not edl:
        say("Using a simple even cut because the AI plan was not usable.", 45)
        edl, how = edlmod.rule_based_cut([{"id": k, "duration": v} for k, v in durs.items()], length_sec,
                                         cfg["pacing"]["avg_shot_sec"], title=title, brand_profile_id=brand_profile_id), "fallback"
    if not captions:
        edl["captions"] = []
    elif title and edl["captions"] and edl["captions"][0].get("style_ref") != "hook":
        pass
    mood = mood or cfg["music"]["mood"]
    track = media.pick_music(music_dir, mood) if mood and mood != "none" and music_dir else None
    if track:
        edl["music"] = {"track_id": track.stem, "start_sec": 0, "volume_db": cfg["music"]["volume_db"], "duck_under_speech": True}
    return edl, how


def make_reel(clip_paths: list[Path], cfg: dict, *, title: str, length_sec: int, captions: bool, mood: str, work: Path,
              out: Path, music_dir: Path | None, say, brand_profile_id: str | None = None, edl_in: dict | None = None,
              clip_ids: dict[str, str] | None = None, voice_files: dict[str, Path] | None = None) -> dict:
    """cfg is a brand profile config. edl_in = render this exact EDL (a user edit) instead of asking the AI."""
    cfg = brandmod.normalise(cfg)
    work.mkdir(parents=True, exist_ok=True)
    clip_ids = clip_ids or {p.name: p.stem for p in clip_paths}
    by_id = {clip_ids[p.name]: p for p in clip_paths if p.name in clip_ids}
    ai_edl, how, analyses = None, "user", []
    if edl_in is None:
        analyses = analyse(clip_paths, work, say)
        ai_edl, how = plan_edl(analyses, cfg, title=title, length_sec=length_sec, captions=captions, clip_ids=clip_ids,
                               mood=mood, music_dir=music_dir, brand_profile_id=brand_profile_id, say=say)
        edl = ai_edl
        hook = edl["segments"][0]
        say(f"Found your hook at {studio.mmss(hook['in_sec'])} in {next(p.name for p in clip_paths if clip_ids[p.name] == hook['clip_id'])}", 50)
        say(f"{len(edl['segments'])} shots lined up, about {cfg['pacing']['avg_shot_sec']:.1f}s each", 55)
    else:
        edl = edl_in
        say("Rendering your edit exactly as saved…", 40)

    say(f"Rendering {len(edl['segments'])} cuts…", 60)
    if edl["captions"]:
        say(f"Adding captions ({cfg['captions']['font_family']}, {cfg['captions']['animation']})…", 70)
    t0 = time.time()
    res = render_edl.render(edl, by_id, cfg, work / "render", out, music_dir=music_dir, voice_files=voice_files)
    render_s = time.time() - t0
    if edl["grade"] != "none" or cfg["color"]["grade"] != "none":
        say(f"Colour grade: {edl['grade'] if edl['grade'] != 'none' else cfg['color']['grade']}", 90)

    source = sum(media.probe(p)["duration"] for p in clip_paths)
    cut = max(0.0, source - res["duration"])
    thumb = out.with_suffix(".jpg")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "1", "-i", str(out), "-frames:v", "1", "-vf", "scale=540:-2", str(thumb)], check=False)
    say(f"Done: {res['duration']:.0f}s reel, cut {cut:.0f}s of dead air", 96)
    first = edl["segments"][0]
    first_cap = next((c["text"] for c in edl["captions"] if c.get("style_ref") == "hook"), "")
    name_of = {v: k for k, v in clip_ids.items()}
    return {"duration": res["duration"], "hook": {"clip": name_of.get(first["clip_id"], first["clip_id"]), "start": first["in_sec"], "caption": first_cap},
            "seconds_cut": round(cut, 1), "clips_used": len({s["clip_id"] for s in edl["segments"]}), "clips_total": len(clip_paths),
            "shots": len(edl["segments"]), "music": res["music"], "thumb": thumb if thumb.exists() else None,
            "ai_edl": ai_edl, "final_edl": edl, "analyses": analyses, "plan_how": how, "render_seconds": round(render_s, 2)}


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
