"""Smart background removal (no green screen needed).

The person is found by Google's MediaPipe selfie segmenter, which runs in the app's own window (WebAssembly):
live for the preview, and once over a whole clip to make a mask video for the export. Its files (Apache 2.0)
are downloaded on first use into ~/PodStudio/vendor and served from /vendor/mp/.

A clip asks for it with c["bgr"] = {on, soft}; the mask of a library file is item["mask"] (a grey video, or a
PNG for a picture), aligned with the file's own time."""
import gzip
import io
import json
import subprocess
import tarfile
import urllib.request

import numpy as np

from . import store, media

MP_VER = "1.3.0"
TGZ = f"https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-{MP_VER}.tgz"
MODEL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite"
FACE = "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite"
FILES = {"package/vision_bundle.mjs": "vision_bundle.mjs",
         "package/wasm/vision_wasm_internal.js": "vision_wasm_internal.js",
         "package/wasm/vision_wasm_internal.wasm": "vision_wasm_internal.wasm",
         "package/LICENSE": "LICENSE"}
UA = {"User-Agent": "PodStudio"}


def vdir():
    d = store.BASE / "vendor" / f"mediapipe-{MP_VER}"
    d.mkdir(parents=True, exist_ok=True)
    return d


def ready():
    d = vdir()
    return all((d / n).exists() for n in FILES.values()) and (d / "selfie.tflite").exists() and (d / "face.tflite").exists()


def setup():
    """Download the segmenter and the face detector (about 15 MB) if they are not here yet."""
    if ready():
        return
    d = vdir()
    if not all((d / n).exists() for n in FILES.values()):
        with urllib.request.urlopen(urllib.request.Request(TGZ, headers=UA), timeout=120) as r:
            data = r.read()
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tf:
            for m in tf.getmembers():
                if m.name in FILES:
                    (d / FILES[m.name]).write_bytes(tf.extractfile(m).read())
    for url, name in ((MODEL, "selfie.tflite"), (FACE, "face.tflite")):
        if not (d / name).exists():
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                (d / name).write_bytes(r.read())
    if not ready():
        raise RuntimeError("ההורדה של רכיב הסרת הרקע לא הושלמה")


def save_mask(pid, lid, meta, blob):
    """Masks made in the window -> the mask file of library item lid. meta = {w, h, times}; blob = gzip of
    len(times) grey frames of w x h bytes."""
    p = store.load(pid)
    it = next((x for x in p.get("library") or [] if x["id"] == lid), None)
    if not it:
        raise RuntimeError("הקובץ לא נמצא בפרויקט")
    w, h, times = int(meta["w"]), int(meta["h"]), [float(t) for t in meta["times"]]
    raw = np.frombuffer(gzip.decompress(blob), np.uint8)
    n = len(times)
    if n == 0 or raw.size != n * w * h:
        raise RuntimeError("המסכה שהתקבלה לא תקינה")
    frames = raw.reshape(n, h, w)
    store.path(pid, "cache").mkdir(parents=True, exist_ok=True)
    if it["kind"] == "image":
        rel = f"cache/mask_{lid}.png"
        _encode(frames[:1], w, h, 1, store.path(pid, rel), ["-frames:v", "1"])
    else:
        info = media.probe(store.media_path(p, it))
        fps = float((info.get("video") or {}).get("fps") or 30) or 30
        dur = float(it.get("duration") or info.get("duration") or times[-1])
        order = np.argsort(times)
        ts, frames = np.array(times)[order], frames[order]
        grid = (np.arange(int(np.ceil(dur * fps))) + 0.5) / fps
        idx = np.clip(np.searchsorted(ts, grid), 1, len(ts) - 1) if len(ts) > 1 else np.zeros(len(grid), int)
        if len(ts) > 1:
            idx = np.where(np.abs(ts[idx - 1] - grid) <= np.abs(ts[idx] - grid), idx - 1, idx)
        rel = f"cache/mask_{lid}.mkv"  # lossless grey (ffv1): the exact mask values
        _encode(frames[idx], w, h, fps, store.path(pid, rel), ["-c:v", "ffv1", "-pix_fmt", "gray"])

    def fn(q):
        for x in q.get("library") or []:
            if x["id"] == lid:
                x["mask"] = rel
                x["mask_v"] = int(x.get("mask_v", 0)) + 1
    store.update(pid, fn)
    return rel


def _encode(frames, w, h, fps, out, extra):
    cmd = [media.ffbin(), "-hide_banner", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "gray",
           "-s", f"{w}x{h}", "-r", f"{fps:.5f}", "-i", "-",
           "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2"] + extra + [str(out)]
    r = subprocess.run(cmd, input=np.ascontiguousarray(frames).tobytes(), capture_output=True, **media.NOWIN)
    if r.returncode != 0:
        raise RuntimeError("יצירת המסכה נכשלה: " + r.stderr.decode("utf-8", "ignore")[-300:])


def wanted(p, c):
    """The mask file of a clip that asks for background removal, or None."""
    b = c.get("bgr") or {}
    if not b.get("on") or c["src"] in ("pod", "text"):
        return None
    it = next((x for x in p.get("library") or [] if x["id"] == c["src"]), None)
    if not it or not it.get("mask"):
        return None
    f = store.path(p["id"], it["mask"])
    return f if f.exists() else None


def soft_filter(c):
    """Edge of the mask: soft (0..1) feathers it."""
    s = float((c.get("bgr") or {}).get("soft", 0.3))
    r = max(0, int(round(s * 6)))
    return f"boxblur={r}:1," if r else ""
