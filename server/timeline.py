"""Free timeline: a main track (V1, magnetic: clips play one after the other) plus extra video tracks on top
(full-frame overlays / B-roll) and audio tracks (music, effects, voice-over).

Project JSON:
  library  : [{id, file, name, kind: video|image|audio, duration, width, height, has_audio, proxy, thumb}]
  timeline : None (not edited yet: the whole synced podcast is one clip on V1) or
             {tracks: [{id, kind: video|audio, muted, hidden}],
              clips:  [{id, track, src: "pod" | "text" | library id, start, in, out, vol, fit,
                        x, y, s, op, rad,                      # picture-in-picture / layer placement
                        text, font, size, color, bg}]}         # src "text": a free text layer
A "pod" clip is a range [in, out) of the synced podcast (master time), with its camera cuts, subtitles,
graphics and cleaned mix. Everything else is a file from the library. Times are seconds.
"""
import uuid
from pathlib import Path
from . import store, media, loudness, subtitles, graphics, color, matte, effects, stabilize, enhance

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".tif", ".tiff"}
IMAGE_LEN = 5.0
RLM = "\u200f"  # keeps Hebrew lines right-to-left in libass


def new_id():
    return "k" + uuid.uuid4().hex[:7]


def pod_duration(p):
    return float((p.get("sync") or {}).get("duration") or 0)


def default(p):
    tl = {"tracks": [{"id": "V1", "kind": "video"}], "clips": []}
    d = pod_duration(p)
    if d > 0:
        tl["clips"].append({"id": "pod1", "track": "V1", "src": "pod", "start": 0.0, "in": 0.0, "out": d, "vol": 1})
    return tl


def lib_item(p, src):
    return next((x for x in p.get("library") or [] if x["id"] == src), None)


RAMP_N = 24  # a speed ramp is played as this many short pieces of constant speed (same in the preview)


def _rv(pts, u):
    """Speed of a ramp curve [[u, v], ...] (u = 0..1 along the clip's source) at u, linear between points."""
    pts = sorted(([float(a), float(b)] for a, b in pts), key=lambda x: x[0])
    if u <= pts[0][0]:
        return pts[0][1]
    for (a, va), (b, vb) in zip(pts, pts[1:]):
        if u <= b:
            return va + (vb - va) * ((u - a) / (b - a) if b > a else 0)
    return pts[-1][1]


def ramp_segs(c):
    """[(source offset from `in`, width, speed)] of a clip with a speed ramp (clip.ramp = {pts}), else None."""
    r = c.get("ramp")
    if not r or not r.get("pts") or c.get("frz") or c["src"] in ("pod", "text"):
        return None
    D = max(0.0, float(c["out"]) - float(c["in"]))
    w = D / RAMP_N
    return [(i * w, w, max(0.1, min(10.0, _rv(r["pts"], (i + 0.5) / RAMP_N)))) for i in range(RAMP_N)]


def _rF(segs, x):
    """Timeline seconds that source offset x takes to play."""
    return sum(min(max(x - a, 0.0), w) / v for a, w, v in segs)


def _rFinv(segs, t):
    """Source offset shown after t timeline seconds."""
    for a, w, v in segs:
        if t <= w / v:
            return a + t * v
        t -= w / v
    return segs[-1][0] + segs[-1][1] if segs else 0.0


def speed(c):
    """Playback speed of a clip (1 = normal; with a ramp, the average). Freeze frames, pictures and text have none."""
    if c.get("frz") or c["src"] == "text":
        return 1.0
    segs = ramp_segs(c)
    if segs:
        L = _rF(segs, segs[-1][0] + segs[-1][1])
        return (float(c["out"]) - float(c["in"])) / L if L > 0 else 1.0
    return max(0.1, min(10.0, float(c.get("sp") or 1)))


def clip_len(c):
    """Length on the timeline. in/out are source times; a freeze frame shows the frame at `in` for out - in."""
    segs = ramp_segs(c)
    if segs:
        return _rF(segs, float(c["out"]) - float(c["in"]))
    return max(0.0, float(c["out"]) - float(c["in"])) / speed(c)


def src_at(c, T):
    """Source time shown at timeline time T."""
    if c.get("frz"):
        return float(c["in"])
    segs = ramp_segs(c)
    if segs:
        return float(c["in"]) + _rFinv(segs, T - float(c["start"]))
    return float(c["in"]) + (T - float(c["start"])) * speed(c)


def src_span(c, src_in, length):
    """Source seconds that `length` timeline seconds starting at source time src_in cover."""
    segs = ramp_segs(c)
    if segs:
        off = src_in - float(c["in"])
        return _rFinv(segs, _rF(segs, off) + length) - off
    return length * speed(c)


def ramp_pts(c, off):
    """setpts expression for a ramp clip piece starting off source seconds into the clip."""
    segs = ramp_segs(c)
    base = _rF(segs, off)
    terms = "+".join(f"min(max(T{off - a:+.5f},0),{w:.5f})/{v:.5f}" for a, w, v in segs)
    return f"setpts='({terms}-{base:.5f})/TB',"


def ramp_audio(c, off, span, length, tag="r"):
    """Audio filters for a ramp clip piece: split into its constant-speed pieces, each with its atempo."""
    parts = []
    for a, w, v in ramp_segs(c):
        s0, s1 = max(a - off, 0.0), min(a + w - off, span)
        if s1 - s0 > 0.002:
            parts.append((s0, s1, v))
    if not parts:
        return ""
    n = len(parts)
    labs = "".join(f"[{tag}s{i}]" for i in range(n))
    out = f"asplit={n}{labs};" if n > 1 else ""
    chains = []
    for i, (s0, s1, v) in enumerate(parts):
        src = f"[{tag}s{i}]" if n > 1 else ""
        t = _atempo(v)
        chains.append(f"{src}atrim={s0:.5f}:{s1:.5f},asetpts=PTS-STARTPTS{(',' + t) if t else ''}[{tag}q{i}]")
    return out + ";".join(chains) + ";" + "".join(f"[{tag}q{i}]" for i in range(n)) + f"concat=n={n}:v=0:a=1,atrim=0:{length:.4f}"


def _atempo(sp):
    """atempo chain for a speed (each atempo step takes 0.5..2 so the sound keeps its pitch cleanly)."""
    out = []
    while sp > 2.0:
        out.append("atempo=2.0")
        sp /= 2.0
    while sp < 0.5:
        out.append("atempo=0.5")
        sp /= 0.5
    if abs(sp - 1) > 1e-4:
        out.append(f"atempo={sp:.5f}")
    return ",".join(out)


# transition into a V1 clip (clip["tr"] = {"t": kind, "d": seconds}) -> ffmpeg xfade name
XFADE = {"fade": "fade", "black": "fadeblack", "white": "fadewhite", "slide": "slideleft", "wipe": "wipeleft",
         "zoom": "zoomin", "circle": "circleopen", "blur": "hblur"}


def transitions(main):
    """For the V1 pieces [(clip, (rel, src_in, length))]: per piece (head, tail, d_in) in seconds.
    A transition of length d into piece k borrows d/2 after the end of piece k-1 and d/2 before the start of
    piece k (from the source when it has material there, else the edge frame is held), so the timeline
    length does not change."""
    n = len(main)
    head, tail, d_in = [0.0] * n, [0.0] * n, [0.0] * n
    for k in range(1, n):
        c, (rel, _, length) = main[k]
        pc, (prel, _, plen) = main[k - 1]
        tr = c.get("tr") or {}
        if tr.get("t") not in XFADE or abs(prel + plen - rel) > 0.01:
            continue
        d = min(float(tr.get("d") or 0.5), plen - head[k - 1], length)
        if d < 0.1:
            continue
        d_in[k] = d
        head[k] = tail[k - 1] = d / 2
    return head, tail, d_in


def _tchain(c, length, off=0.0):
    """Video time filters for a clip piece of `length` timeline seconds: speed, ramp or freeze ('' = none).
    off = source seconds from the clip's `in` to where this piece starts (for a ramp)."""
    if c.get("frz"):
        return f"trim=end_frame=1,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration={length + 0.1:.4f},"
    if ramp_segs(c):
        return ramp_pts(c, off)
    sp = speed(c)
    if abs(sp - 1) > 1e-4:
        return f"setpts=(PTS-STARTPTS)/{sp:.5f},"
    return ""


def get(p):
    """The project's timeline, normalized: V1 clips back to back from 0, clips of missing media dropped,
    pod clips clamped to the synced length."""
    tl = p.get("timeline") or default(p)
    tracks = [dict(t) for t in tl.get("tracks") or []]
    if not any(t["id"] == "V1" for t in tracks):
        tracks.insert(0, {"id": "V1", "kind": "video"})
    ids = {t["id"] for t in tracks}
    pd = pod_duration(p)
    clips = []
    for c in tl.get("clips") or []:
        c = dict(c)
        if c.get("track") not in ids:
            continue
        if c["src"] == "text":
            if c["track"] == "V1":
                continue
        elif c["src"] == "pod":
            if pd <= 0:
                continue
            c["in"] = max(0.0, min(float(c["in"]), pd))
            if not c.get("frz"):
                c["out"] = max(c["in"], min(float(c["out"]), pd))
        else:
            it = lib_item(p, c["src"])
            if not it:
                continue
            if it["kind"] == "image":
                c.pop("frz", None)
                c.pop("sp", None)
            elif it.get("duration") and not c.get("frz"):
                c["out"] = min(float(c["out"]), float(it["duration"]))
        if clip_len(c) < 0.02:
            continue
        clips.append(c)
    v1 = sorted([c for c in clips if c["track"] == "V1"], key=lambda c: float(c.get("start") or 0))
    T = 0.0
    for c in v1:
        c["start"] = round(T, 4)
        T += clip_len(c)
    return {"tracks": tracks, "clips": v1 + [c for c in clips if c["track"] != "V1"]}


def is_trivial(p):
    """True when the timeline is just the whole podcast on V1 (the classic edit): use the classic render."""
    tl = get(p)
    if len(tl["clips"]) != 1:
        return not tl["clips"] and pod_duration(p) > 0
    c = tl["clips"][0]
    return (c["src"] == "pod" and c["in"] <= 0.01 and abs(c["out"] - pod_duration(p)) < 0.01
            and not c.get("frz") and abs(speed(c) - 1) < 1e-4 and not color.active(c.get("col")) and not effects.active(c)
            and not pod_zoom(c) and not float(c.get("vox") or 0) > 0 and not fade_gain(c, 0))


def duration(p, tl=None):
    tl = tl or get(p)
    return max([float(c["start"]) + clip_len(c) for c in tl["clips"]] or [0.0])


def main_pieces(tl):
    return [c for c in tl["clips"] if c["track"] == "V1"]


def m2T(tl, t):
    """Podcast (master) time -> timeline time, or None when that moment was cut out."""
    for c in main_pieces(tl):
        if c["src"] == "pod" and not c.get("frz") and c["in"] <= t < c["out"]:
            return c["start"] + (t - c["in"]) / speed(c)
    return None


def mapped_subs(p, tl, T0, T1):
    """Subtitles in timeline time (for the SRT next to a timeline export)."""
    out = []
    for c in main_pieces(tl):
        if c["src"] != "pod" or c.get("frz"):
            continue
        sp = speed(c)
        for s in p.get("subtitles") or []:
            a, b = max(s["start"], c["in"]), min(s["end"], c["out"])
            if b - a < 0.05:
                continue
            a, b = c["start"] + (a - c["in"]) / sp, c["start"] + (b - c["in"]) / sp
            if b <= T0 or a >= T1:
                continue
            out.append({**s, "start": max(a, T0), "end": min(b, T1)})
    out.sort(key=lambda s: s["start"])
    return out


def _cut(c, T0, T1):
    """Part of clip c inside [T0, T1): (timeline start relative to T0, source in, length) or None."""
    a, b = max(T0, c["start"]), min(T1, c["start"] + clip_len(c))
    if b - a < 0.02:
        return None
    return a - T0, src_at(c, a), b - a


def tf(c):
    """Placement of a picture layer: centre (x, y as fractions of the frame), size s (1 = fits the frame),
    opacity op, corner radius rad (px at 1080)."""
    return {"x": float(c.get("x", 0.5)), "y": float(c.get("y", 0.5)), "s": max(0.02, float(c.get("s", 1))),
            "op": max(0.0, min(1.0, float(c.get("op", 1)))), "rad": max(0.0, float(c.get("rad", 0)))}


# ---------------- keyframes ----------------
# c["kf"] = [{t, x, y, s, op}]: t in seconds from the clip's start on the timeline; values between two
# keyframes are interpolated linearly (as in the preview, web/app.js kfAt), before the first / after the last
# they hold.
KF_DEF = {"x": 0.5, "y": 0.5, "s": 1.0, "op": 1.0}


def kfs(c):
    return sorted([k for k in c.get("kf") or [] if "t" in k], key=lambda k: float(k["t"]))


def kexpr(c, key, var="t", off=0.0, default=None, lo=None):
    """ffmpeg expression of a keyframed value over time `var` (clip time = var - off), or a constant."""
    base = float(c.get(key, KF_DEF[key] if default is None else default))
    pts = [(float(k["t"]), float(k.get(key, base))) for k in kfs(c)]
    if lo is not None:
        pts = [(t, max(lo, v)) for t, v in pts]
        base = max(lo, base)
    if not pts:
        return f"{base:.5f}", False
    if all(abs(v - pts[0][1]) < 1e-6 for _, v in pts):
        return f"{pts[0][1]:.5f}", False
    T = f"({var}-{off:.4f})" if off else var
    e = f"{pts[-1][1]:.5f}"
    for (t0, v0), (t1, v1) in reversed(list(zip(pts, pts[1:]))):
        if t1 - t0 < 1e-4:
            continue
        e = f"if(lt({T},{t1:.4f}),{v0:.5f}+({v1 - v0:.5f})*({T}-{t0:.4f})/{t1 - t0:.4f},{e})"
    return f"if(lt({T},{pts[0][0]:.4f}),{pts[0][1]:.5f},{e})", True


def animated(c):
    return any(kexpr(c, k)[1] for k in ("x", "y", "s", "op"))


def pod_zoom(c, W=2, H=2, off=0.0):
    """Zoom/pan of a podcast piece (s >= 1 zooms in around the point x, y): filters, or ''."""
    S, sa = kexpr(c, "s", off=off, lo=1.0)
    X, _ = kexpr(c, "x", off=off)
    Y, _ = kexpr(c, "y", off=off)
    if not sa and float(S) <= 1.0001:
        return ""
    return (f"scale=w='trunc(iw*{S}/2)*2':h='trunc(ih*{S}/2)*2':eval=frame,"
            f"crop=w={W}:h={H}:x='({X})*(in_w-out_w)':y='({Y})*(in_h-out_h)',")


# ---------------- text animations ----------------
# c["ain"] / c["aout"]: fade, pop, slide, zoom, type; c["ad"]: seconds (default 0.5, typing ~ by length).
# The preview has the same curves (web/app.js textAnim).
ANIMS = ("fade", "pop", "slide", "zoom", "type")


def _ass_text(raw, shown=None):
    """Text for libass: lines kept RTL; with shown = n, only the first n characters are visible (typing)."""
    raw = raw.replace("{", "(").replace("}", ")").replace(chr(92), "/")
    out, k, hid = [], 0, False
    for ln in raw.split(chr(10)):
        cur = ""
        for ch in ln:
            if shown is not None and k == shown and not hid:
                cur += "{\\alpha&HFF&}"
                hid = True
            cur += ch
            k += 1
        out.append(RLM + cur + RLM)
    return (chr(92) + "N").join(out)


def anim_d(c, which):
    a = c.get(which)
    if a == "type":
        n = len(str(c.get("text") or "").replace(chr(10), ""))
        return float(c.get("ad") or max(0.5, min(2.0, n * 0.045)))
    return float(c.get("ad") or 0.5)


def text_anim(c, x, y, H):
    """[(u0, u1, position/animation tags, text)] in clip time for an animated text clip."""
    L, raw = clip_len(c), str(c.get("text") or "")
    ain = c.get("ain") if c.get("ain") in ANIMS else None
    aout = c.get("aout") if c.get("aout") in ANIMS else None
    di = min(anim_d(c, "ain"), L / 2) if ain else 0.0
    do = min(anim_d(c, "aout"), L / 2) if aout else 0.0
    pos, dy = f"\\pos({x:.1f},{y:.1f})", 0.06 * H
    n = len(raw.replace(chr(10), ""))
    ev = []

    def phase(a, u0, D, out):
        ms = int(round(D * 1000))
        if a == "type":
            steps = max(1, min(n, 30))
            for i in range(steps):
                f0, f1 = i / steps, (i + 1) / steps
                k = int(round(n * ((1 - f0) if out else f1)))
                ev.append((u0 + D * f0, u0 + D * f1, pos, _ass_text(raw, k if k < n else None)))
            return
        if a == "fade":
            tg = pos + (f"\\fad(0,{ms})" if out else f"\\fad({ms},0)")
        elif a == "pop":
            tg = pos + (f"\\t(0,{ms},\\fscx40\\fscy40)\\fad(0,{ms})" if out else
                        f"\\fscx40\\fscy40\\t(0,{int(ms * 0.6)},\\fscx110\\fscy110)\\t({int(ms * 0.6)},{ms},\\fscx100\\fscy100)"
                        f"\\fad({int(ms * 0.3)},0)")
        elif a == "slide":
            tg = (f"\\move({x:.1f},{y:.1f},{x:.1f},{y - dy:.1f},0,{ms})\\fad(0,{ms})" if out else
                  f"\\move({x:.1f},{y + dy:.1f},{x:.1f},{y:.1f},0,{ms})\\fad({ms},0)")
        else:  # zoom
            tg = pos + (f"\\t(0,{ms},2,\\fscx150\\fscy150)\\fad(0,{ms})" if out else
                        f"\\fscx150\\fscy150\\t(0,{ms},0.5,\\fscx100\\fscy100)\\fad({ms},0)")
        ev.append((u0, u0 + D, tg, _ass_text(raw)))

    if ain:
        phase(ain, 0.0, di, False)
    if L - do - di > 0.005:
        ev.append((di, L - do, pos, _ass_text(raw)))
    if aout:
        phase(aout, L - do, do, True)
    return ev


def fade_gain(c, off):
    """Fade in / out of a clip (c["fi"], c["fo"] seconds) as a 0..1 gain expression in t, for a chain whose
    t = 0 is the clip's own time `off`. None when the clip has no fades."""
    fi, fo = float(c.get("fi") or 0), float(c.get("fo") or 0)
    if fi <= 0.01 and fo <= 0.01:
        return None
    u, L, g = f"(t+{off:.4f})", clip_len(c), []
    if fi > 0.01:
        g.append(f"min(1,max(0,{u}/{fi:.3f}))")
    if fo > 0.01:
        g.append(f"min(1,max(0,({L:.4f}-{u})/{fo:.3f}))")
    return "*".join(g)


def fade_black(c, off):
    """Main-track fade: the picture goes to / comes from black (eq as a multiply, eval per frame)."""
    g = fade_gain(c, off)
    return f"eq=contrast='{g}':brightness='-0.4373*(1-({g}))':saturation='{g}':eval=frame," if g else ""


def fade_alpha(c, off):
    """Layer fade: the layer goes see-through (the chain must have alpha)."""
    fi, fo, L, f = float(c.get("fi") or 0), float(c.get("fo") or 0), clip_len(c), ""
    if fi > 0.01 and off < fi:
        f += f",fade=t=in:st=0:d={fi - off:.3f}:alpha=1"
    if fo > 0.01:
        f += f",fade=t=out:st={max(0.0, L - fo - off):.3f}:d={fo:.3f}:alpha=1"
    return f


def face_path(c, s0):
    """Auto reframe of a library clip: c["face"] = [[t, u, v], ...], the face's centre (0..1 of the picture)
    at source time t -> [(time in a chain that starts at source time s0, u, v)]."""
    pts = sorted([x for x in c.get("face") or [] if isinstance(x, (list, tuple)) and len(x) == 3])
    if not pts:
        return []
    if c.get("frz"):
        t, u, v = min(pts, key=lambda x: abs(float(x[0]) - float(c["in"])))
        return [(0.0, float(u), float(v))]
    sp = speed(c)
    return [((float(t) - s0) / sp, float(u), float(v)) for t, u, v in pts]


def face_expr(c, s0):
    """(u, v) expressions in t along the face path, linear between its points."""
    P = face_path(c, s0)
    if not P:
        return None
    def ex(k):
        e = f"{P[-1][k]:.4f}"
        for (t0, *a), (t1, *b) in reversed(list(zip(P, P[1:]))):
            x0, x1 = a[k - 1], b[k - 1]
            d = max(1e-3, t1 - t0)
            e = f"if(lt(t,{t1:.3f}),{x0:.4f}+({x1 - x0:.4f})*max(0,t-({t0:.3f}))/{d:.3f},{e})"
        return e
    return ex(1), ex(2)


def R_fill(*a, **k):
    from .render import _fill
    return _fill(*a, **k)


def box(W, H, c, it):
    """(w, h, left, top) of a picture clip in a W x H frame. fit: the whole picture inside the box;
    fill: the box has the frame's shape and the picture covers it."""
    t = tf(c)
    iw, ih = float(it.get("width") or W), float(it.get("height") or H)
    if (c.get("fit") or "fit") == "fill":
        bw, bh = W * t["s"], H * t["s"]
    else:
        k = min(W / iw, H / ih) * t["s"]
        bw, bh = iw * k, ih * k
    bw, bh = max(2, int(round(bw / 2)) * 2), max(2, int(round(bh / 2)) * 2)
    return bw, bh, int(round(t["x"] * W - bw / 2)), int(round(t["y"] * H - bh / 2))


_MASK = {"dir": None, "n": 0}


def _round_mask(bw, bh, R):
    """Rounded-corner alpha mask as a PNG in the render's cache folder (made once), or None.
    Applying it costs almost nothing, while a per-frame geq on the whole picture is very slow."""
    d = _MASK["dir"]
    if not d:
        return None
    name = f"rmask_{bw}x{bh}_{R:.1f}.png"
    f = Path(d) / name
    if not f.exists():
        try:
            media.run_ffmpeg(["-f", "lavfi", "-i", f"color=white:s={bw}x{bh}:d=0.04,format=gray,"
                              f"geq=lum='if(gt(hypot(max(0,max({R:.1f}-X,X-W+1+{R:.1f})),max(0,max({R:.1f}-Y,Y-H+1+{R:.1f}))),{R:.1f}),0,255)'",
                              "-frames:v", "1", "-update", "1", str(f)])
        except Exception:
            return None
    return name


def _visual(W, H, c, it, toff=0.0, ooff=0.0, s0=0.0):
    """Filter chain that turns a picture clip into its layer (scaled, cropped, rounded, see-through) and
    where to overlay it: (chain, left, top). With keyframes the size, place and opacity follow them: toff is
    the clip start in the chain's own time, ooff in the overlay's time; left/top are then expressions."""
    if animated(c):
        return _visual_kf(W, H, c, it, toff, ooff)
    t = tf(c)
    bw, bh, X, Y = box(W, H, c, it)
    fe = face_expr(c, s0) if (c.get("fit") or "fit") == "fill" else None
    if fe:
        f = R_fill(bw, bh, face=fe) + ",format=rgba"
    else:
        f = (f"scale={bw}:{bh}:force_original_aspect_ratio=increase:force_divisible_by=2,crop={bw}:{bh},"
             f"setsar=1,format=rgba")
    R = t["rad"] * min(W, H) / 1080
    if R >= 1:
        R = min(R, bw / 2, bh / 2)
        mk = _round_mask(bw, bh, R)
        if mk:  # keep the clip's own alpha (PNG, background removal) and cut the corners: alpha x mask
            _MASK["n"] += 1
            u = f"rm{_MASK['n']}"
            f += (f",split[{u}a][{u}b];movie={mk},loop=loop=-1:size=1,format=gray[{u}m];[{u}b]alphaextract[{u}x];"
                  f"[{u}x][{u}m]blend=all_mode=multiply:shortest=1[{u}y];[{u}a][{u}y]alphamerge=shortest=1,format=rgba")
        else:
            f += (f",geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(gt(hypot(max(0,max({R:.1f}-X,X-W+1+{R:.1f})),"
                  f"max(0,max({R:.1f}-Y,Y-H+1+{R:.1f}))),{R:.1f}),0,alpha(X,Y))'")
    if t["op"] < 0.999:
        f += f",colorchannelmixer=aa={t['op']:.3f}"
    return f, X, Y


def _visual_kf(W, H, c, it, toff, ooff):
    t = tf(c)
    smax = max([float(k.get("s", t["s"])) for k in kfs(c)] + [t["s"]])
    bw, bh, _, _ = box(W, H, {**c, "s": smax}, it)
    k1 = 1.0 / smax  # size at s = 1, relative to the scaled source
    S, _ = kexpr(c, "s", off=toff)
    f = (f"scale={bw}:{bh}:force_original_aspect_ratio=increase:force_divisible_by=2,crop={bw}:{bh},setsar=1,"
         f"scale=w='max(2,trunc({bw * k1:.3f}*{S}/2)*2)':h='max(2,trunc({bh * k1:.3f}*{S}/2)*2)':eval=frame,"
         f"format=rgba")
    R = t["rad"] * min(W, H) / 1080
    OP, opa = kexpr(c, "op", var="T", off=toff)
    a = "alpha(X,Y)"
    if R >= 1:
        a = (f"if(gt(hypot(max(0,max({R:.1f}-X,X-W+1+{R:.1f})),max(0,max({R:.1f}-Y,Y-H+1+{R:.1f}))),{R:.1f}),0,"
             f"alpha(X,Y))")
    if R >= 1 or opa or float(OP) < 0.999:
        f += f",geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='{a}*({OP})'"
    X, _ = kexpr(c, "x", off=ooff)
    Y, _ = kexpr(c, "y", off=ooff)
    return f, f"'({X})*main_w-overlay_w/2'", f"'({Y})*main_h-overlay_h/2'"


def kf_at(c, u):
    """Values of x, y, s, op at clip time u."""
    out = {}
    for key in ("x", "y", "s", "op"):
        base = float(c.get(key, KF_DEF[key]))
        pts = [(float(k["t"]), float(k.get(key, base))) for k in kfs(c)]
        if not pts:
            out[key] = base
        elif u <= pts[0][0]:
            out[key] = pts[0][1]
        elif u >= pts[-1][0]:
            out[key] = pts[-1][1]
        else:
            for (t0, v0), (t1, v1) in zip(pts, pts[1:]):
                if t0 <= u <= t1:
                    out[key] = v0 + (v1 - v0) * (u - t0) / max(1e-6, t1 - t0)
                    break
    return out


def _ass_c(hexc, alpha=0):
    h = (hexc or "#ffffff").lstrip("#")
    return f"&H{alpha:02X}{h[4:6]}{h[2:4]}{h[0:2]}".upper()


def text_ass(p, tl, W, H, T0, T1, hidden):
    """libass file with the free text layers in [T0, T1) (times relative to T0), or None."""
    from . import fonts
    sc = min(W, H) / 1080
    ev = []
    for c in tl["clips"]:
        if c["src"] != "text" or c["track"] in hidden:
            continue
        part = _cut(c, T0, T1)
        if not part:
            continue
        rel, _, length = part
        font = c.get("font") or "Heebo Black"
        size = float(c.get("size") or 90) * sc
        t = tf(c)
        x, y = t["x"] * W, t["y"] * H
        txt = str(c.get("text") or "").replace("{", "(").replace("}", ")").replace(chr(92), "/")
        txt = (chr(92) + "N").join(RLM + ln + RLM for ln in txt.split(chr(10)))
        bg = c.get("bg") or ""
        style = "TBox" if bg else "TPlain"
        tags = (f"\\fn{font}\\fs{size * fonts.font_k(font):.1f}"
                f"\\c{_ass_c(c.get('color') or '#ffffff')}")
        if bg:
            tags += f"\\3c{_ass_c(bg)}\\bord{max(2.0, size * 0.25):.1f}"
        else:
            tags += f"\\bord{max(1.0, size * 0.05):.1f}"
        if not animated(c) and (c.get("ain") or c.get("aout")):
            if t["op"] < 0.999:
                a = f"{int(round((1 - t['op']) * 255)):02X}"
                tags += f"\\1a&H{a}&\\3a&H{a}&"
            c0 = max(0.0, T0 - float(c["start"]))
            for u0, u1, tg, tx in text_anim(c, x, y, H):
                v0, v1 = max(u0, c0), min(u1, c0 + length)
                if v1 - v0 < 0.005:
                    continue
                a, b = subtitles._ts_ass(rel + v0 - c0), subtitles._ts_ass(rel + v1 - c0)
                ev.append(f"Dialogue: 3,{a},{b},{style},,0,0,0,,{{\\an5{tg}{tags}}}{tx}")
            continue
        if not animated(c):
            if t["op"] < 0.999:
                a = f"{int(round((1 - t['op']) * 255)):02X}"
                tags += f"\\1a&H{a}&\\3a&H{a}&"
            a, b = subtitles._ts_ass(rel), subtitles._ts_ass(rel + length)
            fd = (int(float(c.get("fi") or 0) * 1000), int(float(c.get("fo") or 0) * 1000)) if ("fi" in c or "fo" in c) else (150, 150)
            ev.append(f"Dialogue: 3,{a},{b},{style},,0,0,0,,{{\\an5\\pos({x:.1f},{y:.1f}){tags}\\fad({fd[0]},{fd[1]})}}{txt}")
            continue
        # keyframes: the clip time of the part shown is [c0, c0 + length)
        c0 = max(0.0, T0 - float(c["start"]))
        pts = [0.0] + [float(k["t"]) for k in kfs(c)] + [clip_len(c)]
        pts = sorted({min(max(v, c0), c0 + length) for v in pts})
        al = lambda o: f"{int(round((1 - max(0.0, min(1.0, o))) * 255)):02X}"
        for i, (u0, u1) in enumerate(zip(pts, pts[1:])):
            if u1 - u0 < 0.01:
                continue
            v0, v1 = kf_at(c, u0), kf_at(c, u1)
            d = int(round((u1 - u0) * 1000))
            seg = (f"\\an5\\move({v0['x'] * W:.1f},{v0['y'] * H:.1f},{v1['x'] * W:.1f},{v1['y'] * H:.1f})"
                   f"\\fscx{v0['s'] * 100:.1f}\\fscy{v0['s'] * 100:.1f}\\1a&H{al(v0['op'])}&\\3a&H{al(v0['op'])}&"
                   f"{tags}\\t(0,{d},\\fscx{v1['s'] * 100:.1f}\\fscy{v1['s'] * 100:.1f}\\1a&H{al(v1['op'])}&"
                   f"\\3a&H{al(v1['op'])}&)")
            a, b = subtitles._ts_ass(rel + u0 - c0), subtitles._ts_ass(rel + u1 - c0)
            ev.append(f"Dialogue: 3,{a},{b},{style},,0,0,0,,{{{seg}}}{txt}")
    if not ev:
        return None
    head = ("[Script Info]\nScriptType: v4.00+\nWrapStyle: 2\nScaledBorderAndShadow: yes\n"
            f"PlayResX: {W}\nPlayResY: {H}\n\n[V4+ Styles]\n"
            "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, "
            "Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
            "Alignment, MarginL, MarginR, MarginV, Encoding\n"
            "Style: TPlain,Heebo Black,60,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,3,0,5,0,0,0,-1\n"
            "Style: TBox,Heebo Black,60,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,3,10,0,5,0,0,0,-1\n"
            "\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n")
    return head + "\n".join(ev) + "\n"


def _input(p, c, src_in, length):
    it = lib_item(p, c["src"])
    path = str(stabilize.ready(p, c) or store.media_path(p, it))
    if it["kind"] == "image":
        return ["-loop", "1", "-framerate", "30", "-t", f"{length:.4f}", "-i", path], it
    if c.get("frz"):
        return ["-ss", f"{src_in:.4f}", "-t", "0.5", "-i", path], it
    return ["-ss", f"{src_in:.4f}", "-t", f"{src_span(c, src_in, length):.4f}", "-i", path], it


def _layer_fmt(it):
    """A picture layer goes on the video as YUV with alpha: a picture file (RGB) converted with the BT.709
    colours the browser shows, a video kept as it is (see media.RGB709)."""
    return media.RGB709 if it.get("kind") == "image" else media.YUVA


def _src(p, c, it, a, L, add, fc, cache, lab):
    """Start of a library clip's picture chain: its input, speed/freeze and, with smart background removal,
    the person mask as alpha; then the key and colour filters. Returns the chain's head to continue with
    the placement filters."""
    i = add(a)
    off = float(a[a.index("-ss") + 1]) - float(c["in"]) if "-ss" in a else 0.0
    head = f"[{i}:v]setpts=PTS-STARTPTS,{_tchain(c, L, off)}"
    mf = matte.wanted(p, c)
    if mf:
        j = add(a[:-1] + [str(mf)])
        w, h = int(it.get("width") or 0), int(it.get("height") or 0)
        sz = f"scale={w}:{h}," if w and h else ""
        fc.append(f"{head}format=rgba[{lab}s]")
        fc.append(f"[{j}:v]setpts=PTS-STARTPTS,{_tchain(c, L, off)}{sz}format=gray,{matte.soft_filter(c)}null[{lab}k]")
        fc.append(f"[{lab}s][{lab}k]alphamerge[{lab}a]")
        head = f"[{lab}a]"
    return f"{head}{effects.filt(c)}{color.key_filt(c)}{color.filt(p, c, cache)}"


# ---------------- audio ----------------

def build_audio(p, out_wav, T0=0.0, T1=None, progress=lambda f: None, cancel=None, tl=None):
    """Mix of everything audible on the timeline in [T0, T1): the podcast's cleaned mix, the sound of
    video clips and the audio tracks -> 48 kHz stereo float WAV."""
    tl = tl or get(p)
    T1 = min(T1 or duration(p, tl), duration(p, tl))
    D = T1 - T0
    muted = {t["id"] for t in tl["tracks"] if t.get("muted")}
    args, fc, labels = [], [], []
    mix = store.path(p["id"], "cache", "mix.wav")
    from . import voice as VX, vst
    env = None
    if vst.track_jobs(p, tl):  # audio tracks with effects (VST): their processed files first (cached)
        vst.prepare_tracks(p, tl, lambda f: progress(f * 0.5), cancel)
        prog0 = progress
        progress = lambda f: prog0(0.5 + f * 0.5)
    if VX.needs_duck(tl):
        env = store.path(p["id"], "cache", f"duck_{uuid.uuid4().hex[:6]}.f32")
        VX.envelope(VX.voice(p, tl), T0, D, env)
    for c in tl["clips"]:
        if c["track"] in muted or float(c.get("vol", 1)) <= 0:
            continue
        part = _cut(c, T0, T1)
        if not part:
            continue
        rel, src_in, length = part
        if c["src"] == "text" or c.get("frz"):  # a freeze frame is silent
            continue
        sp = speed(c)
        fxw = None
        if c["src"] == "pod":
            if not mix.exists():
                continue
            args += ["-ss", f"{src_in:.4f}", "-t", f"{length * sp:.4f}", "-i", str(mix)]
        else:
            it = lib_item(p, c["src"])
            if it["kind"] == "image" or not it.get("has_audio", it["kind"] == "audio"):
                continue
            fxw = vst.clip_fx(p, tl, c, cancel=cancel)  # the track's effects: the processed file, same timing
            args += ["-ss", f"{src_in:.4f}", "-t", f"{src_span(c, src_in, length):.4f}", "-i",
                     str(fxw or enhance.src(p, it, cancel))]
        i = len(labels)
        ch = c.get("ch")
        pick = f"pan=stereo|c0=c{int(ch)}|c1=c{int(ch)}," if ch is not None and c["src"] != "pod" else ""  # one channel of the file
        if pick and c["src"] != "pod" and fxw:
            pick = "pan=stereo|c0=c0|c1=c0,"  # the processed file is that channel already
        f = f"[{_n_inputs(args) - 1}:a]{pick}aformat=sample_fmts=fltp:channel_layouts=stereo,aresample=48000,asetpts=PTS-STARTPTS"
        if VX.vox_filter(c.get("vox")):
            f += "," + VX.vox_filter(c.get("vox"))
        if ramp_segs(c):
            f += "," + ramp_audio(c, src_in - float(c["in"]), src_span(c, src_in, length), length, f"rp{i}")
        elif _atempo(sp):
            f += "," + _atempo(sp) + f",atrim=0:{length:.4f}"
        v = float(c.get("vol", 1))
        if abs(v - 1) > 1e-3:
            f += f",volume={v:.3f}"
        g = fade_gain(c, T0 + rel - float(c["start"]))
        if g:
            f += f",volume='{g}':eval=frame"
        if rel > 0.001:
            f += f",adelay={int(round(rel * 1000))}:all=1"
        duck = float(c.get("duck") or 0)
        if env and duck > 0:
            # duck: gain = 1 - (1 - G) * envelope, the envelope being 1 while someone talks
            k = 1 - 10 ** (-duck / 20)
            args += ["-f", "f32le", "-ar", str(VX.ENV_RATE), "-ac", "1", "-i", str(env)]
            fc.append(f + f"[c{i}]")
            fc.append(f"[{_n_inputs(args) - 1}:a]aresample=48000,aeval=exprs=1-{k:.5f}*val(0)|1-{k:.5f}*val(0):"
                      f"channel_layout=stereo[e{i}]")
            fc.append(f"[c{i}][e{i}]amultiply[a{i}]")
        else:
            fc.append(f + f"[a{i}]")
        labels.append(f"[a{i}]")
    if not labels:
        args += ["-f", "lavfi", "-t", f"{D:.4f}", "-i", "anullsrc=r=48000:cl=stereo"]
        fc.append(f"[{_n_inputs(args) - 1}:a]anull[a0]")
        labels = ["[a0]"]
    fc.append("".join(labels) + f"amix=inputs={len(labels)}:normalize=0:dropout_transition=0,"
              f"apad,atrim=0:{D:.4f}[out]")
    script = store.path(p["id"], "cache", f"agraph_{uuid.uuid4().hex[:6]}.txt")
    script.write_text(";\n".join(fc), "utf-8")
    try:
        media.run_ffmpeg(args + media.filter_script_args(script) + ["-map", "[out]", "-c:a", "pcm_f32le",
                                                                    "-ar", "48000", str(out_wav)],
                         D, progress, cancel=cancel)
    finally:
        store.unlink(script)
        if env:
            store.unlink(env)
    return out_wav


def _n_inputs(args):
    return sum(1 for x in args if x == "-i")


# ---------------- video ----------------

def render(p, out_path, T0=0.0, T1=None, with_subs=True, with_intro=False, progress=lambda x: None,
           cancel=None, short=1080):
    from . import render as R
    tl = get(p)
    total = duration(p, tl)
    T1 = min(T1 or total, total)
    D = T1 - T0
    if D <= 0.1:
        raise RuntimeError("טווח ריק")
    s = p["settings"]
    W, H = R.out_size(s["format"], short)
    fps = int(s.get("fps") or 30)
    cache = store.path(p["id"], "cache")
    _MASK["dir"] = str(cache)
    tag = uuid.uuid4().hex[:8]
    temps = []
    hidden = {t["id"] for t in tl["tracks"] if t.get("hidden") and t["id"] != "V1"}
    v1_off = bool(s.get("video_off"))  # V1 hidden on the timeline: black picture (podcast subtitles stay)
    main = [(c, _cut(c, T0, T1)) for c in main_pieces(tl)]
    main = [(c, x) for c, x in main if x]
    n_pod = sum(1 for c, _ in main if c["src"] == "pod")
    vtracks = [t["id"] for t in tl["tracks"] if t["kind"] == "video" and t["id"] != "V1" and t["id"] not in hidden]
    # podcast pieces moved up to V2+ (picture in picture, layered podcast)
    over_pod = [(c, x) for c in tl["clips"] if c["src"] == "pod" and c["track"] in vtracks
                for x in [_cut(c, T0, T1)] if x]
    n_pod += len(over_pod)
    head, tail, d_in = transitions(main)
    # steps: each podcast piece is rendered on its own (cameras + subtitles + graphics), then the final pass
    steps = n_pod + 2
    done = [0]

    def sub_prog(f):
        progress(min(0.999, (done[0] + f) / steps))

    try:
        # 1) podcast pieces -> intermediate files (video only, near lossless)
        pod_files, pod_pre, jobs = {}, {}, []
        for k, (c, (rel, src_in, length)) in enumerate(main):
            if c["src"] != "pod":
                continue
            f = cache / f"piece_{tag}_{len(pod_files)}.mp4"
            temps.append(f)
            sp = speed(c)
            pod_pre[c["id"]] = 0.0
            if c.get("frz"):  # a short piece; its first frame is held
                a0 = max(0.0, min(src_in, pod_duration(p) - 0.3))
                a1 = a0 + 0.3
            else:
                a0 = max(0.0, src_in - head[k] * sp)
                pod_pre[c["id"]] = head[k] - (src_in - a0) / sp
                a1 = min(pod_duration(p), src_in + (length + tail[k]) * sp)
            jobs.append((f, a0, a1, with_subs))
            pod_files[c["id"]] = f
        for c, (rel, src_in, length) in over_pod:  # layers: no burned-in subtitles inside the small picture
            f = cache / f"piece_{tag}_{len(pod_files)}.mp4"
            temps.append(f)
            sp = speed(c)
            a0 = max(0.0, min(src_in, pod_duration(p) - 0.3)) if c.get("frz") else src_in
            a1 = a0 + 0.3 if c.get("frz") else min(pod_duration(p), src_in + length * sp)
            jobs.append((f, a0, a1, False))
            pod_files[c["id"]] = f
        # the pieces are independent: render two at a time (each ffmpeg alone leaves cores idle)
        import os as _os
        from concurrent.futures import ThreadPoolExecutor
        part = {}

        def piece(f, a0, a1, subs):
            def pr(x):
                part[f] = x
                progress(min(0.999, (done[0] + sum(part.values())) / steps))
            R.render(p, f, a0, a1, with_subs=subs, with_intro=False, progress=pr,
                     cancel=cancel, short=short, audio=False, logo=False, crf=14, preset="ultrafast")
            part.pop(f, None)
            done[0] += 1
        workers = 2 if len(jobs) > 1 and (_os.cpu_count() or 2) >= 4 else 1
        with ThreadPoolExecutor(max_workers=workers) as ex:
            for fut in [ex.submit(piece, *j) for j in jobs]:
                fut.result()
        # 2) timeline audio
        awav = cache / f"tlaudio_{tag}.wav"
        temps.append(awav)
        build_audio(p, awav, T0, T1, sub_prog, cancel, tl)
        done[0] += 1
        # 3) final pass
        args, fc = [], []
        n_in = [0]

        def add(a):
            args.extend(a)
            n_in[0] += 1
            return n_in[0] - 1

        parts = []
        for k, (c, (rel, src_in, length)) in enumerate(main):
            lab = f"m{k}"
            h0, h1 = head[k], tail[k]
            L = length + h0 + h1  # with the transition handles
            if c["src"] != "pod" and (v1_off or lib_item(p, c["src"])["kind"] == "audio"):  # hidden, or sound only
                i = add(["-f", "lavfi", "-t", f"{L:.4f}", "-i", f"color=c=black:s={W}x{H}:r={fps}"])
                fc.append(f"[{i}:v]format=yuv420p,setsar=1,settb=AVTB[{lab}]")
            elif c["src"] == "pod":
                i = add(["-i", str(pod_files[c["id"]])])
                pre = pod_pre[c["id"]]
                fc.append(f"[{i}:v]setpts=PTS-STARTPTS,{_tchain(c, L)}{color.filt(p, c, cache)}{pod_zoom(c, W, H, h0 - pre)}{effects.filt(c, W, H)}fps={fps},format=yuv420p,setsar=1,"
                          f"tpad=start_mode=clone:start_duration={pre:.4f}:stop_mode=clone:stop_duration={L + 1:.4f},"
                          f"trim=0:{L:.4f},setpts=PTS-STARTPTS,{fade_black(c, T0 + rel - h0 - float(c['start']))}settb=AVTB[{lab}]")
            else:
                it = lib_item(p, c["src"])
                sp, pre, a0 = speed(c), 0.0, src_in
                if it["kind"] == "video" and not c.get("frz") and h0 > 0:
                    a0 = max(0.0, src_in - h0 * sp)
                    pre = h0 - (src_in - a0) / sp
                elif h0 > 0:
                    pre = 0.0 if it["kind"] == "image" or c.get("frz") else h0
                a, it = _input(p, c, a0, L - pre)
                vf, X, Y = _visual(W, H, c, it, h0 - pre, h0, a0)
                fc.append(f"{_src(p, c, it, a, L, add, fc, cache, lab)}{vf},fps={fps},setpts=PTS-STARTPTS,"
                          f"tpad=start_mode=clone:start_duration={pre:.4f}:stop_mode=clone:stop_duration={L:.4f},{_layer_fmt(it)}[{lab}l]")
                fc.append(f"color=c=black:s={W}x{H}:r={fps}:d={L:.4f},format=yuv420p[{lab}b]")
                fc.append(f"[{lab}b][{lab}l]overlay=x={X}:y={Y}:eof_action=repeat:format=auto,"
                          f"format=yuv420p,setsar=1,trim=0:{L:.4f},setpts=PTS-STARTPTS,"
                          f"{fade_black(c, T0 + rel - h0 - float(c['start']))}settb=AVTB[{lab}]")
            parts.append((f"[{lab}]", L))
        main_len = sum(x[2] for _, x in main)
        if parts:
            cur, acc = parts[0]
            for k in range(1, len(parts)):
                lab, L = parts[k]
                out = f"[mx{k}]"
                if d_in[k] > 0:
                    t = XFADE[main[k][0]["tr"]["t"]]
                    fc.append(f"{cur}{lab}xfade=transition={t}:duration={d_in[k]:.4f}:offset={acc - d_in[k]:.4f}{out}")
                    acc += L - d_in[k]
                else:
                    fc.append(f"{cur}{lab}concat=n=2:v=1:a=0{out}")
                    acc += L
                cur = out
            pad = D - main_len
            fc.append(f"{cur}tpad=stop_duration={max(0.0, pad) + 0.1:.4f}:color=black,trim=0:{D:.4f},"
                      f"setpts=PTS-STARTPTS[base]")
        else:
            i = add(["-f", "lavfi", "-t", f"{D:.4f}", "-i", f"color=c=black:s={W}x{H}:r={fps}"])
            fc.append(f"[{i}:v]format=yuv420p,setsar=1[base]")
        vlast = "base"
        # overlay tracks, bottom (V2) to top
        k = 0
        for tid in vtracks:
            for c in [c for c in tl["clips"] if c["track"] == tid]:
                part = _cut(c, T0, T1)
                if not part or c["src"] == "text":
                    continue
                rel, src_in, length = part
                if c["src"] == "pod":
                    if c["id"] not in pod_files:
                        continue
                    i = add(["-i", str(pod_files[c["id"]])])
                    vf, X, Y = _visual(W, H, c, {"kind": "video", "width": W, "height": H}, 0.0, rel, src_in)
                    head_ = (f"[{i}:v]setpts=PTS-STARTPTS,{_tchain(c, length)}{color.filt(p, c, cache)}"
                             f"{pod_zoom(c, W, H, 0.0)}{effects.filt(c)}")
                    fc.append(f"{head_}{vf},fps={fps}"
                              f"{fade_alpha(c, T0 + rel - float(c['start']))},{media.YUVA},setpts=PTS-STARTPTS+{rel:.4f}/TB[ov{k}]")
                    fc.append(f"[{vlast}][ov{k}]overlay=x={X}:y={Y}:eof_action=pass:format=auto:"
                              f"enable='between(t,{rel:.4f},{rel + length:.4f})'[vo{k}]")
                    vlast = f"vo{k}"
                    k += 1
                    continue
                a, it = _input(p, c, src_in, length)
                vf, X, Y = _visual(W, H, c, it, 0.0, rel, src_in)
                fc.append(f"{_src(p, c, it, a, length, add, fc, cache, f'o{k}')}{vf},fps={fps}"
                          f"{fade_alpha(c, T0 + rel - float(c['start']))},{_layer_fmt(it)},setpts=PTS-STARTPTS+{rel:.4f}/TB[ov{k}]")
                fc.append(f"[{vlast}][ov{k}]overlay=x={X}:y={Y}:eof_action=pass:format=auto:"
                          f"enable='between(t,{rel:.4f},{rel + length:.4f})'[vo{k}]")
                vlast = f"vo{k}"
                k += 1
        # free text layers (libass, like the subtitles)
        ass = text_ass(p, tl, W, H, T0, T1, hidden)
        if ass:
            import shutil
            from . import fonts as _fonts
            fdir = cache / "fonts"
            if not fdir.exists() or len(list(fdir.glob("*.ttf"))) < len(list(R.FONTS.glob("*.ttf"))):
                shutil.copytree(R.FONTS, fdir, dirs_exist_ok=True)
            _fonts.copy_to(fdir)
            af = cache / f"text_{tag}.ass"
            temps.append(af)
            af.write_text(ass, "utf-8")
            fc.append(media.ass_layer(af.name, W, H, fps, D, vlast, "vtx"))
            vlast = "vtx"
        # logo on top of everything
        logo = s.get("logo_file")
        lpath = store.path(p["id"], logo) if logo else None
        if lpath and lpath.exists() and s.get("logo_on"):
            i = add(["-i", str(lpath)])
            lf = graphics.logo_filter(p, W, H, vlast, i, "vlogo")
            if lf:
                fc.append(lf)
                vlast = "vlogo"
        fc.append(f"[{vlast}]format=yuv420p,trim=0:{D:.4f},setpts=PTS-STARTPTS[vmain]")
        # audio (+ loudness)
        ai = add(["-i", str(awav)])
        af = loudness.chain(awav, s, 0, D)
        fc.append(f"[{ai}:a]{af},aformat=channel_layouts=stereo,apad,atrim=0:{D:.4f}[aud]")
        vout, aout, total_d = "vmain", "aud", D
        if with_intro and s.get("intro_file"):
            ipath = store.path(p["id"], s["intro_file"])
            if ipath.exists():
                info = media.probe(ipath)
                ii = add(["-i", str(ipath)])
                fc.append(f"[{ii}:v]{R._fill(W, H)},fps={fps},format=yuv420p[iv]")
                if info["audio"]:
                    fc.append(f"[{ii}:a]aformat=channel_layouts=stereo,aresample=48000[ia]")
                else:
                    ni = add(["-f", "lavfi", "-t", f"{info['duration']:.3f}", "-i", "anullsrc=r=48000:cl=stereo"])
                    fc.append(f"[{ni}:a]anull[ia]")
                fc.append("[iv][ia][vmain][aud]concat=n=2:v=1:a=1[vc][ac]")
                vout, aout = "vc", "ac"
                total_d += info["duration"]
        script = cache / f"tlgraph_{tag}.txt"
        temps.append(script)
        script.write_text(";\n".join(fc), "utf-8")
        out_path.parent.mkdir(parents=True, exist_ok=True)
        media.encode(args + media.filter_script_args(script) + [
            "-map", f"[{vout}]", "-map", f"[{aout}]", "-t", f"{total_d:.4f}"],
            ["-r", str(fps), "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out_path)],
            s.get("render_speed") or "auto", 19, total_d, sub_prog, cwd=str(cache), cancel=cancel)
    finally:
        for f in temps:
            try:
                store.unlink(Path(f))
            except Exception:
                pass
    return out_path
