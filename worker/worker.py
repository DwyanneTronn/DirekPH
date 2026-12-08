"""Direk worker: polls Supabase for queued jobs, edits with FFmpeg, uploads the result.

Run from the repo root:  ./worker/run.sh
"""
from __future__ import annotations

from . import env

env.load()

import shutil  # noqa: E402
import tempfile  # noqa: E402
import time  # noqa: E402
import traceback  # noqa: E402
from datetime import datetime, timedelta, timezone  # noqa: E402
from pathlib import Path  # noqa: E402

from direk import ai  # noqa: E402

from . import pipeline, store, styles  # noqa: E402

ROOT = Path(__file__).parent.parent
MUSIC = ROOT / "music"
POLL_SECONDS = 3
STALE_MINUTES = 20


def friendly(exc: Exception) -> str:
    if isinstance(exc, ai.AIError):
        return "The AI service is busy right now. Please try again in a minute."
    msg = str(exc)
    if "Nothing to render" in msg or "nothing usable" in msg.lower():
        return "We couldn't find usable footage in those clips. Try different or longer clips."
    return "Something went wrong while editing. Try again, or use fewer or shorter clips."


def _download_all(bucket: str, rows: list[dict], work: Path, prefix: str) -> list[Path]:
    paths = []
    for i, row in enumerate(rows):
        ext = Path(row["storage_path"]).suffix.lower() or ".mp4"
        dest = work / "in" / f"{prefix}{i + 1}{ext}"
        store.download(bucket, row["storage_path"], dest)
        paths.append(dest)
    return paths


def handle_render(job: dict, log: store.JobLog, work: Path):
    project = store.select("projects", id=f"eq.{job['project_id']}")[0]
    store.patch("projects", {"id": project["id"]}, {"status": "processing"})
    clips = store.select("clips", project_id=f"eq.{project['id']}", order="order.asc")
    if not clips:
        raise RuntimeError("Nothing to render: this project has no clips.")

    if project["reference_mode"] and project.get("custom_style"):
        config = project["custom_style"]["config"]
        style_name = "Your style"
    else:
        rows = store.select("styles", id=f"eq.{project['style_id'] or 'clean-vlog'}")
        config = rows[0]["config"] if rows else styles.DEFAULT
        style_name = rows[0]["name"] if rows else "Clean Vlog"
    config = styles.normalise(config)
    cap = config["caption"]                        # the creator's own colour / emoji picks beat the style's
    for key, col in (("color", "caption_color"), ("highlight_color", "highlight_color"), ("emoji_use", "emoji_use")):
        if project.get(col):
            cap[key] = project[col]

    log.say(f"Downloading {len(clips)} clip{'s' if len(clips) != 1 else ''}…", 4)
    paths = _download_all("raw-clips", clips, work, "clip")
    scope = ai.start_scope()
    out = work / "reel.mp4"
    res = pipeline.make_reel(
        paths, config, title="" if project["title"] == "Untitled edit" else project["title"], length_sec=project["target_length_sec"],
        captions=project["captions"], mood=styles.music_mood(project["music_mood"], config) or "",
        work=work / "r", out=out, music_dir=MUSIC, say=log.say)

    base = f"{project['user_id']}/{project['id']}/{job['id']}"
    log.say("Saving your reel…", 98)
    store.upload("renders", f"{base}.mp4", out, "video/mp4")
    thumb_path = None
    if res["thumb"]:
        store.upload("renders", f"{base}.jpg", res["thumb"], "image/jpeg")
        thumb_path = f"{base}.jpg"
    result = {k: v for k, v in res.items() if k != "thumb"} | {"style_name": style_name, "thumb_path": thumb_path}
    store.patch("projects", {"id": project["id"]}, {"status": "done"})
    log.done(output_path=f"{base}.mp4", result=result, cost_php=ai.pesos(scope))


def handle_reference(job: dict, log: store.JobLog, work: Path):
    project = store.select("projects", id=f"eq.{job['project_id']}")[0]
    refs = store.select("reference_videos", project_id=f"eq.{project['id']}")
    if not refs:
        raise RuntimeError("Nothing to render: no reference videos.")
    log.say(f"Downloading {len(refs)} reference video{'s' if len(refs) != 1 else ''}…", 5)
    paths = _download_all("references", refs, work, "ref")
    scope = ai.start_scope()
    card = pipeline.match_reference(paths, work / "r", log.say)
    store.patch("projects", {"id": project["id"]}, {"custom_style": card, "reference_mode": True})
    log.done(result={"style": card}, cost_php=ai.pesos(scope))


def process(job: dict):
    log = store.JobLog(job["id"])
    work = Path(tempfile.mkdtemp(prefix="direk_"))
    try:
        (handle_reference if job["kind"] == "reference_style" else handle_render)(job, log, work)
    except Exception as exc:                       # noqa: BLE001 - every failure must reach the user
        traceback.print_exc()
        log.fail(friendly(exc))
        if job["kind"] == "render":
            store.patch("projects", {"id": job["project_id"]}, {"status": "failed"})
    finally:
        shutil.rmtree(work, ignore_errors=True)


def fail_stale_jobs():
    """A worker that crashed mid-job leaves it 'processing' forever; fail those so users can retry."""
    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=STALE_MINUTES)).isoformat()
    for j in store.select("jobs", status="eq.processing", updated_at=f"lt.{cutoff}"):
        store.patch("jobs", {"id": j["id"]}, {"status": "failed", "error": "This edit took too long. Please try again."})
        if j["kind"] == "render":
            store.patch("projects", {"id": j["project_id"]}, {"status": "failed"})


def main():
    if not store.configured():
        raise SystemExit("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in worker/.env (see worker/README.md).")
    print(f"Direk worker ready. AI: {'DEMO (canned answers)' if ai.MOCK else ai.MODEL}. Polling every {POLL_SECONDS}s.", flush=True)
    fail_stale_jobs()
    while True:
        try:
            job = store.claim_next_job()
        except Exception as exc:                   # noqa: BLE001 - network blips shouldn't kill the worker
            print("poll failed:", exc, flush=True)
            job = None
        if job:
            print(f"job {job['id']} ({job['kind']})", flush=True)
            process(job)
        else:
            time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()
