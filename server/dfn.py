"""Speech noise removal with DeepFilterNet3 (Hendrik Schroeter et al., MIT / Apache 2.0): a small neural network that
keeps the voice and removes everything else (street, fan, wind, keyboard, room echo), at the full 48 kHz.

The three ONNX files (8 MB) are downloaded on first use into ~/PodStudio/vendor and run with onnxruntime, which
the transcription already needs. The signal steps around the network (libDF in the original, written in Rust)
are done here with numpy; the constants come from the model's config.ini."""
import hashlib
import io
import tarfile
import threading
import urllib.request

import numpy as np

from . import store

SR = 48000
N, HOP = 960, 480
NB_ERB, NB_DF, ORDER, LOOK = 32, 96, 5, 2
ALPHA = 0.99          # feature normalisation: 1 second
URL = ("https://raw.githubusercontent.com/Rikorose/DeepFilterNet/978576aa8400552a4ce9730838c635aa30db5e61/"
       "models/DeepFilterNet3_onnx.tar.gz")
SHA = "c94d91f70911001c946e0fabb4aa9adc37045f45a03b56008cb0c8244cb63616"
FILES = ("enc.onnx", "erb_dec.onnx", "df_dec.onnx")
WIN = np.sin(np.pi / 2 * np.sin(np.pi * (np.arange(N) + 0.5) / N) ** 2).astype(np.float32)

_lock = threading.Lock()
_net = None


def vdir():
    return store.BASE / "vendor" / "deepfilternet3"


def ready():
    return all((vdir() / n).is_file() for n in FILES)


def setup():
    """Download the network once."""
    if ready():
        return
    d = vdir()
    d.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": "PodStudio"}), timeout=60) as r:
        data = r.read()
    if hashlib.sha256(data).hexdigest() != SHA:
        raise RuntimeError("קובץ הרשת לניקוי רעשים ירד פגום")
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tf:
        for m in tf.getmembers():
            n = m.name.rsplit("/", 1)[-1]
            if m.isfile() and n in FILES:
                tmp = d / (n + ".tmp")
                tmp.write_bytes(tf.extractfile(m).read())
                tmp.replace(d / n)
    if not ready():
        raise RuntimeError("ההורדה של רכיב ניקוי הרעשים לא הושלמה")


def load():
    """The network, ready to run (downloaded if needed)."""
    global _net
    with _lock:
        if _net is None:
            import onnxruntime as ort
            setup()
            _net = [ort.InferenceSession(str(vdir() / n), providers=["CPUExecutionProvider"]) for n in FILES]
        return _net


def _erb_widths():
    """Bins per ERB band (at least 2 each)."""
    k = 24.7 * 9.265
    top = 9.265 * np.log1p(SR / 2 / k)
    out, prev, over = [], 0, 0
    for i in range(1, NB_ERB + 1):
        fb = int(round(k * (np.exp(i * top / NB_ERB / 9.265) - 1) / (SR / N)))
        n = fb - prev - over
        over = max(0, 2 - n)
        out.append(max(2, n))
        prev = fb
    out[-1] += N // 2 + 1 - sum(out)
    return np.array(out)


WIDTHS = _erb_widths()
STARTS = np.concatenate([[0], np.cumsum(WIDTHS)[:-1]])


def stft(x):
    """(frames, 481) spectrum; the signal is padded so that istft() gives back exactly len(x) samples."""
    n = -(-len(x) // HOP) + 1
    y = np.zeros((n + 1) * HOP, np.float32)
    y[HOP:HOP + len(x)] = x
    F = np.lib.stride_tricks.sliding_window_view(y, N)[::HOP]
    return (np.fft.rfft(F * WIN, axis=1) / N).astype(np.complex64)


def istft(X, length):
    F = (np.fft.irfft(X, N, axis=1) * N).astype(np.float32) * WIN
    y = np.zeros((len(F) + 1) * HOP, np.float32)
    y[:-HOP] += F[:, :HOP].reshape(-1)
    y[HOP:] += F[:, HOP:].reshape(-1)
    return y[HOP:HOP + length]


def _ema(x, first):
    """Running mean over time, starting from `first`."""
    from scipy.signal import lfilter
    y, _ = lfilter([1 - ALPHA], [1, -ALPHA], x, axis=0, zi=(ALPHA * first)[None, :])
    return y


def denoise(x, limit_db=None):
    """Clean a mono 48 kHz float array. limit_db: reduce the noise by at most this much (None: all of it)."""
    enc, erb_dec, df_dec = load()
    X = stft(x)
    T = len(X)
    P = np.add.reduceat(X.real ** 2 + X.imag ** 2, STARTS, axis=1) / WIDTHS
    e = 10 * np.log10(P + 1e-10)
    e = ((e - _ema(e, np.linspace(-60, -90, NB_ERB))) / 40).astype(np.float32)
    Z = X[:, :NB_DF]
    Z = Z / np.sqrt(_ema(np.abs(Z), np.linspace(0.001, 0.0001, NB_DF)))
    s = np.stack([Z.real, Z.imag]).astype(np.float32)
    # the network looks 2 frames ahead
    e = np.concatenate([e[LOOK:], np.zeros((LOOK, NB_ERB), np.float32)])[None, None]
    s = np.concatenate([s[:, LOOK:], np.zeros((2, LOOK, NB_DF), np.float32)], axis=1)[None]
    e0, e1, e2, e3, emb, c0, _ = enc.run(None, {"feat_erb": e, "feat_spec": s})
    m = erb_dec.run(None, {"emb": emb, "e3": e3, "e2": e2, "e1": e1, "e0": e0})[0][0, 0]
    co = df_dec.run(["coefs"], {"emb": emb, "c0": c0})[0].reshape(T, NB_DF, ORDER, 2)
    Y = X * np.repeat(m, WIDTHS, axis=1)
    pad = np.concatenate([np.zeros((ORDER - 1 - LOOK, NB_DF), X.dtype), X[:, :NB_DF], np.zeros((LOOK, NB_DF), X.dtype)])
    low = np.zeros((T, NB_DF), np.complex64)  # speech range: a short complex filter over time per bin
    for o in range(ORDER):
        low += pad[o:o + T] * (co[:, :, o, 0] + 1j * co[:, :, o, 1])
    Y[:, :NB_DF] = low
    if limit_db is not None:
        g = 10 ** (-abs(limit_db) / 20)
        Y = X * g + Y * (1 - g)
    return istft(Y, len(x))
