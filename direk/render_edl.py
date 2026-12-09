"""Render an EDL with FFmpeg. What the timeline edits is exactly what comes out here."""
from __future__ import annotations

import math
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from . import brand as brandmod
from . import edl as edlmod
from . import fonts, media
from .media import FPS, H, W

POSITION = {"top": "top", "middle": "center", "lower-third": "bottom"}


def segment_filter(seg: dict, grade: str, tweaks: dict) -> str:
    """One shot: fill 1080x1920, crop/zoom, speed, grade, transition. Order matters; each step is tested."""
    crop = seg.get("crop") or {}
    cx, cy, sc = float(crop.get("x", 0.5)), float(crop.get("y", 0.5)), float(crop.get("scale", 1) or 1)
    speed = float(seg.get("speed", 1) or 1)
    vf = [f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}"]
    end = seg.get("crop_end")
    if end:                                    # two keyframes: crop/zoom animates from `crop` to `crop_end` across the shot
        dur = max(0.2, float(seg["out_sec"]) - float(seg["in_sec"]))
        s0, s1 = sc, float(end.get("scale", 1) or 1)
        x0, x1 = cx, float(end.get("x", 0.5))
        y0, y1 = cy, float(end.get("y", 0.5))
        k = f"min(t/{dur:.3f},1)"
        vf.append(f"scale=w='{W}*({s0:.4f}+({s1:.4f}-{s0:.4f})*{k})':h='{H}*({s0:.4f}+({s1:.4f}-{s0:.4f})*{k})':eval=frame,"
                  f"crop={W}:{H}:x='(iw-{W})*({x0:.4f}+({x1:.4f}-{x0:.4f})*{k})':y='(ih-{H})*({y0:.4f}+({y1:.4f}-{y0:.4f})*{k})'")
    elif sc > 1.001:
        vf.append(f"crop=iw/{sc:.4f}:ih/{sc:.4f}:(iw-iw/{sc:.4f})*{cx:.4f}:(ih-ih/{sc:.4f})*{cy:.4f},scale={W}:{H}")
    if seg.get("transition_in") == "zoom":     # push in 8% over the first 0.4s
        vf.append(f"scale=w='{W}*(1+0.08*min(t/0.4,1))':h='{H}*(1+0.08*min(t/0.4,1))':eval=frame,crop={W}:{H}")
    vf.append("setsar=1")
    if abs(speed - 1) > 0.001:
        vf.append(f"setpts=(PTS-STARTPTS)/{speed:.4f}")
    vf.append(f"fps={FPS}")
    shot_grade = seg.get("grade") or grade           # a shot's own filter beats the whole-video grade
    if shot_grade in media.GRADES:
        vf.append(media.GRADES[shot_grade])
    sat, con = float(tweaks.get("saturation", 0)), float(tweaks.get("contrast", 0))
    if abs(sat) > 0.001 or abs(con) > 0.001:
        vf.append(f"eq=saturation={1 + sat:.3f}:contrast={1 + con:.3f}")
    ti = seg.get("transition_in")
    if ti == "fade":
        vf.append("fade=t=in:st=0:d=0.2")
    elif ti == "flash":
        vf.append("fade=t=in:st=0:d=0.25:color=white")
    elif ti == "dip":
        vf.append("fade=t=in:st=0:d=0.45")
    return ",".join(vf) + ",format=yuv420p"


def _atempo(speed: float, volume: float = 1.0) -> str:
    parts = []
    if abs(volume - 1) > 0.001:
        parts.append(f"volume={volume:.3f}")
    parts.append(f"atempo={speed:.4f}" if abs(speed - 1) > 0.001 else "anull")
    return ",".join(parts)


def cut_segment(seg: dict, src: Path, work: Path, grade: str, tweaks: dict, preset: str) -> Path:
    info = media.probe(src)
    start = max(0.0, float(seg["in_sec"]))
    length = min(float(seg["out_sec"]), info["duration"] or float(seg["out_sec"])) - start
    speed = float(seg.get("speed", 1) or 1)
    part = work / f"part_{seg['id']}.mp4"
    cmd = ["ffmpeg", "-y", "-v", "error", "-ss", f"{start:.3f}", "-t", f"{length:.3f}", "-i", str(src)]
    if not info["has_audio"]:
        cmd += ["-f", "lavfi", "-t", f"{length:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
    cmd += ["-map", "0:v:0", "-map", "0:a:0" if info["has_audio"] else "1:a:0",
            "-vf", segment_filter(seg, grade, tweaks), "-af", _atempo(speed, float(seg.get("volume", 1) if seg.get("volume") is not None else 1)),
            "-c:v", "libx264", "-preset", preset, "-crf", "21", "-c:a", "aac", "-ar", "48000", "-ac", "2",
            "-shortest", str(part)]
    media.run(cmd)
    return part


# ------------------------------------------------------------------ captions

def _tokens(text: str) -> list[str]:
    """Words, with an emoji staying attached to the word before it."""
    out: list[str] = []
    for w in text.split():
        if out and not media._EMOJI.sub("", w):
            out[-1] += " " + w
        else:
            out.append(w)
    return out


def _cased(text: str, casing: str) -> str:
    return text.upper() if casing == "UPPERCASE" else text.lower() if casing == "lowercase" else text


def caption_overlays(edl: dict, cfg: dict, out_dir: Path) -> list[dict]:
    """[{png, start, end}] for every caption, honouring font, casing, position, emphasis and animation."""
    out_dir.mkdir(parents=True, exist_ok=True)
    c = cfg["captions"]
    pos = POSITION[c["position"]]
    stroke = 7 if c["outline"] else 0
    res, n = [], 0

    def make(text, size, color, emph, start, end, anchor=pos, family=None, cx=None, cy=None):
        nonlocal n
        if end - start < 0.03 or not text.strip():
            return
        png = out_dir / f"cap_{n:04d}.png"
        n += 1
        media.text_png(text, png, fonts.load(family or c["font_family"], size, c["weight"]), color, anchor, stroke=stroke,
                       emph=emph, emph_color=c["highlight_color"], box=c["box"], shadow=c["shadow"], cx=cx, cy=cy)
        res.append({"png": png, "start": start, "end": end})

    for cap in edl["captions"]:
        text = _cased(cap["text"].strip(), c["casing"])
        hook = cap.get("style_ref") == "hook"
        size = int(c["size"] * (1.25 if hook else 1) * float(cap.get("size_scale", 1) or 1))
        color = cap.get("color") or (c["highlight_color"] if hook else c["color"])
        fam = cap.get("font_family")
        emph = {w.lower() for w in cap.get("emphasis_words", [])} or None
        s, e = float(cap["start_sec"]), float(cap["end_sec"])
        anchor = "center" if hook else POSITION.get(cap.get("position"), pos)
        toks = _tokens(text)
        if c["animation"] == "word-by-word" and len(toks) > 1:
            step = (e - s) / len(toks)
            for i, w in enumerate(toks):
                make(w, size, color, emph, s + i * step, s + (i + 1) * step, anchor, fam)
        elif c["animation"] == "typewriter" and len(toks) > 1:
            reveal = (e - s) * 0.6
            step = reveal / len(toks)
            for i in range(len(toks)):
                last = i == len(toks) - 1
                make(" ".join(toks[: i + 1]), size, color, emph, s + i * step, e if last else s + (i + 1) * step, anchor, fam)
        elif c["animation"] == "pop":
            small = max(8, int(size * 0.88))
            make(text, small, color, emph, s, min(e, s + 0.12), anchor, fam)
            make(text, size, color, emph, min(e, s + 0.12), e, anchor, fam)
        else:
            make(text, size, color, emph, s, e, anchor, fam)
    for o in edl.get("overlays", []):
        size = int(c["size"] * (1.6 if o["type"] == "sticker" else 0.9) * float(o.get("size_scale", 1) or 1))
        a, b = float(o["start_sec"]), float(o["end_sec"])
        where = dict(anchor=POSITION.get(o.get("position", "top"), "top"), family=o.get("font_family"))
        if o.get("x") is not None or o.get("y") is not None:
            where.update(cx=float(o.get("x", 0.5)), cy=float(o.get("y", 0.5)))
        col = o.get("color") or c["color"]
        if o.get("animation") == "pop":
            make(o["content"], max(8, int(size * 0.85)), col, None, a, min(b, a + 0.12), **where)
            make(o["content"], size, col, None, min(b, a + 0.12), b, **where)
        else:
            make(o["content"], size, col, None, a, b, **where)
    return res


# ------------------------------------------------------------------ music

def find_track(music_dir: Path | None, track_id: str | None, mood: str) -> Path | None:
    if not music_dir or not music_dir.exists():
        return None
    tracks = sorted(p for p in music_dir.iterdir() if p.suffix.lower() in (".mp3", ".m4a", ".wav"))
    for p in tracks:
        if track_id and p.stem == track_id:
            return p
    return media.pick_music(music_dir, mood) if mood and mood != "none" and tracks else None


def list_tracks(music_dir: Path) -> list[dict]:
    """Bundled tracks as [{id, mood}] (mood = first word of the file name: chill_lofi.mp3 -> chill)."""
    if not music_dir.exists():
        return []
    return [{"id": p.stem, "mood": re.split(r"[_\- ]", p.stem)[0].lower()}
            for p in sorted(music_dir.iterdir()) if p.suffix.lower() in (".mp3", ".m4a", ".wav")]


# ------------------------------------------------------------------ the render

def render(edl: dict, clips: dict[str, Path], brand_cfg: dict | None, work: Path, out: Path,
           music_dir: Path | None = None, log=None, preset: str = "veryfast", voice_files: dict[str, Path] | None = None) -> dict:
    """clips maps clip_id -> local file. Raises if the EDL is invalid (callers repair first)."""
    log = log or (lambda _m: None)
    work.mkdir(parents=True, exist_ok=True)
    errs = edlmod.validate(edl, {k: (media.probe(p)["duration"]) for k, p in clips.items()})
    if errs:
        raise ValueError("Invalid EDL: " + "; ".join(errs[:4]))
    cfg = brandmod.normalise(brand_cfg)
    grade = edl["grade"] if edl["grade"] != "none" else cfg["color"]["grade"]
    tweaks = cfg["color"]

    def cut(seg):
        log(f"Cutting {seg['id']}")
        return cut_segment(seg, clips[seg["clip_id"]], work, grade, tweaks, preset)
    with ThreadPoolExecutor(max_workers=3) as pool:
        parts = list(pool.map(cut, edl["segments"]))

    listfile = work / "concat.txt"
    listfile.write_text("".join(f"file '{p.resolve()}'\n" for p in parts))
    joined = work / "joined.mp4"
    media.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(listfile), "-c", "copy", str(joined)])
    total = media.probe(joined)["duration"]

    overlays = caption_overlays(edl, cfg, work / "caps")
    m = edl.get("music")
    track = find_track(music_dir, (m or {}).get("track_id"), "" if m is None else cfg["music"]["mood"]) if m is not None else None
    cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(joined)]
    if track:
        cmd += ["-ss", f"{float(m.get('start_sec', 0)):.2f}", "-stream_loop", "-1", "-i", str(track)]
    first = 2 if track else 1
    for o in overlays:
        cmd += ["-i", str(o["png"])]
    vos = [v for v in edl.get("voiceovers", []) if (voice_files or {}).get(v["id"])]
    vo_first = first + len(overlays)
    for v in vos:
        cmd += ["-i", str(voice_files[v["id"]])]
    chain, last = [], "0:v"
    for i, o in enumerate(overlays):
        chain.append(f"[{last}][{first + i}:v]overlay=0:0:enable='between(t,{o['start']:.3f},{o['end']:.3f})'[c{i}]")
        last = f"c{i}"
    chain.append(f"[{last}]format=yuv420p[vo]")
    if track:
        vol = 10 ** (float(m.get("volume_db", -18)) / 20)
        fade = f"afade=t=out:st={max(0, total - 1.5):.2f}:d=1.5"
        if m.get("duck_under_speech", True):
            chain.append("[0:a]asplit=2[sp][sc]")
            chain.append(f"[1:a]volume={vol:.4f},{fade}[mu]")
            chain.append("[mu][sc]sidechaincompress=threshold=0.04:ratio=10:attack=15:release=350[md]")
            chain.append("[sp][md]amix=inputs=2:duration=first:dropout_transition=0[mx]")
        else:
            chain.append(f"[1:a]volume={vol:.4f},{fade}[mu]")
            chain.append("[0:a][mu]amix=inputs=2:duration=first:dropout_transition=0[mx]")
    else:
        chain.append("[0:a]anull[mx]")
    if vos:                                      # voice-overs: delayed to their start, mixed on top of everything else
        labels = []
        for k, v in enumerate(vos):
            ms = int(float(v["start_sec"]) * 1000)
            gain = 10 ** (float(v.get("volume_db", 0)) / 20)
            chain.append(f"[{vo_first + k}:a]aresample=48000,aformat=channel_layouts=stereo,adelay={ms}|{ms},volume={gain:.4f}[vo{k}]")
            labels.append(f"[vo{k}]")
        chain.append(f"[mx]{''.join(labels)}amix=inputs={1 + len(vos)}:duration=first:dropout_transition=0:normalize=0[mx2]")
        chain.append("[mx2]loudnorm=I=-14:TP=-1.5[a]")
    else:
        chain.append("[mx]loudnorm=I=-14:TP=-1.5[a]")
    cmd += ["-filter_complex", ";".join(chain), "-map", "[vo]", "-map", "[a]", "-t", f"{total:.3f}",
            "-c:v", "libx264", "-preset", preset, "-crf", "20", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(out)]
    log(f"Burning {len(overlays)} caption images, mixing audio")
    media.run(cmd)
    return {"duration": round(total, 2), "captions": len(edl["captions"]), "music": track.name if track else None,
            "shots": len(parts), "voiceovers": len(vos)}
