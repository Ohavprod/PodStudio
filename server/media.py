"""ffmpeg helpers."""
import json, os, re, shutil, subprocess, sys
import numpy as np

_FF = None


def ffbin(name="ffmpeg"):
    global _FF
    if _FF is None:
        from .appdirs import ROOT, FROZEN
        bundled = ROOT / "ffmpeg"
        if FROZEN and (bundled / ("ffmpeg.exe" if sys.platform == "win32" else "ffmpeg")).exists():
            # the installed app ships its own ffmpeg: always use it, whatever else is on the PATH
            os.environ["PATH"] = str(bundled) + os.pathsep + os.environ.get("PATH", "")
        if not shutil.which("ffmpeg") and sys.platform == "win32":
            links = os.path.join(os.environ.get("LOCALAPPDATA", ""), "Microsoft", "WinGet", "Links")
            if os.path.exists(os.path.join(links, "ffmpeg.exe")):
                os.environ["PATH"] = links + os.pathsep + os.environ.get("PATH", "")
        if not shutil.which("ffmpeg"):
            try:
                import static_ffmpeg
                static_ffmpeg.add_paths()
            except Exception:
                pass
        _FF = True
    p = shutil.which(name)
    if not p:
        raise RuntimeError("ffmpeg לא נמצא. הרץ את קובץ ההתקנה מחדש.")
    return p


NOWIN = {"creationflags": 0x08000000} if sys.platform == "win32" else {}


_FFMAJOR = None


def ff_major():
    """Major version of the installed ffmpeg (99 for git/nightly builds that have no number)."""
    global _FFMAJOR
    if _FFMAJOR is None:
        import re
        try:
            out = subprocess.run([ffbin(), "-version"], capture_output=True, text=True, encoding="utf-8",
                                 errors="replace", timeout=15, **NOWIN).stdout or ""
            m = re.search(r"ffmpeg version n?(\d+)\.", out)
            _FFMAJOR = int(m.group(1)) if m else 99
        except Exception:
            _FFMAJOR = 99
    return _FFMAJOR


def filter_script_args(path):
    """Read -filter_complex from a file. ffmpeg 7+ uses '-/filter_complex file';
    ffmpeg 8 removed the old -filter_complex_script, which older builds still need."""
    return ["-/filter_complex", str(path)] if ff_major() >= 7 else ["-filter_complex_script", str(path)]


def probe(path):
    out = subprocess.run([ffbin("ffprobe"), "-v", "error", "-print_format", "json",
                          "-show_format", "-show_streams", str(path)],
                         capture_output=True, text=True, encoding="utf-8", errors="replace", **NOWIN)
    # ffprobe writes UTF-8. Without an explicit encoding, Hebrew Windows decodes with cp1255,
    # fails on Hebrew file names and leaves stdout as None.
    if out.returncode != 0 or not out.stdout:
        raise RuntimeError("הקובץ לא נקרא: " + (out.stderr or "")[-300:])
    j = json.loads(out.stdout)
    info = {"duration": float(j["format"].get("duration") or 0), "video": None, "audio": None}
    for s in j["streams"]:
        if s["codec_type"] == "video" and not info["video"] and s.get("disposition", {}).get("attached_pic", 0) == 0:
            w, h = s.get("width"), s.get("height")
            rot = 0
            for sd in s.get("side_data_list", []) or []:
                if "rotation" in sd:
                    rot = int(sd["rotation"])
            if "rotate" in (s.get("tags") or {}):
                rot = int(s["tags"]["rotate"])
            if abs(rot) in (90, 270):
                w, h = h, w
            num, den = (s.get("avg_frame_rate") or s.get("r_frame_rate") or "30/1").split("/")
            fps = float(num) / float(den) if float(den) else 30.0
            info["video"] = {"width": w, "height": h, "fps": round(fps, 3), "codec": s.get("codec_name")}
        if s["codec_type"] == "audio" and not info["audio"]:
            info["audio"] = {"channels": int(s.get("channels", 1)), "sample_rate": int(s.get("sample_rate", 48000)),
                             "codec": s.get("codec_name")}
    return info


def read_audio(path, sr=8000, channels=1, start=None, dur=None):
    """Decode audio into float32 numpy array (frames, channels) or (frames,) for mono."""
    cmd = [ffbin(), "-v", "error"]
    if start:
        cmd += ["-ss", str(start)]
    if dur:
        cmd += ["-t", str(dur)]
    cmd += ["-i", str(path), "-vn", "-ac", str(channels), "-ar", str(sr), "-f", "f32le", "-"]
    out = subprocess.run(cmd, capture_output=True, **NOWIN)
    if out.returncode != 0:
        raise RuntimeError("שגיאה בפענוח אודיו: " + out.stderr.decode(errors="ignore")[-300:])
    x = np.frombuffer(out.stdout, dtype=np.float32)
    if channels > 1:
        x = x[: len(x) // channels * channels].reshape(-1, channels)
    return x


def channel_levels(path, channels, sr=8000, hop=0.05, progress=None, total=None):
    """Stream-decode all channels and return RMS dB per hop: array (frames, channels)."""
    cmd = [ffbin(), "-v", "error", "-i", str(path), "-vn", "-ac", str(channels), "-ar", str(sr), "-f", "f32le", "-"]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, **NOWIN)
    n = int(sr * hop)
    block = n * channels * 4 * 200
    res = []
    rem = b""
    done = 0
    while True:
        buf = proc.stdout.read(block)
        if not buf:
            break
        buf = rem + buf
        usable = len(buf) // (n * channels * 4) * (n * channels * 4)
        rem = buf[usable:]
        x = np.frombuffer(buf[:usable], dtype=np.float32).reshape(-1, n, channels)
        res.append(10 * np.log10(np.mean(x.astype(np.float64) ** 2, axis=1) + 1e-10))
        done += x.shape[0] * hop
        if progress and total:
            progress(min(1, done / total))
    proc.wait()
    return np.concatenate(res) if res else np.zeros((0, channels))


def run_ffmpeg(args, duration=None, progress=None, cwd=None, cancel=None):
    """Run ffmpeg with progress parsing."""
    cmd = [ffbin(), "-hide_banner", "-y", "-progress", "pipe:1", "-nostats"] + args
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                            cwd=cwd, encoding="utf-8", errors="ignore", **NOWIN)
    import threading
    err = []
    t = threading.Thread(target=lambda: err.extend(proc.stderr.readlines()), daemon=True)
    t.start()
    for line in proc.stdout:
        if cancel and cancel():
            proc.kill()
            raise RuntimeError("בוטל")
        m = re.match(r"out_time_(?:us|ms)=(\d+)", line.strip())
        if m and duration and progress:
            progress(min(0.999, int(m.group(1)) / 1e6 / duration))
    proc.wait()
    t.join(timeout=2)
    if proc.returncode != 0:
        raise RuntimeError("ffmpeg נכשל:\n" + "".join(err[-12:]))


def make_proxy(src, dst, duration, progress=None):
    """Small h264 proxy for smooth browser preview."""
    run_ffmpeg(["-i", str(src), "-vf", "scale=-2:'min(640,ih)'", "-c:v", "libx264", "-preset", "veryfast",
                "-crf", "30", "-g", "30", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-ac", "1",
                "-movflags", "+faststart", str(dst)], duration, progress)


def thumb(src, dst, t=3.0):
    subprocess.run([ffbin(), "-v", "error", "-y", "-ss", str(t), "-i", str(src), "-frames:v", "1",
                    "-vf", "scale=-2:360", str(dst)], **NOWIN)
