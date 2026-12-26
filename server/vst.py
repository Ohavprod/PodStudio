"""VST3 (and, on a Mac, Audio Unit) effects installed on the computer, on audio channels.

A chain is a list of plugins, in order:
  [{id, path, plugin (name inside a file that holds several, optional), name, vendor, on, state}]
  state = the plugin's own saved settings (raw_state, base64), written when its window closes.
Where chains live:
  a podcast microphone : p["audio"][i]["fx"] = {"<channel>": chain}   ("-1" = the whole file)
  an audio track       : timeline track["fx"] = chain (applies to every clip on the track)

Plugins never run inside PodStudio. A separate program, the VST host (vsthost/vsthost.py, built as
vst/PodStudioVST.exe, GPL v3 like the pedalboard library it uses), loads them; PodStudio only starts it and
exchanges files with it, as it does with ffmpeg. That also keeps PodStudio alive when a plugin crashes, and gives
the plugin window a main thread of its own. See vsthost.py for its commands.
The processed audio is cached in cache/fx/ under a hash of the source and the chain: the mix (microphones) and
the timeline sound (audio tracks) read it instead of the original, and the preview plays it too."""
import hashlib, json, os, subprocess, sys, tempfile, threading, time
from pathlib import Path

from .appdirs import FROZEN, ROOT, LOCAL, CODE

SR = 48000
EXT = (".vst3", ".component")
EXT_ANY = EXT + (".dll", ".so")


# ---------------- which plugins are installed ----------------

def host_cmd():
    """Command line of the VST host program, or None when it isn't installed."""
    if FROZEN:
        exe = ROOT.parent / "vst" / ("PodStudioVST.exe" if sys.platform == "win32" else "PodStudioVST")
        if not exe.exists():
            exe = ROOT / "vst" / exe.name
        if not exe.exists():
            return None
        script = CODE / "vsthost" / "vsthost.py"
        if CODE != ROOT and script.is_file():  # newer host code from GitHub, run by the installed host program
            return [str(exe), "--script", str(script)]
        return [str(exe)]
    import importlib.util
    if importlib.util.find_spec("pedalboard") is None:
        return None
    return [sys.executable, str(ROOT / "vsthost" / "vsthost.py")]


def available():
    return host_cmd() is not None


def _cfg_path():
    return LOCAL / "vst.json"


def _cfg():
    try:
        return json.loads(_cfg_path().read_text("utf-8"))
    except Exception:
        return {}


def _save_cfg(c):
    try:
        _cfg_path().parent.mkdir(parents=True, exist_ok=True)
        _cfg_path().write_text(json.dumps(c, ensure_ascii=False, indent=1), "utf-8")
    except Exception as e:
        print("vst cfg:", e)


def default_dirs():
    h = Path.home()
    if sys.platform == "win32":
        out = []
        for v in ("CommonProgramW6432", "CommonProgramFiles"):
            if os.environ.get(v):
                out.append(Path(os.environ[v]) / "VST3")
        if os.environ.get("LOCALAPPDATA"):
            out.append(Path(os.environ["LOCALAPPDATA"]) / "Programs" / "Common" / "VST3")
    elif sys.platform == "darwin":
        out = [Path("/Library/Audio/Plug-Ins/VST3"), h / "Library/Audio/Plug-Ins/VST3",
               Path("/Library/Audio/Plug-Ins/Components"), h / "Library/Audio/Plug-Ins/Components"]
    else:
        out = [h / ".vst3", Path("/usr/lib/vst3"), Path("/usr/local/lib/vst3")]
    seen, res = set(), []
    for d in out:
        k = str(d).lower()
        if k not in seen:
            seen.add(k); res.append(d)
    return res


def dirs():
    return default_dirs() + vst2_dirs() + [Path(d) for d in _cfg().get("dirs", [])]


def add_dir(d):
    c = _cfg()
    ds = c.setdefault("dirs", [])
    if d and d not in ds and Path(d).is_dir():
        ds.append(d)
    c.pop("cache", None)
    _save_cfg(c)


def remove_dir(d):
    c = _cfg()
    c["dirs"] = [x for x in c.get("dirs", []) if x != d]
    c.pop("cache", None)
    _save_cfg(c)


def vst2_dirs():
    """Usual VST2 folders (+ the one in the registry that installers use)."""
    out = []
    if sys.platform == "win32":
        for v in ("ProgramW6432", "ProgramFiles"):
            base = os.environ.get(v)
            if base:
                for sub in ("VSTPlugins", "Steinberg/VSTPlugins", "Common Files/VST2", "Common Files/Steinberg/VST2",
                            "VstPlugins", "Vstplugins64"):
                    out.append(Path(base) / sub)
        try:
            import winreg
            for hive in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
                try:
                    with winreg.OpenKey(hive, r"SOFTWARE\VST") as k:
                        out.append(Path(winreg.QueryValueEx(k, "VSTPluginsPath")[0]))
                except OSError:
                    pass
        except ImportError:
            pass
    elif sys.platform.startswith("linux"):
        out = [Path.home() / ".vst", Path("/usr/lib/vst"), Path("/usr/local/lib/vst")]
    seen, res = set(), []
    for d in out:
        k = str(d).lower().rstrip("\\/")
        if k not in seen:
            seen.add(k); res.append(d)
    return res


def pe_vst2(path):
    """Without loading it: is this .dll a VST2 plugin, and for which CPU? -> "x64" | "x86" | None.
    Reads the PE headers and the export table, looking for VSTPluginMain (or the old "main")."""
    import struct
    try:
        with open(path, "rb") as f:
            h = f.read(4096)
            if h[:2] != b"MZ":
                return None
            pe = struct.unpack_from("<I", h, 0x3C)[0]
            f.seek(pe)
            hdr = f.read(24 + 240)
            if hdr[:4] != b"PE\0\0":
                return None
            machine, nsec = struct.unpack_from("<HH", hdr, 4)
            optsize = struct.unpack_from("<H", hdr, 20)[0]
            f.seek(pe + 24)
            opt = f.read(optsize)
            magic = struct.unpack_from("<H", opt, 0)[0]
            dd = 112 if magic == 0x20B else 96
            if len(opt) < dd + 8:
                return None
            exp_rva, exp_size = struct.unpack_from("<II", opt, dd)
            if not exp_rva:
                return None
            f.seek(pe + 24 + optsize)
            secs = [struct.unpack_from("<IIII", f.read(40), 8) for _ in range(nsec)]  # vsize, va, rawsize, rawptr

            def off(rva):
                for vs, va, rs, rp in secs:
                    if va <= rva < va + max(vs, rs):
                        return rva - va + rp
                return None
            o = off(exp_rva)
            if o is None:
                return None
            f.seek(o)
            ed = f.read(40)
            nnames, names_rva = struct.unpack_from("<I", ed, 24)[0], struct.unpack_from("<I", ed, 32)[0]
            if not nnames or nnames > 20000:
                return None
            f.seek(off(names_rva))
            rvas = struct.unpack(f"<{nnames}I", f.read(4 * nnames))
            found = False
            for r in rvas:
                o = off(r)
                if o is None:
                    continue
                f.seek(o)
                nm = f.read(32).split(b"\0", 1)[0]
                if nm in (b"VSTPluginMain", b"main"):
                    found = True
                    break
            if not found:
                return None
            return {0x8664: "x64", 0x14C: "x86", 0xAA64: "arm64"}.get(machine, "?")
    except (OSError, struct.error, TypeError, ValueError):
        return None


def scan(force=False):
    """[{path, name, vendor, fmt}] of the plugins in the plugin folders: VST3 (and AU on a Mac) by name, VST2 .dll
    files checked by their headers. Files are only listed, never loaded here (loading runs a plugin's own code:
    that happens in the VST host program, when a plugin is added)."""
    c = _cfg()
    if not force and c.get("cache") and "vst2_32" in c["cache"]:
        return c["cache"]
    out, seen, n32 = [], set(), 0
    win, lin = sys.platform == "win32", sys.platform.startswith("linux")
    v2ext = ".dll" if win else (".so" if lin else None)
    custom = [Path(d) for d in _cfg().get("dirs", [])]
    roots = [(d, "3") for d in default_dirs()] + [(d, "2") for d in vst2_dirs()] + [(d, "32") for d in custom]
    for root, kinds in roots:
        if not root.is_dir():
            continue
        for cur, ds, fs in os.walk(root):
            cur = Path(cur)
            for name in list(ds) + fs:
                low = name.lower()
                if low.endswith(EXT) and "3" in kinds:
                    fmt = "AU" if low.endswith(".component") else "VST3"
                    if name in ds:
                        ds.remove(name)  # a bundle folder: the plugin itself, don't look inside
                elif v2ext and low.endswith(v2ext) and "2" in kinds and name in fs:
                    cpu = pe_vst2(cur / name) if win else "x64"
                    if cpu is None:
                        continue  # a helper library, not a plugin
                    if cpu != "x64":
                        n32 += 1  # a 32-bit plugin can't load in a 64-bit program
                        continue
                    fmt = "VST2"
                else:
                    continue
                f = cur / name
                k = str(f).lower()
                if k in seen:
                    continue
                seen.add(k)
                rel = f.relative_to(root).parts
                out.append({"path": str(f), "name": Path(name).stem, "vendor": rel[0] if len(rel) > 1 else "",
                            "fmt": fmt})
    out.sort(key=lambda x: (x["name"].lower(), x["fmt"] != "VST3", x["vendor"].lower()))
    c["cache"] = {"time": time.time(), "plugins": out, "vst2_32": n32}
    _save_cfg(c)
    return c["cache"]


# ---------------- chains ----------------

def active(chain):
    return [it for it in (chain or []) if it.get("on", True) and it.get("path")]


def chain_key(chain):
    a = [[it["path"], it.get("plugin") or "", it.get("state") or ""] for it in active(chain)]
    return hashlib.sha1(json.dumps(a).encode()).hexdigest()[:16] if a else ""


def mic_chain(a, ch):
    return (a.get("fx") or {}).get(str(ch))


# ---------------- the helper process ----------------

def _helper(sub, job):
    return host_cmd() + [sub, str(job)], None


def _job_file(d):
    fd, f = tempfile.mkstemp(suffix=".json", prefix="vst_")
    os.close(fd)
    Path(f).write_text(json.dumps(d, ensure_ascii=False), "utf-8")
    return Path(f)


def _err_text(out):
    lines = [l for l in (out or "").splitlines() if l.startswith("ERR ")]
    return lines[-1][4:] if lines else ""


def probe(path):
    """{"names": [...]} of the plugins in a file (a "shell" such as WaveShell holds many), or {"error"}."""
    if not available():
        return {"error": "רכיב ה-VST לא מותקן. מעדכנים את PodStudio (או מריצים שוב את install.bat)"}
    fd, out = tempfile.mkstemp(suffix=".json", prefix="vst_")
    os.close(fd)  # an open handle here locks the file on Windows (the helper can't write it, unlink fails)
    out = Path(out)
    job = _job_file({"path": path, "out": str(out)})
    cmd = None
    try:
        cmd, cwd = _helper("probe", job)
        from . import media
        r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace",
                           timeout=180, **media.NOWIN)
        try:
            res = json.loads(out.read_text("utf-8"))
        except Exception:
            res = {"error": _err_text(r.stdout + r.stderr) or "הפלאגין לא נטען (ייתכן שהוא קרס)"}
        return res
    except subprocess.TimeoutExpired:
        return {"error": "הפלאגין לא הגיב (טעינה ארוכה מדי)"}
    except OSError as e:  # the host program couldn't start: missing, or blocked by an antivirus
        print("vst host:", cmd, e)
        return {"error": f"לא הצלחתי להפעיל את רכיב ה-VST (PodStudioVST.exe): {e}. "
                         "אם יש אנטי-וירוס, בודקים שהוא לא חסם או העביר להסגר את הקובץ"}
    finally:
        _rm(job); _rm(out)


def _rm(f):
    from . import store
    store.unlink(f)


_LOCKS = {}
_LK = threading.Lock()


def _src_sig(src):
    st = Path(src).stat()
    return f"{src}|{st.st_size}|{int(st.st_mtime)}"


def fx_paths(p_id, src, pre, chans, chain):
    """(wav, m4a) cache paths of `src` through `chain` (pre: ffmpeg filter that picks the channels)."""
    from . import store
    h = hashlib.sha1(f"{_src_sig(src)}|{pre}|{chans}|{chain_key(chain)}".encode()).hexdigest()[:20]
    d = store.path(p_id, "cache", "fx")
    return d / f"{h}.wav", d / f"{h}.m4a"


def ready(p_id, src, pre, chans, chain):
    try:
        w, _ = fx_paths(p_id, src, pre, chans, chain)
    except OSError:
        return None
    return w if w.exists() else None


def ensure(p_id, src, pre, chans, chain, dur, progress=lambda f: None, preview=False, cancel=None):
    """Render `src` through the chain (cached). Returns the WAV (48 kHz float, `chans` channels)."""
    from . import media
    wav, m4a = fx_paths(p_id, src, pre, chans, chain)
    with _LK:
        lk = _LOCKS.setdefault(str(wav), threading.Lock())
    with lk:
        if not wav.exists():
            if not available():
                raise RuntimeError("רכיב ה-VST לא מותקן. מעדכנים את PodStudio (או מריצים שוב את install.bat), או מכבים את האפקטים")
            wav.parent.mkdir(parents=True, exist_ok=True)
            tmp = wav.with_name("tmp_" + wav.name)
            job = _job_file({"chain": active(chain), "src": str(src), "pre": pre, "chans": chans,
                             "out": str(tmp), "dur": dur, "ffmpeg": media.ffbin()})
            try:
                cmd, cwd = _helper("render", job)
                proc = subprocess.Popen(cmd, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                        encoding="utf-8", errors="replace", **media.NOWIN)
                log = []
                for line in proc.stdout:
                    if line.startswith("P "):
                        try:
                            progress(float(line[2:]))
                        except ValueError:
                            pass
                    else:
                        log.append(line.rstrip())
                    if cancel and cancel():
                        proc.kill()
                proc.wait()
                if proc.returncode != 0 or not tmp.exists():
                    _rm(tmp)
                    names = ", ".join(it.get("name", "?") for it in active(chain))
                    raise RuntimeError(f"האפקטים ({names}) לא רצו: " +
                                       (_err_text("\n".join(log)).rstrip(". ") or "הפלאגין קרס") +
                                       ". אפשר לכבות אותם בחלון האפקטים של הערוץ")
                os.replace(tmp, wav)
            finally:
                _rm(job)
        if preview and not m4a.exists():
            t = m4a.with_name("tmp_" + m4a.name)
            media.run_ffmpeg(["-i", str(wav), "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(t)], dur)
            os.replace(t, m4a)
    return wav


# ---------- microphones (the podcast mix) ----------

def mic_pre(path, ch):
    """(ffmpeg filter, channels) of the input of a mic chain: one channel, or the whole file."""
    from . import media
    if int(ch) >= 0:
        return f"pan=mono|c0=c{int(ch)}", 1
    fold = media.fold_filter(path)
    return (fold, 1) if fold.startswith("pan") else ("aformat=channel_layouts=stereo", 2)


def mic_jobs(p):
    """[(audio item, ch, chain)] of every mic channel with effects on."""
    out = []
    for a in p.get("audio") or []:
        for ch, chain in (a.get("fx") or {}).items():
            if active(chain):
                out.append((a, int(ch), chain))
    return out


def mic_fx(p, a, ch):
    """Processed file of a mic channel (None: no effects on it). Rendered here if missing (prepare_mics renders
    them ahead, with progress)."""
    from . import enhance
    chain = mic_chain(a, ch)
    if not active(chain):
        return None
    src = enhance.src(p, a)
    pre, n = mic_pre(src, ch)
    return ready(p["id"], src, pre, n, chain) or ensure(p["id"], src, pre, n, chain, float(a.get("duration") or 0))


def prepare_mics(p, progress=lambda f: None):
    from . import enhance
    js = mic_jobs(p)
    for k, (a, ch, chain) in enumerate(js):
        src = enhance.src(p, a)
        pre, n = mic_pre(src, ch)
        ensure(p["id"], src, pre, n, chain, float(a.get("duration") or 0),
               lambda f, k=k: progress((k + f) / len(js)))
    return len(js)


# ---------- audio tracks of the timeline ----------

def track_pre(c):
    ch = c.get("ch")
    return (f"pan=mono|c0=c{int(ch)}", 1) if ch is not None else ("aformat=channel_layouts=stereo", 2)


def track_jobs(p, tl):
    """[(key, item, pre, chans, chain)] of the files used on audio tracks that have effects."""
    from . import timeline as TL
    chains = {t["id"]: t.get("fx") for t in tl["tracks"] if active(t.get("fx"))}
    out, seen = [], set()
    for c in tl["clips"]:
        ch = chains.get(c["track"])
        if not ch or c["src"] in ("pod", "text"):
            continue
        it = TL.lib_item(p, c["src"])
        if not it or it["kind"] == "image" or not it.get("has_audio", it["kind"] == "audio"):
            continue
        pre, n = track_pre(c)
        key = f"{c['track']}|{it['id']}|{'' if c.get('ch') is None else int(c['ch'])}"
        if key not in seen:
            seen.add(key); out.append((key, it, pre, n, ch))
    return out


def clip_fx(p, tl, c, render_missing=True, cancel=None):
    """Processed file to play instead of the clip's own file (None: its track has no effects)."""
    from . import enhance, timeline as TL
    tr = next((t for t in tl["tracks"] if t["id"] == c["track"]), None)
    chain = (tr or {}).get("fx")
    if not active(chain) or c["src"] in ("pod", "text"):
        return None
    it = TL.lib_item(p, c["src"])
    if not it:
        return None
    pre, n = track_pre(c)
    src = enhance.src(p, it, cancel) if render_missing else enhance.heard(p, it)
    w = ready(p["id"], src, pre, n, chain)
    if w or not render_missing:
        return w
    return ensure(p["id"], src, pre, n, chain, float(it.get("duration") or 0), cancel=cancel)


def prepare_tracks(p, tl, progress=lambda f: None, cancel=None):
    from . import enhance
    js = track_jobs(p, tl)
    for k, (_, it, pre, n, chain) in enumerate(js):
        ensure(p["id"], enhance.src(p, it, cancel), pre, n, chain, float(it.get("duration") or 0),
               lambda f, k=k: progress((k + f) / len(js)), preview=True, cancel=cancel)
    return len(js)


def track_status(p, tl):
    """{"<track>|<item>|<ch>": "cache/fx/<h>.m4a"} for the preview: processed files that are ready."""
    from . import enhance
    out = {}
    for key, it, pre, n, chain in track_jobs(p, tl):
        try:
            w, m = fx_paths(p["id"], enhance.heard(p, it), pre, n, chain)
        except OSError:
            continue
        if w.exists() and m.exists():
            out[key] = f"cache/fx/{m.name}"
    return out


def prune(p):
    """Delete processed files no chain uses any more (each change of a plugin's settings makes a new one)."""
    from . import enhance, store, timeline as TL
    d = store.path(p["id"], "cache", "fx")
    if not d.is_dir():
        return
    keep = set()
    try:
        for a, ch, chain in mic_jobs(p):
            src = enhance.heard(p, a)
            pre, n = mic_pre(src, ch)
            keep.update(x.name for x in fx_paths(p["id"], src, pre, n, chain))
        for _, it, pre, n, chain in track_jobs(p, TL.get(p)):
            keep.update(x.name for x in fx_paths(p["id"], enhance.heard(p, it), pre, n, chain))
    except OSError:
        return  # a source file is missing: better keep everything
    for f in d.iterdir():
        if f.name not in keep and not f.name.startswith("tmp_"):
            try:
                f.unlink()
            except OSError:
                pass


# ---------- the plugin window ----------

class Editor:
    """One plugin window at a time (it belongs to a helper process)."""

    def __init__(self):
        self.proc, self.dir, self.info, self.lock = None, None, {}, threading.Lock()

    def start(self, info, chain, index, listen):
        if not available():
            raise RuntimeError("רכיב ה-VST לא מותקן. מעדכנים את PodStudio (או מריצים שוב את install.bat)")
        with self.lock:
            self.close(wait=True)
            from . import media
            d = Path(tempfile.mkdtemp(prefix="vsted_"))
            (d / "control.json").write_text(json.dumps({"play": False, "t": 0, "seq": 0}), "utf-8")
            job = {"chain": chain, "index": index, "listen": listen, "control": str(d / "control.json"),
                   "result": str(d / "result.json"), "ffmpeg": media.ffbin()}
            (d / "job.json").write_text(json.dumps(job, ensure_ascii=False), "utf-8")
            cmd, cwd = _helper("edit", d / "job.json")
            self.log = open(d / "log.txt", "w", encoding="utf-8")
            self.proc = subprocess.Popen(cmd, cwd=cwd, stdout=self.log, stderr=subprocess.STDOUT, **media.NOWIN)
            self.dir, self.seq = d, 0
            self.info = dict(info, sid=d.name, started=time.time())
            return self.status()

    def control(self, **kw):
        if not self.dir:
            return self.status()
        f = self.dir / "control.json"
        try:
            c = json.loads(f.read_text("utf-8"))
        except Exception:
            c = {}
        c.update({k: v for k, v in kw.items() if v is not None})
        self.seq += 1
        c["seq"] = self.seq
        tmp = f.with_name("control.tmp")
        tmp.write_text(json.dumps(c), "utf-8")
        os.replace(tmp, f)
        return self.status()

    def status(self):
        if not self.proc:
            return {"open": False}
        st = dict(self.info)
        try:
            c = json.loads((self.dir / "control.json").read_text("utf-8"))
            st["playing"] = bool(c.get("play"))
        except Exception:
            st["playing"] = False
        try:
            st["listen_error"] = (self.dir / "listen_error.txt").read_text("utf-8")
        except OSError:
            pass
        rc = self.proc.poll()
        st["open"] = rc is None
        if rc is not None:
            try:
                st["states"] = json.loads((self.dir / "result.json").read_text("utf-8"))["states"]
            except Exception:
                try:
                    self.log.flush()
                    st["error"] = _err_text((self.dir / "log.txt").read_text("utf-8")) or "חלון הפלאגין נסגר עם שגיאה"
                except Exception:
                    st["error"] = "חלון הפלאגין נסגר עם שגיאה"
        return st

    def close(self, wait=False):
        """Ask the window to close (its settings are kept). wait: until the helper is gone."""
        if not self.proc:
            return
        if self.proc.poll() is None:
            self.control(close=True, play=False)
            if wait:
                try:
                    self.proc.wait(10)
                except subprocess.TimeoutExpired:
                    self.proc.kill()


EDITOR = Editor()


def host_version():
    """For the build's self-test: the VST host runs and loads pedalboard."""
    cmd = host_cmd()
    if not cmd:
        raise RuntimeError("VST host missing")
    from . import media
    r = subprocess.run(cmd + ["version"], capture_output=True, text=True, timeout=120, **media.NOWIN)
    if r.returncode != 0:
        raise RuntimeError((r.stdout + r.stderr).strip()[-300:])
    return r.stdout.strip()
