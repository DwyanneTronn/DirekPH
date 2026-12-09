#!/usr/bin/env python3
"""End-to-end against the REAL Supabase project, acting as the app would (a throwaway user + Row Level Security).

  .venv/bin/python scripts/e2e_supabase.py

Creates a temporary user, uploads sample clips, queues jobs, runs the worker, checks the results, then deletes the
user and every file. Needs worker/.env (service key, only used to create/delete the test user) and mobile/.env (anon key).
"""
import json
import os
import subprocess
import sys
import time
import uuid
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from worker import env  # noqa: E402

env.load()
URL = os.environ["SUPABASE_URL"].rstrip("/")
SERVICE = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
ANON = next(l.split("=", 1)[1].strip() for l in (ROOT / "mobile/.env").read_text().splitlines() if l.startswith("EXPO_PUBLIC_SUPABASE_ANON_KEY="))
CLIPS = [ROOT / "samples/clips" / n for n in ("01_walk_in.mp4", "02_menu.mp4", "03_first_bite.mp4")]
SP = lambda k: {"apikey": k, "Authorization": f"Bearer {k}"}  # noqa: E731
ok_count = 0


def check(cond, msg):
    global ok_count
    if not cond:
        print(f"  FAIL  {msg}")
        raise SystemExit(1)
    ok_count += 1
    print(f"  ok    {msg}")


class Api:
    def __init__(self, token):
        self.h = {"apikey": ANON, "Authorization": f"Bearer {token}"}

    def get(self, table, **params):
        r = httpx.get(f"{URL}/rest/v1/{table}", headers=self.h, params={"select": "*", **params}, timeout=30)
        r.raise_for_status()
        return r.json()

    def post(self, table, body, expect_ok=True):
        r = httpx.post(f"{URL}/rest/v1/{table}", headers={**self.h, "Prefer": "return=representation"}, json=body, timeout=30)
        if expect_ok:
            r.raise_for_status()
            return r.json()[0]
        return r

    def patch(self, table, match, body):
        r = httpx.patch(f"{URL}/rest/v1/{table}", headers={**self.h, "Prefer": "return=representation"}, params=match, json=body, timeout=30)
        return r

    def upload(self, bucket, path, file):
        r = httpx.post(f"{URL}/storage/v1/object/{bucket}/{path}", headers={**self.h, "Content-Type": "video/mp4"}, content=file.read_bytes(), timeout=120)
        r.raise_for_status()

    def signed(self, bucket, path):
        r = httpx.post(f"{URL}/storage/v1/object/sign/{bucket}/{path}", headers=self.h, json={"expiresIn": 300}, timeout=30)
        r.raise_for_status()
        return URL + "/storage/v1" + r.json()["signedURL"]


def wait_job(api, job_id, timeout=420):
    t0 = time.time()
    while time.time() - t0 < timeout:
        j = api.get("jobs", id=f"eq.{job_id}")[0]
        if j["status"] in ("done", "failed"):
            return j
        time.sleep(3)
    raise SystemExit("  FAIL  job timed out")


def duration(path):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True).stdout)


def main():
    email, pw = f"e2e-{uuid.uuid4().hex[:8]}@example.com", uuid.uuid4().hex + "Aa1!"
    r = httpx.post(f"{URL}/auth/v1/admin/users", headers=SP(SERVICE), json={"email": email, "password": pw, "email_confirm": True}, timeout=30)
    r.raise_for_status()
    uid = r.json()["id"]
    worker = None
    try:
        tok = httpx.post(f"{URL}/auth/v1/token?grant_type=password", headers={"apikey": ANON}, json={"email": email, "password": pw}, timeout=30).json()["access_token"]
        api = Api(tok)
        print("[setup] throwaway user created and signed in")
        presets = api.get("brand_profiles", user_id="is.null")
        check(len(presets) == 5, "user can read the 5 built-in presets")
        clean = next(p for p in presets if p["name"] == "Clean Vlog")

        proj = api.post("projects", {"user_id": uid, "title": "e2e golf test", "status": "uploading", "brand_profile_id": clean["id"], "target_length_sec": 15, "music_mood": "chill"})
        for i, f in enumerate(CLIPS):
            path = f"{uid}/{proj['id']}/{uuid.uuid4()}.mp4"
            api.upload("raw-clips", path, f)
            api.post("clips", {"project_id": proj["id"], "storage_path": path, "duration_sec": 6, "order": i})
        check(len(api.get("clips", project_id=f"eq.{proj['id']}")) == 3, "3 clips uploaded under RLS")

        worker = subprocess.Popen([str(ROOT / ".venv/bin/python"), "-m", "worker.worker"], cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)

        print("[1] AI first cut")
        api.patch("projects", {"id": f"eq.{proj['id']}"}, {"status": "queued"})
        job = api.post("jobs", {"project_id": proj["id"], "kind": "render"})
        j = wait_job(api, job["id"])
        check(j["status"] == "done", f"render job finished ({j.get('error') or 'ok'})")
        check(j["model"] and j["render_seconds"] is not None, f"job metrics recorded: model={j['model']} tokens={j['tokens_in']}/{j['tokens_out']} render={j['render_seconds']}s")
        out = ROOT / "data/e2e_ai.mp4"
        out.parent.mkdir(exist_ok=True)
        out.write_bytes(httpx.get(api.signed("renders", j["output_path"]), timeout=120).content)
        check(duration(out) > 5, f"reel downloadable, {duration(out):.1f}s")
        v = api.get("edl_versions", project_id=f"eq.{proj['id']}", order="version.asc")
        check(len(v) == 1 and v[0]["label"] == "ai_v1" and v[0]["author"] == "ai", "ai_v1 EDL saved")
        ai_edl = v[0]["edl"]

        print("[2] timeline edit -> user_v2 -> export")
        edit = json.loads(json.dumps(ai_edl))
        edit["segments"] = edit["segments"][:3]
        edit["segments"][0]["out_sec"] = round(edit["segments"][0]["in_sec"] + 1.0, 3)
        edit["segments"][1]["speed"] = 2
        edit["captions"] = [{"id": "c1", "start_sec": 0, "end_sec": 1, "text": "edited on phone", "style_ref": "default", "emphasis_words": ["phone"]}]
        sec = sum((s["out_sec"] - s["in_sec"]) / s.get("speed", 1) for s in edit["segments"])
        api.post("edl_versions", {"project_id": proj["id"], "version": 2, "label": "user_v2", "author": "user", "edl": edit})
        job2 = api.post("jobs", {"project_id": proj["id"], "kind": "render", "params": {"edl_version": 2}})
        j2 = wait_job(api, job2["id"])
        check(j2["status"] == "done", f"export of user_v2 finished ({j2.get('error') or 'ok'})")
        out2 = ROOT / "data/e2e_user.mp4"
        out2.write_bytes(httpx.get(api.signed("renders", j2["output_path"]), timeout=120).content)
        check(abs(duration(out2) - sec) < 0.3, f"rendered length {duration(out2):.2f}s equals the edit's {sec:.2f}s exactly")
        check(len(api.get("edl_versions", project_id=f"eq.{proj['id']}")) == 2, "history kept: ai_v1 and user_v2 both exist")

        print("[3] security")
        bad = api.post("edl_versions", {"project_id": proj["id"], "version": 3, "label": "ai_v3", "author": "ai", "edl": edit}, expect_ok=False)
        check(bad.status_code in (401, 403), "user cannot write an 'ai' version")
        up = api.patch("edl_versions", {"project_id": f"eq.{proj['id']}", "version": "eq.2"}, {"edl": {}})
        check(up.json() == [], "user cannot overwrite a saved version")
        other = httpx.get(f"{URL}/rest/v1/edl_versions", headers={"apikey": ANON}, params={"select": "id"}, timeout=30)
        check(other.json() == [], "signed-out visitor sees no EDLs")

        print("[4] consent")
        check(api.get("training_pairs") == [], "no training data stored while consent is off")
        api.post("user_settings", {"user_id": uid, "improve_direk": True})
        job3 = api.post("jobs", {"project_id": proj["id"], "kind": "render", "params": {"edl_version": 2}})
        wait_job(api, job3["id"])
        check(len(api.get("training_pairs")) == 1, "AI-vs-final pair stored once consent is on")
        httpx.delete(f"{URL}/rest/v1/training_pairs", headers=api.h, params={"user_id": f"eq.{uid}"}, timeout=30)
        check(api.get("training_pairs") == [], "user can delete their training data")

        print("[5] brand profile from 3 uploaded videos (limit: 2 minutes)")
        STYLE = ROOT / "samples/style"
        paths = []
        for n in ("fast_caps", "soft_lower", "elegant_top"):
            pth = f"{uid}/styles/{uuid.uuid4()}.mp4"
            api.upload("references", pth, STYLE / f"{n}.mp4")
            paths.append(pth)
        t0 = time.time()
        jb = api.post("jobs", {"kind": "brand_from_videos", "params": {"paths": paths, "name": "My golf look"}})
        jv = wait_job(api, jb["id"], 240)
        took = time.time() - t0
        check(jv["status"] == "done", f"profile job finished ({jv.get('error') or 'ok'})")
        check(took < 120, f"3 videos analysed in {took:.0f}s (< 120s)")
        prof = api.get("brand_profiles", id=f"eq.{jv['result']['profile_id']}")[0]
        check(prof["source"] == "videos" and prof["user_id"] == uid and prof["name"] == "My golf look", "profile saved to this user")
        check(prof["config"]["confidence"] and prof["config"]["evidence"], "profile carries confidence + evidence")
        check(prof["config"]["evidence"].get("pacing.avg_shot_sec", "").startswith("Measured"), "pacing is measured, not guessed")

        print("[6] profile from words, default profile, using a profile")
        jw = api.post("jobs", {"kind": "brand_from_words", "params": {"text": "lowercase captions, slow, warm, chill Taglish", "name": "Chill"}})
        jwd = wait_job(api, jw["id"], 120)
        check(jwd["status"] == "done", f"words job finished ({jwd.get('error') or 'ok'})")
        wp = api.get("brand_profiles", id=f"eq.{jwd['result']['profile_id']}")[0]
        check(wp["config"]["captions"]["casing"] == "lowercase", f"'lowercase' understood (casing={wp['config']['captions']['casing']})")
        check(wp["config"]["confidence"]["captions.casing"] > wp["config"]["confidence"]["captions.font_family"], "stated fields more confident than unstated ones")
        d = api.patch("brand_profiles", {"id": f"eq.{wp['id']}"}, {"is_default": True})
        check(d.status_code == 200 and d.json()[0]["is_default"], "profile set as default")
        two = api.patch("brand_profiles", {"id": f"eq.{prof['id']}"}, {"is_default": True})
        check(two.status_code >= 400, "a second default is refused (one default per user)")
        pre = api.patch("brand_profiles", {"user_id": "is.null"}, {"name": "Hacked"})
        check(pre.json() == [], "presets cannot be edited by a user")
        api.patch("projects", {"id": f"eq.{proj['id']}"}, {"brand_profile_id": wp["id"], "status": "queued"})
        j4 = wait_job(api, api.post("jobs", {"project_id": proj["id"], "kind": "render"})["id"])
        check(j4["status"] == "done", f"render with the new profile finished ({j4.get('error') or 'ok'})")

        print("[7] the worker refuses files the user does not own")
        other = f"{'00000000-0000-0000-0000-000000000000'}/styles/x.mp4"
        jx = wait_job(api, api.post("jobs", {"kind": "brand_from_videos", "params": {"paths": [other]}})["id"], 60)
        check(jx["status"] == "failed", "job for someone else's file fails safely")

        print("[8] timeline support: draft autosave, transcripts, hook options, regenerate captions")
        check(len(api.get("clips", project_id=f"eq.{proj['id']}", select="id,transcript")) == 3, "clips readable with transcript column")
        up = httpx.post(f"{URL}/rest/v1/edl_drafts", headers={**api.h, "Prefer": "resolution=merge-duplicates,return=representation"}, params={"on_conflict": "project_id"},
                        json={"project_id": proj["id"], "edl": edit, "base_version": 2}, timeout=30)
        check(up.status_code in (200, 201), "autosave draft written")
        up2 = httpx.post(f"{URL}/rest/v1/edl_drafts", headers={**api.h, "Prefer": "resolution=merge-duplicates,return=representation"}, params={"on_conflict": "project_id"},
                         json={"project_id": proj["id"], "edl": {**edit, "grade": "warm"}, "base_version": 2}, timeout=30)
        check(up2.status_code in (200, 201) and api.get("edl_drafts")[0]["edl"]["grade"] == "warm" and len(api.get("edl_drafts")) == 1, "draft overwritten in place (one row)")
        jh = wait_job(api, api.post("jobs", {"project_id": proj["id"], "kind": "hook_options", "params": {"edl": edit}})["id"], 180)
        check(jh["status"] == "done" and len(jh["result"]["options"]) >= 1, f"hook options returned: {len(jh['result']['options'])} ({jh['result']['options'][0]['caption']!r})")
        clip_ids = {c["id"] for c in api.get("clips", project_id=f"eq.{proj['id']}")}
        check(all(o["clip_id"] in clip_ids and o["out_sec"] > o["in_sec"] for o in jh["result"]["options"]), "every hook option points at a real clip with a valid range")
        jc = wait_job(api, api.post("jobs", {"project_id": proj["id"], "kind": "regen_captions", "params": {"edl": edit}})["id"], 180)
        check(jc["status"] == "done", f"captions regenerated ({jc.get('error') or 'ok'}): {len(jc['result']['captions'])} captions")
        sys.path.insert(0, str(ROOT))
        from direk import edl as edlmod
        merged = {**edit, "captions": jc["result"]["captions"]}
        check(edlmod.validate(edlmod.repair(merged)) == [], "regenerated captions give a valid EDL")
        jp = wait_job(api, api.post("jobs", {"project_id": proj["id"], "kind": "regen_captions", "params": {"mode": "preview", "edl": edit}})["id"], 240)
        check(jp["status"] == "done" and jp["result"].get("preview_path"), f"preview rendered ({jp.get('error') or 'ok'}): {jp['result'].get('duration')}s")
        check(abs(jp["result"]["duration"] - edlmod.duration(edit)) < 0.4, "preview length matches the edit, so the ticker and picture agree")
        # editor v3: voice-over upload + every new field rendered through the real worker
        import tempfile
        vo_file = Path(tempfile.mkdtemp()) / "vo.m4a"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-c:a", "aac", str(vo_file)], check=True)
        vo_path = f"{uid}/voiceovers/e2e.m4a"
        api.upload("raw-clips", vo_path, vo_file)
        v3 = json.loads(json.dumps(edit))
        v3["segments"][0].update({"crop": {"x": 0.5, "y": 0.5, "scale": 1}, "crop_end": {"x": 0.5, "y": 0.5, "scale": 1.6}, "volume": 0.5, "grade": "vintage", "transition_in": "flash"})
        v3["captions"] = (v3["captions"] or [{"id": "k", "start_sec": 0, "end_sec": 1, "text": "hi"}])
        v3["captions"][0].update({"font_family": "Bangers", "color": "#FF0000", "size_scale": 1.3, "position": "top"})
        v3["overlays"] = [{"id": "o1", "type": "sticker", "start_sec": 0, "end_sec": 1.5, "content": "⛳", "x": 0.8, "y": 0.2, "animation": "pop"}]
        v3["voiceovers"] = [{"id": "v1", "path": vo_path, "start_sec": 0.5, "duration_sec": 2, "volume_db": 0}]
        check(edlmod.validate(v3) == [], "editor v3 EDL validates")
        j3 = wait_job(api, api.post("jobs", {"project_id": proj["id"], "kind": "regen_captions", "params": {"mode": "preview", "edl": v3}})["id"], 240)
        check(j3["status"] == "done", f"preview with keyframes, filters, overlay, caption style and voice-over renders ({j3.get('error') or 'ok'})")
        stolen = json.loads(json.dumps(v3)); stolen["voiceovers"][0]["path"] = "00000000-0000-0000-0000-000000000000/voiceovers/x.m4a"
        j4 = wait_job(api, api.post("jobs", {"project_id": proj["id"], "kind": "regen_captions", "params": {"mode": "preview", "edl": stolen}})["id"], 120)
        check(j4["status"] == "failed", "a voice-over from someone else's folder is refused")
        bad = wait_job(api, api.post("jobs", {"project_id": proj["id"], "kind": "regen_captions", "params": {"edl": {"nonsense": 1}}})["id"], 60)
        check(bad["status"] == "failed", "an invalid EDL is rejected, not rendered")
        print(f"\nPASSED ({ok_count} checks)")
    finally:
        if worker:
            worker.terminate()
        # cleanup: files first (the storage API), then the user (cascades to every row)
        for bucket in ("raw-clips", "renders", "references"):
            lst = httpx.post(f"{URL}/storage/v1/object/list/{bucket}", headers=SP(SERVICE), json={"prefix": uid, "limit": 1000}, timeout=30)
            for folder in (lst.json() if lst.status_code == 200 else []):
                sub = httpx.post(f"{URL}/storage/v1/object/list/{bucket}", headers=SP(SERVICE), json={"prefix": f"{uid}/{folder['name']}", "limit": 1000}, timeout=30).json()
                paths = [f"{uid}/{folder['name']}/{o['name']}" for o in sub if o.get("id")]
                if paths:
                    httpx.request("DELETE", f"{URL}/storage/v1/object/{bucket}", headers=SP(SERVICE), json={"prefixes": paths}, timeout=30)
        httpx.delete(f"{URL}/auth/v1/admin/users/{uid}", headers=SP(SERVICE), timeout=30)
        print("[cleanup] throwaway user and files deleted")


main()
