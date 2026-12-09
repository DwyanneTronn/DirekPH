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

from direk import ai, brain, media  # noqa: E402

from direk import analyze, brand, edl as edl_lib  # noqa: E402

from . import pipeline, store, styles  # noqa: E402

ROOT = Path(__file__).parent.parent
MUSIC = ROOT / "music"
CACHE = ROOT / "data" / "clip_cache"
POLL_SECONDS = 3
STALE_MINUTES = 20


def friendly(exc: Exception) -> str:
    if isinstance(exc, ai.AIError):
        return "The AI service is busy right now. Please try again in a minute."
    msg = str(exc)
    if "Nothing to render" in msg or "nothing usable" in msg.lower():
        return "We couldn't find usable footage in those clips. Try different or longer clips."
    return "Something went wrong while editing. Try again, or use fewer or shorter clips."


def _download_all(bucket: str, rows: list[dict], work: Path, prefix: str = "") -> list[Path]:
    """Files are saved as <row id>.<ext>, so a clip's file stem is its clip id (what the EDL refers to)."""
    paths = []
    for row in rows:
        ext = Path(row["storage_path"]).suffix.lower() or ".mp4"
        dest = work / "in" / f"{prefix}{row['id']}{ext}"
        cached = CACHE / f"{bucket}_{row['id']}{ext}"      # a clip never changes, so the timeline's repeated previews reuse it
        if not cached.exists():
            CACHE.mkdir(parents=True, exist_ok=True)
            store.download(bucket, row["storage_path"], cached)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(cached, dest)
        paths.append(dest)
    return paths


def voice_files(project: dict, edl: dict | None, work: Path) -> dict[str, Path]:
    """Download the voice-over recordings an EDL uses. Each must live in the project owner's own folder."""
    out: dict[str, Path] = {}
    for v in (edl or {}).get("voiceovers", []) or []:
        if not v["path"].startswith(f"{project['user_id']}/voiceovers/"):
            raise RuntimeError("A voice-over is not yours to use.")
        dest = work / "vo" / (v["id"] + (Path(v["path"]).suffix or ".m4a"))
        dest.parent.mkdir(parents=True, exist_ok=True)
        store.download("raw-clips", v["path"], dest)
        out[v["id"]] = dest
    return out


def project_brand(project: dict) -> tuple[dict, str, str | None]:
    """(brand config, display name, brand profile id). Old projects fall back to their v1 style."""
    if project.get("brand_profile_id"):
        rows = store.select("brand_profiles", id=f"eq.{project['brand_profile_id']}")
        if rows:
            return brand.normalise(rows[0]["config"]), rows[0]["name"], rows[0]["id"]
    if project["reference_mode"] and project.get("custom_style"):
        return brand.from_legacy_style(project["custom_style"]["config"]), "Your style", None
    rows = store.select("styles", id=f"eq.{project['style_id'] or 'clean-vlog'}")
    legacy = rows[0]["config"] if rows else styles.DEFAULT
    return brand.from_legacy_style(legacy), (rows[0]["name"] if rows else "Clean Vlog"), None


def apply_overrides(cfg: dict, project: dict) -> dict:
    """The creator's own colour / emoji picks on the project beat the profile."""
    cap = cfg["captions"]
    for key, col in (("color", "caption_color"), ("highlight_color", "highlight_color"), ("emoji_use", "emoji_use")):
        if project.get(col):
            cap[key] = project[col]
    return cfg


def next_edl_version(project_id: str) -> int:
    rows = store.select("edl_versions", project_id=f"eq.{project_id}", select="version")
    return edl_lib.next_version([r["version"] for r in rows])


def save_edl(project_id: str, version: int, author: str, edl: dict):
    store.insert("edl_versions", {"project_id": project_id, "version": version, "label": edl_lib.label_for(version, author),
                                  "author": author, "edl": edl})


def handle_render(job: dict, log: store.JobLog, work: Path):
    project = store.select("projects", id=f"eq.{job['project_id']}")[0]
    store.patch("projects", {"id": project["id"]}, {"status": "processing"})
    clips = store.select("clips", project_id=f"eq.{project['id']}", order="order.asc")
    if not clips:
        raise RuntimeError("Nothing to render: this project has no clips.")
    cfg, style_name, profile_id = project_brand(project)
    cfg = apply_overrides(cfg, project)

    edl_in = None
    want = (job.get("params") or {}).get("edl_version")
    if want:                                           # the timeline's Export: render exactly that saved version
        rows = store.select("edl_versions", project_id=f"eq.{project['id']}", version=f"eq.{want}")
        if not rows:
            raise RuntimeError("That edit version was not found.")
        edl_in = rows[0]["edl"]

    log.say(f"Downloading {len(clips)} clip{'s' if len(clips) != 1 else ''}…", 4)
    paths = _download_all("raw-clips", clips, work)
    scope = ai.start_scope()
    out = work / "reel.mp4"
    mood = styles.music_mood(project["music_mood"], {"music_mood": cfg["music"]["mood"]}) or "none"
    res = pipeline.make_reel(
        paths, cfg, title="" if project["title"] == "Untitled edit" else project["title"], length_sec=project["target_length_sec"],
        captions=project["captions"], mood=mood, work=work / "r", out=out, music_dir=MUSIC, say=log.say,
        brand_profile_id=profile_id, edl_in=edl_in, voice_files=voice_files(project, edl_in, work))

    base = f"{project['user_id']}/{project['id']}/{job['id']}"
    log.say("Saving your reel…", 98)
    store.upload("renders", f"{base}.mp4", out, "video/mp4")
    thumb_path = None
    if res["thumb"]:
        store.upload("renders", f"{base}.jpg", res["thumb"], "image/jpeg")
        thumb_path = f"{base}.jpg"
    for clip, path in zip(clips, paths):               # keep each clip's speech so the timeline can snap trims to words
        a = next((x for x in res.get("analyses", []) if x["name"] == path.name), None)
        if a and a.get("transcript_segments") is not None and not clip.get("transcript"):
            store.patch("clips", {"id": clip["id"]}, {"transcript": a["transcript_segments"]})
    ai_version = None
    if res["ai_edl"]:                                  # history is append-only: the AI cut is saved as ai_v<n>
        ai_version = next_edl_version(project["id"])
        save_edl(project["id"], ai_version, "ai", res["ai_edl"])
    elif want:
        ai_version = None
    maybe_save_training_pair(project, res)
    result = {k: v for k, v in res.items() if k not in ("thumb", "ai_edl", "final_edl", "analyses")} | {
        "style_name": style_name, "thumb_path": thumb_path, "edl_version": want or ai_version, "ai_edl_version": ai_version}
    store.patch("projects", {"id": project["id"]}, {"status": "done"})
    log.done(output_path=f"{base}.mp4", result=result, cost_php=ai.pesos(scope), **metrics(scope, res))


def metrics(scope: dict, res: dict) -> dict:
    """Per-job: model used, tokens, render time (cost_php is set separately)."""
    return {"model": "demo" if ai.MOCK else ai.MODEL, "tokens_in": int(scope.get("prompt_tokens", 0)),
            "tokens_out": int(scope.get("completion_tokens", 0)), "render_seconds": res.get("render_seconds")}


def maybe_save_training_pair(project: dict, res: dict):
    """AI-vs-final pair for a future Direk model. Only for users who switched 'Help improve Direk' on."""
    rows = store.select("user_settings", user_id=f"eq.{project['user_id']}")
    if not (rows and rows[0].get("improve_direk")):
        return
    if res.get("ai_edl") is None and res.get("final_edl"):
        ai_rows = store.select("edl_versions", project_id=f"eq.{project['id']}", author="eq.ai", order="version.desc", limit="1")
        if not ai_rows:
            return
        pair = {"ai_edl": ai_rows[0]["edl"], "final_edl": res["final_edl"]}
    else:
        pair = {"ai_edl": res["ai_edl"], "final_edl": res["final_edl"]}
    store.insert("training_pairs", {"user_id": project["user_id"], "project_id": project["id"], **pair})


def handle_reference(job: dict, log: store.JobLog, work: Path):
    project = store.select("projects", id=f"eq.{job['project_id']}")[0]
    refs = store.select("reference_videos", project_id=f"eq.{project['id']}")
    if not refs:
        raise RuntimeError("Nothing to render: no reference videos.")
    log.say(f"Downloading {len(refs)} reference video{'s' if len(refs) != 1 else ''}…", 5)
    paths = _download_all("references", refs, work, "ref_")
    scope = ai.start_scope()
    card = pipeline.match_reference(paths, work / "r", log.say)
    store.patch("projects", {"id": project["id"]}, {"custom_style": card, "reference_mode": True})
    log.done(result={"style": card}, cost_php=ai.pesos(scope))


def _own(job: dict, paths: list[str]) -> list[str]:
    """The worker holds the service key, so it must never fetch a file the job's user does not own."""
    for path in paths:
        if not isinstance(path, str) or not path.startswith(f"{job['user_id']}/") or ".." in path:
            raise RuntimeError("That file does not belong to this account.")
    return paths


def _save_profile(job: dict, name: str, source: str, cfg: dict) -> dict:
    pid = (job.get("params") or {}).get("profile_id")
    if pid:                                            # re-analyse into an existing profile of this user
        rows = store.select("brand_profiles", id=f"eq.{pid}", user_id=f"eq.{job['user_id']}")
        if rows:
            return store.patch("brand_profiles", {"id": pid}, {"config": cfg, "source": source})[0]
    return store.insert("brand_profiles", {"user_id": job["user_id"], "name": name[:60] or "My style", "source": source, "config": cfg})


def handle_brand_videos(job: dict, log: store.JobLog, work: Path):
    prm = job.get("params") or {}
    paths = _own(job, list(prm.get("paths") or []))
    if not 1 <= len(paths) <= 5:
        raise RuntimeError("Use between 1 and 5 videos.")
    log.say(f"Downloading {len(paths)} video{'s' if len(paths) != 1 else ''}…", 5)
    local = []
    for i, sp in enumerate(paths):
        dest = work / "in" / f"v{i + 1}{Path(sp).suffix.lower() or '.mp4'}"
        store.download("references", sp, dest)
        local.append(dest)
    scope = ai.start_scope()
    cfg = analyze.profile_from_videos(local, work / "an", log.say)
    row = _save_profile(job, prm.get("name") or "My style", "videos", cfg)
    log.done(result={"profile_id": row["id"]}, cost_php=ai.pesos(scope), **metrics(scope, {}))


def handle_brand_words(job: dict, log: store.JobLog, work: Path):
    prm = job.get("params") or {}
    log.say("Reading your description…", 30)
    scope = ai.start_scope()
    cfg = analyze.profile_from_words(str(prm.get("text") or ""))
    row = _save_profile(job, prm.get("name") or "My style", "words", cfg)
    log.done(result={"profile_id": row["id"]}, cost_php=ai.pesos(scope), **metrics(scope, {}))


def _project_clips(job: dict) -> tuple[dict, dict, list[dict]]:
    project = store.select("projects", id=f"eq.{job['project_id']}")[0]
    cfg, _name, _pid = project_brand(project)
    return project, cfg, store.select("clips", project_id=f"eq.{project['id']}", order="order.asc")


def handle_hook_options(job: dict, log: store.JobLog, work: Path):
    project, cfg, clips = _project_clips(job)
    log.say("Looking for other strong openings…", 20)
    paths = _download_all("raw-clips", clips, work)
    infos = []
    for clip, path in zip(clips, paths):
        infos.append({"id": clip["id"], "name": path.name, "duration": float(clip["duration_sec"]),
                      "transcript_segments": clip.get("transcript") or [], "frames": media.keyframes(path, work / f"f_{clip['id']}", every=2.0, max_frames=5)})
    scope = ai.start_scope()
    edl_now = (job.get("params") or {}).get("edl") or {}
    first = (edl_now.get("segments") or [None])[0]
    opts = brain.hook_options(infos, first, brand.edit_profile(cfg))
    log.done(result={"options": opts}, cost_php=ai.pesos(scope), **metrics(scope, {}))


def handle_preview(job: dict, log: store.JobLog, work: Path, project: dict, cfg: dict, clips: list[dict], edl_now: dict):
    """Small, fast render of the timeline's current cut: one file, so picture, sound and playhead cannot drift apart."""
    from direk import render_edl
    cfg = apply_overrides(cfg, project)
    log.say("Preparing your preview…", 10)
    paths = _download_all("raw-clips", clips, work)
    by_id = {p.stem: p for p in paths}
    errs = edl_lib.validate(edl_now, {k: media.probe(v)["duration"] for k, v in by_id.items()})
    if errs:
        raise RuntimeError("That edit is not valid: " + errs[0])
    full = work / "full.mp4"
    log.say("Cutting…", 35)
    render_edl.render(edl_now, by_id, cfg, work / "pv", full, music_dir=MUSIC, preset="ultrafast", voice_files=voice_files(project, edl_now, work))
    small = work / "preview.mp4"
    media.run(["ffmpeg", "-y", "-v", "error", "-i", str(full), "-vf", "scale=360:640", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "30",
               "-c:a", "aac", "-b:a", "64k", "-movflags", "+faststart", str(small)])
    path = f"{project['user_id']}/{project['id']}/preview_{job['id']}.mp4"
    store.upload("renders", path, small, "video/mp4")
    log.done(result={"preview_path": path, "duration": media.probe(small)["duration"]})


def handle_regen_captions(job: dict, log: store.JobLog, work: Path):
    project, cfg, clips = _project_clips(job)
    edl_now = (job.get("params") or {}).get("edl")
    if not edl_now or edl_lib.validate(edl_now):
        raise RuntimeError("That edit is not valid.")
    if (job.get("params") or {}).get("mode") == "preview":
        return handle_preview(job, log, work, project, cfg, clips, edl_now)
    log.say("Writing new captions…", 30)
    scope = ai.start_scope()
    caps = brain.regen_captions(edl_now, {c["id"]: c.get("transcript") or [] for c in clips}, brand.edit_profile(cfg))
    log.done(result={"captions": caps}, cost_php=ai.pesos(scope), **metrics(scope, {}))


HANDLERS = {"render": handle_render, "reference_style": handle_reference, "brand_from_videos": handle_brand_videos,
            "brand_from_words": handle_brand_words, "hook_options": handle_hook_options,
            "regen_captions": handle_regen_captions}


def process(job: dict):
    log = store.JobLog(job["id"])
    work = Path(tempfile.mkdtemp(prefix="direk_"))
    try:
        ai.set_language((job.get("params") or {}).get("language"))
        HANDLERS[job["kind"]](job, log, work)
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
