"""Hebrew transcription (faster-whisper, ivrit-ai model) and subtitle building (SRT / styled ASS)."""
import re
from . import store, graphics, fonts

FALLBACK_MODEL = "large-v3-turbo"
_model_cache = {}


def _load_model(name, log):
    from faster_whisper import WhisperModel
    if name in _model_cache:
        return _model_cache[name]
    m = None
    try:
        import ctranslate2
        if ctranslate2.get_cuda_device_count() > 0:
            m = WhisperModel(name, device="cuda", compute_type="float16")
            import numpy as np
            list(m.transcribe(np.zeros(16000, dtype="float32"), language="he")[0])  # verify CUDA libs work
            log(f"מודל {name} נטען על כרטיס המסך")
    except Exception:
        m = None
    if m is None:
        import os
        m = WhisperModel(name, device="cpu", compute_type="int8", cpu_threads=max(1, (os.cpu_count() or 4) - 1))
        log(f"מודל {name} נטען (מעבד)")
    _model_cache[name] = m
    return m


def transcribe(p, wav16, progress=lambda x: None, log=lambda m: None):
    name = p["settings"].get("whisper_model") or FALLBACK_MODEL
    log("טוען מודל זיהוי דיבור (בפעם הראשונה הוא יורד מהאינטרנט, כ-1.6GB)…")
    try:
        model = _load_model(name, log)
    except Exception as e:
        log(f"המודל {name} לא נטען ({e}); עובר ל-{FALLBACK_MODEL}")
        model = _load_model(FALLBACK_MODEL, log)
    dur = p["sync"]["duration"]
    import soundfile as sf
    audio, _sr = sf.read(str(wav16), dtype="float32")
    if audio.ndim > 1:
        audio = audio.mean(1)
    segments, _ = model.transcribe(audio, language="he", word_timestamps=True, vad_filter=True,
                                   vad_parameters={"min_silence_duration_ms": 400}, beam_size=5,
                                   condition_on_previous_text=False)
    words = []
    for seg in segments:
        for w in seg.words or []:
            t = w.word.strip()
            if t:
                words.append({"start": round(w.start, 2), "end": round(w.end, 2), "text": t})
        progress(min(0.99, seg.end / max(1, dur)))
    return words


def speaker_at(activity, t):
    if not activity:
        return None
    hop, L = activity["hop"], activity["labels"]
    i = int(t / hop)
    for d in range(0, 40):
        for j in (i - d, i + d):
            if 0 <= j < len(L) and L[j] not in ("", "both"):
                return L[j]
    return None


END_PUNCT = re.compile(r"[.?!…:]$")
SOFT_PUNCT = re.compile(r"[,;]$")


def chunk(words, activity, max_words=4, max_chars=22, max_dur=2.6):
    subs, cur = [], []

    def flush():
        if cur:
            text = " ".join(w["text"] for w in cur)
            text = re.sub(r"[,]$", "", text)
            spk = speaker_at(activity, (cur[0]["start"] + cur[-1]["end"]) / 2)
            subs.append({"start": cur[0]["start"], "end": cur[-1]["end"], "text": text, "speaker": spk})
            cur.clear()

    for i, w in enumerate(words):
        if cur:
            gap = w["start"] - cur[-1]["end"]
            spk_change = speaker_at(activity, w["start"]) != speaker_at(activity, cur[-1]["start"])
            length = len(" ".join(x["text"] for x in cur + [w]))
            if (gap > 0.6 or spk_change or len(cur) >= max_words or length > max_chars
                    or w["end"] - cur[0]["start"] > max_dur or END_PUNCT.search(cur[-1]["text"])
                    or (SOFT_PUNCT.search(cur[-1]["text"]) and len(cur) >= 2)):
                flush()
        cur.append(w)
    flush()
    # tiny gaps: extend previous sub to next start for a steadier read
    for s in subs:
        if s["end"] - s["start"] < 0.4:
            s["end"] = round(s["start"] + 0.4, 2)
    for a, b in zip(subs, subs[1:]):
        if b["start"] - a["end"] < 0.35:
            a["end"] = b["start"]
    return subs


def _ts_srt(t):
    t = max(0, t)
    h, r = divmod(t, 3600); m, s = divmod(r, 60)
    return f"{int(h):02}:{int(m):02}:{int(s):02},{int(round((s % 1) * 1000)) % 1000:03}"


def _ts_ass(t):
    t = max(0, t)
    h, r = divmod(t, 3600); m, s = divmod(r, 60)
    return f"{int(h)}:{int(m):02}:{s:05.2f}"


def to_srt(subs, offset=0.0, t0=None, t1=None):
    out, n = [], 1
    for s in subs:
        if t0 is not None and (s["end"] <= t0 or s["start"] >= t1):
            continue
        a = s["start"] - offset; b = s["end"] - offset
        out.append(f"{n}\n{_ts_srt(a)} --> {_ts_srt(b)}\n{s['text']}\n")
        n += 1
    return "\n".join(out)


def _ass_color(hexc, alpha=0):
    h = hexc.lstrip("#")
    r, g, b = h[0:2], h[2:4], h[4:6]
    return f"&H{alpha:02X}{b}{g}{r}".upper()


def word_times(sub):
    """Split a subtitle into words with times spread by length (same rule as the preview)."""
    words = sub["text"].split()
    if not words:
        return []
    weights = [len(w) + 1 for w in words]
    tot, acc, out = sum(weights), 0, []
    dur = max(0.01, sub["end"] - sub["start"])
    for w, k in zip(words, weights):
        a = sub["start"] + dur * acc / tot
        acc += k
        out.append((w, a, sub["start"] + dur * acc / tot))
    return out


def hl_color(col):
    """Highlight colour for the active word: the speaker colour, or yellow when that colour is white-ish."""
    h = (col or "#FFFFFF").lstrip("#")
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    return "#FFD84D" if min(r, g, b) > 200 else "#" + h


def _esc(t):
    return t.replace("\n", " ").replace("{", "(").replace("}", ")")


def to_ass(p, W, H, t0=0.0, t1=None, include_subs=True):
    s = p["settings"]
    scale = min(W, H) / 1080
    font = s.get("sub_font") or "Heebo ExtraBold"
    size = round(s["sub_size"] * scale * fonts.font_k(font), 1)  # libass size = line height; the preview size is the em
    box = bool(s.get("sub_box"))
    box_speaker = box and s.get("sub_box_mode") == "speaker"
    outline = max(0, int(s["sub_outline"] * scale))
    shadow = max(0, int(float(s.get("sub_shadow") or 0) * scale))
    y = int(H * s["sub_pos"])
    mg = max(8, round(40 * scale))  # side margins scale with the frame, like the preview
    box_custom = box and s.get("sub_box_mode") == "custom"
    ol_c = _ass_color(s.get("sub_ol_col") or "#000000")

    def txt(col):  # text colour: the speaker's, white, or the user's own
        m = s.get("sub_color")
        return "#FFFFFF" if m == "white" else (s.get("sub_fg") or "#FFFFFF") if m == "custom" else col

    def hlc(col):  # colour of the word being spoken
        return s.get("sub_hl_col") or hl_color(col)
    anim_all = s.get("sub_anim") or "pop"
    hl = bool(s.get("sub_hl"))
    styles = []
    colors = {sp["id"]: sp["color"] for sp in p["speakers"]}
    for sid, col in list(colors.items()) + [("default", "#FFFFFF")]:
        if box:
            # BorderStyle 3: an opaque box drawn in OutlineColour; Outline = box padding
            text_c = "#111111" if box_speaker else txt(col)
            box_c = _ass_color(col) if box_speaker else _ass_color(s.get("sub_box_col") or "#000000") if box_custom else "&H40000000"
            pad = max(4, int(14 * scale))
            styles.append(f"Style: {sid},{font},{size},{_ass_color(text_c)},&H000000FF,{box_c},&H80000000,"
                          f"0,0,0,0,100,100,0,0,3,{pad},0,5,{mg},{mg},{mg},-1")  # -1: libass picks the base direction (RTL) so coloured words stay in order
        else:
            text_c = txt(col)
            styles.append(f"Style: {sid},{font},{size},{_ass_color(text_c)},&H000000FF,{ol_c},&H90000000,"
                          f"0,0,0,0,100,100,0,0,1,{outline},{shadow},5,{mg},{mg},{mg},-1")
    head = ("[Script Info]\nScriptType: v4.00+\nWrapStyle: 0\nScaledBorderAndShadow: yes\n"
            f"PlayResX: {W}\nPlayResY: {H}\n\n[V4+ Styles]\n"
            "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, "
            "Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
            "Alignment, MarginL, MarginR, MarginV, Encoding\n" + "\n".join(styles + [graphics.STYLE]) +
            "\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n")
    ev = []
    for sub in (p["subtitles"] if include_subs else []):
        if sub["end"] <= t0 or (t1 is not None and sub["start"] >= t1):
            continue
        style = sub.get("speaker") if sub.get("speaker") in colors else "default"
        anim = sub.get("anim") or anim_all  # a subtitle can have its own appear effect
        pos = r"\pos(%d,%d)" % (W // 2, y)
        if anim == "slide":
            pos = r"\move(%d,%d,%d,%d,0,160)" % (W // 2, y + int(46 * scale), W // 2, y)
        intro = {"pop": r"\fscx88\fscy88\t(0,90,\fscx100\fscy100)", "fade": r"\fad(120,80)",
                 "bounce": r"\fscx55\fscy55\t(0,130,\fscx112\fscy112)\t(130,220,\fscx100\fscy100)",
                 "slide": r"\fad(140,0)"}.get(anim, "")
        if anim == "words" and not box:  # words appear one by one; hidden words keep their place
            col = colors.get(sub.get("speaker"), "#FFFFFF")
            hc = _ass_color(hlc(col)) if hl else None
            base = _ass_color(txt(col))
            words = word_times(sub)
            for i, (w, a, b) in enumerate(words):
                if b <= t0:
                    continue
                parts = []
                for j, (x, _, _) in enumerate(words):
                    if j > i:
                        parts.append(r"{\alpha&HFF&}" + _esc(x))
                    else:
                        parts.append(r"{\alpha&H00&\c%s&}" % (hc if (hl and j == i) else base) + _esc(x))
                end = sub["end"] if i == len(words) - 1 else b
                ev.append(f"Dialogue: 0,{_ts_ass(max(a, t0) - t0)},{_ts_ass(end - t0)},{style},,0,0,0,,"
                          f"{{\\pos({W // 2},{y})}}\u200f{' '.join(parts)}\u200f")
            continue
        if hl and not box:
            hc = _ass_color(hlc(colors.get(sub.get("speaker"), "#FFFFFF")))
            base = _ass_color(txt(colors.get(sub.get("speaker"), "#FFFFFF")))
            words = word_times(sub)
            for i, (w, a, b) in enumerate(words):
                if b <= t0:
                    continue
                parts = [(r"{\c%s&}" % hc if j == i else r"{\c%s&}" % base) + _esc(x) for j, (x, _, _) in enumerate(words)]
                first = intro if i == 0 else ""
                p0 = pos if i == 0 else r"\pos(%d,%d)" % (W // 2, y)  # only the first word event animates
                ev.append(f"Dialogue: 0,{_ts_ass(max(a, t0) - t0)},{_ts_ass(b - t0)},{style},,0,0,0,,"
                          f"{{{p0}{first}}}\u200f{' '.join(parts)}\u200f")
            continue
        a, b = sub["start"] - t0, sub["end"] - t0
        ev.append(f"Dialogue: 0,{_ts_ass(a)},{_ts_ass(b)},{style},,0,0,0,,{{{pos}{intro}}}\u200f{_esc(sub['text'])}\u200f")
    ev += graphics.ass_events(p, W, H, t0, t1)
    return head + "\n".join(ev) + "\n"
