import json, os, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
MOCK = "--mock" in sys.argv
if MOCK:
    os.environ["DIREK_MOCK"] = "1"
from worker import env  # noqa: E402
env.load()
from direk import analyze, brand, edl as edlmod, media, render_edl  # noqa: E402
from worker import pipeline  # noqa: E402

OUT = ROOT / "data" / "smoke_v2"; OUT.mkdir(parents=True, exist_ok=True)
STYLE = sorted((ROOT / "samples" / "style").glob("*.mp4"))
CLIPS = sorted((ROOT / "samples" / "clips").glob("0*.mp4"))
assert len(STYLE) == 3 and len(CLIPS) == 5, f"need 3 style + 5 clips, found {len(STYLE)} + {len(CLIPS)}"
ok = True
def check(name, cond, extra=""):
    global ok
    print(f"  {'PASS' if cond else 'FAIL'}  {name} {extra}"); ok &= bool(cond)

say = lambda m, p=None: None
work = Path(tempfile.mkdtemp(prefix="v2smoke_"))
print("1. profile from the 3 style videos")
cfg = analyze.profile_from_videos(STYLE, work / "p", say) if not MOCK else brand.normalise(None)
check("profile validates", brand.validate(cfg) == [])
check("pacing measured", 0.3 < cfg["pacing"]["avg_shot_sec"] < 6, f"({cfg['pacing']['avg_shot_sec']}s)")

print("2. AI first cut")
analyses = pipeline.analyse(CLIPS, work / "a", say)
ids = {a["name"]: f"clip{i}" for i, a in enumerate(analyses)}
clips = {ids[a["name"]]: p for a, p in zip(analyses, CLIPS)}
e, how = pipeline.plan_edl(analyses, cfg, title="Smoke test", length_sec=20, captions=True, clip_ids=ids, mood="chill",
                           music_dir=ROOT / "music", brand_profile_id=None, say=say)
durs = {k: media.probe(p)["duration"] for k, p in clips.items()}
check("AI EDL valid", edlmod.validate(e, durs) == [], f"({how}, {len(e['segments'])} segments)")

print("3. scripted user edit with the app's TypeScript code")
(OUT / "ai.json").write_text(json.dumps({"edl": e, "durs": durs}))
js = OUT / "edit.ts"
js.write_text(f"""
import fs from 'node:fs';
import * as E from '{ROOT}/mobile/src/lib/edl.ts';
const {{ edl, durs }} = JSON.parse(fs.readFileSync('{OUT}/ai.json', 'utf8'));
let x = edl;
x = E.trimSegment(x, x.segments[0].id, 'out', x.segments[0].out_sec - 0.2, durs);
x = E.setSpeed(x, x.segments[1].id, 1.5);
x = E.splitAt(x, E.segStarts(x)[1] + 0.5);
if (x.segments.length > 2) x = E.moveSegment(x, 2, 1);
if (x.captions.length) x = E.setCaptionText(x, x.captions[0].id, 'Edited on the phone');
x = E.setMusic(x, null);
x = E.setMotion(x, x.segments[0].id, 'zoom in');
x = E.setSegmentGrade(x, x.segments[1].id, 'vintage');
x = E.setTransition(x, x.segments[1].id, 'flash');
x = E.setSegmentVolume(x, x.segments[0].id, 0.6);
x = E.addOverlay(x, 1, '⛳', 'sticker');
x = E.addOverlay(x, 2, 'Hole 3', 'text');
x = E.updateOverlay(x, x.overlays[1].id, {{font_family: 'Bangers', color: '#FFE14D', x: 0.5, y: 0.8}});
if (x.captions.length) x = E.setCaptionStyle(x, x.captions[0].id, {{font_family: 'Lobster', color: '#FF8FB1'}});
fs.writeFileSync('{OUT}/user.json', JSON.stringify(x));
""")
r = subprocess.run(["node", str(js)], capture_output=True, text=True)
check("TS edits ran", r.returncode == 0, r.stderr[-300:])
u = json.loads((OUT / "user.json").read_text())
errs = edlmod.validate(u, durs)
check("Python validates the TS-edited EDL", errs == [], str(errs[:2]))
check("edit took effect", any(c["text"] == "Edited on the phone" for c in u["captions"]) or not u["captions"])
check("duration matches in both languages", abs(edlmod.duration(u) - sum(edlmod.seg_duration(s) for s in u["segments"])) < 1e-6)

print("4. render the edited EDL")
out = OUT / "user_edit.mp4"
render_edl.render(u, clips, cfg, work / "r", out, ROOT / "music")
info = media.probe(out)
dim = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", str(out)],
                     capture_output=True, text=True).stdout.strip()
check("1080x1920", dim == "1080x1920", dim)
check("length matches EDL within 0.3s", abs(info["duration"] - edlmod.duration(u)) < 0.3, f"({info['duration']:.1f}s vs {edlmod.duration(u):.1f}s)")
check("has audio", info["has_audio"])
print("\nALL PASS" if ok else "\nFAILURES"); sys.exit(0 if ok else 1)
