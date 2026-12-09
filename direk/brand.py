"""Brand profiles: the schema, defaults, the 5 presets, and how a profile drives a render."""
from __future__ import annotations

import copy
import json
from pathlib import Path

import jsonschema

from . import fonts

SCHEMA = json.loads((Path(__file__).resolve().parent.parent / "schemas" / "brand_profile.schema.json").read_text())

DEFAULT: dict = {
    "captions": {"font_family": "Inter", "size": 80, "weight": 800, "casing": "normal", "position": "middle",
                 "box": False, "outline": True, "shadow": True, "color": "#FFFFFF", "highlight_color": "#FFD23F",
                 "animation": "pop", "max_words_per_line": 4, "keep_taglish_spelling": True, "emoji_use": "some"},
    "pacing": {"avg_shot_sec": 2.0, "hook_sec": 2.0, "cut_on_beat": False, "remove_pauses_over_sec": 0.7},
    "hook": {"pattern": "result first", "examples": []},
    "music": {"mood": "chill", "energy": 3, "volume_db": -18},
    "color": {"grade": "none", "saturation": 0.0, "contrast": 0.0},
    "voice": {"tone_words": [], "banned_words": []},
    "brand": {"primary_color": "#B04C2F", "secondary_color": "#E3B04B", "logo_path": None, "end_card_text": ""},
    "confidence": {},
    "evidence": {},
}

PRESETS: dict[str, dict] = {
    "Clean Vlog": {"captions": {"font_family": "Inter", "weight": 700, "casing": "normal", "position": "lower-third", "size": 64,
                                "animation": "none", "max_words_per_line": 6, "emoji_use": "none"},
                   "pacing": {"avg_shot_sec": 2.6, "hook_sec": 2.5}, "music": {"mood": "chill", "energy": 2},
                   "color": {"grade": "warm"}, "hook": {"pattern": "text-on-screen", "examples": ["a day in my life"]},
                   "voice": {"tone_words": ["calm", "friendly"]}},
    "Food Close-up": {"captions": {"font_family": "Montserrat", "weight": 800, "casing": "UPPERCASE", "position": "middle", "size": 88,
                                   "highlight_color": "#FFE14D", "animation": "pop", "max_words_per_line": 3, "emoji_use": "some"},
                      "pacing": {"avg_shot_sec": 2.2, "hook_sec": 2.0}, "music": {"mood": "chill", "energy": 3},
                      "color": {"grade": "warm", "saturation": 0.1}, "hook": {"pattern": "result first", "examples": ["rate ko 'to: 9/10"]},
                      "voice": {"tone_words": ["hungry", "playful"]}},
    "Fast Cuts": {"captions": {"font_family": "Anton", "weight": 400, "casing": "UPPERCASE", "position": "middle", "size": 112,
                               "animation": "word-by-word", "max_words_per_line": 1, "emoji_use": "some", "highlight_color": "#FF5D5D"},
                  "pacing": {"avg_shot_sec": 1.0, "hook_sec": 1.5, "cut_on_beat": True, "remove_pauses_over_sec": 0.4},
                  "music": {"mood": "upbeat", "energy": 5}, "color": {"grade": "punchy"},
                  "hook": {"pattern": "bold claim", "examples": ["wait for the end"]}, "voice": {"tone_words": ["hype", "fast"]}},
    "Cinematic": {"captions": {"font_family": "Playfair Display", "weight": 600, "casing": "normal", "position": "lower-third", "size": 56,
                               "animation": "none", "outline": False, "shadow": True, "max_words_per_line": 7, "emoji_use": "none"},
                  "pacing": {"avg_shot_sec": 3.6, "hook_sec": 3.0}, "music": {"mood": "cinematic", "energy": 2, "volume_db": -16},
                  "color": {"grade": "film", "contrast": 0.08}, "hook": {"pattern": "text-on-screen", "examples": []},
                  "voice": {"tone_words": ["quiet", "moody"]}},
    "Taglish Talk": {"captions": {"font_family": "Poppins", "weight": 700, "casing": "lowercase", "position": "middle", "size": 92,
                                  "animation": "word-by-word", "max_words_per_line": 2, "keep_taglish_spelling": True, "emoji_use": "some"},
                     "pacing": {"avg_shot_sec": 1.6, "hook_sec": 2.0, "remove_pauses_over_sec": 0.4},
                     "music": {"mood": "upbeat", "energy": 3}, "color": {"grade": "none"},
                     "hook": {"pattern": "question", "examples": ["gets mo ba 'to?"]},
                     "voice": {"tone_words": ["chill", "funny", "Taglish"]}},
}


def _merge(base: dict, over: dict) -> dict:
    out = copy.deepcopy(base)
    for k, v in (over or {}).items():
        out[k] = _merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else copy.deepcopy(v)
    return out


def normalise(config: dict | None) -> dict:
    """Fill every gap with defaults and drop unknown keys, so a half-made profile is always renderable."""
    cfg = _merge(DEFAULT, config or {})
    for section, props in SCHEMA["properties"].items():
        if props.get("type") == "object" and "properties" in props and isinstance(cfg.get(section), dict):
            cfg[section] = {k: v for k, v in cfg[section].items() if k in props["properties"]}
    cfg = {k: v for k, v in cfg.items() if k in SCHEMA["properties"]}
    # anything that still violates the schema (a model's bad value) falls back to the default for that field
    for err in sorted(jsonschema.Draft7Validator(SCHEMA).iter_errors(cfg), key=lambda e: len(list(e.path)), reverse=True):
        path = list(err.path)
        if len(path) == 2 and path[0] in DEFAULT and path[1] in DEFAULT[path[0]]:
            cfg[path[0]][path[1]] = copy.deepcopy(DEFAULT[path[0]][path[1]])
        elif len(path) == 2 and path[0] in ("confidence", "evidence"):
            cfg[path[0]].pop(path[1], None)
    return cfg


def validate(config: dict) -> list[str]:
    return [f"{'/'.join(map(str, e.path)) or '(root)'}: {e.message}" for e in jsonschema.Draft7Validator(SCHEMA).iter_errors(config)]


def preset(name: str) -> dict:
    return normalise(PRESETS[name])


def all_presets() -> dict[str, dict]:
    return {n: normalise(c) for n, c in PRESETS.items()}


# ------------------------------------------------------------------ profile -> render inputs

def caption_style(cfg: dict) -> dict:
    """What media.caption rendering reads (works with the older style dict too)."""
    c = cfg["captions"]
    return {"font_family": c["font_family"], "font_feel": c["font_family"], "size": c["size"], "weight": c["weight"],
            "position": c["position"], "casing": {"normal": "sentence", "lowercase": "lower", "UPPERCASE": "upper"}[c["casing"]],
            "color": c["color"], "highlight_color": c["highlight_color"], "box": c["box"], "outline": c["outline"],
            "shadow": c["shadow"], "animation": c["animation"], "max_words": c["max_words_per_line"]}


def words_per_caption(cfg: dict) -> int:
    c = cfg["captions"]
    return 1 if c["animation"] == "word-by-word" else c["max_words_per_line"]


def edit_profile(cfg: dict) -> dict:
    """The dict brain.edit_list reads."""
    c, p, h = cfg["captions"], cfg["pacing"], cfg["hook"]
    return {"avg_shot_seconds": p["avg_shot_sec"], "hook_seconds": p["hook_sec"],
            "caption_style": {"casing": c["casing"], "emoji_use": c["emoji_use"], "max_words": c["max_words_per_line"],
                              "keep_taglish_spelling": c["keep_taglish_spelling"]},
            "hook_pattern": h["pattern"], "hook_examples": h["examples"], "music_mood": cfg["music"]["mood"],
            "grade": cfg["color"]["grade"], "tone_words": cfg["voice"]["tone_words"], "banned_words": cfg["voice"]["banned_words"]}


def from_legacy_style(style_cfg: dict) -> dict:
    """Old v1 style config (shot_seconds + caption{font_feel,...}) -> brand profile config."""
    cap = (style_cfg or {}).get("caption") or {}
    return normalise({
        "captions": {"font_family": fonts.FEEL_TO_FAMILY.get(str(cap.get("font_feel", "")).lower(), "Inter"),
                     "size": {"small": 62, "medium": 80, "large": 104}.get(cap.get("size"), 80),
                     "casing": {"upper": "UPPERCASE", "lower": "lowercase"}.get(cap.get("casing"), "normal"),
                     "position": {"top": "top", "bottom": "lower-third"}.get(cap.get("position"), "middle"),
                     "color": cap.get("color") or "#FFFFFF", "highlight_color": cap.get("highlight_color") or "#FFD23F",
                     "animation": "word-by-word" if cap.get("mode") == "word" else "pop",
                     "max_words_per_line": 1 if cap.get("mode") == "word" else 4, "emoji_use": cap.get("emoji_use") or "some"},
        "pacing": {"avg_shot_sec": float((style_cfg or {}).get("shot_seconds") or 2.0)},
        "music": {"mood": (style_cfg or {}).get("music_mood") or "chill"},
        "color": {"grade": (style_cfg or {}).get("grade") or "none"},
        "hook": {"examples": [(style_cfg or {}).get("hook_rule")] if (style_cfg or {}).get("hook_rule") else []},
    })
