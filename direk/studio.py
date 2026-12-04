"""Studio plumbing: phone-upload sessions, background render jobs with a director's log,
cover art, and the waitlist. The edit pipeline itself stays in brain.py + media.py."""
from __future__ import annotations

import hashlib
import json
import platform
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
PROXY_MAX_SECONDS = 120  # outside demo mode, clips longer than this are kept as-is (render seeks into them)
# 1080-wide vertical / 1080-tall horizontal, 30 fps: phone 4K/120fps HEVC becomes light H.264 to edit.
PROXY_VF = "fps=30,scale='if(gt(iw,ih),-2,1080)':'if(gt(iw,ih),1080,-2)':flags=fast_bilinear"


def mmss(t: float) -> str:
    return f"{int(t // 60):02d}:{int(t % 60):02d}"


# ------------------------------------------------------------------ ingest (proxy) lanes

# Conversion lanes: the Mac's video engine (VideoToolbox) handles several sessions at once
# (5 x 10 s of 4K/120fps HEVC took 16.5 s together vs ~10 s each alone), so up to 4 GPU jobs run
# in parallel. Phone 4K HEVC decoding saturates every CPU core, so the CPU lane takes one job at a time.
_GPU_LANE = threading.Semaphore(4 if platform.system() == "Darwin" else 0)
_CPU_LANE = threading.Semaphore(1)


def _coded_size(path: Path) -> tuple[int, int]:
    out = media.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                     "-of", "csv=p=0", str(path)])
    w, h = (int(x) for x in out.strip().splitlines()[0].split(",")[:2])
    return w, h


def _proxy_gpu(src: Path, dst: Path, cap: float | None, has_audio: bool):
    w, h = _coded_size(src)
    # short side -> 1080, keep aspect; rotation metadata is carried over and applied downstream
    if w >= h:
        tw, th = int(round(w * 1080 / h / 2)) * 2, 1080
    else:
        tw, th = 1080, int(round(h * 1080 / w / 2)) * 2
    cmd = ["ffmpeg", "-y", "-v", "error", "-hwaccel", "videotoolbox", "-hwaccel_output_format", "videotoolbox_vld",
           "-i", str(src)]
    cmd += ["-t", f"{cap}"] if cap else []
    cmd += ["-vf", f"fps=30,scale_vt=w={tw}:h={th}", "-map", "0:v:0", "-c:v", "h264_videotoolbox", "-b:v", "8M"]
    cmd += ["-map", "0:a:0", "-c:a", "aac", "-ac", "2"] if has_audio else []
    media.run(cmd + [str(dst)])


def _proxy_cpu(src: Path, dst: Path, cap: float | None, has_audio: bool):
    cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(src)]
    cmd += ["-t", f"{cap}"] if cap else []
    cmd += ["-vf", PROXY_VF, "-map", "0:v:0", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "21"]
    cmd += ["-map", "0:a:0", "-c:a", "aac", "-ac", "2"] if has_audio else []
    media.run(cmd + [str(dst)])


def make_proxy(src: Path, dst: Path, cap: float | None, has_audio: bool, cache_dir: Path | None = None) -> str:
    """Convert to a light 1080p/30fps H.264 proxy. Returns which lane did it (for logs/tests).

    cache_dir: re-uploading the same footage (typical for demo rehearsals) reuses the earlier proxy.
    """
    key = None
    if cache_dir:
        h = hashlib.sha1(f"{src.stat().st_size}:{cap}:v1".encode())
        with src.open("rb") as f:
            h.update(f.read(4 << 20))           # first 4 MB + size identifies a phone clip well enough
        key = cache_dir / f"{h.hexdigest()}.mp4"
        if key.exists():
            shutil.copyfile(key, dst)
            return "cache"
    lane = "cpu"
    if _GPU_LANE.acquire(blocking=False):
        try:
            _proxy_gpu(src, dst, cap, has_audio)
            lane = "gpu"
        except RuntimeError:                     # no VideoToolbox / odd codec: fall back to the CPU
            pass
        finally:
            _GPU_LANE.release()
    if lane == "cpu":
        with _CPU_LANE:
            _proxy_cpu(src, dst, cap, has_audio)
    if key:
        cache_dir.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(dst, key)
    return lane


# ------------------------------------------------------------------ sessions

class Sessions:
    """One folder per studio session: data/demo/sessions/<sid>/clips + meta.json."""

    def __init__(self, root: Path):
        self.root = root
        root.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()          # uploads run in parallel; numbering must not collide
        self._next: dict[str, int] = {}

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
        stem = "".join(ch for ch in Path(filename).stem[:24] if ch.isalnum() or ch in "-_") or "clip"
        with self._lock:
            if sid not in self._next:
                self._next[sid] = len([p for p in clips.iterdir() if p.suffix.lower() in VIDEO_EXT]) + 1
            n = self._next[sid]
            self._next[sid] += 1
        # Work under temp names so the live clip list never shows a half-written clip or missing thumbnail.
        tmp = clips / f".{n:02d}.upload{ext}"
        with tmp.open("wb") as w:
            shutil.copyfileobj(fileobj, w)
        demo = meta.get("demo")
        info = media.probe(tmp)
        final = clips / f"{n:02d}_{stem}{ext}"
        if demo or info["duration"] <= PROXY_MAX_SECONDS:
            final = final.with_suffix(".mp4")
            proxy = clips / f".{n:02d}.proxy.mp4"
            try:
                make_proxy(tmp, proxy, DEMO_CLIP_CAP if demo else None, info["has_audio"], self.root.parent / "proxy_cache")
            finally:
                tmp.unlink(missing_ok=True)
            tmp = proxy
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "0.5", "-i", str(tmp), "-frames:v", "1",
                        "-vf", "scale=270:-2", str(final.with_suffix(".jpg"))], capture_output=True)
        dest = tmp.rename(final)
        try:
            CLIP_ANALYSIS[(sid, dest.name)] = analyse_clip(dest, self.dir(sid) / "frames")
        except Exception:  # noqa: BLE001 - analysis is retried at render time
            pass
        return self._clip_info(sid, dest)

    def _clip_info(self, sid: str, p: Path) -> dict:
        return {"name": p.name, "duration": round(media.probe(p)["duration"], 1),
                "thumb": f"/sessions/{sid}/{p.with_suffix('.jpg').name}",
                "url": f"/sessions/{sid}/{p.name}"}

    def clips(self, sid: str) -> list[dict]:
        self.meta(sid)
        folder = self.dir(sid) / "clips"
        return [self._clip_info(sid, p) for p in sorted(folder.iterdir()) if p.suffix.lower() in VIDEO_EXT and not p.name.startswith(".")]

    def clip_paths(self, sid: str) -> list[Path]:
        folder = self.dir(sid) / "clips"
        return [p for p in sorted(folder.iterdir()) if p.suffix.lower() in VIDEO_EXT and not p.name.startswith(".")]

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
        self.hook_src: tuple[Path, float] | None = None     # raw clip + time of the hook, for the cover

    def log(self, msg: str, kind: str = "step", agent: str = "editor", to: str | None = None):
        """One line of the director's log. agent = which team member did it (director/producer/editor);
        `to` marks a handoff from agent to another member (shown as a handoff in the team room)."""
        ev = {"t": round(time.time() - self.started, 1), "kind": kind, "msg": msg, "agent": agent}
        if to:
            ev["to"] = to
        self.events.append(ev)


JOBS: dict[str, Job] = {}
ANALYSIS_CACHE: dict[str, list[dict]] = {}      # sid -> analysed clips, so "New hook" skips re-analysis
CLIP_ANALYSIS: dict[tuple[str, str], dict] = {}  # (sid, clip name) -> analysis done right after upload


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


def analyse_clip(video: Path, frames_dir: Path) -> dict:
    """Keyframes + transcript for one clip. Runs right after upload, so Roll starts editing at once."""
    info = media.probe(video)
    frames = media.keyframes(video, frames_dir)
    audio = media.extract_audio(video, frames_dir / f"{video.stem}.mp3")
    tr = ai.transcribe(audio) if audio else {"text": "", "segments": []}
    notes = [f"Read {video.name} ({info['duration']:.1f}s, {len(frames)} keyframes)"]
    if audio and not ai.MOCK:
        notes.append(f"Transcribed {video.name}" + (f": \"{tr['text'][:60]}\"" if tr["segments"] else " (no speech found)"))
    return {"name": video.name, "duration": info["duration"], "frames": frames, "notes": notes,
            "transcript": tr["text"], "transcript_segments": tr["segments"]}


def _analyse(job: Job, sid: str, video: Path, frames_dir: Path) -> dict:
    a = CLIP_ANALYSIS.get((sid, video.name)) or analyse_clip(video, frames_dir)
    for n in a.get("notes", []):
        job.log(n, agent="producer")
    return a


def _render(job: Job, sid, sessions: Sessions, music, plan, profile, avoid_hooks, watermark):
    t0 = time.time()
    usage0 = dict(ai.USAGE)
    paths = sessions.clip_paths(sid)
    if not paths:
        raise RuntimeError("No clips yet. Upload from your phone or laptop first.")
    shots = plan.get("shot_list") or []
    job.log(f"Brief: \"{plan.get('title', 'today')}\", {plan.get('length_seconds', 30)}s reel, "
            f"hook \"{plan.get('hook', '')}\"", "start", agent="director")
    job.log(f"Plan ready ({len(shots)} shots). Over to you for the footage.", "handoff", agent="director", to="producer")
    job.log(f"Checking {len(paths)} clips against the {len(shots)}-shot list "
            + ("(demo mode)" if ai.MOCK else f"with Grok {ai.MODEL}"), agent="producer")
    frames_dir = sessions.dir(sid) / "frames"
    key = sid + ":" + ",".join(p.name for p in paths)
    clips = ANALYSIS_CACHE.get(key)
    if clips:
        job.log("Footage already logged from the last cut", agent="producer")
    else:
        clips = [_analyse(job, sid, p, frames_dir) for p in paths]
        if not ai.MOCK and not any(c["transcript_segments"] for c in clips):
            job.log("No speech-to-text available, captions come from the shot plan", agent="producer")
        ANALYSIS_CACHE[key] = clips
    raw_total = sum(c["duration"] for c in clips)
    job.log(f"Footage is in: {len(clips)} clips, {raw_total:.0f}s raw. Cut it to {plan.get('length_seconds', 30)}s.",
            "handoff", agent="producer", to="editor")
    job.log("Asking Grok to pick the moments" if not ai.MOCK else "Picking the moments (demo mode, no Grok call)")
    edl = brain.edit_list(plan, profile, clips, avoid_hooks)
    if not edl:
        raise RuntimeError("Grok returned an empty edit. Try again or add more clips.")
    hook = edl[0]
    src = {p.name: p for p in paths}.get(hook["clip"])
    if src:
        job.hook_src = (src, float(hook.get("start", 0)))
    job.log(f"Hook found at {mmss(float(hook.get('start', 0)))} in {hook['clip']}: \"{hook.get('caption', '')}\"", "hook")
    used = covered_seconds(edl)
    unused = max(0.0, raw_total - used)
    job.log(f"Cut {unused:.1f}s of dead air and filler (kept {used:.1f}s of {raw_total:.1f}s raw footage)", "cut")

    out = job.work / "reel.mp4"
    result = media.render(edl, {p.name: p for p in paths}, profile.get("caption_style", {}), job.work / "tmp",
                          out, music, profile.get("music_mood", ""), watermark, log=job.log,
                          preset="ultrafast" if sessions.meta(sid).get("demo") else "veryfast")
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


def covered_seconds(edl: list[dict]) -> float:
    """Seconds of raw footage the edit uses (overlapping or repeated ranges count once)."""
    by_clip: dict[str, list[tuple[float, float]]] = {}
    for seg in edl:
        by_clip.setdefault(seg["clip"], []).append((float(seg.get("start", 0)), float(seg.get("end", 0))))
    total = 0.0
    for ranges in by_clip.values():
        end_so_far = -1.0
        for a, b in sorted(ranges):
            a = max(a, end_so_far)
            if b > a:
                total += b - a
            end_so_far = max(end_so_far, b)
    return total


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
    frame = job.work / "cover_frame.jpg"
    # Use the raw hook moment (the reel already has captions burned in); fall back to the reel.
    src, at = job.hook_src if job.hook_src and job.hook_src[0].exists() else (job.work / "reel.mp4", 0.0)
    media.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{at + 0.4:.2f}", "-i", str(src), "-frames:v", "1",
               "-vf", f"scale={media.W}:{media.H}:force_original_aspect_ratio=increase,crop={media.W}:{media.H},"
                      "eq=brightness=-0.1:saturation=1.25", str(frame)])
    from PIL import Image
    title_png = job.work / "cover_title.png"
    text = title.lower() if cap.get("casing") == "lower" else title.upper() if cap.get("casing") == "upper" else title
    media.text_png(text, title_png, media._font((cap.get("font_feel") or "bold").lower(), 112),
                   cap.get("highlight_color") or "#FFD23F", "bottom", margin_v=-120, stroke=9)
    base = Image.open(frame).convert("RGBA").resize((media.W, media.H))
    Image.alpha_composite(base, Image.open(title_png)).convert("RGB").save(out, quality=92)
    frame.unlink(missing_ok=True)
    title_png.unlink(missing_ok=True)
    return {"cover": f"/files/{job.id}/cover.jpg?{int(time.time())}", "source": "hook frame + title (no Grok key)"}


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
