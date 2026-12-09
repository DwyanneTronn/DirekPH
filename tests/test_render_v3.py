"""New editor features render for real: keyframes, per-shot volume/filter, transitions, overlays, caption overrides, voice-over."""
import subprocess
from pathlib import Path

import pytest

from direk import edl as edlmod, media, render_edl

ROOT = Path(__file__).resolve().parent.parent
CLIP = ROOT / "samples" / "clips" / "01_walk_in.mp4"
pytestmark = pytest.mark.skipif(not CLIP.exists(), reason="sample clips missing")


def base():
    return {"edl_version": 1, "canvas": {"width": 1080, "height": 1920, "fps": 30}, "grade": "none", "captions": [],
            "segments": [{"id": "a", "clip_id": "c", "in_sec": 0, "out_sec": 2.0},
                         {"id": "b", "clip_id": "c", "in_sec": 2, "out_sec": 4.0}]}


def frame(video: Path, t: float, out: Path) -> bytes:
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", str(t), "-i", str(video), "-frames:v", "1", str(out)], check=True)
    return out.read_bytes()


def mean_volume(video: Path, a: float, b: float) -> float:
    r = subprocess.run(["ffmpeg", "-v", "info", "-ss", str(a), "-t", str(b - a), "-i", str(video), "-af", "volumedetect", "-vn", "-f", "null", "-"],
                       capture_output=True, text=True)
    for line in r.stderr.splitlines():
        if "mean_volume" in line:
            return float(line.split("mean_volume:")[1].split("dB")[0])
    return -91.0


def test_schema_accepts_all_new_fields():
    e = base()
    e["segments"][0].update({"crop_end": {"x": 0.3, "y": 0.4, "scale": 1.6}, "volume": 0.5, "grade": "noir", "transition_in": "flash"})
    e["captions"] = [{"id": "c1", "start_sec": 0, "end_sec": 1, "text": "hi", "font_family": "Bangers", "color": "#FF0000", "size_scale": 1.5, "position": "top"}]
    e["overlays"] = [{"id": "o1", "type": "text", "start_sec": 0, "end_sec": 1, "content": "yo", "x": 0.2, "y": 0.8, "size_scale": 1.2, "font_family": "Lobster", "color": "#00FF00", "animation": "pop"}]
    e["voiceovers"] = [{"id": "v1", "path": "u/voiceovers/a.m4a", "start_sec": 0.5, "duration_sec": 1.0, "volume_db": 3}]
    e["grade"] = "vintage"
    assert edlmod.validate(e) == []


def test_schema_rejects_bad_new_fields():
    e = base(); e["segments"][0]["volume"] = 5
    assert edlmod.validate(e)
    e = base(); e["voiceovers"] = [{"id": "v", "path": "../x", "start_sec": 0, "duration_sec": 1}]
    assert any("bad path" in x for x in edlmod.validate(e))
    e = base(); e["overlays"] = [{"type": "text", "start_sec": 0, "end_sec": 1, "content": "x", "x": 2}]
    assert edlmod.validate(e)


def test_full_render(tmp_path):
    e = base()
    e["segments"][0].update({"crop": {"x": 0.5, "y": 0.5, "scale": 1}, "crop_end": {"x": 0.5, "y": 0.5, "scale": 2.0}})
    e["segments"][1].update({"transition_in": "flash", "grade": "bw", "volume": 0.0})
    e["captions"] = [{"id": "c1", "start_sec": 0, "end_sec": 3.9, "text": "BIG", "font_family": "Bangers", "color": "#FF0000", "size_scale": 1.5, "position": "top"}]
    e["overlays"] = [{"id": "o1", "type": "sticker", "start_sec": 0, "end_sec": 3.9, "content": "⛳", "x": 0.85, "y": 0.15, "animation": "pop"}]
    vo = tmp_path / "vo.m4a"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=500:duration=1.5", "-c:a", "aac", str(vo)], check=True)
    e["voiceovers"] = [{"id": "v1", "path": "u/vo.m4a", "start_sec": 2.2, "duration_sec": 1.5, "volume_db": 0}]
    d = media.probe(CLIP)["duration"]
    assert edlmod.validate(e, {"c": d}) == []
    out = tmp_path / "o.mp4"
    res = render_edl.render(e, {"c": CLIP}, None, tmp_path / "w", out, ROOT / "music", voice_files={"v1": vo})
    assert res["voiceovers"] == 1 and abs(res["duration"] - 4.0) < 0.3
    f0, f1 = frame(out, 0.1, tmp_path / "f0.png"), frame(out, 1.9, tmp_path / "f1.png")
    assert f0 != f1                                     # the shot animates (zoom keyframes)
    (ROOT / "data" / "v3" / "keyframe_a.png").write_bytes(f0); (ROOT / "data" / "v3" / "keyframe_b.png").write_bytes(f1)
    # shot b is muted and black-and-white; the voice-over (2.2-3.7s) is the only sound there
    assert mean_volume(out, 2.3, 3.6) > -45
    import PIL.Image as I
    frame(out, 3.0, tmp_path / "f2.png")
    img = I.open(tmp_path / "f2.png").convert("RGB")
    lower = img.crop((0, img.height // 2, img.width, img.height)).resize((20, 20))   # the red caption and sticker sit in the top half
    assert all(abs(r - g) < 14 and abs(g - b) < 14 for r, g, b in lower.get_flattened_data())     # bw: no colour left
    img.save(ROOT / "data" / "v3" / "bw_frame.png")


def test_voiceover_actually_mixed(tmp_path):
    e = base(); e["segments"][0]["volume"] = 0; e["segments"][1]["volume"] = 0
    vo = tmp_path / "vo.m4a"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=500:duration=3", "-c:a", "aac", str(vo)], check=True)
    e["voiceovers"] = [{"id": "v1", "path": "u/vo.m4a", "start_sec": 1.0, "duration_sec": 3, "volume_db": 0}]
    e["music"] = None
    out = tmp_path / "o.mp4"
    render_edl.render(e, {"c": CLIP}, None, tmp_path / "w", out, None, voice_files={"v1": vo})
    assert mean_volume(out, 0.0, 0.8) < -50            # silence before the voice-over starts
    assert mean_volume(out, 1.3, 3.5) > -35            # then the voice-over is audible
