"""Stage 9 audio tools.

Ducking: a clip with c["duck"] = N (dB) gets N dB quieter whenever someone talks. "Talking" is the sound of
the clips on video tracks (the podcast and video clips) minus their silences, in timeline time (voice()).
The preview (web/app.js duckGain) and the export (envelope()) use the same ranges and the same ramps.

Studio voice: c["vox"] = 0..1 strength of a voice chain (rumble cut, less boxiness, more presence and air,
de-esser, compressor). The preview builds the same chain with Web Audio (web/app.js voxChain)."""
import math

import numpy as np

from . import enhance, store, timeline as TL
from .silence import _silences

ATT, REL = 0.15, 0.6     # seconds to go down before speech / to come back up after it
ENV_RATE = 1000          # envelope samples per second (resampled to 48 kHz in the graph)
_cache = {}


def _sil(path, a, length, thr):
    try:
        k = (str(path), path.stat().st_mtime, round(a, 3), round(length, 3), thr)
    except OSError:
        return []
    if k not in _cache:
        if len(_cache) > 400:
            _cache.clear()
        _cache[k] = _silences(path, a, length, thr, 0.35)
    return _cache[k]


def voice(p, tl, thr_db=-40.0):
    """[(a, b)] timeline ranges where someone talks."""
    kinds = {t["id"]: t.get("kind") for t in tl["tracks"]}
    muted = {t["id"] for t in tl["tracks"] if t.get("muted")}
    mix = store.path(p["id"], "cache", "mix.wav")
    rs = []
    for c in tl["clips"]:
        if (kinds.get(c["track"]) != "video" or c["track"] in muted or c.get("frz") or c["src"] == "text"
                or c.get("duck") or float(c.get("vol", 1)) <= 0):
            continue
        if c["src"] == "pod":
            path = mix if mix.exists() else None
        else:
            it = TL.lib_item(p, c["src"])
            path = enhance.heard(p, it) if it and it["kind"] in ("video", "audio") and it.get("has_audio") else None
        if not path:
            continue
        sp, a, b = TL.speed(c), float(c["in"]), float(c["out"])
        to_T = lambda s: float(c["start"]) + (s - a) / sp
        cur = a
        for s0, s1 in _sil(path, a, b - a, thr_db):
            if s0 > cur + 0.02:
                rs.append((to_T(cur), to_T(s0)))
            cur = max(cur, s1)
        if cur < b - 0.02:
            rs.append((to_T(cur), to_T(b)))
    rs.sort()
    out = []
    for a, b in rs:
        if out and a <= out[-1][1] + 0.25:
            out[-1] = (out[-1][0], max(out[-1][1], b))
        else:
            out.append((a, b))
    return [(round(a, 3), round(b, 3)) for a, b in out]


def needs_duck(tl):
    return any(float(c.get("duck") or 0) > 0 for c in tl["clips"])


def envelope(ranges, T0, D, path):
    """0..1 "someone talks" curve over [T0, T0 + D) with the ramps, as raw float32 mono at ENV_RATE."""
    n = max(1, int(math.ceil(D * ENV_RATE)) + 1)
    t = T0 + np.arange(n) / ENV_RATE
    d = np.zeros(n, np.float32)
    for a, b in ranges:
        if b + REL < T0 or a - ATT > T0 + D:
            continue
        up = np.clip((t - (a - ATT)) / ATT, 0, 1)
        down = np.clip(((b + REL) - t) / REL, 0, 1)
        np.maximum(d, np.minimum(up, down), out=d)
    d.astype("<f4").tofile(str(path))
    return path


def vox_filter(s):
    s = max(0.0, min(1.0, float(s or 0)))
    if s <= 0:
        return ""
    return (f"highpass=f=80,equalizer=f=250:t=o:w=1.2:g={-4 * s:.2f},equalizer=f=3200:t=o:w=1.5:g={4 * s:.2f},"
            f"equalizer=f=9000:t=o:w=1.5:g={2 * s:.2f},deesser=i={0.5 * s:.3f},"
            f"acompressor=threshold={-12 - 12 * s:.1f}dB:ratio={1 + 3 * s:.2f}:attack=8:release=120:makeup={1 + 1.5 * s:.3f}")
