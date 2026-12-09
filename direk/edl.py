"""Edit Decision List: validate, build, convert and repair. The EDL is the source of truth for every edit."""
from __future__ import annotations

import copy
import json
import re
from pathlib import Path

import jsonschema

SCHEMA = json.loads((Path(__file__).resolve().parent.parent / "schemas" / "edl.schema.json").read_text())
CANVAS = {"width": 1080, "height": 1920, "fps": 30}
_V = jsonschema.Draft7Validator(SCHEMA)


def seg_duration(seg: dict) -> float:
    """Seconds this segment takes on the final timeline."""
    return max(0.0, (float(seg["out_sec"]) - float(seg["in_sec"])) / float(seg.get("speed", 1) or 1))


def duration(edl: dict) -> float:
    return sum(seg_duration(s) for s in edl["segments"])


def segment_starts(edl: dict) -> list[float]:
    t, out = 0.0, []
    for s in edl["segments"]:
        out.append(t)
        t += seg_duration(s)
    return out


def validate(edl: dict, clip_durations: dict[str, float] | None = None) -> list[str]:
    """Schema errors plus the rules a schema cannot express. Empty list = renderable."""
    errs = [f"{'/'.join(map(str, e.path)) or '(root)'}: {e.message}" for e in _V.iter_errors(edl)]
    if errs:
        return errs
    ids = [s["id"] for s in edl["segments"]]
    if len(ids) != len(set(ids)):
        errs.append("segments: duplicate ids")
    for s in edl["segments"]:
        if s["out_sec"] - s["in_sec"] < 0.2:
            errs.append(f"segment {s['id']}: shorter than 0.2s")
        if clip_durations is not None:
            if s["clip_id"] not in clip_durations:
                errs.append(f"segment {s['id']}: unknown clip {s['clip_id']}")
            elif s["in_sec"] >= clip_durations[s["clip_id"]] - 0.05:
                errs.append(f"segment {s['id']}: starts after the clip ends")
    total = duration(edl)
    for c in edl["captions"]:
        if c["end_sec"] <= c["start_sec"]:
            errs.append(f"caption {c['id']}: ends before it starts")
        elif c["start_sec"] > total + 0.01:
            errs.append(f"caption {c['id']}: starts after the video ends")
    for o in edl.get("overlays", []):
        if o["end_sec"] <= o["start_sec"]:
            errs.append("overlay: ends before it starts")
    vids = [v["id"] for v in edl.get("voiceovers", [])]
    if len(vids) != len(set(vids)):
        errs.append("voiceovers: duplicate ids")
    for v in edl.get("voiceovers", []):
        if v["start_sec"] > total + 0.01:
            errs.append(f"voiceover {v['id']}: starts after the video ends")
        if ".." in v["path"] or v["path"].startswith("/"):
            errs.append(f"voiceover {v['id']}: bad path")
    return errs


def repair(edl: dict, clip_durations: dict[str, float] | None = None) -> dict:
    """Deterministic clean-up of small mistakes (clamp to clip length, trim captions). Never invents content."""
    e = copy.deepcopy(edl)
    e.setdefault("edl_version", 1)
    e.setdefault("canvas", dict(CANVAS))
    e.setdefault("captions", [])
    if not isinstance(e.get("grade"), str) or not re.fullmatch(r"none|warm|punchy|film|bw|vivid|cool|vintage|fade|noir|lut:[A-Za-z0-9_-]+", e["grade"]):
        e["grade"] = "none"
    keep = []
    for s in e.get("segments", []):
        cd = (clip_durations or {}).get(s.get("clip_id"))
        if clip_durations is not None and cd is None:
            continue
        s["in_sec"] = max(0.0, float(s.get("in_sec", 0)))
        s["out_sec"] = float(s.get("out_sec", s["in_sec"] + 2))
        if cd is not None:
            s["out_sec"] = min(s["out_sec"], cd)
        s["speed"] = min(2.0, max(0.5, float(s.get("speed", 1) or 1)))
        if s["out_sec"] - s["in_sec"] >= 0.2:
            keep.append(s)
    seen = set()
    for i, s in enumerate(keep):
        sid = s.get("id") or f"s{i + 1}"
        while sid in seen:
            sid += "x"
        s["id"] = sid
        seen.add(sid)
    e["segments"] = keep
    total = duration(e) if keep else 0
    caps = []
    for c in e["captions"]:
        c["start_sec"] = max(0.0, float(c.get("start_sec", 0)))
        c["end_sec"] = min(total, float(c.get("end_sec", c["start_sec"] + 1)))
        if c["end_sec"] - c["start_sec"] > 0.05:
            caps.append(c)
    e["captions"] = caps
    return e


# ------------------------------------------------------------------ builders

def build(segments: list[dict], captions: list[dict] | None = None, *, grade: str = "none", music: dict | None = None,
          overlays: list[dict] | None = None, brand_profile_id: str | None = None) -> dict:
    e = {"edl_version": 1, "canvas": dict(CANVAS), "segments": segments, "captions": captions or [], "grade": grade,
         "overlays": overlays or [], "brand_profile_id": brand_profile_id}
    if music:
        e["music"] = music
    return e


def from_legacy(legacy: list[dict], clip_ids: dict[str, str], *, grade: str = "none", words_per: int | None = None,
                quick_zoom: bool = False, music: dict | None = None, brand_profile_id: str | None = None,
                clip_durations: dict[str, float] | None = None) -> dict:
    """Old-style list [{clip(file name), start, end, caption, purpose}] -> EDL.

    clip_ids maps a file name to its clip id. Caption timing is spread across each shot, as the old renderer did.
    """
    from .media import chunk_caption
    segs, caps, t = [], [], 0.0
    for i, s in enumerate(legacy):
        cid = clip_ids.get(s.get("clip"))
        if not cid:
            continue
        a = max(0.0, float(s.get("start", 0)))
        b = float(s.get("end", a + 2))
        if clip_durations and cid in clip_durations:
            b = min(b, clip_durations[cid])
        if b - a < 0.3:
            continue
        hook = len(segs) == 0
        sid = f"s{len(segs) + 1}"
        zoom = quick_zoom and len(segs) % 2 == 1
        segs.append({"id": sid, "clip_id": cid, "in_sec": round(a, 3), "out_sec": round(b, 3), "speed": 1,
                     "crop": {"x": 0.5, "y": 0.5, "scale": 1.08 if zoom else 1}, "transition_in": "zoom" if zoom else "cut",
                     "role": "hook" if hook else "body"})
        dur = b - a
        for j, c in enumerate(chunk_caption(s.get("caption", ""), t, t + dur, words_per or (3 if hook else 4))):
            caps.append({"id": f"c{len(caps) + 1}", "start_sec": round(c["start"], 3), "end_sec": round(c["end"], 3),
                         "text": c["text"], "style_ref": "hook" if hook else "default",
                         "emphasis_words": [w for w in (s.get("emphasis") or []) if isinstance(w, str) and w][:6]})
        t += dur
    return build(segs, caps, grade=grade, music=music, brand_profile_id=brand_profile_id)


def rule_based_cut(clips: list[dict], target_sec: float, shot_sec: float, *, title: str = "",
                   brand_profile_id: str | None = None) -> dict:
    """Last-resort edit when the model fails twice: even slices spread across the clips, in order. No AI.

    clips: [{id, duration}]. Takes the middle of each clip first (usually the action), then fills round-robin.
    """
    clips = [c for c in clips if (c.get("duration") or 0) > 0.5]
    if not clips:
        raise ValueError("No usable clips.")
    shot = max(0.8, min(6.0, shot_sec))
    cursor = {c["id"]: max(0.0, c["duration"] * 0.15) for c in clips}
    segs, total, i = [], 0.0, 0
    guard = 0
    while total < target_sec * 0.97 and guard < 400:
        guard += 1
        c = clips[i % len(clips)]
        i += 1
        start = cursor[c["id"]]
        length = min(shot, c["duration"] - start)
        if length < 0.6:
            cursor[c["id"]] = 0.0
            if all(cursor[k["id"]] == 0.0 and k["duration"] < 0.6 for k in clips):
                break
            if guard > len(clips) * 30:
                break
            continue
        length = min(length, target_sec - total) if target_sec - total >= 0.6 else length
        segs.append({"id": f"s{len(segs) + 1}", "clip_id": c["id"], "in_sec": round(start, 3), "out_sec": round(start + length, 3),
                     "speed": 1, "crop": {"x": 0.5, "y": 0.5, "scale": 1}, "transition_in": "cut",
                     "role": "hook" if not segs else "body"})
        cursor[c["id"]] = start + length
        total += length
    caps = [{"id": "c1", "start_sec": 0.0, "end_sec": min(2.5, total), "text": title, "style_ref": "hook", "emphasis_words": []}] if title else []
    return build(segs, caps, brand_profile_id=brand_profile_id)


# ------------------------------------------------------------------ versions (append-only history)

def label_for(version: int, author: str) -> str:
    return f"ai_v{version}" if author == "ai" else f"user_v{version}"


def next_version(existing: list[int]) -> int:
    return (max(existing) if existing else 0) + 1


def words(text: str) -> list[str]:
    return re.findall(r"[\w'’-]+", text, flags=re.UNICODE)
