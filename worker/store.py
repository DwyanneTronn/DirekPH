"""Supabase access for the worker: plain REST over httpx, using the service role key.

The service role key bypasses Row Level Security, so it must only ever live in worker/.env.
"""
from __future__ import annotations

import os
import time
from pathlib import Path

import httpx

URL = os.getenv("SUPABASE_URL", "").rstrip("/")
KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")


def configured() -> bool:
    return bool(URL and KEY)


def _h(extra: dict | None = None) -> dict:
    return {"apikey": KEY, "Authorization": f"Bearer {KEY}", **(extra or {})}


def _check(r: httpx.Response):
    if r.status_code >= 400:
        raise RuntimeError(f"Supabase {r.request.method} {r.request.url.path} -> {r.status_code}: {r.text[:300]}")
    return r


def select(table: str, **params) -> list[dict]:
    """select('clips', project_id='eq.<id>', order='order.asc')"""
    r = _check(httpx.get(f"{URL}/rest/v1/{table}", headers=_h(), params={"select": "*", **params}, timeout=30))
    return r.json()


def patch(table: str, match: dict, values: dict, only_if: dict | None = None) -> list[dict]:
    """Update rows; `only_if` adds extra filters (used to claim a job atomically)."""
    params = {k: f"eq.{v}" for k, v in {**match, **(only_if or {})}.items()}
    r = _check(httpx.patch(f"{URL}/rest/v1/{table}", headers=_h({"Prefer": "return=representation"}),
                           params=params, json=values, timeout=30))
    return r.json()


def insert(table: str, values: dict) -> dict:
    r = _check(httpx.post(f"{URL}/rest/v1/{table}", headers=_h({"Prefer": "return=representation"}), json=values, timeout=30))
    return r.json()[0]


def claim_next_job() -> dict | None:
    """Oldest queued job -> processing. The status filter makes the claim atomic across workers."""
    rows = select("jobs", status="eq.queued", order="created_at.asc", limit="1")
    if not rows:
        return None
    got = patch("jobs", {"id": rows[0]["id"]}, {"status": "processing", "progress": 1}, only_if={"status": "queued"})
    return got[0] if got else None


def download(bucket: str, path: str, dest: Path):
    dest.parent.mkdir(parents=True, exist_ok=True)
    with httpx.stream("GET", f"{URL}/storage/v1/object/{bucket}/{path}", headers=_h(), timeout=300) as r:
        if r.status_code >= 400:
            r.read()
            raise RuntimeError(f"Supabase download {bucket}/{path} -> {r.status_code}: {r.text[:200]}")
        with dest.open("wb") as f:
            for chunk in r.iter_bytes(1 << 20):
                f.write(chunk)


def upload(bucket: str, path: str, src: Path, content_type: str):
    with src.open("rb") as f:
        _check(httpx.post(f"{URL}/storage/v1/object/{bucket}/{path}",
                          headers=_h({"Content-Type": content_type, "x-upsert": "true"}),
                          content=f.read(), timeout=600))


def remove(bucket: str, paths: list[str]):
    if paths:
        _check(httpx.request("DELETE", f"{URL}/storage/v1/object/{bucket}", headers=_h(), json={"prefixes": paths}, timeout=60))


class JobLog:
    """Keeps the jobs row in step: progress, the human-readable director's log, and cost."""

    def __init__(self, job_id: str):
        self.id = job_id
        self.lines: list[dict] = []

    def say(self, message: str, progress: int | None = None):
        self.lines.append({"time": time.strftime("%H:%M:%S"), "message": message})
        vals = {"log": self.lines}
        if progress is not None:
            vals["progress"] = max(0, min(100, int(progress)))
        patch("jobs", {"id": self.id}, vals)

    def done(self, **vals):
        patch("jobs", {"id": self.id}, {"status": "done", "progress": 100, "log": self.lines, **vals})

    def fail(self, friendly: str):
        self.lines.append({"time": time.strftime("%H:%M:%S"), "message": friendly})
        patch("jobs", {"id": self.id}, {"status": "failed", "error": friendly, "log": self.lines})
