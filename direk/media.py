"""FFmpeg helpers: probe, keyframes, audio, and the final styled render."""
from __future__ import annotations

import json
import random
import re
from concurrent.futures import ThreadPoolExecutor
import shutil
import subprocess
from pathlib import Path

W, H = 1080, 1920
FPS = 30


def run(cmd: list[str]):
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0:
        raise RuntimeError(f"FFmpeg failed: {' '.join(cmd[:6])}...\n{p.stderr[-800:]}")
    return p.stdout


def probe(path: Path) -> dict:
    out = run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type",
               "-of", "json", str(path)])
    d = json.loads(out)
    return {"duration": float(d["format"].get("duration", 0) or 0),
            "has_audio": any(s.get("codec_type") == "audio" for s in d.get("streams", []))}


def keyframes(video: Path, out_dir: Path, every: float = 2.0, max_frames: int = 8) -> list[Path]:
    """One small JPEG every `every` seconds (capped) — what we send to Grok."""
    out_dir.mkdir(parents=True, exist_ok=True)
    dur = probe(video)["duration"] or every
    step = max(every, dur / max_frames)
    frames = []
    t = 0.2
    while t < dur and len(frames) < max_frames:
        f = out_dir / f"{video.stem}_{t:06.1f}.jpg"
        run(["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.2f}", "-i", str(video), "-frames:v", "1",
             "-vf", "scale=360:-2", "-q:v", "5", str(f)])
        if f.exists():
            frames.append(f)
        t += step
    return frames


def extract_audio(video: Path, out: Path) -> Path | None:
    if not probe(video)["has_audio"]:
        return None
    run(["ffmpeg", "-y", "-v", "error", "-i", str(video), "-vn", "-ac", "1", "-ar", "16000",
         "-b:a", "48k", str(out)])
    return out


# ------------------------------------------------------------------ captions

FONT_BY_FEEL = {
    "bold": "Inter Display Black", "clean": "Inter", "playful": "FreeSans",
    "elegant": "DejaVu Serif", "minimal": "Inter", "handwritten": "FreeSans",
}


def _ass_color(hex_color: str) -> str:
    h = (hex_color or "#FFFFFF").lstrip("#")
    if len(h) != 6:
        h = "FFFFFF"
    r, g, b = h[0:2], h[2:4], h[4:6]
    return f"&H00{b}{g}{r}".upper()


def _ts(t: float) -> str:
    t = max(0.0, t)
    return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"


def _case(text: str, casing: str) -> str:
    return {"upper": text.upper(), "lower": text.lower()}.get((casing or "").lower(), text)


def write_ass(captions: list[dict], style: dict, out: Path):
    """captions: [{start, end, text}] on the final timeline."""
    feel = (style.get("font_feel") or "bold").lower()
    font = style.get("font_name") or FONT_BY_FEEL.get(feel, "Inter")
    size = {"small": 62, "medium": 80, "large": 104}.get((style.get("size") or "medium").lower(), 80)
    pos = (style.get("position") or "center").lower()
    align, margin_v = {"top": (8, 260), "bottom": (2, 360)}.get(pos, (5, 0))
    color = _ass_color(style.get("color", "#FFFFFF"))
    hl = _ass_color(style.get("highlight_color", "#FFE14D"))
    lines = [
        "[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "WrapStyle: 0", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, "
        "Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        f"Style: Direk,{font},{size},{color},{hl},&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,6,2,"
        f"{align},80,80,{margin_v},1",
        f"Style: Hook,{font},{int(size * 1.25)},{hl},{color},&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,7,2,"
        f"5,80,80,0,1",
        "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    for c in captions:
        text = _case(str(c.get("text", "")).strip(), style.get("casing"))
        if not text:
            continue
        text = text.replace("\n", " ").replace("{", "(").replace("}", ")")
        st = "Hook" if c.get("hook") else "Direk"
        pop = r"{\fscx85\fscy85\t(0,120,\fscx100\fscy100)}"
        lines.append(f"Dialogue: 0,{_ts(c['start'])},{_ts(c['end'])},{st},,0,0,0,,{pop}{text}")
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")


def chunk_caption(text: str, start: float, end: float, words_per: int = 4) -> list[dict]:
    """Split a segment's caption into short punchy chunks across its duration."""
    words = []
    for w in text.split():                          # an emoji stays glued to the word before it
        if words and not _re.sub(_EMOJI, "", w):
            words[-1] += " " + w
        else:
            words.append(w)
    if not words:
        return []
    groups = [words[i:i + words_per] for i in range(0, len(words), words_per)]
    if len(groups) > 1 and len(groups[-1]) == 1:   # no single orphan word on screen
        last = groups.pop()
        groups[-1] += last
    chunks = [" ".join(g) for g in groups]
    span = (end - start) / len(chunks)
    return [{"start": start + i * span, "end": start + (i + 1) * span, "text": c} for i, c in enumerate(chunks)]


# ------------------------------------------------------------------ render

GRADES = {   # per-shot colour grade, applied after the crop
    "warm": "eq=saturation=1.08:contrast=1.03,colorbalance=rs=0.05:gs=0.01:bs=-0.05",
    "punchy": "eq=contrast=1.14:saturation=1.28:brightness=0.01",
    "film": "eq=contrast=1.06:saturation=0.88,colorbalance=rs=0.04:bs=-0.03",
    "bw": "hue=s=0,eq=contrast=1.1",
    "noir": "hue=s=0,eq=contrast=1.35:brightness=-0.04,vignette=PI/5",
    "vivid": "eq=saturation=1.5:contrast=1.08",
    "cool": "eq=saturation=1.05,colorbalance=rs=-0.05:bs=0.07",
    "vintage": "eq=saturation=0.75:contrast=0.95:brightness=0.03,colorbalance=rs=0.08:gs=0.02:bs=-0.08,vignette=PI/6",
    "fade": "eq=contrast=0.88:brightness=0.05:saturation=0.85",
}


def shot_filter(index: int, grade: str = "none", letterbox: bool = False, punch_in: bool = False) -> str:
    """Video filter for one shot: fill 1080x1920, optional punch-in, grade, cinematic bars."""
    zoom = ""
    if punch_in and index % 2 == 1:                     # quick zoom: every other shot is pushed in 8%
        zoom = f"crop=iw/1.08:ih/1.08,scale={W}:{H},"
    vf = (f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},{zoom}"
          f"setsar=1,fps={FPS}")
    if grade in GRADES:
        vf += "," + GRADES[grade]
    if letterbox:
        bar = int(H * 0.11)
        vf += f",drawbox=x=0:y=0:w=iw:h={bar}:color=black:t=fill,drawbox=x=0:y=ih-{bar}:w=iw:h={bar}:color=black:t=fill"
    return vf + ",format=yuv420p"


def render(edl: list[dict], clips: dict[str, Path], style: dict, work: Path, out: Path,
           music_dir: Path | None = None, music_mood: str = "", watermark: str = "", log=None,
           preset: str = "veryfast", grade: str = "none", letterbox: bool = False,
           punch_in: bool = False, words_per: int | None = None) -> dict:
    """Cut per EDL, normalise to 1080x1920, burn styled captions, add music bed.

    log: optional callable(str) that receives human-readable progress lines.
    """
    log = log or (lambda _msg: None)
    work.mkdir(parents=True, exist_ok=True)
    jobs = []                                          # (index, seg, src, start, dur, has_audio)
    for i, seg in enumerate(edl):
        src = clips.get(seg["clip"])
        if not src:
            continue
        info = probe(src)
        start = max(0.0, float(seg.get("start", 0)))
        end = min(float(seg.get("end", start + 2)), info["duration"] or start + 2)
        if end - start < 0.3:
            continue
        jobs.append((i, seg, src, start, end - start, info["has_audio"]))

    def cut(job) -> Path:
        i, seg, src, start, dur, has_audio = job
        part = work / f"part_{i:02d}.mp4"
        cmd = ["ffmpeg", "-y", "-v", "error", "-ss", f"{start:.3f}", "-t", f"{dur:.3f}", "-i", str(src)]
        if not has_audio:
            cmd += ["-f", "lavfi", "-t", f"{dur:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
        cmd += ["-map", "0:v:0", "-map", "0:a:0" if has_audio else "1:a:0",
                "-vf", shot_filter(i, grade, letterbox, punch_in), "-c:v", "libx264", "-preset", preset, "-crf", "21",
                "-c:a", "aac", "-ar", "48000", "-ac", "2", "-shortest", str(part)]
        run(cmd)
        log(f"Cut shot {i + 1}/{len(edl)}: {seg['clip']} {start:.1f}s to {start + dur:.1f}s")
        return part

    # Shots are independent: cut them in parallel, then lay captions on the timeline in order.
    with ThreadPoolExecutor(max_workers=3) as pool:
        cut_parts = list(pool.map(cut, jobs))
    parts, captions, t = [], [], 0.0
    for (i, seg, _src, _start, dur, _a), part in zip(jobs, cut_parts, strict=True):
        real = probe(part)["duration"] or dur
        captions += [dict(c, hook=(i == 0)) for c in chunk_caption(seg.get("caption", ""), t, t + real,
                                                                   words_per or (3 if i == 0 else 4))]
        parts.append(part)
        t += real
    if not parts:
        raise RuntimeError("Nothing to render: the edit list had no usable segments.")

    listfile = work / "concat.txt"
    listfile.write_text("".join(f"file '{p.resolve()}'\n" for p in parts))
    joined = work / "joined.mp4"
    run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(listfile),
         "-c", "copy", str(joined)])

    use_ass = captions_ok()
    track = pick_music(music_dir, music_mood)
    cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(joined)]
    if track:
        cmd += ["-stream_loop", "-1", "-i", str(track)]
    if use_ass:
        ass = work / "captions.ass"
        write_ass(captions, style, ass)
        vfilter = f"[0:v]ass={ass.as_posix()}"
        if watermark:
            vfilter += (f",drawtext=text='{watermark}':fontcolor=white@0.8:fontsize=34:"
                        f"x=(w-text_w)/2:y=h-110")
        vfilter += "[vo]"
    else:
        # This ffmpeg can't burn ASS (no libass): render each caption to a PNG and overlay it in time.
        overlays = caption_pngs(captions, style, work / "caps", watermark)
        first = 2 if track else 1
        for o in overlays:
            cmd += ["-i", str(o["png"])]
        chain, last = [], "0:v"
        for i, o in enumerate(overlays):
            enable = "" if o["start"] is None else f":enable='between(t,{o['start']:.3f},{o['end']:.3f})'"
            chain.append(f"[{last}][{first + i}:v]overlay=0:0{enable}[c{i}]")
            last = f"c{i}"
        chain.append(f"[{last}]format=yuv420p[vo]")
        vfilter = ";".join(chain)
    log(f"Captions styled: {len([c for c in captions if c['text']])} lines, "
        f"{style.get('font_feel', 'bold')} / {style.get('casing', 'sentence')} case / "
        f"{style.get('position', 'center')}, highlight {style.get('highlight_color', '#FFE14D')}")
    log(f"Music bed: {track.name} at 12% under your voice" if track else "No music in ./music, keeping original audio")
    log("Burning captions, mixing audio, loudness to -14 LUFS")
    if track:
        afilter = ("[0:a]volume=1.0[v];[1:a]volume=0.12,afade=t=out:st=" f"{max(0, t - 1.5):.2f}:d=1.5[m];"
                   "[v][m]amix=inputs=2:duration=first:dropout_transition=0,loudnorm=I=-14:TP=-1.5[a]")
    else:
        afilter = "[0:a]loudnorm=I=-14:TP=-1.5[a]"
    cmd += ["-filter_complex", f"{vfilter};{afilter}", "-map", "[vo]", "-map", "[a]"]
    cmd += ["-t", f"{t:.3f}", "-c:v", "libx264", "-preset", preset, "-crf", "20",
            "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(out)]
    run(cmd)
    return {"duration": round(t, 2), "captions": captions, "music": track.name if track else None}


def pick_music(music_dir: Path | None, mood: str) -> Path | None:
    if not music_dir or not music_dir.exists():
        return None
    tracks = sorted([p for p in music_dir.iterdir() if p.suffix.lower() in (".mp3", ".m4a", ".wav")])
    if not tracks:
        return None
    mood = (mood or "").lower()
    for p in tracks:
        if any(w and w in p.stem.lower() for w in mood.replace(",", " ").split()):
            return p
    return random.choice(tracks)


def ffmpeg_ok() -> bool:
    return bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))


def captions_ok() -> bool:
    """True if this ffmpeg can burn ASS captions (needs libass)."""
    p = subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True)
    return " ass " in p.stdout


# ------------------------------------------------------------------ captions without libass

FONT_FILES = {   # macOS system fonts by caption feel; Pillow's default font if missing
    "bold": ["/System/Library/Fonts/Supplemental/Arial Black.ttf", "/Library/Fonts/Arial Black.ttf"],
    "playful": ["/System/Library/Fonts/Supplemental/Chalkboard.ttc", "/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf"],
    "elegant": ["/System/Library/Fonts/Supplemental/Didot.ttc", "/System/Library/Fonts/Supplemental/Georgia Bold.ttf"],
    "handwritten": ["/System/Library/Fonts/Supplemental/Bradley Hand Bold.ttf", "/System/Library/Fonts/Supplemental/Chalkboard.ttc"],
    "clean": ["/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/System/Library/Fonts/Helvetica.ttc"],
    "minimal": ["/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/System/Library/Fonts/Helvetica.ttc"],
}


def _font(feel: str, size: int):
    from PIL import ImageFont
    for path in FONT_FILES.get(feel, []) + FONT_FILES["bold"] + FONT_FILES["clean"]:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default(size)


def _supports(font, text: str) -> bool:
    """False if the font would draw a missing-glyph box for any non-ASCII char (e.g. ₱ in Arial Black)."""
    try:
        tofu = font.getmask("\uffff").getbbox()
        return all(font.getmask(ch).getbbox() != tofu for ch in set(text) if ord(ch) > 127 and not ch.isspace())
    except Exception:
        return True


def _for_text(font, text: str):
    if _supports(font, text):
        return font
    for path in FONT_FILES["clean"] + ["/System/Library/Fonts/Supplemental/Arial Unicode.ttf"]:
        if Path(path).exists():
            from PIL import ImageFont
            alt = ImageFont.truetype(path, font.size)
            if _supports(alt, text):
                return alt
    return font


import re as _re

_EMOJI = _re.compile(
    "(?:[\U0001F1E6-\U0001F1FF]{2}"
    "|[\u00a9\u00ae\u203c\u2049\u2122\u2139\u2194-\u21aa\u231a-\u23ff\u24c2\u25aa-\u25fe\u2600-\u27bf"
    "\u2934\u2935\u2b05-\u2b55\u3030\u303d\u3297\u3299\U0001F000-\U0001FAFF]"
    "[\uFE0F\U0001F3FB-\U0001F3FF]*(?:\u200D[\u2600-\u27bf\U0001F000-\U0001FAFF][\uFE0F\U0001F3FB-\U0001F3FF]*)*)")
EMOJI_FONT = "/System/Library/Fonts/Apple Color Emoji.ttc"   # bitmap font: only works at 160px, so we scale it
_emoji_cache: dict = {}


def _runs(text: str) -> list[tuple[bool, str]]:
    """Split into [(is_emoji, text)] so emoji can be drawn in colour and words in the caption font."""
    out, pos = [], 0
    for m in _EMOJI.finditer(text):
        if m.start() > pos:
            out.append((False, text[pos:m.start()]))
        out.append((True, m.group()))
        pos = m.end()
    if pos < len(text):
        out.append((False, text[pos:]))
    return out


def _emoji_image(cluster: str, size: int):
    """The emoji as a size x size RGBA image, or None if no colour emoji font is installed."""
    key = (cluster, size)
    if key in _emoji_cache:
        return _emoji_cache[key]
    img = None
    try:
        from PIL import Image, ImageDraw, ImageFont
        big = Image.new("RGBA", (200, 200), (0, 0, 0, 0))
        ImageDraw.Draw(big).text((20, 10), cluster, font=ImageFont.truetype(EMOJI_FONT, 160), embedded_color=True)
        box = big.getbbox()
        if box:
            img = big.crop(box)
            scale = size / max(img.size)
            img = img.resize((max(1, int(img.width * scale)), max(1, int(img.height * scale))), Image.LANCZOS)
    except Exception:
        img = None
    _emoji_cache[key] = img
    return img


def _width(draw, text: str, font) -> float:
    w = 0.0
    for is_emoji, run in _runs(text):
        if is_emoji:
            w += font.size * 1.05 if _emoji_image(run, 8) else 0
        else:
            w += draw.textlength(run, font=_for_text(font, run))
    return w


def _wrap(draw, text: str, font, max_w: int) -> list[str]:
    lines, cur = [], ""
    for w in text.split():
        trial = f"{cur} {w}".strip()
        if _width(draw, trial, font) <= max_w or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    return lines + ([cur] if cur else [])


def text_png(text: str, out: Path, font, color: str, y_anchor: str, margin_v: int = 0, stroke: int = 7,
             emph: set[str] | None = None, emph_color: str | None = None, box: bool = False, shadow: bool = True,
             cx: float | None = None, cy: float | None = None):
    """Full-frame transparent PNG with centred text. Emoji are drawn in full colour.

    emph: lower-cased words (no punctuation) to draw in emph_color. box: dark rounded plate behind the text.
    """
    from PIL import Image, ImageDraw
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    lines = _wrap(d, text, font, W - 160)
    lh = int(font.size * 1.18)
    block = lh * len(lines)
    y = {"top": 260, "bottom": H - 360 - block}.get(y_anchor, (H - block) // 2) + margin_v
    if cy is not None:                                  # free placement: (cx, cy) is the centre of the text block
        y = int(cy * H - block / 2)
    mid = (cx if cx is not None else 0.5) * W
    if box and lines:
        widest = max(_width(d, ln, font) for ln in lines)
        pad = int(font.size * 0.3)
        d.rounded_rectangle((mid - widest / 2 - pad, y - pad // 2, mid + widest / 2 + pad, y + block + pad // 2),
                            radius=int(font.size * 0.3), fill=(0, 0, 0, 170))
    emph = emph or set()
    for ln in lines:
        x = max(10, min(W - 10 - _width(d, ln, font), mid - _width(d, ln, font) / 2))
        for token in re.split(r"(\s+)", ln):
            if not token:
                continue
            key = re.sub(r"[^\w'’-]", "", token).lower()
            fill = emph_color if (emph_color and key and key in emph) else color
            for is_emoji, run in _runs(token):
                if is_emoji:
                    em = _emoji_image(run, int(font.size * 1.05))
                    if em:
                        if shadow:
                            sh = Image.new("RGBA", em.size, (0, 0, 0, 0))
                            sh.putalpha(em.getchannel("A").point(lambda a: int(a * 0.45)))
                            img.alpha_composite(sh, (int(x) + 4, int(y + font.size * 0.05) + 6))
                        img.alpha_composite(em, (int(x), int(y + font.size * 0.05)))
                        x += font.size * 1.05
                    continue
                f = _for_text(font, run)
                if shadow:
                    d.text((x + 4, y + 6), run, font=f, fill=(0, 0, 0, 110), stroke_width=stroke, stroke_fill=(0, 0, 0, 110))
                d.text((x, y), run, font=f, fill=fill, stroke_width=stroke, stroke_fill="black")
                x += d.textlength(run, font=f)
        y += lh
    img.save(out)


def caption_pngs(captions: list[dict], style: dict, out_dir: Path, watermark: str = "") -> list[dict]:
    out_dir.mkdir(parents=True, exist_ok=True)
    feel = (style.get("font_feel") or "bold").lower()
    size = {"small": 62, "medium": 80, "large": 104}.get((style.get("size") or "medium").lower(), 80)
    pos = (style.get("position") or "center").lower()
    color = style.get("color") or "#FFFFFF"
    hl = style.get("highlight_color") or "#FFE14D"
    body, hook = _font(feel, size), _font(feel, int(size * 1.25))
    res = []
    for i, c in enumerate(captions):
        text = _case(str(c.get("text", "")).strip(), style.get("casing"))
        if not text:
            continue
        png = out_dir / f"cap_{i:03d}.png"
        is_hook = c.get("hook")
        text_png(text, png, hook if is_hook else body, hl if is_hook else color, "center" if is_hook else pos)
        res.append({"png": png, "start": c["start"], "end": c["end"]})
    if watermark:
        png = out_dir / "watermark.png"
        text_png(watermark, png, _font("clean", 34), "#FFFFFFCC", "bottom", margin_v=250, stroke=2)
        res.append({"png": png, "start": None, "end": None})
    return res
