"""Find what to cut on the main track: silences (ffmpeg silencedetect on the sound of each V1 clip) and
filler sounds ("אממ", "אה"…) from the podcast's word timings. Ranges come back in timeline time; the window
cuts them (web/app.js rippleCut), so it can be undone."""
import json
import re
import subprocess

from . import enhance, store, media, timeline as TL

FILLERS = {"אממ", "אמ", "אממממ", "אמממ", "אה", "אהה", "אההה", "אהם", "הממ", "ממ", "מממ", "אום", "אהמ", "אמם",
           "um", "umm", "uh", "uhh", "uhm", "hmm", "hm", "erm", "er", "ah", "eh"}
_STRIP = re.compile(r"[֑-ׇ\"'.,!?…:;\-–—()\[\]]")


def is_filler(text):
    t = _STRIP.sub("", str(text or "")).strip().lower()
    return t in FILLERS


def _silences(path, a, length, thr_db, min_len):
    """[(start, end)] of silences in [a, a + length) of a file, in the file's own time."""
    cmd = [media.ffbin(), "-hide_banner", "-nostats", "-ss", f"{a:.3f}", "-t", f"{length:.3f}", "-i", str(path),
           "-vn", "-af", f"silencedetect=n={thr_db:.1f}dB:d={min_len:.3f}", "-f", "null", "-"]
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="ignore", **media.NOWIN)
    out, s0 = [], None
    for line in r.stderr.splitlines():
        m = re.search(r"silence_start: (-?[\d.]+)", line)
        if m:
            s0 = max(0.0, float(m.group(1)))
        m = re.search(r"silence_end: (-?[\d.]+)", line)
        if m and s0 is not None:
            out.append((a + s0, a + min(length, float(m.group(1)))))
            s0 = None
    if s0 is not None:
        out.append((a + s0, a + length))
    return out


def find(p, tl_raw, thr_db=-38.0, min_len=0.6, pad=0.15, fillers=True):
    q = dict(p)
    if tl_raw:
        q["timeline"] = tl_raw
    tl = TL.get(q)
    mix = store.path(p["id"], "cache", "mix.wav")
    words = []
    wf = store.path(p["id"], "cache", "words.json")
    if fillers and wf.exists():
        words = json.loads(wf.read_text("utf-8"))
    found = []
    for c in TL.main_pieces(tl):
        if c.get("frz") or c["src"] == "text":
            continue
        sp, a, b = TL.speed(c), float(c["in"]), float(c["out"])
        to_T = lambda s: float(c["start"]) + (s - a) / sp
        if c["src"] == "pod":
            path = mix if mix.exists() else None
        else:
            it = TL.lib_item(q, c["src"])
            path = enhance.heard(q, it) if it and it["kind"] in ("video", "audio") and it.get("has_audio") else None
        if path:
            for s0, s1 in _silences(path, a, b - a, thr_db, min_len):
                x0, x1 = to_T(s0), to_T(s1)
                # keep a little air next to the speech, but not at the clip's own edges
                x0 = x0 + (pad if s0 > a + 0.01 else 0)
                x1 = x1 - (pad if s1 < b - 0.01 else 0)
                if x1 - x0 >= 0.1:
                    found.append({"a": round(x0, 3), "b": round(x1, 3), "kind": "silence"})
        if c["src"] == "pod":
            for w in words:
                if a <= w["start"] and w["end"] <= b and is_filler(w["text"]):
                    found.append({"a": round(to_T(w["start"] - 0.04), 3), "b": round(to_T(w["end"] + 0.04), 3),
                                  "kind": "filler", "text": w["text"]})
    # merge overlaps
    found.sort(key=lambda r: r["a"])
    out = []
    for r in found:
        if out and r["a"] <= out[-1]["b"] + 0.02:
            o = out[-1]
            o["b"] = max(o["b"], r["b"])
            if r["kind"] == "filler":
                o["kind"] = "filler" if o["kind"] == "filler" else "both"
                o["text"] = r.get("text")
        else:
            out.append(dict(r))
    return out
