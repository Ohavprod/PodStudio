"""Free timeline: a main track (V1, magnetic: clips play one after the other) plus extra video tracks on top
(full-frame overlays / B-roll) and audio tracks (music, effects, voice-over).

Project JSON:
  library  : [{id, file, name, kind: video|image|audio, duration, width, height, has_audio, proxy, thumb}]
  timeline : None (not edited yet: the whole synced podcast is one clip on V1) or
             {tracks: [{id, kind: video|audio, muted, hidden}],
              clips:  [{id, track, src: "pod" | library id, start, in, out, vol, fit}]}
A "pod" clip is a range [in, out) of the synced podcast (master time), with its camera cuts, subtitles,
graphics and cleaned mix. Everything else is a file from the library. Times are seconds.
"""
import uuid
from pathlib import Path
from . import store, media, loudness, subtitles, graphics

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".tif", ".tiff"}
IMAGE_LEN = 5.0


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


def clip_len(c):
    return max(0.0, float(c["out"]) - float(c["in"]))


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
        if c["src"] == "pod":
            if pd <= 0:
                continue
            c["in"] = max(0.0, min(float(c["in"]), pd))
            c["out"] = max(c["in"], min(float(c["out"]), pd))
        else:
            it = lib_item(p, c["src"])
            if not it:
                continue
            if it["kind"] != "image" and it.get("duration"):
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
    return c["src"] == "pod" and c["in"] <= 0.01 and abs(c["out"] - pod_duration(p)) < 0.01


def duration(p, tl=None):
    tl = tl or get(p)
    return max([float(c["start"]) + clip_len(c) for c in tl["clips"]] or [0.0])


def main_pieces(tl):
    return [c for c in tl["clips"] if c["track"] == "V1"]


def m2T(tl, t):
    """Podcast (master) time -> timeline time, or None when that moment was cut out."""
    for c in main_pieces(tl):
        if c["src"] == "pod" and c["in"] <= t < c["out"]:
            return c["start"] + t - c["in"]
    return None


def mapped_subs(p, tl, T0, T1):
    """Subtitles in timeline time (for the SRT next to a timeline export)."""
    out = []
    for c in main_pieces(tl):
        if c["src"] != "pod":
            continue
        off = c["start"] - c["in"]
        for s in p.get("subtitles") or []:
            a, b = max(s["start"], c["in"]), min(s["end"], c["out"])
            if b - a < 0.05:
                continue
            a, b = a + off, b + off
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
    return a - T0, c["in"] + (a - c["start"]), b - a


def _fit(W, H, how):
    if how == "fill":
        return (f"scale={W}:{H}:force_original_aspect_ratio=increase:force_divisible_by=2,"
                f"crop={W}:{H},setsar=1")
    return (f"scale={W}:{H}:force_original_aspect_ratio=decrease:force_divisible_by=2,format=rgba,"
            f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=black@0,setsar=1")


def _input(p, c, src_in, length):
    it = lib_item(p, c["src"])
    path = str(store.media_path(p, it))
    if it["kind"] == "image":
        return ["-loop", "1", "-framerate", "30", "-t", f"{length:.4f}", "-i", path], it
    return ["-ss", f"{src_in:.4f}", "-t", f"{length:.4f}", "-i", path], it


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
    for c in tl["clips"]:
        if c["track"] in muted or float(c.get("vol", 1)) <= 0:
            continue
        part = _cut(c, T0, T1)
        if not part:
            continue
        rel, src_in, length = part
        if c["src"] == "pod":
            if not mix.exists():
                continue
            args += ["-ss", f"{src_in:.4f}", "-t", f"{length:.4f}", "-i", str(mix)]
        else:
            it = lib_item(p, c["src"])
            if it["kind"] == "image" or not it.get("has_audio", it["kind"] == "audio"):
                continue
            args += ["-ss", f"{src_in:.4f}", "-t", f"{length:.4f}", "-i", str(store.media_path(p, it))]
        i = len(labels)
        f = f"[{i}:a]aformat=sample_fmts=fltp:channel_layouts=stereo,aresample=48000,asetpts=PTS-STARTPTS"
        v = float(c.get("vol", 1))
        if abs(v - 1) > 1e-3:
            f += f",volume={v:.3f}"
        if rel > 0.001:
            f += f",adelay={int(round(rel * 1000))}:all=1"
        fc.append(f + f"[a{i}]")
        labels.append(f"[a{i}]")
    if not labels:
        args += ["-f", "lavfi", "-t", f"{D:.4f}", "-i", "anullsrc=r=48000:cl=stereo"]
        fc.append("[0:a]anull[a0]")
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
        script.unlink(missing_ok=True)
    return out_wav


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
    tag = uuid.uuid4().hex[:8]
    temps = []
    hidden = {t["id"] for t in tl["tracks"] if t.get("hidden") and t["id"] != "V1"}
    v1_off = bool(s.get("video_off"))  # V1 hidden on the timeline: black picture (podcast subtitles stay)
    main = [(c, _cut(c, T0, T1)) for c in main_pieces(tl)]
    main = [(c, x) for c, x in main if x]
    n_pod = sum(1 for c, _ in main if c["src"] == "pod")
    # steps: each podcast piece is rendered on its own (cameras + subtitles + graphics), then the final pass
    steps = n_pod + 2
    done = [0]

    def sub_prog(f):
        progress(min(0.999, (done[0] + f) / steps))

    try:
        # 1) podcast pieces -> intermediate files (video only, near lossless)
        pod_files = {}
        for c, (rel, src_in, length) in main:
            if c["src"] != "pod":
                continue
            f = cache / f"piece_{tag}_{len(pod_files)}.mp4"
            temps.append(f)
            R.render(p, f, src_in, src_in + length, with_subs=with_subs, with_intro=False, progress=sub_prog,
                     cancel=cancel, short=short, audio=False, logo=False, crf=14, preset="ultrafast")
            pod_files[c["id"]] = f
            done[0] += 1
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
            if v1_off and c["src"] != "pod":
                i = add(["-f", "lavfi", "-t", f"{length:.4f}", "-i", f"color=c=black:s={W}x{H}:r={fps}"])
                fc.append(f"[{i}:v]format=yuv420p,setsar=1[{lab}]")
            elif c["src"] == "pod":
                i = add(["-i", str(pod_files[c["id"]])])
                fc.append(f"[{i}:v]setpts=PTS-STARTPTS,fps={fps},format=yuv420p,setsar=1,"
                          f"tpad=stop_mode=clone:stop_duration=1,trim=0:{length:.4f}[{lab}]")
            else:
                a, it = _input(p, c, src_in, length)
                i = add(a)
                fc.append(f"[{i}:v]{_fit(W, H, c.get('fit') or 'fit')},fps={fps},"
                          f"format=yuv420p,setsar=1,setpts=PTS-STARTPTS,"
                          f"tpad=stop_mode=clone:stop_duration={length:.4f},trim=0:{length:.4f}[{lab}]")
            parts.append(f"[{lab}]")
        main_len = sum(x[2] for _, x in main)
        if parts:
            fc.append("".join(parts) + f"concat=n={len(parts)}:v=1:a=0[mc]")
            pad = D - main_len
            fc.append(f"[mc]tpad=stop_duration={max(0.0, pad) + 0.1:.4f}:color=black,trim=0:{D:.4f},"
                      f"setpts=PTS-STARTPTS[base]")
        else:
            i = add(["-f", "lavfi", "-t", f"{D:.4f}", "-i", f"color=c=black:s={W}x{H}:r={fps}"])
            fc.append(f"[{i}:v]format=yuv420p,setsar=1[base]")
        vlast = "base"
        # overlay tracks, bottom (V2) to top
        vtracks = [t["id"] for t in tl["tracks"] if t["kind"] == "video" and t["id"] != "V1" and
                   t["id"] not in hidden]
        k = 0
        for tid in vtracks:
            for c in [c for c in tl["clips"] if c["track"] == tid]:
                part = _cut(c, T0, T1)
                if not part or c["src"] == "pod":
                    continue
                rel, src_in, length = part
                a, it = _input(p, c, src_in, length)
                i = add(a)
                fc.append(f"[{i}:v]{_fit(W, H, c.get('fit') or 'fit')},fps={fps},"
                          f"setpts=PTS-STARTPTS+{rel:.4f}/TB[ov{k}]")
                fc.append(f"[{vlast}][ov{k}]overlay=eof_action=pass:format=auto:"
                          f"enable='between(t,{rel:.4f},{rel + length:.4f})'[vo{k}]")
                vlast = f"vo{k}"
                k += 1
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
        af = "aresample=48000"
        tgt = loudness.target(s)
        if tgt:
            meas = loudness.measure(awav, 0, D, *tgt)
            af = loudness.filter_for(meas, *tgt) + ",aresample=48000"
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
        media.run_ffmpeg(args + media.filter_script_args(script) + [
            "-map", f"[{vout}]", "-map", f"[{aout}]", "-t", f"{total_d:.4f}",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", "-r", str(fps),
            "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out_path)],
            total_d, sub_prog, cwd=str(cache), cancel=cancel)
    finally:
        for f in temps:
            try:
                Path(f).unlink(missing_ok=True)
            except Exception:
                pass
    return out_path
