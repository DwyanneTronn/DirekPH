#!/usr/bin/env python3
"""Run the Direk worker pipeline on ./samples with no app and no Supabase.

  .venv/bin/python scripts/smoke-test.py            # all 5 presets + reference matching (demo AI, no keys)
  .venv/bin/python scripts/smoke-test.py fast-cuts  # one preset
  .venv/bin/python scripts/smoke-test.py --live     # use the real Grok key from .env (costs a few API calls)

Outputs go to data/smoke/<preset>.mp4 and are checked with ffprobe (1080x1920, sensible length).
"""
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
LIVE = "--live" in sys.argv
if not LIVE:
    os.environ["DIREK_MOCK"] = "1"

from worker import env  # noqa: E402

env.load()

from direk import ai, brand, media  # noqa: E402
from worker import pipeline, styles  # noqa: E402

OUT = ROOT / "data" / "smoke"
CLIPS = [ROOT / "samples" / "clips" / n for n in ("01_walk_in.mp4", "02_menu.mp4", "03_first_bite.mp4")]
REFERENCE = ROOT / "samples" / "past" / "past_1.mp4"


def say(msg, pct=None):
    print(f"    {'' if pct is None else f'{pct:>3}% '}{msg}")


def check(path: Path, lo: float, hi: float):
    info = media.probe(path)
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                          "-of", "csv=p=0:s=x", str(path)], capture_output=True, text=True).stdout.strip()
    assert out == "1080x1920", f"{path.name}: expected 1080x1920, got {out}"
    assert lo <= info["duration"] <= hi, f"{path.name}: {info['duration']:.1f}s outside {lo}-{hi}s"
    assert info["has_audio"], f"{path.name}: no audio"
    return info["duration"], out


def main():
    for p in CLIPS + [REFERENCE]:
        assert p.exists(), f"Missing sample {p}. Run scripts/make_samples.sh or add your own to samples/."
    presets = styles.load_presets_from_sql(ROOT / "supabase" / "migrations" / "0001_init.sql")
    assert len(presets) == 5, f"expected 5 presets in the migration, found {len(presets)}"
    wanted = [a for a in sys.argv[1:] if not a.startswith("--")] or list(presets)
    print(f"AI: {'DEMO (canned answers)' if ai.MOCK else ai.MODEL}   presets: {', '.join(wanted)}\n")

    OUT.mkdir(parents=True, exist_ok=True)
    failures = []
    for pid in wanted:
        print(f"[{pid}]")
        t0 = time.time()
        try:
            res = pipeline.make_reel(CLIPS, brand.from_legacy_style(presets[pid]), title="Sunday brunch at the new café", length_sec=15,
                                     captions=True, mood="chill", work=OUT / f"work_{pid}", out=OUT / f"{pid}.mp4",
                                     music_dir=ROOT / "music", say=say)
            dur, size = check(OUT / f"{pid}.mp4", 5, 22)
            print(f"  OK  {dur:.1f}s {size}, {res['shots']} shots, hook at {res['hook']['start']}s, "
                  f"{time.time() - t0:.0f}s to render\n")
        except Exception as exc:                       # noqa: BLE001
            failures.append(pid)
            print(f"  FAIL {exc}\n")

    if len(wanted) == len(presets):
        print("[reference style]")
        try:
            card = pipeline.match_reference([REFERENCE], OUT / "work_ref", say)
            cfg = card["config"]
            assert {"shot_seconds", "caption", "transition", "music_mood", "hook_rule", "grade"} <= set(cfg)
            print(f"  OK  card: {card['summary'][:60]!r}, shot {cfg['shot_seconds']}s, grade {cfg['grade']}\n")
            res = pipeline.make_reel(CLIPS, brand.from_legacy_style(cfg), title="Reference test", length_sec=15, captions=True, mood="chill",
                                     work=OUT / "work_refrender", out=OUT / "reference.mp4",
                                     music_dir=ROOT / "music", say=lambda *_: None)
            dur, size = check(OUT / "reference.mp4", 5, 22)
            print(f"  OK  render with your style: {dur:.1f}s {size}\n")
        except Exception as exc:                       # noqa: BLE001
            failures.append("reference")
            print(f"  FAIL {exc}\n")

    print("PASSED" if not failures else f"FAILED: {', '.join(failures)}")
    print(f"Videos in {OUT}")
    sys.exit(1 if failures else 0)


main()
