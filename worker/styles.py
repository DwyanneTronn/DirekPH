"""Turn a style `config` (preset or "Your style" from a reference) into what the pipeline needs."""
from __future__ import annotations

DEFAULT = {
    "shot_seconds": 2.0,
    "caption": {"mode": "line", "font_feel": "bold", "size": "medium", "position": "center", "casing": "sentence",
                "color": "#FFFFFF", "highlight_color": "#FFD23F", "emoji_use": "some"},
    "transition": "hard_cut", "music_mood": "chill", "hook_rule": "Open on the strongest moment.",
    "grade": "none", "letterbox": False,
}


def normalise(config: dict | None) -> dict:
    """Fill gaps so a model-made config can never crash the render."""
    c = {**DEFAULT, **(config or {})}
    c["caption"] = {**DEFAULT["caption"], **((config or {}).get("caption") or {})}
    try:
        c["shot_seconds"] = max(0.6, min(6.0, float(c["shot_seconds"])))
    except (TypeError, ValueError):
        c["shot_seconds"] = DEFAULT["shot_seconds"]
    if c["grade"] not in ("none", "warm", "punchy", "film"):
        c["grade"] = "none"
    if c["transition"] not in ("hard_cut", "quick_zoom"):
        c["transition"] = "hard_cut"
    return c


def music_mood(project_mood: str, config: dict) -> str | None:
    """The user's choice wins; 'none' means no music bed at all."""
    if project_mood == "none":
        return None
    return project_mood or config.get("music_mood") or "chill"


def render_args(config: dict) -> dict:
    """Keyword arguments for direk.media.render (besides clips/edl/paths)."""
    cap = config["caption"]
    return {
        "style": {k: cap.get(k) for k in ("font_feel", "size", "position", "casing", "color", "highlight_color")},
        "grade": config["grade"],
        "letterbox": bool(config["letterbox"]),
        "punch_in": config["transition"] == "quick_zoom",
        "words_per": 1 if cap.get("mode") == "word" else None,
    }


def edit_profile(config: dict) -> dict:
    """The 'profile' dict that brain.edit_list reads."""
    return {
        "avg_shot_seconds": config["shot_seconds"],
        "caption_style": config["caption"],
        "hook_pattern": config["hook_rule"],
        "music_mood": config["music_mood"],
        "grade": config["grade"],
        "transition": config["transition"],
    }


def from_profile(profile: dict) -> dict:
    """Map the Style profile that brain.style_profile returns onto the preset config schema."""
    cs = profile.get("caption_style") or {}
    shot = float(profile.get("avg_shot_seconds") or 2.0)
    mood = (profile.get("music_mood") or "").lower()
    mood = ("upbeat" if any(w in mood for w in ("upbeat", "pop", "energ", "hype", "dance")) else
            "cinematic" if any(w in mood for w in ("cinema", "ambient", "epic", "orchestra")) else "chill")
    return normalise({
        "shot_seconds": shot,
        "caption": {**cs, "mode": "word" if shot < 1.3 else "line"},
        "transition": "quick_zoom" if shot < 1.3 else "hard_cut",
        "music_mood": mood,
        "hook_rule": profile.get("hook_pattern") or DEFAULT["hook_rule"],
        "grade": "punchy" if shot < 1.3 else "none",
    })


def load_presets_from_sql(sql_path) -> dict[str, dict]:
    """Read the seeded presets back out of the migration, so tests and the DB share one source."""
    import json
    import re
    text = open(sql_path, encoding="utf-8").read()
    found = re.findall(r"\('([a-z-]+)', '[^']+', '[^']+', \d+, '(\{.*?\})'\)", text, re.S)
    return {pid: json.loads(cfg) for pid, cfg in found}
