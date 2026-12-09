"""Chapters inside the exported MP4 (ffmetadata, no re-encode) and a YouTube description text next to it."""
import os
from pathlib import Path
from . import media


def clip(chapters, t0=0.0, t1=None):
    """p.chapters (timeline time) cut to the export range [t0, t1) and moved to start at 0.
    The first chapter always starts at 0 (YouTube needs 0:00), very short ones are merged into the previous."""
    t1 = 1e12 if t1 is None else float(t1)
    cs = sorted((c for c in chapters or [] if c.get("t") is not None), key=lambda c: float(c["t"]))
    out = []
    for c in cs:
        t = float(c["t"]) - t0
        if t >= t1 - t0 - 1:
            break
        t = max(0.0, t)
        title = (c.get("title") or "").strip() or f"פרק {len(out) + 1}"
        if out and t - out[-1][0] < 1:
            out[-1] = (out[-1][0], title)
            continue
        out.append((t, title))
    if out and out[0][0] > 0:
        out[0] = (0.0, out[0][1])
    return out


def hms(t):
    t = int(t)
    h, m, s = t // 3600, t // 60 % 60, t % 60
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def _esc(s):
    for ch in "\\=;#\n":
        s = s.replace(ch, "\\" + ch)
    return s


def meta(chs, dur):
    lines = [";FFMETADATA1"]
    for i, (t, title) in enumerate(chs):
        end = chs[i + 1][0] if i + 1 < len(chs) else dur
        lines += ["[CHAPTER]", "TIMEBASE=1/1000", f"START={int(t * 1000)}", f"END={int(max(end, t + 0.5) * 1000)}",
                  f"title={_esc(title)}"]
    return "\n".join(lines) + "\n"


def embed(out_path, chapters, t0=0.0, t1=None):
    """Write the chapters into out_path (stream copy) and out_path.chapters.txt for the YouTube description.
    Returns the number of chapters written."""
    out_path = Path(out_path)
    chs = clip(chapters, t0, t1)
    if not chs:
        return 0
    dur = media.probe(out_path).get("duration") or (chs[-1][0] + 1)
    mf = out_path.with_suffix(".ffmeta")
    tmp = out_path.with_name(".tmp_" + out_path.name)
    mf.write_text(meta(chs, dur), "utf-8")
    try:
        media.run_ffmpeg(["-i", str(out_path), "-i", str(mf), "-map", "0", "-map_metadata", "0", "-map_chapters", "1",
                          "-c", "copy", "-movflags", "+faststart", str(tmp)])
        os.replace(tmp, out_path)
    finally:
        mf.unlink(missing_ok=True)
        tmp.unlink(missing_ok=True)
    out_path.with_suffix(".chapters.txt").write_text("\n".join(f"{hms(t)} {title}" for t, title in chs) + "\n", "utf-8")
    return len(chs)
