"""Direk — AI producer for Filipino creators. Run: uvicorn app:app --reload

Serves the web app (static/) and the API the phone app (mobile/) uses.
Each phone sends X-Direk-User (a random id it makes on first launch) so every
tester gets their own style, plan and reels. Set DIREK_INVITE_CODES to keep the
server for people you invited.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import threading
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).parent


def _load_env():
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"'))


_load_env()

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import FileResponse, JSONResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from pydantic import BaseModel  # noqa: E402

from direk import ai, brain, media  # noqa: E402

DATA_ROOT = Path(os.getenv("DIREK_DATA_DIR", ROOT / "data"))
DATA_ROOT.mkdir(parents=True, exist_ok=True)
MUSIC = ROOT / "music"
KEEP_RAW = os.getenv("DIREK_KEEP_RAW", "0") == "1"
INVITES = {c.strip().lower() for c in os.getenv("DIREK_INVITE_CODES", "").split(",") if c.strip()}
REELS_PER_MONTH = int(os.getenv("DIREK_REELS_PER_MONTH", "30"))
MAX_UPLOAD_MB = int(os.getenv("DIREK_MAX_UPLOAD_MB", "400"))
JOB_SLOTS = threading.Semaphore(int(os.getenv("DIREK_MAX_JOBS", "2")))   # renders at once

app = FastAPI(title="Direk")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


# ------------------------------------------------------------------ users

class User:
    def __init__(self, uid: str):
        self.id = uid
        self.dir = DATA_ROOT / uid
        self.dir.mkdir(parents=True, exist_ok=True)

    def save(self, name: str, obj):
        tmp = self.dir / f".{name}.tmp"
        tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2))
        tmp.replace(self.dir / name)
        return obj

    def load(self, name: str, default=None):
        p = self.dir / name
        try:
            return json.loads(p.read_text()) if p.exists() else default
        except json.JSONDecodeError:
            return default

    @property
    def profile(self):
        return self.load("profile.json") or brain.demo_style()

    def reels_this_month(self) -> int:
        u = self.load("usage.json", {})
        return u.get(time.strftime("%Y-%m"), {}).get("reels", 0)

    def add_usage(self, reels: int, cost: float):
        u = self.load("usage.json", {})
        m = u.setdefault(time.strftime("%Y-%m"), {"reels": 0, "pesos": 0.0})
        m["reels"] += reels
        m["pesos"] = round(m["pesos"] + cost, 2)
        self.save("usage.json", u)


def current_user(x_direk_user: str | None = Header(None), x_direk_invite: str | None = Header(None),
                 invite: str | None = Query(None)) -> User:
    if INVITES and (x_direk_invite or invite or "").strip().lower() not in INVITES:
        raise HTTPException(401, "Invite code needed. Ask Dwyanne for one.")
    uid = (x_direk_user or "demo").strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{4,64}", uid):
        raise HTTPException(400, "Bad user id.")
    ai.start_scope()
    return User(uid)


@app.exception_handler(ai.AIError)
async def ai_error(_, exc):
    return JSONResponse({"error": str(exc)}, status_code=502)


@app.exception_handler(RuntimeError)
async def rt_error(_, exc):
    return JSONResponse({"error": str(exc)}, status_code=500)


async def _store(files: list[UploadFile], folder: Path) -> list[Path]:
    folder.mkdir(parents=True, exist_ok=True)
    out, total = [], 0
    for f in files:
        ext = Path(f.filename or "clip.mp4").suffix.lower() or ".mp4"
        if ext not in (".mp4", ".mov", ".m4v", ".webm"):
            raise HTTPException(400, f"{f.filename}: upload mp4 or mov videos.")
        stem = re.sub(r"[^A-Za-z0-9_-]", "_", Path(f.filename or "clip").stem)[:30] or "clip"
        dest = folder / f"{len(out):02d}_{stem}{ext}"
        with dest.open("wb") as w:
            while chunk := await f.read(1 << 20):
                total += len(chunk)
                if total > MAX_UPLOAD_MB << 20:
                    shutil.rmtree(folder, ignore_errors=True)
                    raise HTTPException(413, f"Too much video at once (max {MAX_UPLOAD_MB} MB). Trim or pick fewer clips.")
                w.write(chunk)
        out.append(dest)
    return out


def _analyse(video: Path, frames_dir: Path) -> dict:
    info = media.probe(video)
    frames = media.keyframes(video, frames_dir)
    audio = media.extract_audio(video, frames_dir / f"{video.stem}.mp3")
    tr = ai.transcribe(audio) if audio else {"text": "", "segments": []}
    return {"name": video.name, "duration": info["duration"], "frames": frames,
            "transcript": tr["text"], "transcript_segments": tr["segments"]}


# ------------------------------------------------------------------ API

@app.get("/api/health")
def health():
    """Open check for the app's Settings screen (no invite needed)."""
    return {"ok": True, "mock": ai.MOCK, "invite_required": bool(INVITES)}


@app.get("/api/status")
def status(u: User = Depends(current_user)):
    return {"mock": ai.MOCK, "model": ai.MODEL, "ffmpeg": media.ffmpeg_ok(),
            "profile": u.load("profile.json"), "context": u.load("context.json", {}),
            "plan": u.load("plan.json"), "usage": ai.USAGE,
            "reels_used": u.reels_this_month(), "reels_limit": REELS_PER_MONTH}


@app.post("/api/style")
async def style(files: list[UploadFile] = File(...), u: User = Depends(current_user)):
    if not 1 <= len(files) <= 6:
        raise HTTPException(400, "Upload 1 to 6 of your past videos (3-5 is best).")
    folder = u.dir / "style_uploads"
    shutil.rmtree(folder, ignore_errors=True)
    try:
        vids = [_analyse(v, folder / "frames") for v in await _store(files, folder)]
        profile = brain.style_profile(vids)
    finally:
        if not KEEP_RAW:
            shutil.rmtree(folder, ignore_errors=True)
    return u.save("profile.json", profile)


@app.put("/api/style")
def edit_style(profile: dict, u: User = Depends(current_user)):
    return u.save("profile.json", profile)


@app.post("/api/style/demo")
def demo_style(u: User = Depends(current_user)):
    """Skip uploading: start from the sample style."""
    return u.save("profile.json", brain.demo_style())


class TrendReq(BaseModel):
    niche: str = "food + day-in-the-life, Metro Manila"
    pasted: str = ""


@app.post("/api/trends")
def trends(req: TrendReq, u: User = Depends(current_user)):
    return u.save("trends.json", brain.trends(req.niche, u.profile, req.pasted))


@app.post("/api/context")
def set_context(ctx: dict, u: User = Depends(current_user)):
    """Pin a chosen trend remix and/or sponsor for the interview. null removes a key."""
    cur = u.load("context.json", {})
    for k, v in ctx.items():
        if v is None:
            cur.pop(k, None)
        else:
            cur[k] = v
    return u.save("context.json", cur)


class SponsorReq(BaseModel):
    brief: str


@app.post("/api/sponsor")
def sponsor(req: SponsorReq, u: User = Depends(current_user)):
    if len(req.brief.strip()) < 20:
        raise HTTPException(400, "Paste the brand's brief or DM first.")
    return u.save("sponsor.json", brain.sponsor_fit(req.brief, u.profile))


class ChatReq(BaseModel):
    messages: list[dict]


@app.post("/api/interview")
def interview(req: ChatReq, u: User = Depends(current_user)):
    res = brain.interview(req.messages, u.profile, u.load("context.json", {}))
    if "plan" in res:
        u.save("plan.json", res["plan"])
    return res


# ------------------------------------------------------------------ edit jobs

def _job_file(u: User, job: str) -> Path:
    return u.dir / "jobs" / job / "status.json"


def _set_job(u: User, job: str, **kw):
    p = _job_file(u, job)
    cur = json.loads(p.read_text()) if p.exists() else {}
    cur.update(kw, updated=time.time())
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(cur, ensure_ascii=False))
    tmp.replace(p)


def _run_job(u: User, job: str, paths: list[Path], plan: dict, profile: dict, watermark: str):
    work = u.dir / "jobs" / job
    t0 = time.time()
    scope = ai.start_scope()
    try:
        with JOB_SLOTS:
            _set_job(u, job, status="working", step="Watching your clips")
            clips = [_analyse(p, work / "frames") for p in paths]
            _set_job(u, job, step="Picking the best moments")
            edl = brain.edit_list(plan, profile, clips)
            if not edl:
                raise RuntimeError("Grok returned an empty edit. Try again or add more clips.")
            _set_job(u, job, step="Cutting and adding captions")
            result = media.render(edl, {p.name: p for p in paths}, profile.get("caption_style", {}),
                                  work / "tmp", work / "reel.mp4", MUSIC, profile.get("music_mood", ""), watermark)
        (work / "edl.json").write_text(json.dumps(edl, ensure_ascii=False, indent=2))
        (work / "captions.srt").write_text(_srt(result["captions"]), encoding="utf-8")
        cost = ai.pesos(scope)
        u.add_usage(1, cost)
        base = f"/files/{u.id}/{job}"
        _set_job(u, job, status="done", step="Done", result={
            "job": job, "video": f"{base}/reel.mp4", "srt": f"{base}/captions.srt", "edl_url": f"{base}/edl.json",
            "edl": edl, "duration": result["duration"], "music": result["music"],
            "seconds_taken": round(time.time() - t0, 1), "tokens": scope, "cost_pesos": cost})
    except Exception as e:  # noqa: BLE001 - report every failure to the phone
        _set_job(u, job, status="error", step="Failed", error=str(e)[:500])
    finally:
        shutil.rmtree(work / "tmp", ignore_errors=True)
        shutil.rmtree(work / "frames", ignore_errors=True)
        if not KEEP_RAW:
            shutil.rmtree(work / "clips", ignore_errors=True)


@app.post("/api/edit")
async def edit(files: list[UploadFile] = File(...), watermark: str = Form(""), u: User = Depends(current_user)):
    """Starts an edit in the background. Poll GET /api/jobs/{job} until status is done or error."""
    plan = u.load("plan.json")
    if not plan:
        raise HTTPException(400, "Do the pre-shoot interview first so Direk knows the plan.")
    if u.reels_this_month() >= REELS_PER_MONTH:
        raise HTTPException(429, f"You've made {REELS_PER_MONTH} reels this month, the test limit. Message Dwyanne for more.")
    if not 1 <= len(files) <= 12:
        raise HTTPException(400, "Pick 1 to 12 clips.")
    job = time.strftime("%Y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:12]
    work = u.dir / "jobs" / job
    paths = await _store(files, work / "clips")
    _set_job(u, job, status="queued", step="Waiting for a free editor", created=time.time())
    threading.Thread(target=_run_job, args=(u, job, paths, plan, u.profile, watermark), daemon=True).start()
    return {"job": job, "status": "queued"}


@app.get("/api/jobs/{job}")
def job_status(job: str, u: User = Depends(current_user)):
    if not re.fullmatch(r"[A-Za-z0-9-]{8,64}", job) or not _job_file(u, job).exists():
        raise HTTPException(404, "No such edit.")
    return json.loads(_job_file(u, job).read_text())


@app.get("/api/reels")
def reels(u: User = Depends(current_user)):
    out = []
    for d in sorted((u.dir / "jobs").glob("*"), reverse=True)[:30]:
        st = (d / "status.json")
        if st.exists():
            s = json.loads(st.read_text())
            if s.get("status") == "done":
                out.append(s["result"])
    return out


@app.get("/files/{uid}/{job}/{name}")
def files(uid: str, job: str, name: str):
    # Job ids are long and random, so links work in the phone's video player without headers.
    if name not in ("reel.mp4", "captions.srt", "edl.json"):
        raise HTTPException(404)
    p = (DATA_ROOT / uid / "jobs" / job / name).resolve()
    if not str(p).startswith(str(DATA_ROOT.resolve())) or not p.exists():
        raise HTTPException(404)
    return FileResponse(p)


@app.post("/api/reset")
def reset(u: User = Depends(current_user)):
    for n in ("profile.json", "plan.json", "context.json", "trends.json", "sponsor.json"):
        (u.dir / n).unlink(missing_ok=True)
    return {"ok": True}


@app.delete("/api/me")
def delete_me(u: User = Depends(current_user)):
    """Deletes everything stored for this tester: style, plans, reels, usage."""
    if u.id != "demo":
        shutil.rmtree(u.dir, ignore_errors=True)
    else:
        for p in u.dir.iterdir():
            shutil.rmtree(p, ignore_errors=True) if p.is_dir() else p.unlink(missing_ok=True)
    return {"ok": True}


def _srt(caps: list[dict]) -> str:
    def ts(t):
        ms = int(round(t * 1000))
        return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"
    return "\n".join(f"{i}\n{ts(c['start'])} --> {ts(c['end'])}\n{c['text']}\n"
                     for i, c in enumerate(caps, 1))


app.mount("/", StaticFiles(directory=ROOT / "static", html=True), name="static")
