"""Audio mixdown and final multicam render with ffmpeg (streamselect + sendcmd + libass)."""
import shutil
from pathlib import Path
from . import media, store, subtitles, edit, denoise, loudness, graphics

from .appdirs import ROOT as _ROOT
FONTS = _ROOT / "fonts"


def out_size(fmt, short=1080):
    if fmt == "16:9":
        return short * 16 // 9 // 2 * 2, short
    if fmt == "1:1":
        return short, short
    if fmt == "4:5":
        return short, short * 5 // 4 // 2 * 2
    return short, short * 16 // 9 // 2 * 2


def _src(p, cid):
    return (p["sync"] or {}).get("sources", {}).get(cid, {"start": 0.0, "drift": 0.0})


# ---------------- audio mix ----------------

def _tracks(p):
    tracks = [a for a in p["audio"] if not a.get("muted")]
    if not tracks:
        ref = next((c for c in p["cameras"] if c["id"] == p["sync"]["reference"]), None)
        tracks = [ref] if ref else []
    if not tracks:
        raise RuntimeError("אין אודיו")
    return tracks


def all_muted(p):
    """Every mic (or every mapped channel of it) muted on the timeline."""
    return bool(p["audio"]) and all(a.get("muted") or (_chans(a)[0] and not _chans(a)[1]) for a in p["audio"])


def _chans(a):
    """(mapped, [(channel, speaker)] still audible): channels muted on the timeline (ch_muted) are left out."""
    cm = a.get("ch_muted") or []
    mapped = [(i, sid) for i, sid in enumerate(a.get("channel_map") or []) if sid]
    return bool(mapped), [(i, sid) for i, sid in mapped if not (i < len(cm) and cm[i])]


def _align_filters(p, a):
    st = _src(p, a["id"])
    f = []
    g = float(a.get("gain_db") or 0)
    if g:
        f.append(f"volume={g}dB")
    d = st.get("drift") or 0
    if abs(d) > 1e-5:
        f.append(f"atempo={1 / (1 + d):.8f}")
    s0 = st["start"]
    if s0 > 0:
        f.append(f"adelay={int(s0 * 1000)}:all=1")
    elif s0 < 0:
        f.append(f"atrim=start={-s0:.4f},asetpts=PTS-STARTPTS")
    return f


def _parts(p, a, mapped, used, orig=False):
    """[(input file, first ffmpeg filter (-> stereo), channels)] of one mic file: its mapped channels summed,
    or, for channels with effects (VST), the processed channel file on its own."""
    from . import vst, enhance
    src = store.media_path(p, a) if orig else enhance.src(p, a)
    if not used:
        w = vst.mic_fx(p, a, -1)
        if w:
            return [(w, "pan=stereo|c0=c0|c1=c0" if vst.mic_pre(src, -1)[1] == 1 else "aformat=channel_layouts=stereo")]
        fold = media.fold_filter(src)
        return [(src, fold + ",aformat=channel_layouts=stereo" if fold.startswith("pan") else "aformat=channel_layouts=stereo")]
    out, dry = [], []
    for i in used:
        w = vst.mic_fx(p, a, i)
        if w:
            out.append((w, "pan=stereo|c0=c0|c1=c0"))
        else:
            dry.append(i)
    if dry:
        expr = "+".join(f"c{i}" for i in dry)
        out.insert(0, (src, f"pan=stereo|c0={expr}|c1={expr}"))
    return out


def _raw_mix(p, out, codec, progress, orig=False):
    """orig: from the files as recorded, without the sound improvement (enhance.py), to compare with."""
    dur = p["sync"]["duration"]
    args, chains = [], []
    tracks = [a for a in _tracks(p) if not (_chans(a)[0] and not _chans(a)[1])] or _tracks(p)[:1]
    for a in tracks:
        mapped, audible = _chans(a)
        used = [i for i, _ in audible] if mapped and audible else [i for i, s in enumerate(a.get("channel_map") or []) if s]
        for path, first in _parts(p, a, mapped, used, orig):  # mapped mic channels -> summed to the center
            k = len(chains)
            args += ["-i", str(path)]
            f = [first, "aresample=48000"] + _align_filters(p, a)
            chains.append(f"[{k}:a]{','.join(f)}[a{k}]")
    mix = "".join(f"[a{k}]" for k in range(len(chains)))
    from . import loudness
    fc = ";".join(chains) + f";{mix}amix=inputs={len(chains)}:normalize=0:duration=longest," \
                            f"{loudness.limiter(-1.0)},apad,atrim=0:{dur:.3f}[m]"  # summed mics: limit, don't clip
    media.run_ffmpeg(args + ["-filter_complex", fc, "-map", "[m]"] + codec + [str(out)], dur, progress)


def _gain_curve(p, sid):
    """Per-0.1s gain (linear) for a mic: 1 while its speaker talks, floor otherwise."""
    import numpy as np
    s = p["settings"]
    act = p.get("activity")
    if not s.get("clean_gate") or not act or not act.get("gates"):
        return None
    gates = act["gates"]
    g = gates.get(sid) if sid else None
    if g is None:
        g = gates.get("*")
        if g is None:  # mic without assigned speaker: open whenever anybody talks
            g = "".join("1" if l else "0" for l in act["labels"])
    on = np.frombuffer(g.encode(), dtype=np.uint8) == ord("1")
    # pre-roll 0.2s, hold 0.5s, ignore blips shorter than 0.2s
    k = on.copy()
    for sh in (1, 2):
        k[:-sh] |= on[sh:]
    for sh in range(1, 6):
        k[sh:] |= on[:-sh]
    floor = 10 ** (float(s.get("clean_floor", -18)) / 20)
    gain = np.where(k, 1.0, floor)
    gain = np.convolve(gain, np.ones(3) / 3, mode="same")  # ~0.15s fades
    return gain


def stem_keys(p):
    """[(key, label)] of the stems an export can produce: one per speaker, plus unassigned tracks."""
    out, seen = [], set()
    names = {sp["id"]: sp["name"] for sp in p["speakers"]}
    for a in _tracks(p):
        mapped, audible = _chans(a)
        used = [sid for _, sid in audible]
        keys = [(sid, names.get(sid, sid)) for sid in used] if mapped else [(f"trk:{a['id']}", a["name"])]
        for k, label in keys:
            if k not in seen:
                seen.add(k); out.append((k, label))
    return out


def process_audio(p, progress=lambda x: None, clean=True, t0=0.0, t1=None, mix_out=None, stems=None,
                  subtype="PCM_16", mix_channels=2):
    """Stream every mic through (optional) cleanup and write a summed mix and/or one file per speaker.
    clean=True: high-pass + spectral denoise + speaker gate (per settings). clean=False: untouched audio.
    stems: {stem_key: path} (mono files)."""
    import subprocess
    import numpy as np
    import soundfile as sf
    s = p["settings"]
    dur = p["sync"]["duration"]
    t1 = min(t1 or dur, dur)
    SR = 48000
    total = int((t1 - t0) * SR)
    streams = []
    from . import vst, enhance
    for a in _tracks(p):
        mapped, used = _chans(a)
        src = enhance.src(p, a) if clean else store.media_path(p, a)
        parts = []
        for i, sid in (used if mapped else [(-1, f"trk:{a['id']}")]):
            w = vst.mic_fx(p, a, i)  # effects (VST) on this channel: its processed file
            if w:
                parts.append((w, media.fold_filter(w) if i < 0 else "pan=mono|c0=c0", sid))
            else:
                parts.append((src, f"pan=mono|c0=c{i}" if i >= 0 else media.fold_filter(src), sid))
        for path, first, key in parts:
            f = [first]
            if clean and s.get("clean_hpf"):
                f.append(f"highpass=f={int(s['clean_hpf'])}:poles=2")
            f.append(f"aresample={SR}")
            f += _align_filters(p, a)
            f.append(f"apad,atrim={t0:.4f}:{t1:.4f},asetpts=PTS-STARTPTS")
            cmd = [media.ffbin(), "-v", "error", "-i", str(path), "-vn", "-af", ",".join(f),
                   "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
            proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, **media.NOWIN)
            nr = float(s.get("clean_nr") or 0) if clean else 0
            gate_sid = None if key.startswith("trk:") else key
            streams.append({"proc": proc, "key": key, "gain": _gain_curve(p, gate_sid) if clean else None,
                            "dn": denoise.Denoiser(nr) if nr > 0 else None, "eof": False})
    hop = 0.1
    chunk = SR * 5
    LOOK = 8192
    pos = 0
    files = {}
    try:
        if mix_out:
            files["__mix__"] = sf.SoundFile(str(mix_out), "w", samplerate=SR, channels=mix_channels, subtype=subtype)
        for k, path in (stems or {}).items():
            files[k] = sf.SoundFile(str(path), "w", samplerate=SR, channels=1, subtype=subtype)
        while pos < total:
            n = min(chunk, total - pos)
            acc = np.zeros(n, dtype=np.float32)
            per = {}
            t = t0 + (pos + np.arange(n)) / SR
            for stv in streams:
                dn = stv["dn"]
                if dn is None:
                    buf = stv["proc"].stdout.read(n * 4)
                    x = np.frombuffer(buf, dtype=np.float32)
                    if len(x) < n:
                        x = np.pad(x, (0, n - len(x)))
                else:
                    want = n + (LOOK if pos == 0 else 0)
                    if not stv["eof"]:
                        buf = stv["proc"].stdout.read(want * 4)
                        x_in = np.frombuffer(buf, dtype=np.float32)
                        last = len(x_in) < want or pos + n >= total
                        if last:
                            stv["eof"] = True
                        dn.feed(x_in, final=last)
                    x = dn.take(n)
                gain = stv["gain"]
                if gain is not None:
                    gi = np.interp(t, np.arange(len(gain)) * hop, gain).astype(np.float32)
                    x = x * gi
                acc += x
                if stv["key"] in files:
                    per[stv["key"]] = per.get(stv["key"], 0) + x
            if mix_out:
                if subtype != "FLOAT":
                    np.clip(acc, -1, 1, out=acc)
                files["__mix__"].write(np.stack([acc] * mix_channels, 1) if mix_channels > 1 else acc)
            for k, x in per.items():
                files[k].write(np.clip(x, -1, 1))
            pos += n
            progress(pos / total)
    finally:
        for f in files.values():
            f.close()
        for stv in streams:
            stv["proc"].stdout.close(); stv["proc"].wait()


def _clean_mix(p, out_wav, progress):
    process_audio(p, progress, clean=True, mix_out=out_wav)


_MIX_LOCKS = {}


def build_mix(p, progress=lambda x: None):
    """Aligned mix of all audio on the master timeline -> cache/mix.wav (+ m4a preview, 16k for whisper).
    With cleanup on: also cache/mix_raw.m4a (untouched) for A/B listening.
    One mix at a time per project, from the project as saved now: quick mute clicks start several mix jobs,
    and an older one finishing last must not win."""
    import threading
    with _MIX_LOCKS.setdefault(p["id"], threading.Lock()):
        return _build_mix(store.load(p["id"]), progress)


def _build_mix(p, progress):
    from . import vst
    if not all_muted(p) and vst.mic_jobs(p):  # mics with effects (VST): render them first (cached)
        vst.prepare_mics(p, lambda f: progress(f * 0.5))
        prog0 = progress
        progress = lambda f: prog0(0.5 + f * 0.5)
    dur = p["sync"]["duration"]
    cache = store.path(p["id"], "cache")
    mixwav = cache / "mix.wav"
    clean = bool(p["settings"].get("clean_on"))
    if all_muted(p):  # the user muted every mic: the podcast is silent (their choice)
        store.unlink((cache / "mix_raw.m4a"))
        media.run_ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", f"{dur:.3f}", "-c:a", "pcm_s16le",
                          str(mixwav)], dur, lambda f: progress(f * 0.8))
    elif clean:
        _raw_mix(p, cache / "mix_raw.m4a", ["-c:a", "aac", "-b:a", "128k"], lambda f: progress(f * 0.2), orig=True)
        # sum in float, then limit to 16-bit: loud speakers talking together used to clip hard here
        fl = cache / "mix_float.wav"
        process_audio(p, lambda f: progress(0.2 + f * 0.5), clean=True, mix_out=fl, subtype="FLOAT")
        from . import loudness
        try:
            media.run_ffmpeg(["-i", str(fl), "-af", loudness.limiter(-1.0), "-c:a", "pcm_s16le", str(mixwav)], dur,
                             lambda f: progress(0.7 + f * 0.1))
        finally:
            store.unlink(fl)
    else:
        store.unlink((cache / "mix_raw.m4a"))
        _raw_mix(p, mixwav, ["-c:a", "pcm_s16le"], lambda f: progress(f * 0.8))
    media.run_ffmpeg(["-i", str(mixwav), "-ac", "1", "-ar", "16000", str(cache / "mix16k.wav")], dur,
                     lambda f: progress(0.8 + f * 0.1))
    media.run_ffmpeg(["-i", str(mixwav), "-c:a", "aac", "-b:a", "128k", str(cache / "mix.m4a")], dur,
                     lambda f: progress(0.9 + f * 0.1))
    store.update(p["id"], lambda q: q.update(mix_info={"clean": clean, "time": __import__("time").time()}))
    vst.prune(store.load(p["id"]))
    return mixwav


# ---------------- video ----------------

def _fill(tw, th, z=1.0, fx=0.5, fy=0.4, face=None):
    """Cover a tw x th frame (zoomed by z). The crop follows fx/fy (0..1 of the spare room), or with face
    = (u, v) (the face's centre, 0..1 of the picture; numbers or expressions in t) puts the face in the
    middle across and at 40% down, as far as the picture allows."""
    # crop the needed part of the source first, then scale only that to the frame: same picture as
    # "scale to cover, then crop", but far less work per frame (no huge upscaled frame for zoom).
    a, z = tw / th, max(1.0, float(z or 1))
    if face:
        xy = f"x='max(0,min(iw-ow,({face[0]})*iw-ow/2))':y='max(0,min(ih-oh,({face[1]})*ih-oh*0.4))'"
    else:
        xy = f"x='(iw-ow)*{fx}':y='(ih-oh)*{fy}'"
    return (f"crop=w='min(iw,ih*{a:.6f})/{z:.6f}':h='min(ih,iw/{a:.6f})/{z:.6f}':{xy}:exact=0,"
            f"scale={tw}:{th},setsar=1")


def render(p, out_path, t0=0.0, t1=None, with_subs=True, with_intro=False, progress=lambda x: None,
           cancel=None, short=1080, audio=True, logo=True, crf=19, preset="veryfast"):
    """Classic multicam render of the podcast range [t0, t1) (master time).
    audio/logo=False + low crf: an intermediate piece for the free timeline (timeline.render)."""
    s = p["settings"]
    dur_total = p["sync"]["duration"]
    t1 = min(t1 or dur_total, dur_total)
    D = t1 - t0
    if D <= 0.1:
        raise RuntimeError("טווח ריק")
    W, H = out_size(s["format"], short)
    fps = int(s.get("fps") or 30)
    segs = [g for g in p["segments"] if g["end"] > t0 and g["start"] < t1] or \
           [{"start": t0, "end": t1, "shot": p["cameras"][0]["id"] if p["cameras"] else "black", "zoom": 0}]
    if not p["cameras"]:  # a recording without video: subtitles, graphics and logo on black
        segs = [{"start": t0, "end": t1, "shot": "black", "zoom": 0}]
    cams = {c["id"]: c for c in p["cameras"]}
    spk_order = [sp["id"] for sp in p["speakers"]]
    spk_cams = edit.speaker_cams(p)
    split_cams = [spk_cams[x] for x in spk_order if x in spk_cams]

    needed = {}  # (shot, zoom) -> index
    for g in segs:
        key = (g["shot"], int(g.get("zoom", 0)))
        if g["shot"] == "split" and len(split_cams) < 2:
            key = (split_cams[0] if split_cams else p["cameras"][0]["id"], 0)
            g["shot"] = key[0]
        needed.setdefault(key, len(needed))
    use_cams = sorted({k[0] for k in needed if k[0] not in ("split", "black")} | (set(split_cams) if ("split", 0) in needed else set()))

    cache = store.path(p["id"], "cache")
    args, fc = [], []
    in_idx = {}
    for cid in use_cams:
        c = cams[cid]
        st = _src(p, cid)
        a, b = st["start"], st.get("drift") or 0
        tau0 = (t0 - a) / (1 + b)
        pad = 0.0
        if tau0 >= 0:
            args += ["-ss", f"{tau0:.4f}"]
        else:
            pad = -tau0 * (1 + b)
        args += ["-i", str(store.media_path(p, c))]
        in_idx[cid] = len(in_idx)
        chain = f"[{in_idx[cid]}:v]setpts=(PTS-STARTPTS)*{1 + b:.9f},fps={fps},format=yuv420p"
        if pad > 0:
            chain += f",tpad=start_duration={pad:.4f}:color=black"
        chain += ",tpad=stop=-1:stop_mode=clone"
        uses = [k for k in needed if k[0] == cid]
        n_split = 1 if (("split", 0) in needed and cid in split_cams) else 0
        outs = [f"c{cid}_{k[1]}" for k in uses] + ([f"c{cid}_sp"] if n_split else [])
        fc.append(chain + f",split={len(outs)}" + "".join(f"[r_{o}]" for o in outs) if len(outs) > 1
                  else chain + f"[r_{outs[0]}]")
        fx, fy = float(c.get("fx", 0.5)), float(c.get("fy", 0.4))
        face = c.get("face") if isinstance(c.get("face"), list) and len(c["face"]) == 2 else None
        for k in uses:
            z = float(c.get("cz") or 1) * (float(s["zoom"]) if k[1] else 1.0)
            fc.append(f"[r_c{cid}_{k[1]}]{_fill(W, H, z, fx, fy, face)}[c{cid}_{k[1]}]")
        if n_split:
            n = len(split_cams)
            pw, ph = ((W, H // n // 2 * 2) if s["format"] == "9:16" else (W // n // 2 * 2, H))
            fc.append(f"[r_c{cid}_sp]{_fill(pw, ph, float(c.get('cz') or 1), fx, fy, face)}[sp_{cid}]")
    if ("split", 0) in needed:
        n = len(split_cams)
        stack = "vstack" if s["format"] == "9:16" else "hstack"
        fc.append("".join(f"[sp_{c}]" for c in split_cams) + f"{stack}=inputs={n},"
                  f"{_fill(W, H)}[csplit_0]")
    if ("black", 0) in needed:
        fc.append(f"color=c=black:s={W}x{H}:r={fps}:d={D + 1:.4f},format=yuv420p,setsar=1[cblack_0]")
    labels = {k: (f"c{k[0]}_{k[1]}" if k[0] != "split" else "csplit_0") for k in needed}
    order = sorted(needed, key=lambda k: needed[k])
    # commands
    cmds = []
    first = needed[(segs[0]["shot"], int(segs[0].get("zoom", 0)))]
    for g in segs:
        t = max(0.0, g["start"] - t0)
        cmds.append(f"{t:.3f} streamselect@sel map {needed[(g['shot'], int(g.get('zoom', 0)))]};")
    import uuid
    tag = uuid.uuid4().hex[:8]
    cmdfile = f"cmd_{tag}.txt"
    (cache / cmdfile).write_text("\n".join(cmds) + "\n", "utf-8")
    if len(order) == 1:
        fc.append(f"[{labels[order[0]]}]null[sel]")
    else:
        fc.append(f"[{labels[order[0]]}]sendcmd=f={cmdfile}[sc0]")
        ins = "[sc0]" + "".join(f"[{labels[k]}]" for k in order[1:])
        fc.append(f"{ins}streamselect@sel=inputs={len(order)}:map={first}[sel]")
    vlast = "sel"
    if s.get("video_off"):  # video track hidden on the timeline: black picture, subtitles/graphics on top
        fc.append("[sel]drawbox=x=0:y=0:w=iw:h=ih:c=black:t=fill[sblk]")
        vlast = "sblk"
    subs_on = bool(with_subs and s.get("sub_enabled") and p.get("subtitles"))
    if subs_on or graphics.ass_events(p, W, H, t0, t1):
        fdir = cache / "fonts"
        if not fdir.exists() or len(list(fdir.glob("*.ttf"))) < len(list(FONTS.glob("*.ttf"))):
            shutil.copytree(FONTS, fdir, dirs_exist_ok=True)
        from . import fonts as _fonts
        _fonts.copy_to(fdir)  # fonts the user installed (Google Fonts / own files)
        assfile = f"subs_{tag}.ass"
        (cache / assfile).write_text(subtitles.to_ass(p, W, H, t0, t1, include_subs=subs_on), "utf-8")
        fc.append(media.ass_layer(assfile, W, H, fps, D, vlast, "vs"))  # the ass filter reads the file as written (the subtitles filter re-wraps lines)
        vlast = "vs"
    nxt = len(in_idx)
    if audio:
        mix = cache / "mix.wav"
        ai = nxt
        args += ["-ss", f"{t0:.4f}", "-t", f"{D:.4f}", "-i", str(mix)]
        af = loudness.chain(mix, s, t0, D)
        fc.append(f"[{ai}:a]{af},apad,atrim=0:{D:.4f}[aud]")
        nxt = ai + 1
    logo = s.get("logo_file") if logo else None
    lpath = store.path(p["id"], logo) if logo else None
    lf = graphics.logo_filter(p, W, H, vlast, nxt, "vlogo") if lpath and lpath.exists() else None
    if lf:
        args += ["-i", str(lpath)]
        fc.append(lf)
        vlast = "vlogo"
        nxt += 1
    fc.append(f"[{vlast}]trim=0:{D:.4f},setpts=PTS-STARTPTS[vmain]")
    vout, aout = "vmain", "aud"
    if audio and with_intro and s.get("intro_file"):
        ipath = store.path(p["id"], s["intro_file"])
        if ipath.exists():
            info = media.probe(ipath)
            ii = nxt
            args += ["-i", str(ipath)]
            fc.append(f"[{ii}:v]{_fill(W, H)},fps={fps},format=yuv420p[iv]")
            if info["audio"]:
                fc.append(f"[{ii}:a]aformat=channel_layouts=stereo,aresample=48000[ia]")
            else:
                args += ["-f", "lavfi", "-t", f"{info['duration']:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
                fc.append(f"[{ii + 1}:a]anull[ia]")
            fc.append("[iv][ia][vmain][aud]concat=n=2:v=1:a=1[vc][ac]")
            vout, aout = "vc", "ac"
            D += info["duration"]
    script = f"graph_{tag}.txt"
    (cache / script).write_text(";\n".join(fc), "utf-8")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    amap = ["-map", f"[{aout}]", "-c:a", "aac", "-b:a", "192k"] if audio else ["-an"]
    pre = args + media.filter_script_args(script) + ["-map", f"[{vout}]"] + amap + ["-t", f"{D:.4f}"]
    post = ["-r", str(fps), "-movflags", "+faststart", str(out_path)]
    try:
        if preset == "ultrafast":  # an intermediate piece of the timeline render: fast and near lossless
            media.run_ffmpeg(pre + ["-c:v", "libx264", "-preset", preset, "-crf", str(crf), "-pix_fmt", "yuv420p"] + media.COLOR_ARGS + post,
                             D, progress, cwd=str(cache), cancel=cancel)
        else:
            media.encode(pre, post, s.get("render_speed") or "auto", crf, D, progress, cwd=str(cache), cancel=cancel)
    finally:  # the render's own script files: they piled up in the cache by the hundred
        for f in (script, f"cmd_{tag}.txt", f"subs_{tag}.ass"):
            store.unlink((cache / f))
    return out_path
