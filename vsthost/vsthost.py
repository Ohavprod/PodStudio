"""PodStudio VST host: runs VST3 (and, on a Mac, Audio Unit) plugins for PodStudio.

A separate program. PodStudio starts it and talks to it only through files:
  PodStudioVST probe  job.json  -> names of the plugins inside a plugin file
  PodStudioVST render job.json  -> an audio file through a chain of plugins, to a WAV (progress "P 0.42" lines)
  PodStudioVST edit   job.json  -> the window of one plugin of a chain. While control.json says play, the channel
                                   plays through the whole chain to the speakers, so every change is heard live.
                                   When the window closes, every plugin's settings go to result.json
Errors: a last line "ERR <message>" and exit code 2.

Copyright (C) 2026 PodStudio.
This program is free software: you can redistribute it and/or modify it under the terms of the GNU General
Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option)
any later version. It uses pedalboard (https://github.com/spotify/pedalboard, GPL v3). This program is distributed
WITHOUT ANY WARRANTY; see the GNU General Public License (LICENSE.txt next to this file) for details.
"""
import base64, json, subprocess, sys, threading, time
from pathlib import Path

VERSION = "1.0"
SR = 48000


def _b64(b):
    return base64.b64encode(bytes(b)).decode("ascii") if b else None


def _load(it):
    import pedalboard
    if it["path"].startswith("builtin:"):  # tests: pedalboard's own effects, "builtin:Gain?gain_db=6"
        name, _, q = it["path"][8:].partition("?")
        args = dict(kv.split("=") for kv in q.split("&") if kv)
        return getattr(pedalboard, name)(**{k: float(v) for k, v in args.items()})
    kw = {"plugin_name": it["plugin"]} if it.get("plugin") else {}
    pl = pedalboard.load_plugin(it["path"], **kw)
    if it.get("state"):
        try:
            pl.raw_state = base64.b64decode(it["state"])
        except Exception as e:
            print("state:", e, flush=True)
    return pl


def _decoder(ff, src, pre, chans, sr, t0=0.0):
    cmd = [ff, "-v", "error"] + (["-ss", f"{t0:.3f}"] if t0 > 0 else []) + \
          ["-i", src, "-vn", "-af", f"{pre},aresample={sr}", "-ac", str(chans), "-ar", str(sr), "-f", "f32le", "-"]
    return subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            **({"creationflags": 0x08000000} if sys.platform == "win32" else {}))


def _fit(y, chans):
    """Plugin output (channels x n) -> `chans` channels."""
    import numpy as np
    if y.ndim == 1:
        y = y[None, :]
    if y.shape[0] == chans:
        return y
    if chans == 1:
        return y.mean(0, keepdims=True)
    if y.shape[0] == 1:
        return np.repeat(y, chans, 0)
    return y[:chans]


def _run(plugins, x, sr, chans):
    for pl in plugins:
        x = _fit(pl.process(x, sr, buffer_size=4096, reset=False), chans)
        if x.shape[1] == 0:
            break
    return x


def h_probe(j):
    import pedalboard
    p = j["path"]
    names = []
    if p.lower().endswith(".vst3"):
        try:
            names = list(pedalboard.VST3Plugin.get_plugin_names_for_file(p))
        except Exception as e:
            print("names:", e, flush=True)
    elif sys.platform == "darwin" and p.lower().endswith(".component"):
        try:
            names = list(pedalboard.AudioUnitPlugin.get_plugin_names_for_file(p))
        except Exception as e:
            print("names:", e, flush=True)
    res = {"names": names}
    try:  # load the first one: proves it works, and gives its real name and maker
        pl = _load({"path": p, "plugin": names[0] if len(names) > 1 else None})
        res.update(name=getattr(pl, "name", "") or "", vendor=getattr(pl, "manufacturer_name", "") or "",
                   effect=bool(getattr(pl, "is_effect", True)), instrument=bool(getattr(pl, "is_instrument", False)))
    except Exception as e:
        if not names:
            raise RuntimeError(f"הפלאגין לא נטען: {e}")
    Path(j["out"]).write_text(json.dumps(res, ensure_ascii=False), "utf-8")


def h_render(j):
    import numpy as np
    import soundfile as sf
    plugins = [_load(it) for it in j["chain"]]
    chans, sr, block = int(j["chans"]), SR, SR * 2
    total_est = max(1, int(float(j.get("dur") or 0) * sr))
    proc = _decoder(j["ffmpeg"], j["src"], j["pre"], chans, sr)
    n_in = n_out = 0
    big = total_est * chans * 4 > 3_500_000_000  # a plain WAV stops at 4 GB: long files go to RF64
    with sf.SoundFile(j["out"], "w", samplerate=sr, channels=chans, subtype="FLOAT",
                      format="RF64" if big else "WAV") as f:
        def put(y):
            nonlocal n_out
            if y.shape[1]:
                f.write(y.T)
                n_out += y.shape[1]
        while True:
            buf = proc.stdout.read(block * chans * 4)
            if not buf:
                break
            x = np.frombuffer(buf, dtype=np.float32)
            x = x[: len(x) // chans * chans].reshape(-1, chans).T.copy()
            n_in += x.shape[1]
            put(_run(plugins, x, sr, chans))
            print(f"P {min(0.99, n_in / total_est):.3f}", flush=True)
        proc.wait()
        # plugins that delay the sound (look-ahead) hold back its end: push silence until it all came out
        tail = 0
        while n_out < n_in and tail < sr * 20:
            y = _run(plugins, np.zeros((chans, sr // 2), np.float32), sr, chans)
            tail += sr // 2
            put(y[:, : max(0, n_in - n_out)])
        if n_out < n_in:
            put(np.zeros((chans, n_in - n_out), np.float32))
    print("P 1", flush=True)


def _listen(plugins, chain, j, stop, edited):
    """Play the channel through the chain (the plugins that are on) while control.json says play."""
    import numpy as np
    L = j.get("listen") or {}
    ctrl, errf = Path(j["control"]), Path(j["control"]).with_name("listen_error.txt")
    chans = int(L.get("chans") or 1)
    on = [pl for pl, it in zip(plugins, chain) if it.get("on", True) or pl is edited]
    seq, stream, dec = -1, None, None

    def stop_play():
        nonlocal stream, dec
        if stream is not None:
            try:
                stream.stop(); stream.close()
            except Exception:
                pass
            stream = None
        if dec is not None:
            dec.kill(); dec = None
        for pl in on:
            try:
                pl.reset()
            except Exception:
                pass

    while not stop.is_set():
        try:
            c = json.loads(ctrl.read_text("utf-8"))
        except Exception:
            c = {}
        if c.get("seq", 0) != seq:
            seq = c.get("seq", 0)
            stop_play()
            if c.get("play") and L.get("src"):
                try:
                    import sounddevice as sd
                    rate = SR
                    try:
                        sd.check_output_settings(samplerate=rate, channels=2)
                    except Exception:
                        rate = int(sd.query_devices(kind="output")["default_samplerate"])
                    dec = _decoder(j["ffmpeg"], L["src"], L["pre"], chans, rate, float(c.get("t") or L.get("t") or 0))
                    stream = sd.OutputStream(samplerate=rate, channels=2, dtype="float32", blocksize=1024)
                    stream.start()
                    errf.unlink(missing_ok=True)
                except Exception as e:
                    errf.write_text(f"ההאזנה לא נפתחה: {e}", "utf-8")
                    stop_play()
        if stream is not None and dec is not None:
            buf = dec.stdout.read(1024 * chans * 4)
            if not buf:
                stop_play()
                continue
            x = np.frombuffer(buf, dtype=np.float32)
            x = x[: len(x) // chans * chans].reshape(-1, chans).T.copy()
            try:
                y = _run(on, x, stream.samplerate, chans)
            except Exception as e:
                errf.write_text(f"שגיאה בהאזנה: {e}", "utf-8")
                stop_play()
                continue
            if y.shape[1]:
                y = _fit(y, 2)
                stream.write(np.ascontiguousarray(np.clip(y.T, -1, 1)))
        else:
            time.sleep(0.08)
    stop_play()


def h_edit(j):
    chain, k = j["chain"], int(j["index"])
    plugins = [_load(it) for it in chain]
    stop, close = threading.Event(), threading.Event()

    def watch():
        ctrl = Path(j["control"])
        while not stop.is_set():
            try:
                if json.loads(ctrl.read_text("utf-8")).get("close"):
                    close.set()
                    return
            except Exception:
                pass
            time.sleep(0.15)

    threading.Thread(target=watch, daemon=True).start()
    lt = None
    if j.get("listen"):
        lt = threading.Thread(target=_listen, args=(plugins, chain, j, stop, plugins[k]), daemon=True)
        lt.start()
    try:
        plugins[k].show_editor(close)
    finally:
        stop.set()
        if lt:
            lt.join(3)
    states = [{"id": it["id"], "state": _b64(pl.raw_state)} for it, pl in zip(chain, plugins)]
    Path(j["result"]).write_text(json.dumps({"states": states}), "utf-8")


def main(argv):
    """PodStudioVST <cmd> <job.json>  |  PodStudioVST version"""
    if argv and argv[0] == "version":
        import pedalboard
        print(f"PodStudio VST host {VERSION}, pedalboard {pedalboard.__version__}")
        return
    sub, job = argv[0], json.loads(Path(argv[1]).read_text("utf-8"))
    try:
        {"probe": h_probe, "render": h_render, "edit": h_edit}[sub](job)
    except BaseException as e:
        msg = str(e).replace("\n", " ")[:300] or type(e).__name__
        print("ERR " + msg, flush=True)
        sys.exit(2)
    sys.exit(0)


if __name__ == "__main__":
    main(sys.argv[1:])
