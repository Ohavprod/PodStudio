"""Stabilization of shaky library videos (vidstab two-pass; deshake when this ffmpeg has no vidstab).
The result is a stabilized copy of the whole file in cache/, used by both the preview and the export, so
what you see is what you get. A clip asks for it with clip.stab = strength 0..1."""
import subprocess
from functools import lru_cache
from . import media, store

LEVELS = 10


def key(s):
    return max(1, min(LEVELS, int(round(float(s or 0) * LEVELS))))


def rel(lid, s):
    return f"cache/stab_{lid}_{key(s)}.mp4"


def path(p, lid, s):
    return store.path(p["id"], rel(lid, s))


def ready(p, c):
    """The stabilized file for clip c, when it asks for one and it exists."""
    if not c.get("stab") or c.get("src") in ("pod", "text"):
        return None
    f = path(p, c["src"], c["stab"])
    return f if f.exists() else None


@lru_cache(None)
def has_vidstab():
    try:
        out = subprocess.run([media.ffbin(), "-hide_banner", "-filters"], capture_output=True, text=True,
                             encoding="utf-8", errors="ignore", **media.NOWIN).stdout
        return "vidstabtransform" in out
    except Exception:
        return False


def run(p, it, s, progress=lambda f: None, cancel=None):
    """Make cache/stab_<lid>_<k>.mp4. Detection (the slow part) is done once per file and reused for
    every strength. Paths are relative to the cache folder: vidstab can't take Windows drive letters."""
    src = str(store.media_path(p, it))
    cache = store.path(p["id"], "cache")
    cache.mkdir(parents=True, exist_ok=True)
    out = path(p, it["id"], s)
    if out.exists():
        return out
    dur = float(it.get("duration") or 0) or None
    k = key(s)
    tmp = out.with_name(".tmp_" + out.name)
    enc = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p",
           "-map", "0:v:0", "-map", "0:a?", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", tmp.name]
    if has_vidstab():
        trf = f"stab_{it['id']}.trf"
        if not (cache / trf).exists():
            media.run_ffmpeg(["-i", src, "-vf", f"vidstabdetect=shakiness=7:accuracy=15:result={trf}", "-f", "null", "-"],
                             dur, lambda f: progress(f * 0.6), cwd=str(cache), cancel=cancel)
        smooth = 4 + k * 5           # frames each side used to smooth the camera path: 9..54
        vf = f"vidstabtransform=input={trf}:smoothing={smooth}:optzoom=1:zoomspeed=0.2:interpol=bicubic,unsharp=5:5:0.6:3:3:0.3"
        media.run_ffmpeg(["-i", src, "-vf", vf] + enc, dur, lambda f: progress(0.6 + f * 0.4), cwd=str(cache), cancel=cancel)
    else:
        r = 8 + k * 6
        vf = f"deshake=rx={min(64, r // 8 * 8 or 8)}:ry={min(64, r // 8 * 8 or 8)}:edge=mirror"
        media.run_ffmpeg(["-i", src, "-vf", vf] + enc, dur, progress, cwd=str(cache), cancel=cancel)
    tmp.replace(out)
    return out
