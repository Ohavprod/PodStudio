"""Automatic audio-based sync between cameras and audio recorders.

For each source we find `start` = the master-timeline time at which the source's t=0 happens,
and `drift` = relative clock-speed error (master = start + (1+drift) * source_time).
Coarse alignment uses onset envelopes over the full length; fine alignment uses GCC-PHAT on raw
8 kHz audio in several windows, which also measures drift.
"""
import numpy as np
from scipy.signal import fftconvolve
from . import media, store

SR = 8000
HOP = 80  # 10 ms


def _mono(p, item):
    cache = store.path(p["id"], "cache", f"a8k2_{item['id']}.npy")
    if cache.exists():
        return np.load(cache)
    x = media.read_audio(store.media_path(p, item), SR, 1)
    np.save(cache, x)
    return x


def onset_env(x):
    n = len(x) // HOP
    e = np.log10(np.mean(x[: n * HOP].reshape(n, HOP).astype(np.float64) ** 2, axis=1) + 1e-9)
    d = np.diff(e, prepend=e[:1])
    d[d < 0] = 0
    d -= d.mean()
    return d / (d.std() + 1e-9)


def coarse_lag(ref_env, src_env):
    """Return lag (seconds) such that ref[t] ~ src[t - lag]  => src starts at master time `lag`."""
    c = fftconvolve(ref_env, src_env[::-1], mode="full")
    i = int(np.argmax(c))
    lag = (i - (len(src_env) - 1)) * HOP / SR
    m = c.copy()
    w = int(SR / HOP)  # 1 s
    m[max(0, i - w): i + w] = -np.inf
    second = np.max(m) if np.isfinite(np.max(m)) else 1e-9
    conf = float(c[i] / (abs(second) + 1e-9))
    return lag, conf


def gcc_phat(ref, seg):
    n = 1 << int(np.ceil(np.log2(len(ref) + len(seg))))
    R = np.fft.rfft(ref, n)
    S = np.fft.rfft(seg, n)
    G = R * np.conj(S)
    G /= np.abs(G) + 1e-12
    cc = np.fft.irfft(G, n)
    i = int(np.argmax(cc[: len(ref)]))
    # parabolic interpolation
    if 0 < i < len(cc) - 1:
        a, b, c = cc[i - 1], cc[i], cc[i + 1]
        den = a - 2 * b + c
        frac = 0.5 * (a - c) / den if den != 0 else 0
    else:
        frac = 0
    peak = cc[i]
    noise = np.median(np.abs(cc[: len(ref)])) + 1e-12
    return i + frac, float(peak / noise)


def align(ref, src):
    """Full alignment of src against ref (both 8k mono). Returns dict start, drift, confidence."""
    if len(src) < SR * 2 or len(ref) < SR * 2:
        return {"start": 0.0, "drift": 0.0, "confidence": 0.0, "ok": False}
    lag, conf = coarse_lag(onset_env(ref), onset_env(src))
    src_dur, ref_dur = len(src) / SR, len(ref) / SR
    # overlap region in source time
    o0 = max(0.0, -lag)
    o1 = min(src_dur, ref_dur - lag)
    win = 15.0 if o1 - o0 > 40 else max(2.0, (o1 - o0) * 0.5)
    k = int(np.clip((o1 - o0) // 60, 3, 9))
    pts = []
    for tau in np.linspace(o0 + 1, max(o0 + 1, o1 - win - 1), k):
        s0 = int(tau * SR)
        seg = src[s0: s0 + int(win * SR)]
        r0 = int((tau + lag - 1.0) * SR)
        if r0 < 0:
            continue
        ref_w = ref[r0: r0 + len(seg) + 2 * SR]
        if len(seg) < SR or len(ref_w) < len(seg) + SR:
            continue
        if np.std(seg) < 1e-4:
            continue
        i, q = gcc_phat(ref_w, seg)
        start = (r0 + i) / SR - tau
        pts.append((tau, start, q))
    if not pts:
        return {"start": round(lag, 4), "drift": 0.0, "confidence": round(conf, 2), "ok": conf > 1.5}
    P = np.array(pts)
    med = np.median(P[:, 1])
    inl = P[np.abs(P[:, 1] - med) < 0.02]
    if len(inl) >= 3 and (inl[-1, 0] - inl[0, 0]) > 120:
        b, a = np.polyfit(inl[:, 0], inl[:, 1], 1)  # start(tau) = a + b*tau
    else:
        a, b = float(med), 0.0
    # drift only matters if it adds up to >10 ms over the clip
    if abs(b * src_dur) < 0.010:
        a, b = float(np.median(inl[:, 1])) if len(inl) else float(med), 0.0
    quality = float(np.median(P[:, 2]))
    return {"start": round(float(a), 5), "drift": float(b), "confidence": round(max(conf, quality / 5), 2),
            "ok": bool(len(inl) >= max(1, len(P) // 2) and (conf > 1.3 or quality > 8)),
            "points": [[round(t, 2), round(s, 5)] for t, s, _ in pts]}


def run(p, progress=lambda x: None):
    sources = [("audio", a) for a in p["audio"]] + [("camera", c) for c in p["cameras"]]
    if not sources:
        raise RuntimeError("אין קבצים לסנכרון")
    ref_kind, ref = sources[0]
    ref_x = _mono(p, ref)
    progress(0.1)
    results = {ref["id"]: {"start": 0.0, "drift": 0.0, "confidence": 99, "ok": True, "reference": True}}
    for n, (kind, s) in enumerate(sources[1:]):
        if s.get("manual_offset") is not None:
            results[s["id"]] = {"start": float(s["manual_offset"]), "drift": 0.0, "confidence": 0, "ok": True,
                                "manual": True}
            continue
        x = _mono(p, s)
        results[s["id"]] = align(ref_x, x)
        progress(0.1 + 0.9 * (n + 1) / max(1, len(sources) - 1))
    dur = ref["duration"]
    return {"reference": ref["id"], "duration": dur, "sources": results}
