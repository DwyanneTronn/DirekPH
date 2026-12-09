"""Learn a creator's look from their own past videos.

Measured by code (these beat the model's guesses): shot lengths (PySceneDetect), hook length, silence/pauses,
loudness, speech density, caption casing, emoji use and words per line (from the on-screen text read off keyframes).
Read by a vision model (flagged lower confidence): font feel, caption position, colours, hook pattern, tone.

OCR note: if `pytesseract` + the tesseract binary are installed they read the on-screen text; otherwise the vision
model reads it from the same keyframes.
"""
from __future__ import annotations

import json
import re
import statistics
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from . import ai, brain, fonts, media
from . import brand as brandmod

MAX_FRAMES_PER_VIDEO = 8


# ------------------------------------------------------------------ measurements

def shot_lengths(video: Path) -> list[float]:
    """Seconds per shot, from scene-cut detection."""
    from scenedetect import ContentDetector, detect
    scenes = detect(str(video), ContentDetector(threshold=24.0, min_scene_len=8), show_progress=False)
    if not scenes:
        return [media.probe(video)["duration"]]
    return [round((e.seconds - s.seconds), 3) for s, e in scenes]


def audio_stats(video: Path) -> dict:
    """Loudness, silence share and long pauses, from FFmpeg filters."""
    info = media.probe(video)
    if not info["has_audio"]:
        return {"has_audio": False, "duration": info["duration"]}
    p = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(video), "-vn", "-af",
                        "silencedetect=noise=-35dB:d=0.35,ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True)
    err = p.stderr
    silences = [float(x) for x in re.findall(r"silence_duration: ([\d.]+)", err)]
    lufs = re.findall(r"I:\s+(-?[\d.]+) LUFS", err)
    lra = re.findall(r"LRA:\s+(-?[\d.]+) LU", err)
    return {"has_audio": True, "duration": info["duration"], "silence_total": round(sum(silences), 2),
            "silence_share": round(sum(silences) / max(info["duration"], 0.1), 3),
            "pauses": [round(s, 2) for s in silences], "lufs": float(lufs[-1]) if lufs else None,
            "lra": float(lra[-1]) if lra else None}


def evenly(frames: list[Path], n: int) -> list[Path]:
    if len(frames) <= n:
        return frames
    return [frames[round(i * (len(frames) - 1) / (n - 1))] for i in range(n)]


def measure_video(video: Path, work: Path) -> dict:
    frames = media.keyframes(video, work / video.stem, every=2.0, max_frames=12)
    shots = shot_lengths(video)
    audio = audio_stats(video)
    audio_path = media.extract_audio(video, work / f"{video.stem}.mp3") if audio["has_audio"] else None
    tr = ai.transcribe(audio_path) if audio_path else {"text": "", "segments": []}
    words = len(tr["text"].split())
    return {"name": video.name, "duration": audio["duration"], "frames": frames, "shots": shots, "audio": audio,
            "transcript": tr["text"], "words_per_sec": round(words / max(audio["duration"], 0.1), 2)}


# ------------------------------------------------------------------ the vision call

READ_SCHEMA = """{
  "captions": {
    "seen_text": ["each distinct on-screen caption you can read in the frames, exactly as written, emoji included"],
    "font_family": "one of: Inter, Poppins, Montserrat, Bebas Neue, Anton, Oswald, Playfair Display, Lora, Caveat, Pacifico, Space Grotesk, DM Sans (closest look)",
    "weight": 400-900, "position": "top | middle | lower-third", "box": true/false, "outline": true/false, "shadow": true/false,
    "color": "#RRGGBB main text colour", "highlight_color": "#RRGGBB accent/emphasis colour (or main colour if none)",
    "animation": "none | pop | word-by-word | typewriter (guess from how many words show per frame)", "size": "40-140 px at 1080 wide"
  },
  "hook": {"pattern": "question | bold claim | result first | text-on-screen", "examples": ["the opening lines you can see/read"]},
  "music": {"mood": "chill | upbeat | cinematic | none", "energy": 1-5},
  "color": {"grade": "none | warm | punchy | film"},
  "voice": {"tone_words": ["3-5 words"], "banned_words": []},
  "brand": {"primary_color": "#RRGGBB", "secondary_color": "#RRGGBB", "end_card_text": ""},
  "evidence": {"<field path e.g. captions.position>": "one short sentence on what you saw"},
  "confidence": {"<field path>": 0.0-1.0}
}"""


def read_with_vision(measured: list[dict]) -> dict:
    if ai.MOCK:
        return {"captions": {"seen_text": ["POV: BEST MEAL EVER 🤤", "RATE KO 'TO"], "font_family": "Montserrat", "weight": 800,
                             "position": "middle", "outline": True, "shadow": True, "color": "#FFFFFF", "highlight_color": "#FFD23F",
                             "animation": "pop", "size": 84},
                "hook": {"pattern": "result first", "examples": ["POV: BEST MEAL EVER"]}, "music": {"mood": "chill", "energy": 3},
                "color": {"grade": "warm"}, "voice": {"tone_words": ["chill", "deadpan"], "banned_words": []},
                "brand": {"primary_color": "#B04C2F", "secondary_color": "#E3B04B", "end_card_text": ""},
                "evidence": {"captions.position": "Demo mode: sample answer, not read from your videos."},
                "confidence": {"captions.position": 0.3}}
    content = [{"type": "text", "text": (
        "These are keyframes (about 1 per 2 seconds, in order) from a creator's own past videos, plus numbers I MEASURED. "
        "Describe their look and return JSON in exactly this shape (omit a field if you cannot tell; never invent text that is "
        "not visible):\n" + READ_SCHEMA)}]
    for v in measured:
        content.append({"type": "text", "text": (
            f"\n--- Video {v['name']}: {v['duration']:.0f}s, average shot {statistics.mean(v['shots']):.1f}s, "
            f"loudness {v['audio'].get('lufs')} LUFS. Transcript: {v['transcript'][:600] or '(none)'}")})
        for f in evenly(v["frames"], MAX_FRAMES_PER_VIDEO):
            content.append({"type": "text", "text": f"frame {f.stem}"})
            content.append(ai.image_part(f))
    data = ai.chat_json(brain.VOICE, content)
    return data if isinstance(data, dict) else {}


# ------------------------------------------------------------------ combine: measured numbers win

EMOJI = brandmod  # placeholder to keep imports tidy


def _casing(texts: list[str]) -> tuple[str, float] | None:
    letters = [t for t in texts if any(c.isalpha() for c in t)]
    if not letters:
        return None
    upper = sum(1 for t in letters if t == t.upper())
    lower = sum(1 for t in letters if t == t.lower())
    n = len(letters)
    if upper / n >= 0.7:
        return "UPPERCASE", upper / n
    if lower / n >= 0.7:
        return "lowercase", lower / n
    return "normal", max(0.5, 1 - max(upper, lower) / n)


def build_profile(measured: list[dict], read: dict) -> dict:
    """Merge the model's reading with measured numbers into one schema-valid profile with confidence + evidence."""
    cfg = brandmod.normalise({k: v for k, v in read.items() if k in ("captions", "hook", "music", "color", "voice", "brand")
                              and isinstance(v, dict)})
    conf = {k: float(v) for k, v in (read.get("confidence") or {}).items() if isinstance(v, (int, float))}
    evid = {k: str(v)[:300] for k, v in (read.get("evidence") or {}).items()}
    # everything the model guessed starts at its own confidence (default 0.5), capped at 0.8
    for section in ("captions", "hook", "music", "color", "voice", "brand"):
        for key in (read.get(section) or {}):
            if key in cfg[section] and key != "seen_text":
                path = f"{section}.{key}"
                conf[path] = min(0.8, conf.get(path, 0.5))
    # fields the model never mentioned stay at defaults with low confidence
    for section, props in brandmod.DEFAULT.items():
        if isinstance(props, dict) and section not in ("confidence", "evidence"):
            for key in props:
                conf.setdefault(f"{section}.{key}", 0.2)

    def measure(path: str, value, why: str, c: float = 0.95):
        section, key = path.split(".")
        cfg[section][key] = value
        conf[path] = c
        evid[path] = "Measured: " + why

    all_shots = [s for v in measured for s in v["shots"]]
    # one-frame flickers are detector noise, not shots
    real = [s for s in all_shots if s >= 0.35] or all_shots
    avg = statistics.median(real)
    measure("pacing.avg_shot_sec", round(max(0.5, min(8.0, avg)), 2),
            f"{len(real)} cuts across {len(measured)} video(s), median shot {avg:.2f}s (mean {statistics.mean(real):.2f}s)")
    firsts = [v["shots"][0] for v in measured if v["shots"]]
    hook = statistics.median(firsts) if firsts else 2.0
    measure("pacing.hook_sec", round(max(0.5, min(6.0, hook)), 2), f"first shot lasts {hook:.1f}s on average")
    avg_shot = max(avg, 0.1)
    cuts_per_sec = len(real) / max(sum(v["duration"] for v in measured), 1)
    cfg["pacing"]["cut_on_beat"] = cuts_per_sec > 0.9 and cfg["music"]["mood"] in ("upbeat", "cinematic")
    conf["pacing.cut_on_beat"] = 0.5
    evid["pacing.cut_on_beat"] = f"Guess from {cuts_per_sec:.2f} cuts per second and the music mood."

    pauses = [p for v in measured for p in v["audio"].get("pauses", [])]
    if any(v["audio"].get("has_audio") for v in measured):
        remove = 0.4 if pauses and statistics.median(pauses) < 0.7 and len(pauses) > 3 else 0.7
        measure("pacing.remove_pauses_over_sec", remove, f"{len(pauses)} pauses found, median {statistics.median(pauses) if pauses else 0:.2f}s", 0.7)

    lufs = [v["audio"]["lufs"] for v in measured if v["audio"].get("lufs") is not None]
    if lufs and not (read.get("music") or {}).get("energy"):
        energy = 1 if statistics.mean(lufs) < -26 else 2 if statistics.mean(lufs) < -20 else 3 if statistics.mean(lufs) < -15 else 4
        measure("music.energy", energy, f"average loudness {statistics.mean(lufs):.1f} LUFS and {cuts_per_sec:.2f} cuts/s", 0.6)
    if cuts_per_sec > 1.1 and cfg["music"]["energy"] < 4 and (read.get("music") or {}).get("energy") is None:
        cfg["music"]["energy"] = 4
    cfg["music"]["volume_db"] = -18 if cfg["music"]["energy"] <= 3 else -15
    conf["music.volume_db"] = 0.3

    texts = [str(t) for t in ((read.get("captions") or {}).get("seen_text") or []) if str(t).strip()]
    if texts:
        cs = _casing(texts)
        if cs:
            measure("captions.casing", cs[0], f"{len(texts)} captions read, {cs[1]:.0%} are {cs[0]}", min(0.95, 0.5 + 0.1 * len(texts)))
        wpl = round(statistics.mean(len(t.split()) for t in texts))
        measure("captions.max_words_per_line", max(1, min(8, wpl)), f"average {statistics.mean(len(t.split()) for t in texts):.1f} words per caption",
                min(0.9, 0.4 + 0.1 * len(texts)))
        emojis = sum(len(brandmod_emoji(t)) for t in texts)
        use = "none" if emojis == 0 else "lots" if emojis / len(texts) >= 0.7 else "some"
        measure("captions.emoji_use", use, f"{emojis} emoji across {len(texts)} captions", min(0.9, 0.4 + 0.1 * len(texts)))
        if cfg["captions"]["max_words_per_line"] == 1 and cfg["captions"]["animation"] in ("none", "pop"):
            cfg["captions"]["animation"] = "word-by-word"
            evid["captions.animation"] = "Captions show one word at a time."
    else:
        for path in ("captions.casing", "captions.max_words_per_line", "captions.emoji_use"):
            conf[path] = 0.2
            evid.setdefault(path, "No on-screen captions were readable, so this is a default.")
    cfg["confidence"], cfg["evidence"] = conf, evid
    return brandmod.normalise(cfg) | {"confidence": conf, "evidence": evid}


def brandmod_emoji(text: str) -> list[str]:
    return [m.group() for m in media._EMOJI.finditer(text)]


def profile_from_videos(videos: list[Path], work: Path, say=lambda *_: None) -> dict:
    """1-5 of the creator's own videos -> brand profile config (with confidence + evidence)."""
    if not 1 <= len(videos) <= 5:
        raise ValueError("Use between 1 and 5 videos.")
    work.mkdir(parents=True, exist_ok=True)
    say(f"Measuring {len(videos)} video{'s' if len(videos) != 1 else ''}: cuts, sound, speech…", 15)
    with ThreadPoolExecutor(max_workers=min(3, len(videos))) as pool:
        measured = list(pool.map(lambda v: measure_video(v, work), videos))
    say("Reading the captions and colours…", 55)
    read = read_with_vision(measured)
    say("Putting your style card together…", 85)
    cfg = build_profile(measured, read)
    errs = brandmod.validate(cfg)
    if errs:
        raise RuntimeError("Profile did not validate: " + "; ".join(errs[:3]))
    return cfg


# ------------------------------------------------------------------ from words

WORDS_SCHEMA = READ_SCHEMA.replace('"seen_text": ["each distinct on-screen caption you can read in the frames, exactly as written, emoji included"],', "")


def profile_from_words(text: str) -> dict:
    """A short description ('lowercase captions, slow, warm, chill Taglish') -> profile. Unknown fields keep defaults
    with low confidence."""
    text = text.strip()
    if len(text) < 3:
        raise ValueError("Describe your style in a few words.")
    if ai.MOCK:
        data = {"captions": {"casing": "lowercase" if "lowercase" in text.lower() else "normal"}, "pacing": {"avg_shot_sec": 3.0 if "slow" in text.lower() else 1.5},
                "color": {"grade": "warm" if "warm" in text.lower() else "none"}, "evidence": {}, "confidence": {}}
    else:
        data = ai.chat_json(brain.VOICE, [{"type": "text", "text": (
            "A creator describes how their videos look and feel. Turn it into a brand profile. ONLY set fields the description "
            "actually implies; leave everything else out. Return JSON in this shape (omit fields you cannot tell):\n"
            + json.dumps({
                "captions": {"font_family": "one of " + ", ".join(fonts.FAMILY_NAMES), "weight": "300-900", "size": "40-140", "casing": "normal|lowercase|UPPERCASE",
                             "position": "top|middle|lower-third", "box": "bool", "outline": "bool", "shadow": "bool", "color": "#RRGGBB",
                             "highlight_color": "#RRGGBB", "animation": "none|pop|word-by-word|typewriter", "max_words_per_line": "1-8",
                             "keep_taglish_spelling": "bool", "emoji_use": "none|some|lots"},
                "pacing": {"avg_shot_sec": "0.5-8", "hook_sec": "0.5-6", "cut_on_beat": "bool", "remove_pauses_over_sec": "0.2-5"},
                "hook": {"pattern": "question|bold claim|result first|text-on-screen", "examples": ["short lines in their voice"]},
                "music": {"mood": "chill|upbeat|cinematic|none", "energy": "1-5", "volume_db": "-40..0"},
                "color": {"grade": "none|warm|punchy|film", "saturation": "-0.5..0.5", "contrast": "-0.5..0.5"},
                "voice": {"tone_words": ["..."], "banned_words": ["..."]},
                "brand": {"primary_color": "#RRGGBB", "secondary_color": "#RRGGBB", "end_card_text": "..."},
                "evidence": {"<field path>": "the words in the description that led to it"},
                "confidence": {"<field path>": "0-1, how directly the description states it"}})
            + "\nDescription: " + text)}])
        data = data if isinstance(data, dict) else {}
    cfg = brandmod.normalise({k: v for k, v in data.items() if k in ("captions", "pacing", "hook", "music", "color", "voice", "brand") and isinstance(v, dict)})
    stated = {f"{s}.{k}" for s in ("captions", "pacing", "hook", "music", "color", "voice", "brand") for k in (data.get(s) or {})}
    conf = {f"{s}.{k}": 0.15 for s, props in brandmod.DEFAULT.items() if isinstance(props, dict) and s not in ("confidence", "evidence") for k in props}
    given = data.get("confidence") or {}
    for path in stated:
        v = given.get(path)
        conf[path] = max(0.3, min(0.85, float(v))) if isinstance(v, (int, float)) else 0.6
    evid = {k: str(v)[:300] for k, v in (data.get("evidence") or {}).items() if k in stated}
    for path in conf:
        if path not in stated:
            evid[path] = "Not mentioned in your description, so this is a default."
    cfg["confidence"], cfg["evidence"] = conf, evid
    errs = brandmod.validate(cfg)
    if errs:
        raise RuntimeError("Profile did not validate: " + "; ".join(errs[:3]))
    return cfg
