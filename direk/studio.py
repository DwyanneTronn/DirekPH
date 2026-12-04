"""Studio plumbing: phone-upload sessions, background render jobs with a director's log,
cover art, and the waitlist. The edit pipeline itself stays in brain.py + media.py."""
from __future__ import annotations

import json
import shutil
import sqlite3
import subprocess
import threading
import time
import uuid
from pathlib import Path

from . import ai, brain, media

VIDEO_EXT = (".mp4", ".mov", ".m4v", ".webm")
DEMO_CLIP_CAP = 10.0     # seconds per clip in demo mode, keeps a full render under ~90s


def mmss(t: float) -> str:
    return f"{int(t // 60):02d}:{int(t % 60):02d}"


# ------------------------------------------------------------------ sessions

class Sessions:
    """One folder per studio session: data/demo/sessions/<sid>/clips + meta.json."""

    def __init__(self, root: Path):
        self.root = root
        root.mkdir(parents=True, exist_ok=True)

    def create(self, demo: bool) -> str:
        # One creator per laptop for the MVP: a new session clears old raw clips (privacy).
        shutil.rmtree(self.root, ignore_errors=True)
        sid = uuid.uuid4().hex[:8]
        d = self.dir(sid)
        (d / "clips").mkdir(parents=True)
        (d / "meta.json").write_text(json.dumps({"demo": demo, "created": time.time()}))
        return sid

    def dir(self, sid: str) -> Path:
        if not sid.isalnum():
            raise KeyError(sid)
        return self.root / sid

    def meta(self, sid: str) -> dict:
        p = self.dir(sid) / "meta.json"
        if not p.exists():
            raise KeyError(sid)
        return json.loads(p.read_text())

    def add_clip(self, sid: str, filename: str, fileobj) -> dict:
        meta = self.meta(sid)
        ext = Path(filename or "clip.mp4").suffix.lower()
        if ext not in VIDEO_EXT:
            raise ValueError(f"{filename}: upload mp4 or mov videos.")
        clips = self.dir(sid) / "clips"
        n = len([p for p in clips.iterdir() if p.suffix.lower() in VIDEO_EXT])
        stem = "".join(ch for ch in Path(filename).stem[:24] if ch.isalnum() or ch in "-_") or "clip"
        dest = clips / f"{n + 1:02d}_{stem}{ext}"
        with dest.open("wb") as w:
            shutil.copyfileobj(fileobj, w)
        if meta.get("demo"):
            capped = dest.with_name(dest.stem + "_10s.mp4")
            media.run(["ffmpeg", "-y", "-v", "error", "-i", str(dest), "-t", f"{DEMO_CLIP_CAP}",
                       "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", str(capped)])
            dest.unlink()
            dest = capped.rename(dest.with_suffix(".mp4"))
        thumb = dest.with_suffix(".jpg")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "0.5", "-i", str(dest), "-frames:v", "1",
                        "-vf", "scale=270:-2", str(thumb)], capture_output=True)
        return self._clip_info(sid, dest)

    def _clip_info(self, sid: str, p: Path) -> dict:
        return {"name": p.name, "duration": round(media.probe(p)["duration"], 1),
                "thumb": f"/sessions/{sid}/{p.with_suffix('.jpg').name}",
                "url": f"/sessions/{sid}/{p.name}"}

    def clips(self, sid: str) -> list[dict]:
        self.meta(sid)
        folder = self.dir(sid) / "clips"
        return [self._clip_info(sid, p) for p in sorted(folder.iterdir()) if p.suffix.lower() in VIDEO_EXT]

    def clip_paths(self, sid: str) -> list[Path]:
        folder = self.dir(sid) / "clips"
        return [p for p in sorted(folder.iterdir()) if p.suffix.lower() in VIDEO_EXT]

    def delete_clip(self, sid: str, name: str):
        p = (self.dir(sid) / "clips" / name)
        if p.parent.resolve() == (self.dir(sid) / "clips").resolve():
            p.unlink(missing_ok=True)
            p.with_suffix(".jpg").unlink(missing_ok=True)


# ------------------------------------------------------------------ render jobs

class Job:
    def __init__(self, jid: str, work: Path):
        self.id, self.work = jid, work
        self.events: list[dict] = []
        self.result: dict | None = None
        self.error: str | None = None
        self.started = time.time()

    def log(self, msg: str, kind: str = "step"):
        self.events.append({"t": round(time.time() - self.started, 1), "kind": kind, "msg": msg})


JOBS: dict[str, Job] = {}
ANALYSIS_CACHE: dict[str, list[dict]] = {}      # sid -> analysed clips, so "New hook" skips re-analysis


def start_render(sid: str, sessions: Sessions, data: Path, music: Path, plan: dict, profile: dict,
                 avoid_hooks: list[dict] | None = None, watermark: str = "") -> Job:
    jid = time.strftime("%H%M%S") + "-" + uuid.uuid4().hex[:4]
    job = Job(jid, data / "jobs" / jid)
    JOBS[jid] = job
    threading.Thread(target=_run, args=(job, sid, sessions, music, plan, profile, avoid_hooks or [], watermark),
                     daemon=True).start()
    return job


def _run(job: Job, sid, sessions: Sessions, music, plan, profile, avoid_hooks, watermark):
    try:
        _render(job, sid, sessions, music, plan, profile, avoid_hooks, watermark)
    except Exception as e:  # surfaced in the director's log
        job.error = str(e)
        job.log(f"Stopped: {e}", "error")


def _analyse(job: Job, video: Path, frames_dir: Path) -> dict:
    info = media.probe(video)
    job.log(f"Reading {video.name} ({info['duration']:.1f}s)")
    frames = media.keyframes(video, frames_dir)
    audio = media.extract_audio(video, frames_dir / f"{video.stem}.mp3")
    if audio and not ai.MOCK:
        job.log(f"Transcribing {video.name}")
    tr = ai.transcribe(audio) if audio else {"text": "", "segments": []}
    if tr["segments"]:
        job.log(f"Heard {len(tr['segments'])} lines in {video.name}: \"{tr['text'][:60]}\"")
    return {"name": video.name, "duration": info["duration"], "frames": frames,
            "transcript": tr["text"], "transcript_segments": tr["segments"]}


def _render(job: Job, sid, sessions: Sessions, music, plan, profile, avoid_hooks, watermark):
    t0 = time.time()
    usage0 = dict(ai.USAGE)
    paths = sessions.clip_paths(sid)
    if not paths:
        raise RuntimeError("No clips yet. Upload from your phone or laptop first.")
    job.log(f"Rolling: {len(paths)} clips, target {plan.get('length_seconds', 30)}s, "
            + ("demo mode" if ai.MOCK else f"Grok {ai.MODEL}"), "start")
    frames_dir = sessions.dir(sid) / "frames"
    key = sid + ":" + ",".join(p.name for p in paths)
    clips = ANALYSIS_CACHE.get(key)
    if clips:
        job.log("Reusing clip analysis from the last cut")
    else:
        clips = [_analyse(job, p, frames_dir) for p in paths]
        if not ai.MOCK and not any(c["transcript_segments"] for c in clips):
            job.log("No speech-to-text available, captions come from your shot plan")
        ANALYSIS_CACHE[key] = clips
    job.log("Asking Grok to pick the moments" if not ai.MOCK else "Picking the moments (demo mode, no Grok call)")
    edl = brain.edit_list(plan, profile, clips, avoid_hooks)
    if not edl:
        raise RuntimeError("Grok returned an empty edit. Try again or add more clips.")
    hook = edl[0]
    job.log(f"Hook found at {mmss(float(hook.get('start', 0)))} in {hook['clip']}: \"{hook.get('caption', '')}\"", "hook")
    raw_total = sum(c["duration"] for c in clips)
    used = sum(max(0.0, float(s.get("end", 0)) - float(s.get("start", 0))) for s in edl)
    unused = max(0.0, raw_total - used)
    job.log(f"Cut {unused:.1f}s of dead air and filler (keeping {used:.1f}s of {raw_total:.1f}s raw)", "cut")

    out = job.work / "reel.mp4"
    result = media.render(edl, {p.name: p for p in paths}, profile.get("caption_style", {}), job.work / "tmp",
                          out, music, profile.get("music_mood", ""), watermark, log=job.log)
    (job.work / "edl.json").write_text(json.dumps(edl, ensure_ascii=False, indent=2))
    (job.work / "captions.srt").write_text(srt(result["captions"]), encoding="utf-8")
    shutil.rmtree(job.work / "tmp", ignore_errors=True)
    tokens = {k: ai.USAGE[k] - usage0[k] for k in ("prompt_tokens", "completion_tokens", "calls")}
    base = f"/files/{job.id}"
    job.result = {
        "job": job.id, "video": f"{base}/reel.mp4", "srt": f"{base}/captions.srt", "edl_url": f"{base}/edl.json",
        "edl": edl, "duration": result["duration"], "music": result["music"],
        "seconds_taken": round(time.time() - t0, 1), "tokens": tokens,
        "why": {"hook": {"clip": hook["clip"], "at": mmss(float(hook.get("start", 0))),
                         "caption": hook.get("caption", ""), "purpose": hook.get("purpose", "hook")},
                "raw_seconds": round(raw_total, 1), "kept_seconds": round(used, 1),
                "seconds_cut": round(unused, 1), "shots": len(edl),
                "clips_used": sorted({s["clip"] for s in edl}), "clips_total": len(paths),
                "caption_style": profile.get("caption_style", {})},
        "avoid_hooks": avoid_hooks + [{"clip": hook["clip"], "start": hook.get("start"), "end": hook.get("end")}],
    }
    job.log(f"Reel ready: {result['duration']:.1f}s, rendered in {time.time() - t0:.0f}s", "done")


def srt(caps: list[dict]) -> str:
    def ts(t):
        ms = int(round(t * 1000))
        return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"
    return "\n".join(f"{i}\n{ts(c['start'])} --> {ts(c['end'])}\n{c['text']}\n"
                     for i, c in enumerate(caps, 1) if c.get("text"))


# ------------------------------------------------------------------ cover

def make_cover(job: Job, profile: dict, plan: dict) -> dict:
    """Grok Imagine cover in the creator's style; falls back to a styled hook frame."""
    out = job.work / "cover.jpg"
    cap = profile.get("caption_style", {})
    title = plan.get("hook") or plan.get("title") or "new reel"
    if not ai.MOCK:
        prompt = (f"Vertical 9:16 social video cover for a Filipino creator. Vibe: {profile.get('summary', '')}. "
                  f"Topic: {plan.get('title', '')}. Mood: {profile.get('music_mood', '')}. "
                  f"Big bold {cap.get('casing', 'lower')}case title text reading \"{title}\" in "
                  f"{cap.get('highlight_color', '#FFD23F')} with {cap.get('color', '#FFFFFF')} accents, "
                  f"{cap.get('font_feel', 'bold')} typography, phone-shot realism, high contrast, "
                  "scroll-stopping, no logos, no watermarks.")
        try:
            out.write_bytes(ai.generate_image(prompt))
            return {"cover": f"/files/{job.id}/cover.jpg?{int(time.time())}", "source": "Grok Imagine"}
        except ai.AIError as e:
            job.log(f"Grok Imagine unavailable ({e}); using a frame from your hook instead", "error")
    txt = job.work / "cover.txt"
    txt.write_text(title.lower() if cap.get("casing") == "lower" else title)
    color = (cap.get("highlight_color") or "#FFD23F").lstrip("#")
    media.run(["ffmpeg", "-y", "-v", "error", "-ss", "0.4", "-i", str(job.work / "reel.mp4"), "-frames:v", "1",
               "-vf", f"eq=brightness=-0.08:saturation=1.2,drawbox=y=ih*0.62:w=iw:h=ih*0.2:color=black@0.45:t=fill,"
                      f"drawtext=textfile={txt}:fontcolor=0x{color}:fontsize=78:x=(w-text_w)/2:y=h*0.69",
               str(out)])
    return {"cover": f"/files/{job.id}/cover.jpg?{int(time.time())}", "source": "hook frame (demo mode)"}


# ------------------------------------------------------------------ waitlist

class Waitlist:
    def __init__(self, db: Path):
        self.db = db
        with sqlite3.connect(db) as c:
            c.execute("CREATE TABLE IF NOT EXISTS waitlist (id INTEGER PRIMARY KEY, name TEXT NOT NULL, "
                      "handle TEXT NOT NULL, content_type TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)")

    def add(self, name: str, handle: str, content_type: str) -> int:
        with sqlite3.connect(self.db) as c:
            c.execute("INSERT INTO waitlist (name, handle, content_type) VALUES (?, ?, ?)",
                      (name.strip()[:120], handle.strip()[:120], content_type.strip()[:80]))
            return c.execute("SELECT COUNT(*) FROM waitlist").fetchone()[0]

    def count(self) -> int:
        with sqlite3.connect(self.db) as c:
            return c.execute("SELECT COUNT(*) FROM waitlist").fetchone()[0]
