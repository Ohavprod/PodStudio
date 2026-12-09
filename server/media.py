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


_FOLD = {}


def fold_filter(path):
    """How to turn this file into one mono signal without losing it.

    A plain downmix (L+R) cancels out when the channels are in opposite polarity (some recorders and phones
    write R inverted), leaving near silence: sync then fails and the mix comes out empty. Returns an ffmpeg
    filter: normal downmix, L-R for opposite polarity, or the loudest channel when the others are silent."""
    import os
    try:
        key = (str(path), os.path.getmtime(path))
    except OSError:
        return "aformat=channel_layouts=mono"
    if key in _FOLD:
        return _FOLD[key]
    out = "aformat=channel_layouts=mono"
    try:
        info = probe(path)
        n = min(8, (info.get("audio") or {}).get("channels") or 1)
        if n >= 2:
            cmd = [ffbin(), "-v", "error", "-t", "300", "-i", str(path), "-vn", "-ac", str(n), "-ar", "8000", "-f", "f32le", "-"]
            r = subprocess.run(cmd, capture_output=True, **NOWIN)
            x = np.frombuffer(r.stdout, dtype=np.float32)
            x = x[: len(x) // n * n].reshape(-1, n).astype(np.float64)
            rms = np.sqrt((x ** 2).mean(0)) + 1e-12
            mix = np.sqrt((x.mean(1) ** 2).mean())
            if len(x) and mix < 0.35 * rms.max():
                if n == 2 and np.corrcoef(x[:, 0], x[:, 1])[0, 1] < -0.5:
                    out = "pan=mono|c0=0.5*c0-0.5*c1"
                else:
                    out = f"pan=mono|c0=c{int(np.argmax(rms))}"
    except Exception as e:
        print("fold_filter:", e)
    _FOLD[key] = out
    return out


def read_audio(path, sr=8000, channels=1, start=None, dur=None):
    """Decode audio into float32 numpy array (frames, channels) or (frames,) for mono (folded safely)."""
    cmd = [ffbin(), "-v", "error"]
    if start:
        cmd += ["-ss", str(start)]
    if dur:
        cmd += ["-t", str(dur)]
    cmd += ["-i", str(path), "-vn"]
    if channels == 1:
        fold = fold_filter(path)
        if fold.startswith("pan"):
            cmd += ["-af", fold]
    cmd += ["-ac", str(channels), "-ar", str(sr), "-f", "f32le", "-"]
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


# ---- video encoder: the graphics card when there is one (much faster), else x264 ----
HW_ORDER = {"win32": ["h264_nvenc", "h264_qsv", "h264_amf"], "darwin": ["h264_videotoolbox"]}
_hw = {}
import threading as _th
_hw_lock = _th.Lock()

# Colour: the browser (and YouTube, players) show HD video with the BT.709 matrix. ffmpeg turns RGB pictures
# (subtitles and cards, logo, images) into YUV with BT.601 unless told otherwise, which shifts saturated colours
# (lime came out a glowing green). RGB layers are converted explicitly, everything is tagged BT.709.
# The layer is left untagged like the video under it, so no filter converts either of them again; an RGBA layer
# on the overlay filter also made it convert the whole picture through RGB, which shifted the camera colours.
RGB709 = "scale=out_color_matrix=bt709:out_range=tv,format=yuva420p,setparams=colorspace=unknown:color_primaries=unknown:color_trc=unknown:range=unknown"
YUVA = "format=yuva420p"  # a video layer (already YUV): keep its numbers, just add alpha
COLOR_ARGS = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"]


_ASSFIX = {}


def ass_alpha_fix():
    """Some ffmpeg builds draw ASS on a transparent layer with alpha squared and the colour premultiplied
    (a 75 % box came out 56 %). Measured once on this ffmpeg with a tiny drawing; returns the filters that
    undo it ("" when the build gets it right)."""
    if "v" in _ASSFIX:
        return _ASSFIX["v"]
    fix = ""
    try:
        import tempfile
        d = tempfile.mkdtemp(prefix="psass")
        p = os.path.join(d, "t.ass")
        with open(p, "w", encoding="utf-8") as f:
            f.write("[Script Info]\nScriptType: v4.00+\nPlayResX: 64\nPlayResY: 64\n\n[V4+ Styles]\n"
                    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
                    "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, "
                    "MarginR, MarginV, Encoding\nStyle: D,Arial,20,&H40FFFFFF,&H40FFFFFF,&H40FFFFFF,&H40FFFFFF,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1\n\n"
                    "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
                    "Dialogue: 0,0:00:00.00,0:00:05.00,D,,0,0,0,,{\\p1\\pos(0,0)}m 0 0 l 64 0 64 64 0 64{\\p0}\n")
        r = subprocess.run([ffbin(), "-v", "error", "-f", "lavfi", "-i", "color=c=black@0:s=64x64:d=0.1,format=rgba",
                            "-vf", "ass=t.ass:alpha=1", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgba", "-"],
                           capture_output=True, cwd=d, timeout=30, **NOWIN)
        px = np.frombuffer(r.stdout, dtype=np.uint8).reshape(-1, 4)
        if len(px):
            a = int(px[len(px) // 2 + 32][3])  # 191 = right, about 143 = squared
            if 120 < a < 170:
                fix = ",lutrgb=a='sqrt(val/255)*255',unpremultiply=inplace=1"
        shutil.rmtree(d, ignore_errors=True)
    except Exception as e:
        print("ass_alpha_fix:", e)
    _ASSFIX["v"] = fix
    return fix


def ass_layer(assfile, W, H, fps, D, base, out):
    """Filter chain: subtitles / cards from an ASS file drawn on a transparent RGBA layer, converted to YUV
    with BT.709 and laid over [base]. (Drawing straight onto the YUV video used BT.601 colours.)"""
    return (f"color=c=black@0:s={W}x{H}:r={fps}:d={D + 0.5:.4f},format=rgba,ass={assfile}:fontsdir=fonts:alpha=1{ass_alpha_fix()},"
            f"{RGB709}[{out}_l];[{base}][{out}_l]overlay=0:0:eof_action=pass:format=auto[{out}]")


def hw_args(name, crf=19, speed="auto"):
    return _hw_args(name, crf, speed) + COLOR_ARGS


def _hw_args(name, crf=19, speed="auto"):
    q = int(crf) + 2  # hardware quality scales run a little "hotter" than x264 crf for the same look
    fast = speed == "fast"
    if name == "h264_nvenc":
        return ["-c:v", name, "-preset", "p2" if fast else "p5", "-tune", "hq", "-rc", "vbr", "-cq", str(q),
                "-b:v", "0", "-maxrate", "60M", "-bufsize", "120M", "-pix_fmt", "yuv420p"]
    if name == "h264_qsv":
        return ["-c:v", name, "-preset", "veryfast" if fast else "medium", "-global_quality", str(q),
                "-pix_fmt", "nv12"]
    if name == "h264_amf":
        return ["-c:v", name, "-quality", "speed" if fast else "balanced", "-rc", "cqp",
                "-qp_i", str(q), "-qp_p", str(q + 2), "-qp_b", str(q + 4), "-pix_fmt", "nv12"]
    if name == "h264_videotoolbox":
        return ["-c:v", name, "-b:v", "14M", "-maxrate", "24M", "-allow_sw", "1", "-pix_fmt", "yuv420p"]
    raise ValueError(name)


def hw_encoder():
    """The first hardware H.264 encoder that really works on this computer (tested once), or None."""
    with _hw_lock:
        if "v" not in _hw:
            _hw["v"] = _detect_hw()
    return _hw["v"]


def _detect_hw():
    _hw["v"] = None
    if os.environ.get("PODSTUDIO_NO_HW"):
        return None
    try:
        have = subprocess.run([ffbin(), "-hide_banner", "-encoders"], capture_output=True, text=True,
                              encoding="utf-8", errors="ignore", timeout=20, **NOWIN).stdout
    except Exception:
        return None
    for name in HW_ORDER.get(sys.platform, ["h264_nvenc"]):
        if name not in have:
            continue
        try:
            r = subprocess.run([ffbin(), "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=0.5",
                                *hw_args(name), "-f", "null", "-"], capture_output=True, timeout=30, **NOWIN)
            if r.returncode == 0:
                _hw["v"] = name
                break
        except Exception:
            pass
    return _hw["v"]


def venc(speed="auto", crf=19):
    """Encoder args for a finished video. speed: auto (graphics card if any), fast (draft), best (x264 medium)."""
    if speed in ("auto", "fast", None, ""):
        hw = hw_encoder()
        if hw:
            return hw_args(hw, crf, speed or "auto")
    preset = {"fast": "ultrafast", "best": "medium"}.get(speed, "veryfast")
    return ["-c:v", "libx264", "-preset", preset, "-crf", str(crf + (1 if speed == "fast" else 0)), "-pix_fmt", "yuv420p"] + COLOR_ARGS


def encode(pre, post, speed="auto", crf=19, duration=None, progress=None, cwd=None, cancel=None):
    """run_ffmpeg(pre + encoder + post); if the graphics card fails, turn it off and redo it with x264."""
    args = venc(speed, crf)
    try:
        run_ffmpeg(pre + args + post, duration, progress, cwd=cwd, cancel=cancel)
    except RuntimeError as e:
        if args[1] == "libx264" or "בוטל" in str(e):
            raise
        _hw["v"] = None
        run_ffmpeg(pre + venc("best" if speed == "best" else "x264", crf) + post, duration, progress, cwd=cwd, cancel=cancel)


def make_proxy(src, dst, duration, progress=None):
    """Small h264 proxy for smooth browser preview."""
    run_ffmpeg(["-i", str(src), "-vf", "scale=-2:'min(640,ih)'", "-c:v", "libx264", "-preset", "veryfast",
                "-crf", "30", "-g", "30", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-ac", "1",
                "-movflags", "+faststart", str(dst)], duration, progress)


def thumb(src, dst, t=3.0):
    subprocess.run([ffbin(), "-v", "error", "-y", "-ss", str(t), "-i", str(src), "-frames:v", "1",
                    "-vf", "scale=-2:360", str(dst)], **NOWIN)
