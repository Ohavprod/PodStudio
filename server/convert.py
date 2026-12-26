"""Less common formats (OGG, OPUS, WMA, AMR, WEBM, WMV, FLV, animated WEBP / GIF, HEIC, AVIF ...).

ffmpeg reads most of them, but the preview, the exact cuts and the export are only reliable with ordinary files.
So on import they are recognised by what is inside the file (not by its name) and a converted copy is used:
sound -> WAV, video and moving pictures -> MP4, still pictures -> PNG. The original file is never touched.
`convert()` is the same thing as a tool of its own: any file -> MP3 / WAV / MP4."""
import json, os, re, struct, subprocess, threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

from . import media

MOV = {"mov", "mp4", "m4a", "3gp", "3g2", "mj2"}
OK_AUDIO_BOX = {"wav", "w64", "mp3", "flac", "aiff"} | MOV
OK_VIDEO_BOX = {"matroska", "avi", "mxf", "mpegts"} | MOV
OK_AUDIO = {"aac", "mp3", "alac", "flac", "ac3", "eac3"}  # and every pcm_*
OK_VIDEO = {"h264", "hevc", "av1", "prores", "dnxhd", "mpeg2video", "mpeg4", "mjpeg", "dvvideo", "cfhd", "rawvideo",
            "qtrle", "png", "v210"}
OK_STILL = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}
STILL_EXT = OK_STILL | {".gif", ".apng", ".tif", ".tiff", ".heic", ".heif", ".hif", ".avif", ".jxl", ".jp2", ".j2k",
                        ".jfif", ".tga", ".psd", ".dds", ".ico", ".exr", ".hdr", ".pcx", ".ppm", ".pgm", ".qoi", ".svg"}
STILL_LEN = 5.0  # a still picture turned into a video

# file dialogs
VIDEO_GLOB = ("*.mp4 *.mov *.m4v *.mts *.m2ts *.ts *.mxf *.mkv *.avi *.webm *.wmv *.asf *.flv *.f4v *.ogv *.ogm *.mpg "
              "*.mpeg *.m2v *.vob *.3gp *.3g2 *.divx *.rm *.rmvb *.dv")
AUDIO_GLOB = ("*.wav *.mp3 *.m4a *.m4b *.aac *.aif *.aiff *.flac *.ogg *.oga *.opus *.spx *.wma *.amr *.awb *.ac3 *.eac3 "
              "*.dts *.ape *.wv *.tta *.caf *.au *.mka *.mp2 *.w64 *.ra")
IMAGE_GLOB = ("*.png *.jpg *.jpeg *.webp *.bmp *.gif *.apng *.tif *.tiff *.heic *.heif *.avif *.jxl *.jp2 *.jfif *.tga "
              "*.psd *.ico")


# ---------------- what is inside the file ----------------
def _probe(path):
    r = subprocess.run([media.ffbin("ffprobe"), "-v", "error", "-print_format", "json", "-show_format", "-show_streams",
                        str(path)], capture_output=True, text=True, encoding="utf-8", errors="replace", **media.NOWIN)
    try:
        j = json.loads(r.stdout or "{}")
    except ValueError:
        j = {}
    if not j.get("format") or not j.get("streams"):
        raise RuntimeError("הקובץ לא נקרא: " + (r.stderr or "")[-300:])
    v = [s for s in j["streams"] if s.get("codec_type") == "video" and not (s.get("disposition") or {}).get("attached_pic")]
    a = [s for s in j["streams"] if s.get("codec_type") == "audio"]
    return {"box": set(j["format"].get("format_name", "").split(",")), "dur": float(j["format"].get("duration") or 0),
            "v": v[0] if v else None, "a": a[0] if a else None}


def measure(path):
    """Real length of a file whose header does not say it (browser / screen recordings in WEBM)."""
    r = subprocess.run([media.ffbin(), "-hide_banner", "-nostats", "-progress", "pipe:1", "-i", str(path), "-map", "0:v:0?",
                        "-map", "0:a:0?", "-c", "copy", "-f", "null", "-"], capture_output=True, text=True,
                       encoding="utf-8", errors="replace", **media.NOWIN)
    t = [int(x) for x in re.findall(r"out_time_us=(\d+)", r.stdout or "")]
    return max(t) / 1e6 if t else 0.0


def _head(path, n=1 << 16):
    with open(path, "rb") as f:
        return f.read(n)


def _is_webp(head):
    return head[:4] == b"RIFF" and head[8:12] == b"WEBP"


def _picture(path):
    """'still' / 'anim' for a picture file, None for anything else."""
    h = _head(path)
    if _is_webp(h):
        return "anim" if h[12:16] == b"VP8X" and h[20] & 2 else "still"
    if h[:6] in (b"GIF87a", b"GIF89a"):
        r = subprocess.run([media.ffbin("ffprobe"), "-v", "error", "-count_packets", "-select_streams", "v:0",
                            "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", str(path)],
                           capture_output=True, text=True, **media.NOWIN)
        n = re.search(r"\d+", r.stdout or "")
        return "anim" if n and int(n.group()) > 1 else "still"
    if h[:8] == b"\x89PNG\r\n\x1a\n":
        i, idat = h.find(b"acTL"), h.find(b"IDAT")
        return "anim" if 0 < i and (idat < 0 or i < idat) else "still"
    return "still" if Path(path).suffix.lower() in STILL_EXT else None


def plan(path, kind="clip"):
    """How a file should be converted before it is used: None (fine as it is) or png / anim / wav / mp4.
    kind "audio" = only its sound is used."""
    pic = _picture(path) if kind != "audio" else None
    if pic == "anim":
        return "anim"
    if pic == "still":
        return None if Path(path).suffix.lower() in OK_STILL else "png"
    f = _probe(path)
    if kind == "audio" or not f["v"]:
        if not f["a"]:
            return None
        c = f["a"].get("codec_name") or ""
        fine = f["box"] & (OK_AUDIO_BOX | (OK_VIDEO_BOX if f["v"] else set())) and (c in OK_AUDIO or c.startswith("pcm_"))
        return None if fine else "wav"
    if any(b == "image2" or b.endswith("_pipe") for b in f["box"]):  # a picture with an unusual name
        return "png"
    return None if f["box"] & OK_VIDEO_BOX and f["v"].get("codec_name") in OK_VIDEO and f["dur"] > 0 else "mp4"


def label(path, target):
    ext = Path(path).suffix.lstrip(".").upper() or "?"
    return f"{ext} → {'MP4' if target == 'anim' else target.upper()}"


# ---------------- converting ----------------
def to_wav(src, dst, dur=0, progress=None, cancel=None):
    a = _probe(src)["a"]
    if not a:
        raise RuntimeError("בקובץ הזה אין אודיו")
    deep = int(a.get("bits_per_raw_sample") or a.get("bits_per_sample") or 0) > 16
    media.run_ffmpeg(["-i", str(src), "-map", "0:a:0", "-vn", "-af", "aresample=async=1:first_pts=0", "-c:a",
                      "pcm_s24le" if deep else "pcm_s16le", "-rf64", "auto", "-f", "wav", str(dst)], dur, progress, cancel=cancel)


def to_mp3(src, dst, dur=0, progress=None, cancel=None):
    if not _probe(src)["a"]:
        raise RuntimeError("בקובץ הזה אין אודיו")
    media.run_ffmpeg(["-i", str(src), "-map", "0:a:0", "-vn", "-ac", "2", "-c:a", "libmp3lame", "-b:a", "256k", "-f", "mp3",
                      str(dst)], dur, progress, cancel=cancel)


def _fps(v):
    for k in ("avg_frame_rate", "r_frame_rate"):
        n, _, d = (v.get(k) or "0/1").partition("/")
        if float(n or 0) and float(d or 1) and 1 <= float(n) / float(d or 1) <= 120:
            return v[k]
    return "30"


def _vf(v):
    """Square pixels, even size, progressive, steady frame rate and BT.709 (what every export is tagged with)."""
    sp, h = v.get("color_space") or "", int(v.get("height") or 0)
    if sp in ("smpte170m", "bt470bg", "fcc"):
        m = "bt601"
    elif sp in ("bt709", "bt2020nc", "bt2020c"):
        m = "bt709" if sp == "bt709" else "bt2020"
    else:
        m = "bt709" if h >= 720 else "bt601"  # not written in the file: players guess by the size
    return (f"yadif=deint=interlaced,scale=trunc(iw*sar/2)*2:trunc(ih/2)*2:in_color_matrix={m}:out_color_matrix=bt709:"
            f"out_range=tv,setsar=1,fps={_fps(v)},format=yuv420p")


def to_mp4(src, dst, dur=0, progress=None, cancel=None):
    f = _probe(src)
    v, a = f["v"], f["a"]
    if not v:
        raise RuntimeError("בקובץ הזה אין וידאו, אפשר להמיר אותו ל-MP3 או WAV")
    head = ["-i", str(src), "-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn"]
    tail = ["-movflags", "+faststart", "-f", "mp4", str(dst)]
    snd = ["-c:a", "copy"] if a and a.get("codec_name") == "aac" else ["-af", "aresample=async=1:first_pts=0", "-c:a", "aac", "-b:a", "256k"]
    if v.get("codec_name") == "h264" and v.get("pix_fmt") == "yuv420p" and f["dur"] > 0:
        try:  # already H.264 in another box: no quality loss, takes seconds
            return media.run_ffmpeg(head + ["-c:v", "copy"] + (snd if a else []) + tail, dur, progress, cancel=cancel)
        except RuntimeError:
            if cancel and cancel():
                raise
    if a and snd[1] == "copy":
        snd = ["-af", "aresample=async=1:first_pts=0", "-c:a", "aac", "-b:a", "256k"]
    media.encode(head + ["-vf", _vf(v)], (snd if a else []) + tail, "auto", 16, dur, progress, cancel=cancel)


def _webp_frames(path):
    """Animated WEBP (ffmpeg cannot read it): yields (rgb canvas, seconds). Every frame is a small picture of its
    own inside the file; it is decoded alone and laid on the canvas, on black."""
    data = Path(path).read_bytes()
    W, H = (int.from_bytes(data[i:i + 3], "little") + 1 for i in (24, 27))
    frames, pos = [], 12
    while pos + 8 <= len(data):
        tag, n = data[pos:pos + 4], struct.unpack("<I", data[pos + 4:pos + 8])[0]
        if tag == b"ANMF":
            b = data[pos + 8:pos + 8 + n]
            x, y, w, h, ms = (int.from_bytes(b[i:i + 3], "little") for i in (0, 3, 6, 9, 12))
            frames.append((x * 2, y * 2, w + 1, h + 1, ms, b[15], b[16:]))
        pos += 8 + n + (n & 1)

    def decode(fr):
        _, _, w, h, _, _, body = fr
        if body[:4] == b"ALPH":  # picture + separate transparency needs the extended header
            body = b"VP8X" + struct.pack("<I", 10) + bytes([16, 0, 0, 0]) + (w - 1).to_bytes(3, "little") + (h - 1).to_bytes(3, "little") + body
        one = b"RIFF" + struct.pack("<I", len(body) + 4) + b"WEBP" + body
        r = subprocess.run([media.ffbin(), "-v", "error", "-f", "webp_pipe", "-i", "-", "-frames:v", "1", "-f", "rawvideo",
                            "-pix_fmt", "rgba", "-"], input=one, capture_output=True, **media.NOWIN)
        if len(r.stdout) != w * h * 4:
            raise RuntimeError("לא הצלחתי לפענח את ה-WEBP: " + r.stderr.decode(errors="ignore")[-200:])
        return np.frombuffer(r.stdout, np.uint8).reshape(h, w, 4)

    canvas = np.zeros((H, W, 3), np.uint8)
    with ThreadPoolExecutor(4) as ex:
        for i in range(0, len(frames), 16):  # a few at a time: long stickers must not fill the memory
            part = frames[i:i + 16]
            for (x, y, w, h, ms, flags, _), px in zip(part, ex.map(decode, part)):
                box = canvas[y:y + h, x:x + w]
                px = px[:box.shape[0], :box.shape[1]]
                if flags & 2:  # replace, do not blend
                    a = px[..., 3:].astype(np.uint16)
                    box[:] = (px[..., :3] * a + 127) // 255
                else:
                    a = px[..., 3:].astype(np.uint16)
                    box[:] = (px[..., :3] * a + box * (255 - a) + 127) // 255
                yield canvas, max(ms, 10) / 1000 if ms > 10 else 0.1  # browsers show "0 ms" frames for 100 ms
                if flags & 1:
                    box[:] = 0


def anim_to_mp4(src, dst, progress=None, cancel=None):
    """Moving picture (GIF, APNG, animated WEBP) -> MP4 at 30 fps, once through. Transparent parts become black."""
    vf = "scale=trunc(iw/2)*2:trunc(ih/2)*2:out_color_matrix=bt709:out_range=tv,setsar=1,format=yuv420p"
    enc = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "16", *media.COLOR_ARGS, "-movflags", "+faststart", "-f", "mp4", str(dst)]
    head = _head(src, 16)
    if not _is_webp(head):
        fmt = ["-f", "apng"] if head[:4] == b"\x89PNG" else []
        # laid on black: the hidden colour under transparent pixels must not show
        return media.run_ffmpeg([*fmt, "-i", str(src), "-filter_complex",
                                 "[0:v]fps=30,format=rgba,premultiply=inplace=1,format=rgb24," + vf, "-an", *enc], measure(src), progress, cancel=cancel)
    proc, t, n = None, 0.0, 0
    try:
        for px, d in _webp_frames(src):
            if cancel and cancel():
                raise RuntimeError("בוטל")
            if proc is None:
                h, w = px.shape[:2]
                proc = subprocess.Popen([media.ffbin(), "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}",
                                         "-r", "30", "-i", "-", "-vf", vf, *enc], stdin=subprocess.PIPE, stderr=subprocess.DEVNULL, **media.NOWIN)
            t += d
            raw = px.tobytes()
            while n < max(1, round(t * 30)):
                proc.stdin.write(raw)
                n += 1
    except BaseException:
        if proc:
            proc.kill()
            proc.wait()
        raise
    if not proc:
        raise RuntimeError("אין תמונות בקובץ ה-WEBP")
    proc.stdin.close()
    if proc.wait():
        raise RuntimeError("ההמרה ל-MP4 נכשלה")


def _tiles(path):
    """HEIC photos (iPhone) are stored as a grid of small tiles: how to put them together, or None."""
    r = subprocess.run([media.ffbin("ffprobe"), "-v", "error", "-print_format", "json", "-show_stream_groups", str(path)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", **media.NOWIN)
    try:
        for g in json.loads(r.stdout or "{}").get("stream_groups") or []:
            for c in g.get("components") or []:
                sub = c.get("subcomponents") or []
                if len(sub) > 1 and c.get("width"):
                    return c, sub, g.get("streams") or []
    except (ValueError, AttributeError):
        pass
    return None


def to_png(src, dst):
    def go(args):
        r = subprocess.run([media.ffbin(), "-v", "error", "-y", "-i", str(src), *args, "-frames:v", "1", "-update", "1", "-c:v",
                            "png", "-f", "image2", str(dst)], capture_output=True, **media.NOWIN)
        h = _head(dst, 24) if Path(dst).is_file() else b""
        size = {int.from_bytes(h[16:20], "big"), int.from_bytes(h[20:24], "big")} if len(h) == 24 else None
        return (size if r.returncode == 0 else None), r.stderr.decode(errors="ignore")[-200:]

    size, err = go([])
    g = _tiles(src)
    if g and size != {g[0]["width"], g[0]["height"]}:  # ffmpeg before 8.1 gives one tile; newer joins (and turns) by itself
        c, sub, streams = g
        pads, lay = [], []
        for s in sub:
            i = s.get("stream_index", 0)
            pads.append(f"[0:{streams[i]['index'] if i < len(streams) else i}]")
            lay.append(f"{s.get('tile_horizontal_offset', 0)}_{s.get('tile_vertical_offset', 0)}")
        crop = f"crop={c['width']}:{c['height']}:{c.get('horizontal_offset', 0)}:{c.get('vertical_offset', 0)}"
        size, err = go(["-filter_complex", f"{''.join(pads)}xstack=inputs={len(pads)}:layout={'|'.join(lay)},{crop}[o]", "-map", "[o]"])
    if not size:
        raise RuntimeError("לא הצלחתי להמיר את התמונה: " + err)


def run(src, dst, target, progress=None, cancel=None):
    """Convert to png / anim / wav / mp3 / mp4. A half-written file never stays behind."""
    dst = Path(dst)
    tmp = dst.with_name(dst.stem + ".part" + dst.suffix)
    try:
        if target == "png":
            to_png(src, tmp)
        elif target == "anim":
            anim_to_mp4(src, tmp, progress, cancel)
        else:
            dur = _probe(src)["dur"] or measure(src)
            {"wav": to_wav, "mp3": to_mp3, "mp4": to_mp4}[target](src, tmp, dur, progress, cancel)
        os.replace(tmp, dst)
    finally:
        tmp.unlink(missing_ok=True)
    return dst


# ---------------- the converter tool ----------------
_taken, _taken_lk = set(), threading.Lock()


def free_name(folder, stem, ext):
    """A name nobody uses, also not another conversion that is running now (a.ogg and a.wma -> a.mp3, a (1).mp3)."""
    with _taken_lk:
        out, n = Path(folder) / f"{stem}.{ext}", 1
        while out.exists() or str(out).lower() in _taken:
            out, n = Path(folder) / f"{stem} ({n}).{ext}", n + 1
        _taken.add(str(out).lower())
    return out


def convert(src, to, progress=None, cancel=None):
    """Any file -> mp3 / wav / mp4 next to the original. Returns the new file."""
    src = Path(src)
    out = free_name(src.parent, src.stem, to)
    try:
        return _convert(src, out, to, progress, cancel)
    finally:
        with _taken_lk:
            _taken.discard(str(out).lower())


def _convert(src, out, to, progress, cancel):
    pic = _picture(src)
    if pic and to != "mp4":
        raise RuntimeError("זו תמונה, אפשר להמיר אותה רק ל-MP4")
    if pic == "still":
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            png = Path(d) / "a.png"
            to_png(src, png)
            tmp = out.with_name(out.stem + ".part.mp4")
            try:
                media.run_ffmpeg(["-loop", "1", "-framerate", "30", "-t", str(STILL_LEN), "-i", str(png), "-vf",
                                  "scale=trunc(iw/2)*2:trunc(ih/2)*2:out_color_matrix=bt709:out_range=tv,setsar=1,format=yuv420p", "-c:v", "libx264",
                                  "-preset", "veryfast", "-crf", "16", *media.COLOR_ARGS, "-movflags", "+faststart", str(tmp)],
                                 STILL_LEN, progress, cancel=cancel)
                os.replace(tmp, out)
            finally:
                tmp.unlink(missing_ok=True)
        return out
    return run(src, out, "anim" if pic else to, progress, cancel)
