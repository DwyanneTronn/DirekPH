"""Synthesises small royalty-free background loops into ./music (no samples, no licences). Run: .venv/bin/python scripts/make_music.py"""
import subprocess, wave
from pathlib import Path
import numpy as np

SR = 32000
OUT = Path(__file__).resolve().parent.parent / "music"
note = lambda m: 440 * 2 ** ((m - 69) / 12)

def tone(f, n, kind="sine"):
    t = np.arange(n) / SR
    w = np.sin(2 * np.pi * f * t)
    if kind == "soft": w += 0.4 * np.sin(4 * np.pi * f * t) + 0.15 * np.sin(6 * np.pi * f * t)
    if kind == "saw": w = 2 * ((f * t) % 1) - 1
    return w

def env(n, a=0.02, r=0.3):
    e = np.ones(n); na = int(a * SR); nr = min(n, int(r * SR))
    e[:na] = np.linspace(0, 1, na); e[-nr:] *= np.linspace(1, 0, nr); return e

def kick(n=int(0.25 * SR)):
    t = np.arange(n) / SR; return np.sin(2 * np.pi * (50 + 110 * np.exp(-t * 30)) * t) * np.exp(-t * 14)
def hat(n=int(0.05 * SR)):
    return np.random.default_rng(1).uniform(-1, 1, n) * np.exp(-np.arange(n) / SR * 90) * 0.5
def snare(n=int(0.18 * SR)):
    return np.random.default_rng(2).uniform(-1, 1, n) * np.exp(-np.arange(n) / SR * 22) * 0.7

def make(name, bpm, chords, bass_oct, wave_kind, drums, vol=0.5, bars=16, swing=0.0, lead=None):
    beat = 60 / bpm; total = int(bars * 4 * beat * SR); mix = np.zeros(total + SR)
    rng = np.random.default_rng(7)
    def put(sig, at, g):
        i = int(at * SR); mix[i:i + len(sig)] += sig[: len(mix) - i] * g
    for bar in range(bars):
        ch = chords[bar % len(chords)]; t0 = bar * 4 * beat
        n = int(4 * beat * SR)
        pad = sum(tone(note(m), n, wave_kind) for m in ch) / len(ch)
        put(pad * env(n, 0.15, 0.6), t0, 0.35)
        put(tone(note(ch[0] - 12 * bass_oct), n, "sine") * env(n, 0.01, 0.4), t0, 0.35)
        if lead:
            for k in range(8):
                m = ch[int(rng.integers(0, len(ch)))] + 12 * (1 + int(rng.integers(0, 2)))
                ln = int(0.4 * beat * SR); put(tone(note(m), ln) * env(ln, 0.01, 0.2), t0 + k * 0.5 * beat, 0.12)
        for b in range(4):
            tb = t0 + b * beat
            if "kick" in drums and (b in (0, 2) or (drums == "kick4" or "four" in drums)): put(kick(), tb, 0.8)
            if "snare" in drums and b in (1, 3): put(snare(), tb, 0.5)
            if "hat" in drums:
                put(hat(), tb + beat * 0.5 + swing * beat * 0.15, 0.3)
                if "fast" in drums: put(hat(), tb, 0.2); put(hat(), tb + beat * 0.25, 0.15); put(hat(), tb + beat * 0.75, 0.15)
    mix = mix[:total]; mix /= max(1e-6, np.abs(mix).max()); mix *= vol
    fade = int(0.05 * SR); mix[:fade] *= np.linspace(0, 1, fade); mix[-fade:] *= np.linspace(1, 0, fade)
    wav = OUT / f"{name}.wav"
    with wave.open(str(wav), "wb") as f:
        f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR); f.writeframes((mix * 32767).astype(np.int16).tobytes())
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(wav), "-b:a", "96k", str(OUT / f"{name}.mp3")], check=True); wav.unlink()

OUT.mkdir(exist_ok=True)
Am9, Fmaj7, Cmaj7, G6 = [57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 59, 64], [55, 59, 62, 64]
make("chill_lofi_warm", 78, [Am9, Fmaj7, Cmaj7, G6], 1, "soft", "kick snare hat", 0.5, swing=1)
make("chill_morning", 70, [Cmaj7, Am9, Fmaj7, G6], 1, "soft", "hat", 0.45, lead=True)
make("upbeat_pop_day", 118, [[60, 64, 67], [67, 71, 74], [69, 72, 76], [65, 69, 72]], 1, "saw", "kick snare hat fast four", 0.5)
make("upbeat_energy", 128, [[62, 66, 69], [59, 62, 66], [64, 67, 71], [55, 59, 62]], 1, "saw", "kick snare hat fast four", 0.55, lead=True)
make("cinematic_rise", 80, [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], 1, "soft", "kick", 0.55, bars=12)
make("cinematic_calm", 60, [[50, 57, 62], [46, 53, 58], [48, 55, 60], [45, 52, 57]], 1, "soft", "", 0.5, bars=10)
print(sorted(p.name for p in OUT.glob("*.mp3")))
