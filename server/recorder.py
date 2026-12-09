"""Multichannel recording straight from the studio sound card (sounddevice / PortAudio)."""
import os, sys, threading, time, queue
import numpy as np

_err = ""
sd = None
# On Windows the sounddevice wheel ships a second PortAudio DLL with ASIO support
# (needed for pro interfaces: UAD Apollo, RME, Focusrite, Behringer XR18 ...).
if sys.platform == "win32":
    os.environ.setdefault("SD_ENABLE_ASIO", "1")
try:
    import sounddevice as sd
except Exception as e:
    _err = str(e)
    if os.environ.pop("SD_ENABLE_ASIO", None) is not None:
        try:
            import sounddevice as sd  # fall back to the non-ASIO DLL
        except Exception as e2:
            sd, _err = None, str(e2)
try:
    import soundfile as sf
except Exception as e:
    sf = None
    _err = _err or str(e)

API_RANK = {"ASIO": 0, "Core Audio": 0, "Windows WASAPI": 1, "ALSA": 1, "JACK Audio Connection Kit": 1,
            "Windows WDM-KS": 2, "Windows DirectSound": 3, "MME": 4}


class Recorder:
    def __init__(self):
        self.lock = threading.Lock()
        self.stream = None
        self.state = "idle"  # idle | monitor | recording
        self.peaks = []
        self.clips = []
        self.started = None
        self.file = None
        self.path = None
        self.q = queue.Queue()
        self.writer = None
        self.channels = []
        self.markers = []
        self.cfg = None
        self.rec_channels = []

    # ---- devices ----
    def devices(self, refresh=False):
        if sd is None:
            return {"error": "רכיב ההקלטה לא זמין: " + _err, "devices": []}
        if refresh and self.state == "idle":
            try:
                sd._terminate(); sd._initialize()
            except Exception:
                pass
        apis = sd.query_hostapis()
        out = []
        for i, d in enumerate(sd.query_devices()):
            if d["max_input_channels"] > 0:
                out.append({"index": i, "name": d["name"], "channels": d["max_input_channels"],
                            "api": apis[d["hostapi"]]["name"], "rate": int(d["default_samplerate"])})
        out.sort(key=lambda d: (API_RANK.get(d["api"], 5), -d["channels"]))
        return {"devices": out, "apis": [a["name"] for a in apis]}

    # ---- stream ----
    def _callback(self, indata, frames, t, status):
        sel = indata[:, self.channels] if self.channels else indata
        pk = np.max(np.abs(sel), axis=0)
        with self.lock:
            self.peaks = np.maximum(self.peaks * 0.85, pk) if len(self.peaks) == len(pk) else pk
            self.clips = np.maximum(self.clips, (pk >= 0.99).astype(float)) if len(self.clips) == len(pk) \
                else (pk >= 0.99).astype(float)
        if self.state == "recording":
            self.q.put(indata[:, self.rec_channels].copy())

    def _writer_loop(self):
        while self.state == "recording" or not self.q.empty():
            try:
                block = self.q.get(timeout=0.2)
            except queue.Empty:
                continue
            self.file.write(block)

    def open(self, device, channels, rate=48000):
        self.close()
        if sd is None:
            raise RuntimeError("רכיב ההקלטה לא זמין: " + _err)
        info = sd.query_devices(device)
        api = sd.query_hostapis(info["hostapi"])["name"]
        nch = max(channels) + 1 if channels else info["max_input_channels"]
        nch = min(nch, info["max_input_channels"])
        self.channels = [c for c in channels if c < nch] or list(range(nch))
        self.peaks, self.clips = np.zeros(len(self.channels)), np.zeros(len(self.channels))
        # ASIO / WASAPI only accept the rate the interface is currently set to -> try a few
        rates = []
        for r in (rate, int(info["default_samplerate"]), 48000, 44100, 96000, 88200):
            if r and r not in rates:
                rates.append(r)
        last = None
        for r in rates:
            try:
                st = sd.InputStream(device=device, channels=nch, samplerate=r, dtype="float32",
                                    blocksize=0 if api == "ASIO" else 1024, callback=self._callback)
                st.start()
                self.stream = st
                break
            except Exception as e:
                last = e
        if not self.stream:
            hint = ""
            if api == "ASIO":
                hint = " · ייתכן שתוכנה אחרת (DAW) מחזיקה את דרייבר ה-ASIO. סגור אותה ונסה שוב."
            raise RuntimeError(f"{last}{hint}")
        self.cfg = {"device": device, "channels": self.channels, "rate": int(self.stream.samplerate),
                    "name": info["name"], "api": api}
        self.state = "monitor"

    def start(self, path, record=None, subtype="PCM_24"):
        if self.state != "monitor":
            raise RuntimeError("קודם בחר כרטיס קול")
        self.path = path
        self.rec_channels = [c for c in (record or self.channels) if c in self.channels] or list(self.channels)
        self.file = sf.SoundFile(str(path), "w", samplerate=self.cfg["rate"], channels=len(self.rec_channels),
                                 subtype=subtype)
        self.markers = []
        self.started = time.time()
        self.state = "recording"
        self.writer = threading.Thread(target=self._writer_loop, daemon=True)
        self.writer.start()

    def marker(self, label=""):
        if self.state == "recording":
            self.markers.append({"t": round(time.time() - self.started, 2), "label": label})

    def stop(self):
        if self.state != "recording":
            return None
        self.state = "monitor"
        self.writer.join(timeout=5)
        self.file.close()
        res = {"path": self.path, "duration": time.time() - self.started, "markers": self.markers,
               "channels": self.rec_channels}
        self.file = None
        return res

    def close(self):
        if self.state == "recording":
            self.stop()
        if self.stream:
            try:
                self.stream.stop(); self.stream.close()
            except Exception:
                pass
        self.stream = None
        self.state = "idle"

    def status(self):
        with self.lock:
            pk = [round(float(20 * np.log10(v + 1e-6)), 1) for v in self.peaks]
            cl = [bool(v) for v in self.clips]
        return {"state": self.state, "peaks": pk, "clips": cl, "cfg": self.cfg,
                "elapsed": round(time.time() - self.started, 1) if self.state == "recording" else 0,
                "markers": self.markers}

    def reset_clips(self):
        with self.lock:
            self.clips = np.zeros(len(self.channels))


REC = Recorder()
