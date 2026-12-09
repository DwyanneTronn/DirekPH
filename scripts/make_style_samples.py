#!/usr/bin/env python3
"""Make samples/style/: 3 short videos with clearly different caption styles + truth.json (what a profile should find).

Footage is generated gradients (no real people or text), so the only text on screen is the caption style being tested.
  .venv/bin/python scripts/make_style_samples.py
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from direk import brand, edl, render_edl  # noqa: E402

OUT = ROOT / "samples" / "style"
OUT.mkdir(parents=True, exist_ok=True)

SPECS = {
    "fast_caps": dict(shot=0.9, total=9.0, words=["THIS", "IS", "WILD", "🔥", "WAIT", "FOR", "IT", "NO", "WAY", "🤯"],
                      cfg={"captions": {"font_family": "Anton", "casing": "UPPERCASE", "position": "middle", "size": 120, "color": "#FFE14D",
                                        "highlight_color": "#FF5D5D", "animation": "word-by-word", "max_words_per_line": 1, "emoji_use": "lots"},
                           "music": {"mood": "upbeat", "energy": 5}}),
    "soft_lower": dict(shot=2.8, total=11.0, words=None, lines=["slow morning at the range", "just me and the quiet", "one swing at a time", "good vibes only"],
                       cfg={"captions": {"font_family": "Poppins", "casing": "lowercase", "position": "lower-third", "size": 64, "color": "#FFFFFF",
                                         "animation": "none", "max_words_per_line": 6, "emoji_use": "none"}, "music": {"mood": "chill", "energy": 2}}),
    "elegant_top": dict(shot=3.5, total=10.5, words=None, lines=["The Long Way Home", "Golden Hour, Quiet Fairway", "A Day Well Spent"],
                        cfg={"captions": {"font_family": "Playfair Display", "casing": "normal", "position": "top", "size": 72, "color": "#F5E6C8",
                                          "animation": "none", "max_words_per_line": 5, "emoji_use": "none"}, "music": {"mood": "cinematic", "energy": 2}}),
}


def footage(tmp: Path, n: int) -> Path:
    p = tmp / f"foot{n}.mp4"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"gradients=s=1080x1920:d=12:r=30:seed={n * 7}:speed=0.02:n=3",
                    "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", "12", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(p)], check=True)
    return p


def main():
    truth = {}
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        clips = {f"f{i}": footage(tmp, i) for i in range(1, 4)}
        for name, sp in SPECS.items():
            n = round(sp["total"] / sp["shot"])
            segs = [{"id": f"s{i + 1}", "clip_id": f"f{i % 3 + 1}", "in_sec": round((i // 3) * sp["shot"], 2),
                     "out_sec": round((i // 3) * sp["shot"] + sp["shot"], 2), "speed": 1, "transition_in": "cut", "role": "body"} for i in range(n)]
            caps = []
            if sp.get("words"):
                step = sp["total"] / len(sp["words"])
                caps = [{"id": f"c{i}", "start_sec": round(i * step, 2), "end_sec": round((i + 1) * step, 2), "text": w, "emphasis_words": []} for i, w in enumerate(sp["words"])]
            else:
                step = sp["total"] / len(sp["lines"])
                caps = [{"id": f"c{i}", "start_sec": round(i * step, 2), "end_sec": round((i + 1) * step - 0.2, 2), "text": w, "emphasis_words": []} for i, w in enumerate(sp["lines"])]
            e = edl.build(segs, caps)
            cfg = brand.normalise(sp["cfg"])
            render_edl.render(e, clips, cfg, tmp / f"w_{name}", OUT / f"{name}.mp4", music_dir=None)
            c = cfg["captions"]
            truth[name] = {"avg_shot_sec": sp["shot"], "casing": c["casing"], "position": c["position"], "emoji_use": c["emoji_use"],
                           "max_words_per_line": c["max_words_per_line"], "font_family": c["font_family"], "animation": c["animation"]}
            print("made", name)
    (OUT / "truth.json").write_text(json.dumps(truth, indent=2))


main()
