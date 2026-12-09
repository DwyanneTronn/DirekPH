"""Brand profile analysis. Measured numbers are tested offline; the vision call is tested live when a key is set."""
import json
import os
from pathlib import Path

import pytest

from direk import ai, analyze, brand

ROOT = Path(__file__).resolve().parent.parent
STYLE = ROOT / "samples" / "style"
TRUTH = json.loads((STYLE / "truth.json").read_text())


@pytest.mark.parametrize("name", list(TRUTH))
def test_shot_length_is_measured_exactly(name):
    shots = [s for s in analyze.shot_lengths(STYLE / f"{name}.mp4") if s >= 0.35]
    assert abs(sorted(shots)[len(shots) // 2] - TRUTH[name]["avg_shot_sec"]) < 0.3


def fake_measured(shots, text_len=10):
    return [{"name": "v.mp4", "duration": sum(shots), "frames": [], "shots": shots, "transcript": "", "words_per_sec": 0,
             "audio": {"has_audio": True, "pauses": [0.5, 0.4, 0.45, 0.5], "lufs": -20.0}}]


def test_measured_numbers_beat_the_model_guess():
    read = {"captions": {"seen_text": ["WAIT FOR IT", "NO WAY 🔥", "WILD"], "casing": "lowercase", "position": "top", "font_family": "Anton"},
            "pacing": {"avg_shot_sec": 5.0}, "evidence": {}, "confidence": {"captions.position": 0.9}}
    cfg = analyze.build_profile(fake_measured([1.0, 1.1, 0.9, 1.0, 1.2]), read)
    assert cfg["pacing"]["avg_shot_sec"] == 1.0                      # not the model's 5.0
    assert cfg["captions"]["casing"] == "UPPERCASE"                  # read from the text, not the model's "lowercase"
    assert cfg["captions"]["position"] == "top" and cfg["confidence"]["captions.position"] <= 0.8   # a guess is capped
    assert cfg["confidence"]["pacing.avg_shot_sec"] >= 0.9 and cfg["evidence"]["pacing.avg_shot_sec"].startswith("Measured")
    assert brand.validate(cfg) == []


def test_unreadable_fields_stay_default_with_low_confidence():
    cfg = analyze.build_profile(fake_measured([2.0, 2.0, 2.0]), {})
    assert cfg["captions"]["font_family"] == brand.DEFAULT["captions"]["font_family"]
    assert cfg["confidence"]["captions.font_family"] <= 0.3 and cfg["confidence"]["captions.casing"] <= 0.3
    assert brand.validate(cfg) == []


def test_bad_model_output_cannot_break_the_profile():
    read = {"captions": {"font_family": "Comic Sans", "size": "huge", "color": "red", "position": "diagonal"},
            "music": {"energy": 99}, "confidence": {"captions.color": "high"}}
    cfg = analyze.build_profile(fake_measured([2.0, 2.0]), read)
    assert brand.validate(cfg) == []


def test_from_words_demo(monkeypatch):
    monkeypatch.setattr(ai, "MOCK", True)
    cfg = analyze.profile_from_words("lowercase captions, slow, warm, chill Taglish")
    assert cfg["captions"]["casing"] == "lowercase" and cfg["pacing"]["avg_shot_sec"] == 3.0 and cfg["color"]["grade"] == "warm"
    assert cfg["confidence"]["captions.casing"] >= 0.5 and cfg["confidence"]["captions.font_family"] <= 0.2
    assert "Not mentioned" in cfg["evidence"]["captions.font_family"]
    with pytest.raises(ValueError):
        analyze.profile_from_words("  ")


def test_video_count_limits(tmp_path):
    with pytest.raises(ValueError):
        analyze.profile_from_videos([], tmp_path)
    with pytest.raises(ValueError):
        analyze.profile_from_videos([STYLE / "fast_caps.mp4"] * 6, tmp_path)


@pytest.mark.skipif(ai.MOCK or not os.getenv("RUN_LIVE"), reason="live model test: RUN_LIVE=1 with a key in worker/.env")
@pytest.mark.parametrize("name", list(TRUTH))
def test_live_profile_matches_truth(name, tmp_path):
    cfg = analyze.profile_from_videos([STYLE / f"{name}.mp4"], tmp_path)
    t = TRUTH[name]
    assert abs(cfg["pacing"]["avg_shot_sec"] - t["avg_shot_sec"]) < 0.3
    assert cfg["captions"]["casing"] == t["casing"] and cfg["captions"]["position"] == t["position"]
    assert cfg["captions"]["font_family"] == t["font_family"]
