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

# Homebrew's default ffmpeg has no libass (needed to burn captions); prefer ffmpeg-full when present.
for _bin in ("/usr/local/opt/ffmpeg-full/bin", "/opt/homebrew/opt/ffmpeg-full/bin"):
    if Path(_bin, "ffmpeg").exists():
        os.environ["PATH"] = _bin + os.pathsep + os.environ.get("PATH", "")
        break

import asyncio  # noqa: E402
import socket  # noqa: E402

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response, StreamingResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from pydantic import BaseModel  # noqa: E402

from direk import ai, brain, media, studio  # noqa: E402

DATA_ROOT = Path(os.getenv("DIREK_DATA_DIR", ROOT / "data"))
DATA_ROOT.mkdir(parents=True, exist_ok=True)
DATA = DATA_ROOT / "demo"                # studio sessions and demo-user files
DATA.mkdir(parents=True, exist_ok=True)
MUSIC = ROOT / "music"
KEEP_RAW = os.getenv("DIREK_KEEP_RAW", "0") == "1"
INVITES = {c.strip().lower() for c in os.getenv("DIREK_INVITE_CODES", "").split(",") if c.strip()}
REELS_PER_MONTH = int(os.getenv("DIREK_REELS_PER_MONTH", "30"))
MAX_UPLOAD_MB = int(os.getenv("DIREK_MAX_UPLOAD_MB", "400"))
JOB_SLOTS = threading.Semaphore(int(os.getenv("DIREK_MAX_JOBS", "2")))   # renders at once

WEB = ROOT / "web" / "dist"             # built React app (cd web && npm run build)
SESSIONS = studio.Sessions(DATA / "sessions")
WAITLIST = studio.Waitlist(ROOT / "data" / "direk.db")
PORT = int(os.getenv("PORT", "8000"))

app = FastAPI(title="Direk")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


def lan_ip() -> str:
    """This laptop's address on the Wi-Fi, so the phone can reach the studio."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))        # no packet is sent; just picks the outbound interface
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


@app.on_event("startup")
def banner():
    url = f"http://{lan_ip()}:{PORT}"
    print("\n  Direk is live")
    print(f"  Laptop:  http://localhost:{PORT}")
    print(f"  Phone:   {url}   (same Wi-Fi; server must run with --host 0.0.0.0)")
    print(f"  Mode:    {'DEMO (no Grok key or DIREK_MOCK=1)' if ai.MOCK else 'Grok ' + ai.MODEL}")
    if not media.captions_ok():
        print("  Captions: Pillow overlays (this ffmpeg has no libass; that's fine)")
    if not WEB.exists():
        print("  ! web/dist missing: run  cd web && npm install && npm run build")
    try:
        import qrcode
        qr = qrcode.QRCode(border=1)
        qr.add_data(url)
        qr.print_ascii(invert=True)
    except Exception:
        pass
    print(flush=True)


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


# Legacy single-user helpers: the studio, team and pitch endpoints (built for the demo) use the "demo" user.
def save(name: str, obj):
    return User("demo").save(name, obj)


def load(name: str, default=None):
    return User("demo").load(name, default)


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
            "lan_url": f"http://{lan_ip()}:{PORT}",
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
def interview(req: ChatReq, force: bool = False, u: User = Depends(current_user)):
    res = brain.interview(req.messages, u.profile, u.load("context.json", {}), force)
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


@app.get("/files/{job}/{name}")
def studio_files(job: str, name: str):
    """Studio (web) render outputs: reel, captions, cover. They live under the demo user."""
    jobs = (DATA / "jobs").resolve()
    p = (jobs / job / name).resolve()
    if not str(p).startswith(str(jobs)) or not p.exists():
        raise HTTPException(404)
    return FileResponse(p)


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
    for n in ("profile.json", "plan.json", "context.json", "trends.json", "sponsor.json", "social.json", "account.json"):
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


# ------------------------------------------------------------------ studio

@app.post("/api/demo/profile")
def demo_profile():
    """Demo mode: load the saved brand profile (edit demo_profile.json to make it yours)."""
    return save("profile.json", json.loads((ROOT / "demo_profile.json").read_text()))


@app.post("/api/voice/token")
def voice_token():
    if ai.MOCK:
        raise HTTPException(400, "Voice needs XAI_API_KEY (demo mode is on). Using text chat.")
    tok = ai.voice_client_secret()
    tok["instructions"] = brain.voice_instructions(load("profile.json", brain.demo_style()), load("context.json", {}))
    return tok


class SessionReq(BaseModel):
    demo: bool = False


@app.post("/api/sessions")
def new_session(req: SessionReq):
    studio.ANALYSIS_CACHE.clear()
    studio.CLIP_ANALYSIS.clear()
    sid = SESSIONS.create(req.demo)
    return {"id": sid, "upload_url": f"http://{lan_ip()}:{PORT}/upload/{sid}"}


def _session(sid: str) -> dict:
    try:
        return SESSIONS.meta(sid)
    except KeyError:
        raise HTTPException(404, "This shoot session ended. Scan the new QR code on the laptop.") from None


@app.get("/api/sessions/{sid}/clips")
def session_clips(sid: str):
    meta = _session(sid)
    return {"demo": meta.get("demo", False), "clips": SESSIONS.clips(sid)}


@app.post("/api/sessions/{sid}/clips")
def upload_clips(sid: str, files: list[UploadFile] = File(...)):
    _session(sid)
    try:
        added = [SESSIONS.add_clip(sid, f.filename or "clip.mp4", f.file) for f in files]
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return {"added": added, "clips": SESSIONS.clips(sid)}


@app.delete("/api/sessions/{sid}/clips/{name}")
def delete_clip(sid: str, name: str):
    _session(sid)
    SESSIONS.delete_clip(sid, name)
    return {"clips": SESSIONS.clips(sid)}


@app.get("/sessions/{sid}/{name}")
def session_file(sid: str, name: str):
    try:
        folder = (SESSIONS.dir(sid) / "clips").resolve()
    except KeyError:
        raise HTTPException(404) from None
    p = (folder / name).resolve()
    if p.parent != folder or not p.exists():
        raise HTTPException(404)
    return FileResponse(p)


class RenderReq(BaseModel):
    watermark: str = ""
    new_hook_from: str | None = None      # job id whose hook we should avoid


@app.post("/api/sessions/{sid}/render")
def render(sid: str, req: RenderReq):
    _session(sid)
    plan = load("plan.json")
    if not plan:
        raise HTTPException(400, "Finish the Plan step first so Direk knows the story.")
    avoid = []
    if req.new_hook_from:
        prev = studio.JOBS.get(req.new_hook_from)
        avoid = (prev.result or {}).get("avoid_hooks", []) if prev else []
    job = studio.start_render(sid, SESSIONS, DATA, MUSIC, plan, load("profile.json", brain.demo_style()),
                              avoid, req.watermark)
    return {"job": job.id}


@app.get("/api/jobs/{jid}/events")
async def job_events(jid: str, request: Request):
    """Server-sent events: the director's log, then a final 'result' or 'error' event."""
    job = studio.JOBS.get(jid)
    if not job:
        raise HTTPException(404)

    async def stream():
        sent = 0
        while True:
            while sent < len(job.events):
                yield f"data: {json.dumps(job.events[sent], ensure_ascii=False)}\n\n"
                sent += 1
            if job.result:
                yield f"event: result\ndata: {json.dumps(job.result, ensure_ascii=False)}\n\n"
                return
            if job.error:
                yield f"event: failed\ndata: {json.dumps({'error': job.error})}\n\n"
                return
            if await request.is_disconnected():
                return
            await asyncio.sleep(0.3)

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.post("/api/jobs/{jid}/cover")
def cover(jid: str):
    job = studio.JOBS.get(jid)
    if not job or not job.result:
        raise HTTPException(404, "Render the reel first.")
    return studio.make_cover(job, load("profile.json", brain.demo_style()), load("plan.json", {}))


class WaitReq(BaseModel):
    name: str
    handle: str
    content_type: str = ""


@app.post("/api/waitlist")
def join_waitlist(req: WaitReq):
    if len(req.name.strip()) < 2 or len(req.handle.strip()) < 2:
        raise HTTPException(400, "Add your name and your handle.")
    return {"ok": True, "count": WAITLIST.add(req.name, req.handle, req.content_type)}


@app.get("/api/waitlist/count")
def waitlist_count():
    return {"count": WAITLIST.count()}


# ------------------------------------------------------------------ PREVIEW team members (no real posting)

def _manila_tomorrow() -> str:
    from datetime import datetime, timedelta
    from zoneinfo import ZoneInfo
    return (datetime.now(ZoneInfo("Asia/Manila")) + timedelta(days=1)).date().isoformat()


@app.get("/api/team/social")
def last_social_calendar():
    cal = load("social.json")
    if not cal:
        raise HTTPException(404, "No calendar yet.")
    return cal


@app.post("/api/team/social")
def social_calendar():
    res = brain.social_calendar(load("profile.json", brain.demo_style()), load("plan.json"), _manila_tomorrow())
    res["start"] = res.get("start") or _manila_tomorrow()
    return save("social.json", res)


@app.get("/api/team/social.csv")
def social_csv():
    import csv
    import io
    cal = load("social.json")
    if not cal:
        raise HTTPException(404, "Draft the calendar first.")
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["date", "time (Manila)", "platform", "format", "idea", "caption", "hashtags"])
    for p in cal.get("posts", []):
        w.writerow([p.get("date"), p.get("time"), p.get("platform"), p.get("format"), p.get("idea"),
                    p.get("caption"), " ".join(p.get("hashtags", []))])
    return Response("\ufeff" + buf.getvalue(), media_type="text/csv; charset=utf-8",   # BOM: Excel reads Taglish/₱ right
                    headers={"Content-Disposition": 'attachment; filename="direk-posting-calendar.csv"'})


@app.get("/api/team/analyst")
def analyst():
    """PREVIEW Analyst. Always SAMPLE data until real platform analytics are connected."""
    return brain.analytics_summary()


@app.post("/api/team/analyst/ideas")
def analyst_ideas():
    return {"ideas": brain.next_ideas(load("profile.json", brain.demo_style()), brain.analytics_summary()),
            "demo": ai.MOCK}


class AccountReq(BaseModel):
    message: str


@app.post("/api/team/account")
def account_manager(req: AccountReq):
    if len(req.message.strip()) < 20:
        raise HTTPException(400, "Paste the brand's DM or brief first.")
    return save("account.json", brain.account_manager(req.message, load("profile.json", brain.demo_style())))


# ------------------------------------------------------------------ pages

def _spa():
    index = WEB / "index.html"
    if not index.exists():
        return HTMLResponse("<h1>Build the web app first</h1><pre>cd web && npm install && npm run build</pre>"
                            "<p>The original UI is at <a href='/classic/'>/classic/</a>.</p>", 503)
    return FileResponse(index)


for _path in ("/", "/studio", "/upload/{sid}", "/waitlist/qr", "/team", "/pitch", "/brand"):
    app.add_api_route(_path, _spa, methods=["GET"], include_in_schema=False)

app.mount("/classic", StaticFiles(directory=ROOT / "static", html=True), name="classic")
if WEB.exists():
    app.mount("/", StaticFiles(directory=WEB, html=True), name="web")
