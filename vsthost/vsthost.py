"""PodStudio VST host: runs VST3, VST2 (.dll) and, on a Mac, Audio Unit plugins for PodStudio.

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
import base64, json, os, subprocess, sys, threading, time
from pathlib import Path

VERSION = "1.1"
SR = 48000


def _b64(b):
    return base64.b64encode(bytes(b)).decode("ascii") if b else None


def is_vst2(path):
    return path.lower().endswith((".dll", ".so"))


def _load(it):
    if is_vst2(it["path"]):
        pl = Vst2Plugin(it["path"])
        if it.get("state"):
            try:
                pl.raw_state = base64.b64decode(it["state"])
            except Exception as e:
                print("state:", e, flush=True)
        return pl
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


# ---------------- VST2 (.dll) ----------------
# Steinberg no longer licenses the VST2 SDK; this talks to a plugin through the binary interface every VST2
# host uses (the AEffect struct and its dispatcher), with ctypes. The plugin's window is a plain Win32 window.

def _vst2_types():
    import ctypes as C
    global _V2
    if "_V2" in globals():
        return _V2
    ip = C.c_ssize_t
    disp = C.CFUNCTYPE(ip, C.c_void_p, C.c_int32, C.c_int32, ip, C.c_void_p, C.c_float)
    proc = C.CFUNCTYPE(None, C.c_void_p, C.POINTER(C.POINTER(C.c_float)), C.POINTER(C.POINTER(C.c_float)), C.c_int32)
    setp = C.CFUNCTYPE(None, C.c_void_p, C.c_int32, C.c_float)
    getp = C.CFUNCTYPE(C.c_float, C.c_void_p, C.c_int32)

    class AEffect(C.Structure):
        _fields_ = [("magic", C.c_int32), ("dispatcher", disp), ("process", proc), ("setParameter", setp),
                    ("getParameter", getp), ("numPrograms", C.c_int32), ("numParams", C.c_int32),
                    ("numInputs", C.c_int32), ("numOutputs", C.c_int32), ("flags", C.c_int32),
                    ("resvd1", ip), ("resvd2", ip), ("initialDelay", C.c_int32), ("realQualities", C.c_int32),
                    ("offQualities", C.c_int32), ("ioRatio", C.c_float), ("object", C.c_void_p),
                    ("user", C.c_void_p), ("uniqueID", C.c_int32), ("version", C.c_int32),
                    ("processReplacing", proc), ("processDoubleReplacing", C.c_void_p), ("future", C.c_char * 56)]

    class ERect(C.Structure):
        _fields_ = [("top", C.c_int16), ("left", C.c_int16), ("bottom", C.c_int16), ("right", C.c_int16)]

    master = C.CFUNCTYPE(ip, C.c_void_p, C.c_int32, C.c_int32, ip, C.c_void_p, C.c_float)
    _V2 = {"AEffect": AEffect, "ERect": ERect, "master": master, "C": C}
    return _V2


_V2_PLUGINS = {}   # AEffect address -> Vst2Plugin, for the host callback
_V2_CB = None


def _v2_master(eff, op, index, value, ptr, opt):
    """Host side of the VST2 interface: what a plugin may ask its host."""
    C = _V2["C"]
    pl = _V2_PLUGINS.get(eff or 0)
    if op == 1:                       # audioMasterVersion
        return 2400
    if op == 2:                       # audioMasterCurrentId (shell plugins)
        return 0
    if op in (16, 17):                # GetSampleRate / GetBlockSize
        return int(pl.sr if op == 16 else pl.block) if pl else (SR if op == 16 else 1024)
    if op == 15:                      # audioMasterSizeWindow
        if pl and pl.on_resize:
            pl.on_resize(int(index), int(value))
        return 1
    if op in (32, 33):                # vendor / product string
        if ptr:
            C.memmove(ptr, b"PodStudio\0", 10)
        return 1
    if op == 34:                      # vendor version
        return 1
    if op == 37:                      # audioMasterCanDo
        s = C.cast(ptr, C.c_char_p).value if ptr else b""
        return 1 if s in (b"sizeWindow", b"supplyIdle", b"sendVstTimeInfo") else 0
    if op in (13, 42, 43, 44):        # IOChanged, UpdateDisplay, BeginEdit, EndEdit
        return 1
    if op == 23:                      # GetCurrentProcessLevel: 0 unknown
        return 0
    if op == 24:                      # GetAutomationState: off
        return 1
    if op == 38:                      # GetLanguage: English
        return 1
    return 0


class Vst2Plugin:
    """The same few things pedalboard's plugins offer (process, reset, raw_state, show_editor, name)."""
    MAGIC = 0x56737450  # 'VstP'

    def __init__(self, path):
        global _V2_CB
        T = _vst2_types()
        C = T["C"]
        if _V2_CB is None:
            _V2_CB = T["master"](_v2_master)
        path = os.path.abspath(path)
        try:
            if sys.platform == "win32":
                try:  # libraries the plugin ships next to itself
                    self._dlldir = os.add_dll_directory(os.path.dirname(path))
                except OSError:
                    pass
            self.lib = C.WinDLL(path) if sys.platform == "win32" else C.CDLL(path)
        except OSError as e:
            raise RuntimeError(f"הקובץ לא נטען ({e}). אולי זה פלאגין של 32 ביט")
        entry = None
        for name in ("VSTPluginMain", "main", "main_macho"):
            try:
                entry = getattr(self.lib, name)
                break
            except AttributeError:
                pass
        if entry is None:
            raise RuntimeError("זה לא פלאגין VST2 (אין בו VSTPluginMain)")
        entry.restype = C.c_void_p
        entry.argtypes = [T["master"]]
        p = entry(_V2_CB)
        if not p:
            raise RuntimeError("הפלאגין לא נפתח")
        self.ptr = p
        self.e = C.cast(p, C.POINTER(T["AEffect"])).contents
        if self.e.magic != self.MAGIC:
            raise RuntimeError("זה לא פלאגין VST2")
        self.sr, self.block, self.on_resize, self._drop, self._keep = float(SR), 1024, None, 0, []
        _V2_PLUGINS[p] = self
        self.d(0)                                     # effOpen
        self._setup(SR, 1024)
        self.name = self._str(45) or self._str(48) or Path(path).stem   # effGetEffectName / ProductString
        self.manufacturer_name = self._str(47)
        self.is_instrument = bool(self.e.flags & (1 << 8))
        self.is_effect = not self.is_instrument
        self.reported_latency_samples = int(self.e.initialDelay)

    def d(self, op, index=0, value=0, ptr=None, opt=0.0):
        return self.e.dispatcher(self.ptr, op, index, value, ptr, opt)

    def _str(self, op):
        C = _V2["C"]
        buf = C.create_string_buffer(256)
        try:
            self.d(op, 0, 0, C.cast(buf, C.c_void_p))
        except Exception:
            return ""
        return buf.value.decode("utf-8", "replace").strip()

    def _setup(self, sr, block):
        self.d(12, 0, 0)                              # effMainsChanged: suspend
        self.d(10, 0, 0, None, float(sr))             # effSetSampleRate
        self.d(11, 0, int(block))                     # effSetBlockSize
        self.d(12, 0, 1)                              # resume
        self.d(71)                                    # effStartProcess
        self.sr, self.block = float(sr), int(block)
        self._drop = int(self.e.initialDelay)

    def reset(self):
        self.d(72)                                    # effStopProcess
        self._setup(self.sr, self.block)

    def process(self, x, sample_rate, buffer_size=1024, reset=True):
        """x: channels x n float32 -> channels x m (m < n at first: the plugin's own delay is taken out)."""
        import numpy as np
        C = _V2["C"]
        x = np.asarray(x, dtype=np.float32)
        if x.ndim == 1:
            x = x[None, :]
        if reset or abs(sample_rate - self.sr) > 0.5:
            self.d(72)
            self._setup(sample_rate, self.block)
        chans, n = x.shape
        ni, no = max(0, self.e.numInputs), max(1, self.e.numOutputs)
        B = self.block
        ins = [np.zeros(B, np.float32) for _ in range(max(ni, 1))]
        outs = [np.zeros(B, np.float32) for _ in range(no)]
        P = C.POINTER(C.c_float)
        ip = (P * len(ins))(*[a.ctypes.data_as(P) for a in ins])
        op = (P * len(outs))(*[a.ctypes.data_as(P) for a in outs])
        res = np.zeros((chans, n), np.float32)
        replacing = bool(self.e.flags & (1 << 4))
        for s in range(0, n, B):
            k = min(B, n - s)
            for i in range(len(ins)):
                ins[i][:k] = x[i % chans, s:s + k] if ni else 0
                ins[i][k:] = 0
            for o in outs:
                o[:] = 0
            (self.e.processReplacing if replacing else self.e.process)(self.ptr, ip, op, k)
            if chans == 1:
                res[0, s:s + k] = outs[0][:k] if no == 1 else (outs[0][:k] + outs[1][:k]) * 0.5
            else:
                for c in range(chans):
                    res[c, s:s + k] = outs[min(c, no - 1)][:k]
        if self._drop:  # look-ahead plugins: the start comes out late, drop it so the sound stays in place
            cut = min(self._drop, n)
            self._drop -= cut
            res = res[:, cut:]
        return res

    @property
    def raw_state(self):
        import struct
        C = _V2["C"]
        if self.e.flags & (1 << 5):                   # effFlagsProgramChunks: the plugin's own saved data
            p = C.c_void_p()
            size = self.d(23, 0, 0, C.byref(p))       # effGetChunk (bank)
            if size > 0 and p.value:
                return b"V2C1" + C.string_at(p.value, size)
        vals = [self.e.getParameter(self.ptr, i) for i in range(self.e.numParams)]
        return b"V2P1" + struct.pack(f"<{len(vals)}f", *vals)

    @raw_state.setter
    def raw_state(self, b):
        import struct
        C = _V2["C"]
        b = bytes(b)
        if b[:4] == b"V2C1":
            data = C.create_string_buffer(b[4:], len(b) - 4)
            self._keep = [data]
            self.d(24, 0, len(b) - 4, C.cast(data, C.c_void_p))   # effSetChunk (bank)
        elif b[:4] == b"V2P1":
            vals = struct.unpack(f"<{(len(b) - 4) // 4}f", b[4:])
            for i, v in enumerate(vals[: self.e.numParams]):
                self.e.setParameter(self.ptr, i, v)

    def show_editor(self, close_event):
        if not self.e.flags & 1:
            raise RuntimeError("לפלאגין הזה אין חלון הגדרות")
        if sys.platform != "win32":
            raise RuntimeError("החלון של פלאגין VST2 נפתח רק ב-Windows")
        _win32_editor(self, close_event)

    def close(self):
        try:
            self.d(72); self.d(12, 0, 0); self.d(1)   # stop, suspend, effClose
        except Exception:
            pass
        _V2_PLUGINS.pop(self.ptr, None)


def _win32_editor(pl, close_event):
    """A window for the plugin's editor; runs the message loop until it is closed (or close_event is set)."""
    import ctypes as C
    from ctypes import wintypes as W
    u32, k32 = C.WinDLL("user32", use_last_error=True), C.WinDLL("kernel32")
    LRESULT = C.c_ssize_t
    WNDPROC = C.WINFUNCTYPE(LRESULT, W.HWND, W.UINT, W.WPARAM, W.LPARAM)
    u32.DefWindowProcW.restype = LRESULT
    u32.DefWindowProcW.argtypes = [W.HWND, W.UINT, W.WPARAM, W.LPARAM]
    u32.CreateWindowExW.restype = W.HWND
    u32.CreateWindowExW.argtypes = [W.DWORD, W.LPCWSTR, W.LPCWSTR, W.DWORD, C.c_int, C.c_int, C.c_int, C.c_int,
                                    W.HWND, W.HMENU, W.HINSTANCE, W.LPVOID]
    k32.GetModuleHandleW.restype = W.HMODULE
    k32.GetModuleHandleW.argtypes = [W.LPCWSTR]
    # 64-bit handles: every call needs its argument types, or ctypes passes them as 32-bit ints
    for name, res, args in (
            ("ShowWindow", W.BOOL, [W.HWND, C.c_int]), ("SetForegroundWindow", W.BOOL, [W.HWND]),
            ("SetWindowPos", W.BOOL, [W.HWND, W.HWND, C.c_int, C.c_int, C.c_int, C.c_int, W.UINT]),
            ("PeekMessageW", W.BOOL, [C.c_void_p, W.HWND, W.UINT, W.UINT, W.UINT]),
            ("TranslateMessage", W.BOOL, [C.c_void_p]), ("DispatchMessageW", LRESULT, [C.c_void_p]),
            ("DestroyWindow", W.BOOL, [W.HWND]), ("UnregisterClassW", W.BOOL, [W.LPCWSTR, W.HINSTANCE]),
            ("RegisterClassW", W.ATOM, [C.c_void_p]), ("LoadCursorW", W.HANDLE, [W.HINSTANCE, C.c_void_p]),
            ("AdjustWindowRectEx", W.BOOL, [C.c_void_p, W.DWORD, W.BOOL, W.DWORD])):
        fn = getattr(u32, name)
        fn.restype, fn.argtypes = res, args

    class WNDCLASSW(C.Structure):
        _fields_ = [("style", W.UINT), ("lpfnWndProc", WNDPROC), ("cbClsExtra", C.c_int), ("cbWndExtra", C.c_int),
                    ("hInstance", W.HINSTANCE), ("hIcon", W.HICON), ("hCursor", W.HANDLE), ("hbrBackground", W.HBRUSH),
                    ("lpszMenuName", W.LPCWSTR), ("lpszClassName", W.LPCWSTR)]

    state = {"open": True}

    def proc(h, msg, wp, lp):
        if msg == 0x0010:          # WM_CLOSE
            state["open"] = False
            return 0
        return u32.DefWindowProcW(h, msg, wp, lp)

    wndproc = WNDPROC(proc)
    hinst = k32.GetModuleHandleW(None)
    cls = "PodStudioVst2Editor"
    wc = WNDCLASSW(0, wndproc, 0, 0, hinst, None, u32.LoadCursorW(None, C.c_void_p(32512)), None, None, cls)
    u32.RegisterClassW(C.byref(wc))
    style = 0x00C00000 | 0x00080000 | 0x00020000   # WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX

    def outer(w, h):
        r = W.RECT(0, 0, w, h)
        u32.AdjustWindowRectEx(C.byref(r), style, False, 0)
        return r.right - r.left, r.bottom - r.top

    def rect():
        T = _V2
        p = C.POINTER(T["ERect"])()
        pl.d(13, 0, 0, C.byref(p))                    # effEditGetRect
        if p:
            r = p.contents
            return max(100, r.right - r.left), max(60, r.bottom - r.top)
        return 640, 400

    w, h = rect()
    ow, oh = outer(w, h)
    hwnd = u32.CreateWindowExW(0x00000008, cls, pl.name, style, 120, 120, ow, oh, None, None, hinst, None)  # TOPMOST
    if not hwnd:
        raise RuntimeError("חלון הפלאגין לא נפתח")
    pl.on_resize = lambda W_, H_: u32.SetWindowPos(hwnd, None, 0, 0, *outer(W_, H_), 0x0002 | 0x0004)
    pl.d(14, 0, 0, C.c_void_p(hwnd))                  # effEditOpen
    w2, h2 = rect()                                   # many plugins know their size only once open
    if (w2, h2) != (w, h):
        pl.on_resize(w2, h2)
    u32.ShowWindow(hwnd, 5)
    u32.SetForegroundWindow(hwnd)
    u32.SetWindowPos(hwnd, W.HWND(-2 & (2 ** (8 * C.sizeof(C.c_void_p)) - 1)), 0, 0, 0, 0, 0x0001 | 0x0002)   # not topmost any more, just in front
    msg = W.MSG()
    try:
        while state["open"] and not (close_event and close_event.is_set()):
            while u32.PeekMessageW(C.byref(msg), None, 0, 0, 1):   # PM_REMOVE
                u32.TranslateMessage(C.byref(msg))
                u32.DispatchMessageW(C.byref(msg))
            pl.d(19)                                  # effEditIdle
            time.sleep(0.015)
    finally:
        pl.d(15)                                      # effEditClose
        pl.on_resize = None
        u32.DestroyWindow(hwnd)
        u32.UnregisterClassW(cls, hinst)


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
    p = j["path"]
    if is_vst2(p):
        pl = Vst2Plugin(p)
        res = {"names": [], "name": pl.name, "vendor": pl.manufacturer_name, "effect": pl.is_effect,
               "instrument": pl.is_instrument, "editor": bool(pl.e.flags & 1)}
        pl.close()
        Path(j["out"]).write_text(json.dumps(res, ensure_ascii=False), "utf-8")
        return
    import pedalboard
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
    """PodStudioVST <cmd> <job.json>  |  PodStudioVST version  |  PodStudioVST --script newer/vsthost.py <cmd> ...
    --script: the installed app runs a newer copy of this file, downloaded with the app's code updates, inside
    this program (same libraries)."""
    for st in (sys.stdout, sys.stderr):  # messages are Hebrew; PodStudio reads them as UTF-8
        try:
            st.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
    if len(argv) > 2 and argv[0] == "--script" and Path(argv[1]).is_file():
        import runpy
        sys.argv = [argv[1]] + argv[2:]
        runpy.run_path(argv[1], run_name="__main__")
        return
    if argv and argv[0] == "version":
        import pedalboard
        print(f"PodStudio VST host {VERSION}, pedalboard {pedalboard.__version__}, VST2 + script")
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
