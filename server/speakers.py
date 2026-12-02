"""Who is talking when.

Mode "channels": each speaker has a dedicated mic channel (from a recorder / sound card) -> level dominance.
Mode "cluster":  one mixed track -> voice clustering (MFCC + pitch, k-means) on speech windows.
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


def from_cluster(p, progress):
    ids = [s["id"] for s in p["speakers"]]
    k = max(1, len(ids))
    ref = next((x for x in p["audio"] + p["cameras"] if x["id"] == p["sync"]["reference"]), None)
    x = sync._mono(p, ref)
    progress(0.2)
    mf, e, f0 = features(x)
    progress(0.6)
    floor = np.percentile(e, 20)
    loud = np.percentile(e, 97)
    speech = e > floor + max(9, 0.35 * (loud - floor))
    # windows of 0.6s every 0.1s (in 10ms frames)
    W, H = 60, 10
    feats, centers = [], []
    for s in range(0, len(e) - W, H):
        sp = speech[s: s + W]
        if sp.mean() < 0.5:
            continue
        m = mf[s: s + W][sp[: len(mf[s: s + W])]]
        v = f0[s: s + W][sp]
        v = v[v > 0]
        pitch = np.log(np.median(v)) if len(v) > 5 else np.nan
        feats.append(np.concatenate([m.mean(0), m.std(0), [pitch]]))
        centers.append(s + W // 2)
    dur = p["sync"]["duration"]
    n = int(dur / HOP) + 1
    labels = [""] * n
    if len(feats) < k * 3:
        return {"mode": "cluster", "hop": HOP, "labels": labels, "levels": {}}
    X = np.array(feats)
    # fill unknown pitch with mean
    col = X[:, -1]
    col[np.isnan(col)] = np.nanmean(col)
    X = (X - X.mean(0)) / (X.std(0) + 1e-9)
    X[:, -1] *= 3.0  # pitch is the strongest cue between two people
    lab, C = kmeans(X, k)
    progress(0.85)
    # order clusters by pitch (high first) -> speakers in project order (user can swap)
    raw_pitch = np.array(feats)[:, -1]
    order = np.argsort([-np.nanmean(raw_pitch[lab == j]) if (lab == j).any() else 0 for j in range(k)])
    cmap = {int(c): ids[i] for i, c in enumerate(order)}
    votes = np.zeros((n, k))
    for c, l in zip(centers, lab):
        i = int(round(c * 0.01 / HOP))
        if i < n:
            votes[max(0, i - 2): i + 3, l] += 1
    sp_frames = np.zeros(n, bool)
    sidx = np.flatnonzero(speech)
    sp_frames[np.clip((sidx * 0.01 / HOP).astype(int), 0, n - 1)] = True
    for i in range(n):
        if votes[i].sum() > 0 and sp_frames[i]:
            labels[i] = cmap[int(np.argmax(votes[i]))]
    # level curve (mixed) for display
    lv = np.clip((e - floor) / max(1, loud - floor) * 100, 0, 100)
    lv10 = lv[: len(lv) // 10 * 10].reshape(-1, 10).max(1).astype(int).tolist()
    sm = _smooth(labels)
    return {"mode": "cluster", "hop": HOP, "labels": sm, "levels": {"mix": lv10},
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
    has_channels = any(any(a.get("channel_map") or []) for a in p["audio"])
    return from_channels(p, progress) if has_channels else from_cluster(p, progress)


def swap(activity, a, b):
    sw = {a: b, b: a}
    activity["labels"] = [sw.get(x, x) for x in activity["labels"]]
    return activity
