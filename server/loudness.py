"""Loudness normalization to platform targets (EBU R128 / ffmpeg loudnorm, two passes).

Pass 1 measures the file, pass 2 applies a linear gain (no pumping) with a true-peak limiter.
"""
import json, re, subprocess
from . import media

# id -> (label, integrated LUFS, true peak dBTP)
TARGETS = {
    "streaming": ("יוטיוב וספוטיפיי", -14.0, -1.0),
    "apple": ("Apple Podcasts", -16.0, -1.0),
    "broadcast": ("שידור (EBU R128)", -23.0, -1.0),
}


def limiter(tp=-1.0):
    """True-peak safety limiter for the end of every audio chain: never clips, never raises the level.
    Runs 4x oversampled so peaks between samples (which MP3/AAC decoders turn into clipping) are caught too.
    level=0: alimiter's default "auto level" pushes the whole mix up to the limit, which made exports loud."""
    lin = 10 ** (float(tp) / 20)
    return f"aresample=192000,alimiter=limit={lin:.4f}:attack=1:release=80:level=0:latency=1,aresample=48000"


def chain(path, settings=None, t0=None, dur=None, tgt=None):
    """Full output chain: loudness target (if any) then the true-peak limiter."""
    if tgt is None and settings is not None:
        tgt = target(settings)
    if tgt:
        meas = measure(path, t0, dur, tgt[0], tgt[1])
        return filter_for(meas, tgt[0], tgt[1]) + "," + limiter(min(tgt[1], -1.0))
    return limiter(-1.0)


def target(settings):
    """(lufs, tp) from project settings, or None when normalization is off."""
    if not settings.get("loudnorm"):
        return None
    t = TARGETS.get(settings.get("loud_target") or "")
    if t:
        return t[1], t[2]
    return float(settings.get("lufs", -14)), -1.0


def measure_af(path, af):
    """Loudness of a file after the filters `af`."""
    return measure(path, af=af)


def measure(path, t0=None, dur=None, lufs=-14.0, tp=-1.0, af=""):
    """First pass. Returns the measured values dict that loudnorm prints."""
    cmd = [media.ffbin(), "-hide_banner", "-nostats"]
    if t0:
        cmd += ["-ss", f"{float(t0):.4f}"]
    if dur:
        cmd += ["-t", f"{float(dur):.4f}"]
    cmd += ["-i", str(path), "-vn", "-af", (af + "," if af else "") + f"loudnorm=I={lufs}:TP={tp}:LRA=11:print_format=json", "-f", "null", "-"]
    out = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="ignore", **media.NOWIN)
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", out.stderr, re.S)
    if not m:
        raise RuntimeError("מדידת העוצמה נכשלה:\n" + out.stderr[-400:])
    return json.loads(m.group(0))


def filter_for(meas, lufs=-14.0, tp=-1.0):
    """Second-pass loudnorm filter string. Falls back to plain gain for silent input."""
    try:
        ii = float(meas["input_i"])
    except (TypeError, ValueError, KeyError):
        ii = float("-inf")
    if ii == float("-inf") or ii < -70:
        return "anull"
    if ii > -0.5:  # hotter than loudnorm accepts (way over 0 dBFS): plain gain, the limiter after it catches peaks
        return f"volume={lufs - ii:.2f}dB"
    return (f"loudnorm=I={lufs}:TP={tp}:LRA=11:measured_I={meas['input_i']}:measured_TP={meas['input_tp']}:"
            f"measured_LRA={meas['input_lra']}:measured_thresh={meas['input_thresh']}:"
            f"offset={meas['target_offset']}:linear=true")
