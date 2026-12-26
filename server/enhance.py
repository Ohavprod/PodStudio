"""Better sound for one recording: noise removal, and repair of a phone / voice-message recording.

A media item (camera, microphone or library file) asks for it with
  item["enh"] = {"nr": 0..1, "q": 0..1, "pre": preset id, "file": "cache/enh/<hash>.flac"}  (.wav for more than 2 channels)
  nr: noise removal (dfn.py, a speech network; without it, denoise.py)
  q : voice repair: evens out the tone (boomy, thin, muffled), rebuilds the highs that a phone cuts off,
      steadies the level and brings it to a normal loudness
The result is a copy of the whole sound, sample for sample as long as the original, so sync, cuts and subtitles
stay right. Everything that uses the item's sound reads src() instead of the original file: the podcast mix, the
timeline, VST effects. The .m4a next to it is for the preview. The original file never changes."""
import hashlib
import json
import os
import subprocess
import threading
from pathlib import Path

import numpy as np

from . import media, store, dfn, denoise

SR = 48000
CHUNK, WARM, FADE = 60 * SR, 3 * SR, SR // 50   # worked on in pieces: 3 s of run-up, 20 ms crossfade
LUFS = -16.0
MAX_CH = 32

# long-term average speech spectrum (Byrne et al. 1994, both sexes), dB per third octave, with a little more
# presence, as voices are usually mixed
BANDS = np.array([100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000,
                  6300, 8000, 10000, 12500, 16000], float)
SPEECH = np.array([54.4, 57.7, 56.8, 60.2, 60.3, 59.0, 62.1, 62.1, 60.5, 56.8, 53.7, 53.0, 52.0, 48.7, 48.1, 46.8,
                   45.6, 44.5, 44.3, 43.7, 43.4, 41.3, 40.7]) \
    + np.interp(np.log(BANDS), np.log([1600, 3000, 6000, 12000]), [0, 2.5, 2, 0])
FREQ = np.arange(dfn.N // 2 + 1) * SR / dfn.N

_locks, _lk = {}, threading.Lock()


def params(b):
    f = lambda k: max(0.0, min(1.0, round(float(b.get(k) or 0), 2)))
    return {"nr": f("nr"), "q": f("q"), "pre": str(b.get("pre") or "")[:12]}


def rel(p, it, e):
    """Name of the enhanced copy: depends on the source and the strengths."""
    st = store.media_path(p, it).stat()
    h = hashlib.sha1(json.dumps([it["file"], st.st_size, int(st.st_mtime), e["nr"], e["q"], 1]).encode()).hexdigest()[:20]
    return f"cache/enh/{h}.{'flac' if channels(p, it) <= 2 else 'wav'}"  # FLAC reorders the channels of multichannel files


def ready(p, it):
    """The enhanced copy of the item, when it asks for one and it exists."""
    e = it.get("enh") or {}
    if not e.get("file"):
        return None
    f = store.path(p["id"], e["file"])
    return f if f.is_file() else None


def src(p, it, cancel=None):
    """The file to take the item's sound from: the enhanced copy (made again here if it was deleted), else the
    original."""
    if not (it.get("enh") or {}).get("file"):
        return store.media_path(p, it)
    return ready(p, it) or run(p, it, it["enh"], cancel=cancel)


def heard(p, it):
    """Like src(), but never waits for processing."""
    return ready(p, it) or store.media_path(p, it)


# ---------------- signal ----------------

def _clean(x, nr, net):
    """Noise removal of a mono piece (net: with the speech network)."""
    if nr <= 0.01 or not len(x) or float(np.abs(x).max()) < 1e-5:
        return x
    if net:
        return dfn.denoise(x, None if nr >= 0.99 else 6 + 34 * nr)
    d = denoise.Denoiser(6 + 18 * nr)
    d.feed(x, final=True)
    return d.take(len(x))


_net_ok = None


def _use_net():
    """The network needs one download; without internet the built-in noise reduction does the work."""
    global _net_ok
    if not _net_ok:
        try:
            dfn.load()
            _net_ok = True
        except Exception as e:
            print("dfn:", e)
            _net_ok = False
    return _net_ok


class Spectrum:
    """Average spectrum of the talking parts, collected piece by piece."""

    def __init__(self):
        self.parts = []

    def add(self, x):
        P = np.abs(dfn.stft(x)) ** 2
        k = 50  # half a second at a time
        n = len(P) // k
        if n:
            self.parts.append(P[:n * k].reshape(n, k, -1).mean(1))

    def bands(self):
        """dB per third octave while someone talks (None: silence)."""
        if not self.parts:
            return None
        P = np.concatenate(self.parts)
        lv = P[:, 2:].sum(1)
        top = np.percentile(lv, 95)
        if top < 1e-10:
            return None
        m = P[lv > top * 10 ** -2.0].mean(0)
        out = []
        for f in BANDS:
            w = (FREQ >= f / 2 ** (1 / 6)) & (FREQ < f * 2 ** (1 / 6))
            if not w.any():
                w = np.abs(FREQ - f) == np.abs(FREQ - f).min()
            out.append(m[w].mean() * f)  # power density x width of a third octave
        return 10 * np.log10(np.array(out) + 1e-20)


def plan(L, q):
    """How to repair a voice with the band levels L: {eq: gain per bin, fc, fill: gain per bin above fc}."""
    if L is None or q <= 0.01:
        return None
    mid = (BANDS >= 250) & (BANDS <= 3150)
    d = SPEECH - (L - L[mid].mean() + SPEECH[mid].mean())  # what is missing, against ordinary speech
    # where the recording ends: phones stop at 3.4 / 7 / 8 kHz. A real voice falls gently, a cut falls off a cliff
    fc = None
    for i in range(len(BANDS)):
        if BANDS[i] >= 3000 and d[i] > 18 and (d[i:] > 15).all():
            fc = float(BANDS[i] / 2 ** (1 / 6))
            break
    if fc:  # the exact place is somewhere inside the band before
        d = np.where(BANDS > fc * 0.95, 0, d)
    s = np.convolve(np.pad(d, 1, mode="edge"), [0.25, 0.5, 0.25], "valid")
    s = np.where(BANDS < 160, np.minimum(s, 2), s)  # no rumble back
    g = np.clip(s, -9, 8) * q
    lf = np.log(np.maximum(FREQ, 20))
    eq = np.interp(lf, np.log(BANDS), g)
    eq += np.interp(lf, np.log([20, 50, 85]), [-40, -18, 0])
    out = {"eq": (10 ** (eq / 20)).astype(np.float32), "fc": fc, "fill": None}
    if fc and fc < 13000:
        k0 = int(fc / (SR / dfn.N))
        w = max(20, (k0 // 2) // 2 * 2)         # the top octave of what is there, copied upwards
        k1 = min(len(FREQ) - 1, int(min(15000, fc * 3.2) / (SR / dfn.N)))
        T = SPEECH - SPEECH[mid].mean() + L[mid].mean()
        dens = lambda f, lev: np.interp(np.log(f), np.log(BANDS), lev - 10 * np.log10(BANDS))
        idx = np.arange(k0, k1)
        sh = ((idx - k0) // w + 1) * w          # even shifts keep the phases of neighbouring frames right
        want = dens(FREQ[idx], T) - 5 + 6 * (q - 1)
        have = dens(FREQ[idx - sh], L + np.interp(np.log(BANDS), lf, eq))
        fade = np.interp(idx, [k0, k0 + 6, k1 - 40, k1], [0.3, 1, 1, 0])
        out["fill"] = (idx, sh, (10 ** (np.clip(want - have, -40, 6) / 20) * fade * min(1, q * 1.5)).astype(np.float32))
    return out


def _repair(x, pl):
    X = dfn.stft(x) * pl["eq"]
    if pl["fill"]:
        idx, sh, g = pl["fill"]
        X[:, idx] += X[:, idx - sh] * g
    return dfn.istft(X, len(x))


# ---------------- files ----------------

def _reader(path, ch, t0=None, dur=None):
    cmd = [media.ffbin(), "-v", "error"]
    if t0:
        cmd += ["-ss", f"{t0:.4f}"]
    if dur:
        cmd += ["-t", f"{dur:.4f}"]
    return subprocess.Popen(cmd + ["-i", str(path), "-vn", "-ac", str(ch), "-ar", str(SR), "-f", "f32le", "-"],
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, **media.NOWIN)


def _pieces(path, ch, t0=None, dur=None):
    """The sound in pieces with run-up: (samples x channels, how many of them are run-up, is it the last)."""
    pr = _reader(path, ch, t0, dur)
    try:
        prev = np.zeros((0, ch), np.float32)
        cur = _read(pr, CHUNK, ch)
        while True:
            nxt = _read(pr, CHUNK, ch) if len(cur) == CHUNK else np.zeros((0, ch), np.float32)
            last = not len(nxt)
            yield np.concatenate([prev, cur, nxt[:FADE + SR // 10]]), len(prev), len(cur), last
            if last:
                return
            prev, cur = cur[-WARM:], nxt
    finally:
        pr.stdout.close()
        pr.kill()
        pr.wait()


def _read(pr, n, ch):
    b = pr.stdout.read(n * ch * 4)
    b = b[:len(b) // (4 * ch) * 4 * ch]
    return np.frombuffer(b, np.float32).reshape(-1, ch)


def _pass(path, ch, fn, out, total, progress, cancel, t0=None, dur=None):
    """Run fn (mono piece -> mono piece) over every channel and write a float WAV, pieces crossfaded."""
    import soundfile as sf
    ramp = np.linspace(0, 1, FADE, dtype=np.float32)[:, None]
    tail, done = None, 0
    with sf.SoundFile(str(out), "w", samplerate=SR, channels=ch, format="RF64", subtype="FLOAT") as f:
        for x, warm, n, last in _pieces(path, ch, t0, dur):
            if cancel and cancel():
                raise RuntimeError("בוטל")
            y = np.empty_like(x)
            for c in range(ch):
                same = next((k for k in range(c) if np.array_equal(x[:, k], x[:, c])), None)
                y[:, c] = y[:, same] if same is not None else fn(x[:, c])
            body = y[warm:warm + n].copy()
            if tail is not None:
                m = min(len(body), len(tail))
                body[:m] = tail[:m] * (1 - ramp[:m]) + body[:m] * ramp[:m]
            tail = y[warm + n:warm + n + FADE] if not last else None
            f.write(body)
            done += n
            progress(min(1.0, done / max(1, total)))
    return done


def _level(meas):
    try:
        v = float(meas["input_i"])
        return v if v > -65 else None
    except (KeyError, TypeError, ValueError):
        return None


def process(path, ch, e, out, dur, progress=lambda f: None, cancel=None, t0=None, length=None):
    """path -> out (.flac / .m4a by its name) at the strengths e. t0/length: only that part."""
    from . import loudness
    nr, q = e["nr"], e["q"]
    net = nr > 0.01 and _use_net()
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    a, b = out.with_name(f"tmp_a_{out.stem}.wav"), out.with_name(f"tmp_b_{out.stem}.wav")
    total = int((length or dur) * SR)
    try:
        sp = Spectrum()

        def one(x):
            y = _clean(x, nr, net)
            if q > 0.01:
                sp.add(y[WARM:] if len(y) > 2 * WARM else y)
            return y
        _pass(path, ch, one, a, total, lambda f: progress(f * 0.75), cancel, t0, length)
        cur, af = a, []
        pl = plan(sp.bands(), q)
        if pl:
            _pass(a, ch, lambda x: _repair(x, pl), b, total, lambda f: progress(0.75 + f * 0.12), cancel)
            cur = b
            lv = _level(loudness.measure(b))
            if lv is not None:
                th = 10 ** (-24 / 20)           # to a known level, steadied, then to a normal loudness
                af = [f"volume={-20 - lv:.2f}dB",
                      f"acompressor=threshold={th:.4f}:ratio={1 + 2 * q:.2f}:attack=8:release=160:knee=6:makeup=1",
                      "deesser=i=0.25:m=0.4:f=0.5"]
                lv2 = _level(loudness.measure_af(b, ",".join(af)))
                if lv2 is not None:
                    af.append(f"volume={LUFS - lv2:.2f}dB")
        progress(0.9)
        af.append(loudness.limiter(-1.0))
        if t0 is None:  # exactly as long as the source
            import soundfile as sf
            n = sf.info(str(a)).frames
            af.append(f"apad,atrim=end_sample={n}")
        enc = ["-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart"] if out.suffix == ".m4a" else \
            ["-c:a", "pcm_s24le", "-rf64", "auto"] if out.suffix == ".wav" else ["-c:a", "flac", "-sample_fmt", "s32", "-compression_level", "3"]
        tmp = out.with_name("tmp_" + out.name)
        media.run_ffmpeg(["-i", str(cur), "-af", ",".join(af)] + enc + [str(tmp)], length or dur,
                         lambda f: progress(0.9 + f * 0.07), cancel=cancel)
        os.replace(tmp, out)
        return {"fc": pl["fc"] if pl else None, "net": net}
    finally:
        for f in (a, b, out.with_name("tmp_" + out.name)):
            if f.exists():
                store.unlink(f)


def channels(p, it):
    n = it.get("channels")
    if not n:
        n = (media.probe(store.media_path(p, it)).get("audio") or {}).get("channels") or 1
    return max(1, min(MAX_CH, int(n)))


def run(p, it, e, progress=lambda f: None, cancel=None):
    """Make the enhanced copy (+ .m4a for the preview). Returns the copy."""
    r = e.get("file") or rel(p, it, e)
    out = store.path(p["id"], r)
    with _lk:
        lk = _locks.setdefault(str(out), threading.Lock())
    with lk:
        m4a = out.with_suffix(".m4a")
        dur = float(it.get("duration") or 0)
        if not out.is_file():
            process(store.media_path(p, it), channels(p, it), e, out, dur, lambda f: progress(f * 0.95), cancel)
        if not m4a.is_file():
            t = m4a.with_name("tmp_" + m4a.name)
            media.run_ffmpeg(["-i", str(out)] + (["-ac", "2"] if channels(p, it) > 2 else []) +
                             ["-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(t)], dur,
                             lambda f: progress(0.95 + f * 0.05), cancel=cancel)
            os.replace(t, m4a)
    return out


def prune(p):
    """Delete copies that no file of the project uses any more."""
    keep = {Path(x["enh"]["file"]).stem for k in ("cameras", "audio", "library") for x in p.get(k) or []
            if (x.get("enh") or {}).get("file")}
    d = store.path(p["id"], "cache", "enh")
    for f in d.glob("*") if d.is_dir() else []:
        if f.is_file() and f.suffix in (".flac", ".wav", ".m4a", ".json") and not f.name.startswith(("tmp_", "try_")) \
                and f.name.split(".")[0] not in keep:
            store.unlink(f)
