"""EDL tests. The sample clips are solid colours, so frame colours prove which clip/second is on screen."""
import subprocess
from pathlib import Path

import pytest

from direk import brand, edl, media, render_edl

ROOT = Path(__file__).resolve().parent.parent
CLIPS = {"a": ROOT / "samples/clips/01_walk_in.mp4", "b": ROOT / "samples/clips/02_menu.mp4"}
MUSIC = ROOT / "music"


def px(video: Path, t: float) -> tuple[int, int, int]:
    """Colour of a pixel near the top-left corner (away from centred captions) at time t."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.2f}", "-i", str(video), "-frames:v", "1", "-vf", "crop=4:4:10:10,scale=1:1",
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    return tuple(raw[:3])


def close(c1, c2, tol=40):
    return all(abs(x - y) <= tol for x, y in zip(c1, c2))


def seg(i, clip, a, b, **kw):
    return {"id": f"s{i}", "clip_id": clip, "in_sec": a, "out_sec": b, **kw}


@pytest.fixture(scope="module")
def durs():
    return {k: media.probe(v)["duration"] for k, v in CLIPS.items()}


def make(tmp_path, e, name="o", cfg=None):
    out = tmp_path / f"{name}.mp4"
    r = render_edl.render(e, CLIPS, cfg or brand.preset("Clean Vlog"), tmp_path / f"w_{name}", out, MUSIC)
    return out, r


def test_schema_accepts_valid_and_rejects_bad(durs):
    ok = edl.build([seg(1, "a", 0, 2)])
    assert edl.validate(ok, durs) == []
    assert edl.validate({**ok, "edl_version": 2})
    assert edl.validate(edl.build([seg(1, "a", 0, 2, speed=3)]))
    assert edl.validate(edl.build([seg(1, "zzz", 0, 2)]), durs)
    assert edl.validate(edl.build([seg(1, "a", 0, 2), seg(1, "b", 0, 2)]))          # duplicate ids


def test_repair_makes_model_output_renderable(durs):
    bad = {"segments": [seg(1, "a", -3, 99, speed=9), seg(2, "ghost", 0, 2)], "captions": [{"id": "c", "start_sec": 0, "end_sec": 999, "text": "x"}], "grade": "??"}
    fixed = edl.repair(bad, durs)
    assert edl.validate(fixed, durs) == []
    assert len(fixed["segments"]) == 1 and fixed["grade"] == "none"


def test_rule_based_fallback_is_valid(durs):
    e = edl.rule_based_cut([{"id": k, "duration": v} for k, v in durs.items()], 8, 1.5, title="hi")
    assert edl.validate(e, durs) == [] and 6 <= edl.duration(e) <= 9


def test_duration_matches_edl_with_speed(tmp_path):
    e = edl.build([seg(1, "a", 0, 2), seg(2, "b", 0, 2, speed=2), seg(3, "a", 2, 4, speed=0.5)])
    out, r = make(tmp_path, e)
    assert abs(r["duration"] - edl.duration(e)) < 0.15 and abs(media.probe(out)["duration"] - 7.0) < 0.2


def test_trim_changes_output_exactly(tmp_path):
    long = edl.build([seg(1, "a", 0, 3), seg(2, "b", 0, 3)])
    short = edl.build([seg(1, "a", 0, 3), seg(2, "b", 0, 1.5)])
    _, r1 = make(tmp_path, long, "long")
    _, r2 = make(tmp_path, short, "short")
    assert abs((r1["duration"] - r2["duration"]) - 1.5) < 0.15


def test_reorder_changes_what_is_on_screen(tmp_path):
    ab, _ = make(tmp_path, edl.build([seg(1, "a", 0, 2), seg(2, "b", 0, 2)]), "ab")
    ba, _ = make(tmp_path, edl.build([seg(1, "b", 0, 2), seg(2, "a", 0, 2)]), "ba")
    a_color, b_color = px(ab, 0.5), px(ab, 2.5)
    assert not close(a_color, b_color, 25), "sample clips must differ in colour for this test to mean anything"
    assert close(px(ba, 0.5), b_color) and close(px(ba, 2.5), a_color)


def test_caption_edit_changes_pixels(tmp_path):
    def frame(text):
        e = edl.build([seg(1, "a", 0, 2)], [{"id": "c1", "start_sec": 0, "end_sec": 2, "text": text}])
        out, _ = make(tmp_path, e, f"c_{abs(hash(text))}", brand.normalise({"captions": {"animation": "none"}}))
        f = tmp_path / f"f_{abs(hash(text))}.png"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "1", "-i", str(out), "-frames:v", "1", str(f)], check=True)
        return f.read_bytes()
    assert frame("hello golf") != frame("hello world") and frame("same") == frame("same")


def test_caption_colour_follows_profile(tmp_path):
    e = edl.build([seg(1, "a", 0, 2)], [{"id": "c1", "start_sec": 0, "end_sec": 2, "text": "WWWW"}])
    cfg = brand.normalise({"captions": {"color": "#00FF00", "animation": "none", "casing": "UPPERCASE", "outline": False, "shadow": False, "size": 140}})
    out, _ = make(tmp_path, e, "green", cfg)
    f = tmp_path / "green.png"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "1", "-i", str(out), "-frames:v", "1", "-vf", "crop=500:300:290:810,scale=1:1", str(f)], check=True)
    from PIL import Image
    r, g, b = Image.open(f).convert("RGB").getpixel((0, 0))
    assert g > r + 15 and g > b + 15, (r, g, b)


def test_music_volume_and_none(tmp_path):
    base = edl.build([seg(1, "a", 0, 3)])
    with_m = {**base, "music": {"track_id": "chill_lofi_demo", "volume_db": -12}}
    _, r1 = make(tmp_path, base, "nomusic")
    _, r2 = make(tmp_path, with_m, "music")
    assert r1["music"] is None and r2["music"] == "chill_lofi_demo.mp3"


def test_invalid_edl_is_refused(tmp_path):
    with pytest.raises(ValueError):
        render_edl.render(edl.build([seg(1, "nope", 0, 2)]), CLIPS, None, tmp_path / "w", tmp_path / "o.mp4")
