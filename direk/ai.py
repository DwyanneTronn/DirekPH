"""Grok client (xAI API) with a demo/mock mode.

Everything model-related lives here so it can be swapped at the event once you
confirm model names at the Setup Bar. Set DIREK_MOCK=1 (or leave XAI_API_KEY
empty) to run the whole app with canned Taglish answers and no network.
"""
from __future__ import annotations

import base64
import contextvars
import json
import os
import re
import time
from pathlib import Path

import httpx

XAI_BASE = os.getenv("XAI_BASE_URL", "https://api.x.ai/v1")
XAI_KEY = os.getenv("XAI_API_KEY", "")
MODEL = os.getenv("XAI_MODEL", "grok-4.7")            # text + vision
FAST_MODEL = os.getenv("XAI_FAST_MODEL", MODEL)       # chat/interview
MOCK = os.getenv("DIREK_MOCK", "0") == "1" or not XAI_KEY

# Running total of tokens, so you can show cost per reel in the demo.
USAGE = {"prompt_tokens": 0, "completion_tokens": 0, "calls": 0}
# Per-request/per-job counter (each request or background job sets its own).
_SCOPE: contextvars.ContextVar[dict | None] = contextvars.ContextVar("direk_usage", default=None)

# Rough price for the peso cost meter. Set these to the real rates of the model you use.
PRICE_IN = float(os.getenv("XAI_PRICE_IN_PER_M", "0.20"))     # USD per 1M input tokens
PRICE_OUT = float(os.getenv("XAI_PRICE_OUT_PER_M", "0.50"))   # USD per 1M output tokens
PRICE_SEARCH = float(os.getenv("XAI_PRICE_PER_SEARCH", "0.005"))
PHP_PER_USD = float(os.getenv("PHP_PER_USD", "58"))


def start_scope() -> dict:
    d = {"prompt_tokens": 0, "completion_tokens": 0, "calls": 0, "searches": 0}
    _SCOPE.set(d)
    return d


def pesos(u: dict) -> float:
    usd = (u.get("prompt_tokens", 0) * PRICE_IN + u.get("completion_tokens", 0) * PRICE_OUT) / 1e6 \
        + u.get("searches", 0) * PRICE_SEARCH
    return round(usd * PHP_PER_USD, 2)


class AIError(RuntimeError):
    pass


def _headers():
    return {"Authorization": f"Bearer {XAI_KEY}", "Content-Type": "application/json"}


def _track(usage: dict | None, search: bool = False):
    pin = (usage or {}).get("prompt_tokens") or (usage or {}).get("input_tokens") or 0
    pout = (usage or {}).get("completion_tokens") or (usage or {}).get("output_tokens") or 0
    for d in (USAGE, _SCOPE.get()):
        if d is None:
            continue
        d["calls"] = d.get("calls", 0) + 1
        d["prompt_tokens"] = d.get("prompt_tokens", 0) + pin
        d["completion_tokens"] = d.get("completion_tokens", 0) + pout
        if search:
            d["searches"] = d.get("searches", 0) + 1


def image_part(path: Path) -> dict:
    b64 = base64.b64encode(path.read_bytes()).decode()
    return {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}", "detail": "low"}}


FALLBACK_MODEL = os.getenv("XAI_FALLBACK_MODEL", "")      # tried once if the main model stays busy
_BUSY = (429, 500, 502, 503, 504)


def _post_chat(body: dict) -> httpx.Response:
    """POST with a few retries when the provider is busy (429/5xx) or slow."""
    last: Exception | None = None
    for wait in (0, 2, 5):
        if wait:
            time.sleep(wait)
        try:
            r = httpx.post(f"{XAI_BASE}/chat/completions", headers=_headers(), json=body, timeout=120)
        except httpx.HTTPError as e:
            last = e
            continue
        if r.status_code not in _BUSY:
            return r
        last = AIError(f"The AI service is busy ({r.status_code}): {r.text[:200]}")
    raise AIError(f"Could not reach the AI service: {last}")


def chat(messages: list[dict], model: str | None = None, temperature: float = 0.7) -> str:
    """OpenAI-compatible chat completion (xAI by default; any compatible provider via XAI_BASE_URL)."""
    body = {"model": model or MODEL, "messages": messages, "temperature": temperature}
    try:
        r = _post_chat(body)
    except AIError:
        if not FALLBACK_MODEL or FALLBACK_MODEL == body["model"]:
            raise
        r = _post_chat({**body, "model": FALLBACK_MODEL})
    if r.status_code != 200:
        raise AIError(f"The AI service returned {r.status_code}: {r.text[:400]}")
    data = r.json()
    _track(data.get("usage"))
    return data["choices"][0]["message"]["content"]


def extract_json(text: str):
    """Pull the first JSON object/array out of a model answer."""
    m = re.search(r"```(?:json)?\s*(\{.*?\}|\[.*?\])\s*```", text, re.S)
    raw = m.group(1) if m else None
    if raw is None:
        start = min([i for i in (text.find("{"), text.find("[")) if i != -1], default=-1)
        if start == -1:
            raise AIError("The AI did not return JSON. Try again.")
        raw = text[start:]
        end = max(raw.rfind("}"), raw.rfind("]"))
        raw = raw[: end + 1]
    try:
        return json.loads(raw)
    except json.JSONDecodeError as e:
        raise AIError(f"The AI returned malformed JSON: {e}") from e


def chat_json(system: str, user_content, model: str | None = None):
    msgs = [{"role": "system", "content": system + "\nReply with JSON only."},
            {"role": "user", "content": user_content}]
    return extract_json(chat(msgs, model=model, temperature=0.4))


def search_x(prompt: str) -> tuple[str, list[str]]:
    """Ask Grok with live X + web search (Responses API, x_search tool).

    Returns (text, citations). Raises AIError if the endpoint shape differs,
    so callers can fall back to plain chat.
    """
    body = {
        "model": MODEL,
        "input": [{"role": "user", "content": prompt}],
        "tools": [{"type": "x_search"}, {"type": "web_search"}],
    }
    try:
        r = httpx.post(f"{XAI_BASE}/responses", headers=_headers(), json=body, timeout=240)
    except httpx.HTTPError as e:
        raise AIError(f"Could not reach Grok search: {e}") from e
    if r.status_code != 200:
        raise AIError(f"Grok search returned {r.status_code}: {r.text[:300]}")
    data = r.json()
    _track(data.get("usage"), search=True)
    text = data.get("output_text") or ""
    if not text:
        for item in data.get("output", []):
            for c in item.get("content", []) or []:
                if c.get("type") in ("output_text", "text"):
                    text += c.get("text", "")
    cites = data.get("citations") or []
    cites = [c if isinstance(c, str) else c.get("url", "") for c in cites]
    if not text:
        raise AIError("Grok search returned no text")
    return text, cites


# ---------------------------------------------------------------- transcription

GROQ_KEY = os.getenv("GROQ_API_KEY", "")
XAI_STT_URL = os.getenv("XAI_STT_URL", "")            # set if you use Grok speech-to-text
XAI_STT_MODEL = os.getenv("XAI_STT_MODEL", "grok-voice-transcribe-2.0")


# "taglish" (default, mixed Tagalog + English as spoken) or "english" (all English output).
_LANG: contextvars.ContextVar[str] = contextvars.ContextVar("direk_lang", default="taglish")


def set_language(lang: str | None) -> None:
    _LANG.set("english" if str(lang).lower() == "english" else "taglish")


def language_rule() -> str:
    if _LANG.get() == "english":
        return "LANGUAGE: write every caption, hook and line in plain natural English only. No Tagalog words."
    return ("LANGUAGE: write in natural Taglish, the way Filipinos really talk, mixing Tagalog and English as the speaker does. "
            "Keep the speaker's own words and spelling.")


def _gemini_transcribe(audio: Path) -> dict:
    """Speech to text with Gemini (same key as the editor brain, no extra account). Handles Taglish code-switching."""
    if not XAI_KEY or "generativelanguage" not in XAI_BASE:
        return {"text": "", "segments": []}
    english = _LANG.get() == "english"
    ask = ("Transcribe the speech in this audio with timestamps. " +
           ("Write everything in English (translate any Tagalog to English). " if english else
            "The speaker mixes Tagalog and English (Taglish): keep each word in the language it was spoken, "
            "spell Tagalog the way Filipinos type it. ") +
           'Return JSON only: {"segments":[{"start":seconds_as_number,"end":seconds_as_number,"text":"..."}]}. '
           "Segments are one short phrase each (2 to 8 seconds). If there is no speech, return {\"segments\":[]}.")
    b64 = base64.b64encode(audio.read_bytes()).decode()
    body = {"model": FALLBACK_MODEL or MODEL, "temperature": 0, "response_format": {"type": "json_object"}, "messages": [{"role": "user", "content": [
        {"type": "text", "text": ask}, {"type": "input_audio", "input_audio": {"data": b64, "format": "mp3"}}]}]}
    try:
        r = _post_chat(body)
        if r.status_code != 200:
            return {"text": "", "segments": []}
        data = r.json(); _track(data.get("usage"))
        raw = extract_json(data["choices"][0]["message"]["content"])
        segs = [{"start": float(x["start"]), "end": float(x["end"]), "text": str(x["text"]).strip()}
                for x in (raw.get("segments") if isinstance(raw, dict) else raw) or []
                if str(x.get("text", "")).strip() and float(x["end"]) > float(x["start"])]
        return {"text": " ".join(x["text"] for x in segs), "segments": segs}
    except (AIError, KeyError, ValueError, TypeError):
        return {"text": "", "segments": []}


def transcribe(audio: Path) -> dict:
    """Return {"text": str, "segments": [{"start","end","text"}]}.

    Order: Grok STT (if XAI_STT_URL set) -> Groq Whisper -> empty (no captions
    from speech; the plan's script is used for captions instead).
    """
    if MOCK:
        return {"text": "", "segments": []}
    attempts = []
    if XAI_STT_URL and XAI_KEY:
        attempts.append((XAI_STT_URL, XAI_KEY, XAI_STT_MODEL))
    if GROQ_KEY:
        attempts.append(("https://api.groq.com/openai/v1/audio/transcriptions", GROQ_KEY, "whisper-large-v3"))
    for url, key, model in attempts:
        try:
            with audio.open("rb") as f:
                r = httpx.post(url, headers={"Authorization": f"Bearer {key}"},
                               files={"file": (audio.name, f, "audio/mpeg")},
                               data={"model": model, "response_format": "verbose_json"},
                               timeout=180)
            if r.status_code == 200:
                d = r.json()
                segs = [{"start": float(s.get("start", 0)), "end": float(s.get("end", 0)),
                         "text": s.get("text", "").strip()} for s in d.get("segments", []) or []]
                if not segs and d.get("words"):          # Grok /v1/stt returns words, not segments
                    segs = words_to_segments(d["words"])
                return {"text": d.get("text", ""), "segments": segs}
        except httpx.HTTPError:
            continue
    return _gemini_transcribe(audio)


def words_to_segments(words: list[dict], max_gap: float = 0.6, max_words: int = 10) -> list[dict]:
    """Group word timestamps ({text,start,end}) into caption-sized segments."""
    segs, cur = [], []
    for w in words:
        if cur and (float(w["start"]) - float(cur[-1]["end"]) > max_gap or len(cur) >= max_words):
            segs.append(cur)
            cur = []
        cur.append(w)
    if cur:
        segs.append(cur)
    return [{"start": float(s[0]["start"]), "end": float(s[-1]["end"]),
             "text": " ".join(w["text"].strip() for w in s).strip()} for s in segs]


# ---------------------------------------------------------------- image + voice

IMAGE_MODEL = os.getenv("XAI_IMAGE_MODEL", "grok-imagine-image-2.0")
VOICE_MODEL = os.getenv("XAI_VOICE_MODEL", "grok-voice-latest")


def generate_image(prompt: str, aspect_ratio: str = "9:16") -> bytes:
    """Grok Imagine. Returns image bytes (JPEG/PNG)."""
    body = {"model": IMAGE_MODEL, "prompt": prompt, "n": 1, "aspect_ratio": aspect_ratio,
            "response_format": "b64_json"}
    try:
        r = httpx.post(f"{XAI_BASE}/images/generations", headers=_headers(), json=body, timeout=180)
    except httpx.HTTPError as e:
        raise AIError(f"Could not reach Grok Imagine: {e}") from e
    if r.status_code != 200:
        raise AIError(f"Grok Imagine returned {r.status_code}: {r.text[:300]}")
    item = (r.json().get("data") or [{}])[0]
    if item.get("b64_json"):
        return base64.b64decode(item["b64_json"])
    if item.get("url"):
        return httpx.get(item["url"], timeout=60).content
    raise AIError("Grok Imagine returned no image")


def voice_client_secret(seconds: int = 600) -> dict:
    """Short-lived token so the browser can open the Grok Voice realtime socket directly."""
    try:
        r = httpx.post(f"{XAI_BASE}/realtime/client_secrets", headers=_headers(),
                       json={"expires_after": {"seconds": seconds}}, timeout=20)
    except httpx.HTTPError as e:
        raise AIError(f"Could not reach Grok Voice: {e}") from e
    if r.status_code != 200:
        raise AIError(f"Grok Voice token returned {r.status_code}: {r.text[:300]}")
    d = r.json()
    value = d.get("value") or (d.get("client_secret") or {}).get("value")
    if not value:
        raise AIError("Grok Voice returned no token")
    return {"value": value, "expires_at": d.get("expires_at"), "model": VOICE_MODEL}
