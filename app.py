"""Direk — AI producer for Filipino creators. Run: uvicorn app:app --reload"""
from __future__ import annotations

import json
import os
import shutil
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

from fastapi import FastAPI, File, Form, HTTPException, UploadFile  # noqa: E402
from fastapi.responses import FileResponse, JSONResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from pydantic import BaseModel  # noqa: E402

from direk import ai, brain, media  # noqa: E402

DATA = ROOT / "data" / "demo"          # one local user for the MVP
DATA.mkdir(parents=True, exist_ok=True)
MUSIC = ROOT / "music"
KEEP_RAW = os.getenv("DIREK_KEEP_RAW", "0") == "1"

app = FastAPI(title="Direk")


def save(name: str, obj):
    (DATA / name).write_text(json.dumps(obj, ensure_ascii=False, indent=2))
    return obj


def load(name: str, default=None):
    p = DATA / name
    return json.loads(p.read_text()) if p.exists() else default


@app.exception_handler(ai.AIError)
async def ai_error(_, exc):
    return JSONResponse({"error": str(exc)}, status_code=502)


@app.exception_handler(RuntimeError)
async def rt_error(_, exc):
    return JSONResponse({"error": str(exc)}, status_code=500)


async def _store(files: list[UploadFile], folder: Path) -> list[Path]:
    folder.mkdir(parents=True, exist_ok=True)
    out = []
    for f in files:
        ext = Path(f.filename or "clip.mp4").suffix.lower()
        if ext not in (".mp4", ".mov", ".m4v", ".webm"):
            raise HTTPException(400, f"{f.filename}: upload mp4 or mov videos.")
        dest = folder / f"{len(out):02d}_{Path(f.filename).stem[:30].replace(' ', '_')}{ext}"
        with dest.open("wb") as w:
            shutil.copyfileobj(f.file, w)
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

@app.get("/api/status")
def status():
    return {"mock": ai.MOCK, "model": ai.MODEL, "ffmpeg": media.ffmpeg_ok(),
            "profile": load("profile.json"), "context": load("context.json", {}),
            "plan": load("plan.json"), "usage": ai.USAGE}


@app.post("/api/style")
async def style(files: list[UploadFile] = File(...)):
    if not 1 <= len(files) <= 6:
        raise HTTPException(400, "Upload 1 to 6 of your past videos (3-5 is best).")
    folder = DATA / "style_uploads"
    shutil.rmtree(folder, ignore_errors=True)
    vids = [_analyse(v, folder / "frames") for v in await _store(files, folder)]
    profile = brain.style_profile(vids)
    if not KEEP_RAW:
        shutil.rmtree(folder, ignore_errors=True)
    return save("profile.json", profile)


@app.put("/api/style")
def edit_style(profile: dict):
    return save("profile.json", profile)


class TrendReq(BaseModel):
    niche: str = "food + day-in-the-life, Metro Manila"
    pasted: str = ""


@app.post("/api/trends")
def trends(req: TrendReq):
    res = brain.trends(req.niche, load("profile.json", brain.demo_style()), req.pasted)
    return save("trends.json", res)


@app.post("/api/context")
def set_context(ctx: dict):
    """Pin a chosen trend remix and/or sponsor brief for the interview."""
    cur = load("context.json", {})
    for k, v in ctx.items():
        if v is None:
            cur.pop(k, None)
        else:
            cur[k] = v
    return save("context.json", cur)


class SponsorReq(BaseModel):
    brief: str


@app.post("/api/sponsor")
def sponsor(req: SponsorReq):
    if len(req.brief.strip()) < 20:
        raise HTTPException(400, "Paste the brand's brief or DM first.")
    res = brain.sponsor_fit(req.brief, load("profile.json", brain.demo_style()))
    save("sponsor.json", res)
    return res


class ChatReq(BaseModel):
    messages: list[dict]


@app.post("/api/interview")
def interview(req: ChatReq):
    res = brain.interview(req.messages, load("profile.json", brain.demo_style()), load("context.json", {}))
    if "plan" in res:
        save("plan.json", res["plan"])
    return res


@app.post("/api/edit")
async def edit(files: list[UploadFile] = File(...), watermark: str = Form("")):
    plan = load("plan.json")
    if not plan:
        raise HTTPException(400, "Do the pre-shoot interview first so Direk knows the plan.")
    profile = load("profile.json", brain.demo_style())
    job = time.strftime("%Y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:4]
    work = DATA / "jobs" / job
    t0 = time.time()
    usage0 = dict(ai.USAGE)
    paths = await _store(files, work / "clips")
    clips = [_analyse(p, work / "frames") for p in paths]
    edl = brain.edit_list(plan, profile, clips)
    if not edl:
        raise HTTPException(500, "Grok returned an empty edit. Try again or add more clips.")
    out = work / "reel.mp4"
    result = media.render(edl, {p.name: p for p in paths}, profile.get("caption_style", {}), work / "tmp",
                          out, MUSIC, profile.get("music_mood", ""), watermark)
    # Exports for finishing in CapCut
    (work / "edl.json").write_text(json.dumps(edl, ensure_ascii=False, indent=2))
    (work / "captions.srt").write_text(_srt(result["captions"]), encoding="utf-8")
    shutil.rmtree(work / "tmp", ignore_errors=True)
    shutil.rmtree(work / "frames", ignore_errors=True)
    if not KEEP_RAW:
        shutil.rmtree(work / "clips", ignore_errors=True)
    tokens = {k: ai.USAGE[k] - usage0[k] for k in ("prompt_tokens", "completion_tokens", "calls")}
    return {"job": job, "video": f"/files/{job}/reel.mp4", "srt": f"/files/{job}/captions.srt",
            "edl_url": f"/files/{job}/edl.json", "edl": edl, "duration": result["duration"],
            "music": result["music"], "seconds_taken": round(time.time() - t0, 1), "tokens": tokens}


@app.get("/files/{job}/{name}")
def files(job: str, name: str):
    p = (DATA / "jobs" / job / name).resolve()
    if not str(p).startswith(str((DATA / "jobs").resolve())) or not p.exists():
        raise HTTPException(404)
    return FileResponse(p)


@app.post("/api/reset")
def reset():
    for n in ("profile.json", "plan.json", "context.json", "trends.json", "sponsor.json"):
        (DATA / n).unlink(missing_ok=True)
    return {"ok": True}


def _srt(caps: list[dict]) -> str:
    def ts(t):
        ms = int(round(t * 1000))
        return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"
    return "\n".join(f"{i}\n{ts(c['start'])} --> {ts(c['end'])}\n{c['text']}\n"
                     for i, c in enumerate(caps, 1))


app.mount("/", StaticFiles(directory=ROOT / "static", html=True), name="static")
