"""Who is talking when.

Mode "channels": each speaker has a dedicated mic channel (from a recorder / sound card) -> level dominance.
Mode "cluster":  one track holding everybody -> speech segments, k-means first guess, then GMM re-segmentation.
Output: labels every HOP seconds: speaker id, "both" or "".
"""
import numpy as np
from scipy.fft import dct
from scipy.ndimage import median_filter
from . import media, store, sync

HOP = 0.1


def _resample_to_master(levels, hop_in, start, drift, n_out):
    """levels sampled every hop_in in source time -> sampled every HOP on master timeline."""
    t = np.arange(n_out) * HOP
    src_t = (t - start) / (1 + drift)
    idx = np.round(src_t / hop_in).astype(int)
    valid = (idx >= 0) & (idx < len(levels))
    out = np.full(n_out, -100.0)
    out[valid] = levels[idx[valid]]
    return out


def from_channels(p, progress):
    dur = p["sync"]["duration"]
    n = int(dur / HOP) + 1
    sp_levels = {}
    tracks = [a for a in p["audio"] if any(a.get("channel_map") or [])]
    for k, a in enumerate(tracks):
        st = p["sync"]["sources"].get(a["id"], {"start": 0, "drift": 0})
        lv = media.channel_levels(store.media_path(p, a), a["channels"], hop=0.05,
                                  progress=lambda f: progress((k + f) / len(tracks) * 0.8), total=a["duration"])
        for ch, sid in enumerate(a["channel_map"]):
            if not sid or ch >= lv.shape[1]:
                continue
            # 0.05 hop -> take max over pairs for HOP=0.1
            m = lv[:, ch]
            m2 = np.maximum(m[0::2][: len(m[1::2])], m[1::2])
            r = _resample_to_master(m2, 0.1, st["start"], st.get("drift", 0), n)
            sp_levels[sid] = np.maximum(sp_levels.get(sid, r), r)
    if not sp_levels:
        raise RuntimeError("לא שויכו ערוצי מיקרופון לדוברים")
    ids = list(sp_levels)
    L = np.stack([sp_levels[i] for i in ids], 1)  # (n, S)
    L = median_filter(L, size=(3, 1))
    floor = np.percentile(L, 15, axis=0)
    loud = np.percentile(L, 97, axis=0)
    thr = floor + np.maximum(10, 0.4 * (loud - floor))
    active = L > thr
    norm = L - loud  # relative to each mic's own speaking level (handles gain differences)
    best = np.argmax(norm, 1)
    srt = np.sort(norm, 1)
    margin = srt[:, -1] - (srt[:, -2] if L.shape[1] > 1 else -99)
    labels = []
    for i in range(n):
        a = active[i]
        if not a.any():
            labels.append("")
        elif a.sum() >= 2 and margin[i] < 4:
            labels.append("both")
        else:
            labels.append(ids[best[i]] if a[best[i]] else ids[int(np.argmax(np.where(a, norm[i], -999)))])
    levels = {sid: np.clip((sp_levels[sid] - floor[j]) / max(1, loud[j] - floor[j]) * 100, 0, 100).astype(int).tolist()
              for j, sid in enumerate(ids)}
    # per-mic "open" gate: this speaker is really talking (not just bleed from the other mic)
    best_norm = norm.max(1)
    gates = {sid: "".join("1" if (active[i, j] and norm[i, j] >= best_norm[i] - 9) else "0" for i in range(n))
             for j, sid in enumerate(ids)}
    return {"mode": "channels", "hop": HOP, "labels": _smooth(labels), "levels": levels, "gates": gates}


# ---------- clustering on a mixed track ----------

def _mel_fb(sr, nfft, nmel=26, fmin=60, fmax=3800):
    def hz2mel(h): return 2595 * np.log10(1 + h / 700)
    def mel2hz(m): return 700 * (10 ** (m / 2595) - 1)
    mels = np.linspace(hz2mel(fmin), hz2mel(fmax), nmel + 2)
    bins = np.floor((nfft + 1) * mel2hz(mels) / sr).astype(int)
    fb = np.zeros((nmel, nfft // 2 + 1))
    for m in range(1, nmel + 1):
        l, c, r = bins[m - 1], bins[m], bins[m + 1]
        for k in range(l, c):
            fb[m - 1, k] = (k - l) / max(1, c - l)
        for k in range(c, r):
            fb[m - 1, k] = (r - k) / max(1, r - c)
    return fb


def _frames(x, size, hop):
    n = 1 + (len(x) - size) // hop
    idx = np.arange(size)[None, :] + hop * np.arange(n)[:, None]
    return x[idx]


def features(x, sr=8000):
    """Per 10ms frame: mfcc(1..13), log-energy, pitch (Hz, 0=unvoiced)."""
    out_m, out_e, out_p = [], [], []
    fb = _mel_fb(sr, 256)
    win = np.hamming(200)
    chunk = sr * 60
    for s in range(0, len(x), chunk):
        seg = x[s: s + chunk + 320]
        if len(seg) < 400:
            break
        F = _frames(seg, 200, 80)[: chunk // 80]
        e = 10 * np.log10(np.mean(F ** 2, 1) + 1e-10)
        spec = np.abs(np.fft.rfft(F * win, 256)) ** 2
        mf = dct(np.log(spec @ fb.T + 1e-10), type=2, axis=1, norm="ortho")[:, 1:14]
        # pitch via autocorrelation on 40 ms frames
        P = _frames(seg, 320, 80)[: len(F)]
        P = P - P.mean(1, keepdims=True)
        ac = np.fft.irfft(np.abs(np.fft.rfft(P, 640)) ** 2, 640)[:, :130]
        ac0 = ac[:, :1] + 1e-10
        rng = ac[:, 20:115] / ac0  # 70..400 Hz
        k = np.argmax(rng, 1)
        strength = rng[np.arange(len(k)), k]
        f0 = np.where(strength > 0.45, sr / (k + 20), 0)
        if len(f0) < len(F):
            f0 = np.pad(f0, (0, len(F) - len(f0)))
        out_m.append(mf); out_e.append(e); out_p.append(f0[: len(F)])
    return np.concatenate(out_m), np.concatenate(out_e), np.concatenate(out_p)


def kmeans(X, k, iters=60, inits=8, seed=0):
    rng = np.random.default_rng(seed)
    best, best_inertia = None, np.inf
    for _ in range(inits):
        C = X[rng.choice(len(X), k, replace=False)]
        for _ in range(iters):
            d = ((X[:, None, :] - C[None]) ** 2).sum(2)
            lab = d.argmin(1)
            newC = np.array([X[lab == j].mean(0) if (lab == j).any() else C[j] for j in range(k)])
            if np.allclose(newC, C):
                break
            C = newC
        inertia = d.min(1).sum()
        if inertia < best_inertia:
            best, best_inertia = (lab, C), inertia
    return best


def _segments(speech, min_gap=25, max_len=300):
    """Speech runs (10 ms frames) bridged over pauses < min_gap, long runs cut to max_len."""
    idx = np.flatnonzero(speech)
    if not len(idx):
        return []
    cut = np.flatnonzero(np.diff(idx) > min_gap)
    starts = np.r_[idx[0], idx[cut + 1]]
    ends = np.r_[idx[cut] + 1, idx[-1] + 1]
    out = []
    for a, b in zip(starts, ends):
        n = max(1, int(np.ceil((b - a) / max_len)))
        e = np.linspace(a, b, n + 1).astype(int)
        out += [(int(e[j]), int(e[j + 1])) for j in range(n)]
    return out


def _ll(X, mu, var, w):
    """log(w_m N(x | mu_m, var_m)) per frame and component (diagonal), in chunks to keep memory low."""
    out = np.empty((len(X), len(w)))
    c = -0.5 * np.log(var).sum(1) + np.log(w)
    iv = 1 / var
    for s in range(0, len(X), 20000):
        x = X[s: s + 20000]
        out[s: s + 20000] = -0.5 * ((x ** 2) @ iv.T - 2 * x @ (mu * iv).T + (mu ** 2 * iv).sum(1)) + c
    return out


def _gmm(X, m=8, iters=12, seed=0):
    rng = np.random.default_rng(seed)
    if len(X) > 60000:
        X = X[rng.choice(len(X), 60000, replace=False)]
    m = m if len(X) >= m * 20 else 1
    mu = X[rng.choice(len(X), m, replace=False)]
    var = np.tile(X.var(0) + 1e-3, (m, 1))
    w = np.ones(m) / m
    for _ in range(iters):
        ll = _ll(X, mu, var, w)
        r = np.exp(ll - ll.max(1, keepdims=True))
        r /= r.sum(1, keepdims=True)
        nk = r.sum(0) + 1e-6
        mu = (r.T @ X) / nk[:, None]
        var = np.maximum((r.T @ X ** 2) / nk[:, None] - mu ** 2, 1e-3)
        w = nk / nk.sum()
    return mu, var, w


def _score(X, g):
    ll = _ll(X, *g)
    mx = ll.max(1, keepdims=True)
    return float((mx[:, 0] + np.log(np.exp(ll - mx).sum(1))).mean())


def diarize(x, k, sr=8000, progress=lambda f: None):
    """One mixed track -> (segments [(a, b)] in 10 ms frames, cluster per segment, speech mask, energy, pitch).

    1. speech runs split at pauses (and every 3 s), one feature vector each (MFCC mean/std + median pitch)
    2. k-means over those vectors for a first guess
    3. re-segmentation: a GMM per speaker on frame MFCC + deltas, every segment goes to the speaker whose
       model explains its frames best, repeated until stable. Far more robust than per-window k-means for
       voices of the same gender."""
    mf, e, f0 = features(x, sr)
    n = min(len(mf), len(e), len(f0))
    mf, e, f0 = mf[:n], e[:n], f0[:n]
    floor, loud = np.percentile(e, 20), np.percentile(e, 97)
    speech = e > floor + max(9, 0.35 * (loud - floor))
    segs = _segments(speech)
    if not speech.any() or k < 2:
        return segs, np.zeros(len(segs), int), speech, e, f0
    mfn = (mf - mf[speech].mean(0)) / (mf[speech].std(0) + 1e-9)
    d = np.zeros_like(mfn)
    d[2:-2] = (mfn[4:] - mfn[:-4] + 2 * (mfn[3:-1] - mfn[1:-3])) / 10
    FX = np.hstack([mfn, d])
    lp = np.where(f0 > 0, np.log(np.maximum(f0, 1)), np.nan)
    big = [i for i, (a, b) in enumerate(segs) if b - a >= 15]
    if len(big) < k * 3:
        return segs, np.zeros(len(segs), int), speech, e, f0
    F = []
    for i in big:
        a, b = segs[i]
        sp = speech[a:b]
        v = lp[a:b][sp]
        v = v[~np.isnan(v)]
        m = mfn[a:b][sp]
        F.append(np.concatenate([m.mean(0), m.std(0), [np.median(v) if len(v) > 5 else np.nan]]))
    F = np.array(F)
    col = F[:, -1]
    col[np.isnan(col)] = np.nanmean(col) if not np.isnan(col).all() else 0
    Z = (F - F.mean(0)) / (F.std(0) + 1e-9)
    Z[:, -1] *= 3.0  # pitch is a strong cue between two people
    lab, _ = kmeans(Z, k)
    progress(0.4)
    frames = [np.arange(a, b)[speech[a:b]] for a, b in segs]
    for it in range(6):
        models = []
        for j in range(k):
            fr = [frames[i] for i, l in zip(big, lab) if l == j]
            fr = np.concatenate(fr) if fr else np.array([], int)
            if len(fr) < 50:
                break
            models.append(_gmm(FX[fr]))
        if len(models) < k:
            break
        new = np.array([np.argmax([_score(FX[frames[i]], g) for g in models]) for i in big])
        progress(0.4 + 0.08 * (it + 1))
        if (new == lab).all():
            break
        lab = new
    out = np.full(len(segs), -1)
    out[big] = lab
    if len(models) == k:  # short bits (a quick "yes") go to the closest voice too
        for i, (a, b) in enumerate(segs):
            if out[i] < 0 and len(frames[i]):
                out[i] = int(np.argmax([_score(FX[frames[i]], g) for g in models]))
    return segs, out, speech, e, f0


def from_cluster(p, progress):
    """Voice-based speaker detection on one track holding everybody: the file marked 'mixed' in the media
    tab, else the sync reference (e.g. a camera's own sound)."""
    ids = [s["id"] for s in p["speakers"]]
    k = max(1, len(ids))
    pool = p["audio"] + p["cameras"]
    src = next((a for a in p["audio"] if a.get("mixed") and not a.get("muted")), None) or \
        next((x for x in pool if x["id"] == p["sync"]["reference"]), None)
    st = (p["sync"].get("sources") or {}).get(src["id"], {}) if src else {}
    start, drift = float(st.get("start") or 0), float(st.get("drift") or 0)
    x = sync._mono(p, src)
    progress(0.1)
    dur = p["sync"]["duration"]
    n = int(dur / HOP) + 1
    labels = [""] * n
    segs, lab, speech, e, f0 = diarize(x, k, progress=lambda f: progress(0.1 + 0.8 * f))
    if not segs or (lab < 0).all():
        return {"mode": "cluster", "hop": HOP, "labels": labels, "levels": {}, "source": src["id"] if src else None}
    # order clusters by pitch (high first) -> speakers in project order (user can swap)
    pitch = []
    for j in range(k):
        v = np.concatenate([f0[a:b] for (a, b), l in zip(segs, lab) if l == j] or [np.zeros(0)])
        v = v[v > 0]
        pitch.append(np.median(v) if len(v) else 0)
    order = np.argsort([-x for x in pitch])
    cmap = {int(c): ids[i] for i, c in enumerate(order)}
    to_master = lambda fr: (start + (1 + drift) * fr * 0.01) / HOP  # 10 ms source frame -> master label index
    for (a, b), l in zip(segs, lab):
        if l < 0:
            continue
        i0, i1 = max(0, int(to_master(a))), min(n, int(np.ceil(to_master(b))))
        for i in range(i0, i1):
            labels[i] = cmap[int(l)]
    # level curve (mixed) for display, on the master timeline
    floor, loud = np.percentile(e, 20), np.percentile(e, 97)
    lv = np.clip((e - floor) / max(1, loud - floor) * 100, 0, 100)
    lv10 = lv[: len(lv) // 10 * 10].reshape(-1, 10).max(1)
    lv10 = np.clip(_resample_to_master(lv10, HOP, start, drift, n), 0, 100).astype(int).tolist()
    sm = _smooth(labels)
    progress(1.0)
    return {"mode": "cluster", "hop": HOP, "labels": sm, "levels": {"mix": lv10}, "source": src["id"],
            "gates": {"*": "".join("1" if l else "0" for l in sm)},
            "pitch_order": [cmap[int(c)] for c in order]}


def _smooth(labels, k=5):
    """Majority filter over k frames, ignoring short blips."""
    keys = sorted(set(labels))
    code = {v: i for i, v in enumerate(keys)}
    arr = np.array([code[v] for v in labels])
    out = arr.copy()
    h = k // 2
    for i in range(len(arr)):
        w = arr[max(0, i - h): i + h + 1]
        out[i] = np.bincount(w).argmax()
    return [keys[i] for i in out]


def run(p, progress=lambda x: None):
    mixed = any(a.get("mixed") and not a.get("muted") for a in p["audio"])
    has_channels = not mixed and any(any(a.get("channel_map") or []) for a in p["audio"])
    return from_channels(p, progress) if has_channels else from_cluster(p, progress)


def swap(activity, a, b):
    sw = {a: b, b: a}
    activity["labels"] = [sw.get(x, x) for x in activity["labels"]]
    return activity
