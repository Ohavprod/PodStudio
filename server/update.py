"""Self-update.

Installed app, code only: when GitHub main runs with the libraries inside this EXE, the newer code is downloaded
(packaging/livecode.py) and PodStudio restarts into it. No installer.
Installed app (PodStudio-Setup.exe), when an installer is needed: reads the latest GitHub Release of the public downloads repo
(RELEASES_REPO), downloads the new installer and runs it silently; it closes PodStudio, installs and reopens it.

From source (PodStudio.bat): updates from GitHub (Ohavprod/PodStudio, branch main).

The app folder is replaced file-by-file from the repo's zip; user data (.venv, projects in ~/PodStudio,
install logs) is never touched. If requirements.txt changed, packages are re-installed.
Run standalone:  python -m server.update   (used by PodStudio.bat before start)
"""
import hashlib, io, json, os, shutil, subprocess, sys, urllib.request, zipfile
from pathlib import Path

REPO = os.environ.get("PODSTUDIO_REPO", "Ohavprod/PodStudio")
BRANCH = os.environ.get("PODSTUDIO_BRANCH", "main")
from .appdirs import ROOT, FROZEN, CODE
RELEASES_REPO = os.environ.get("PODSTUDIO_RELEASES", "Ohavprod/PodStudio-Download")
KEEP = {".venv", ".python_path", "install_log.txt", ".git", "update.json"}
UA = {"User-Agent": "PodStudio-updater"}


def local_version():
    try:
        return (CODE / "VERSION").read_text().strip()
    except Exception:
        return "0.0.0"


def _v(s):
    try:
        return tuple(int(x) for x in s.strip().split("."))
    except Exception:
        return (0,)


def _fetch_text(path, timeout=6):
    """Read a file from the repo. GitHub API first (always fresh), raw CDN as fallback (can lag ~5 min)."""
    import base64, time as _t
    try:
        url = f"https://api.github.com/repos/{REPO}/contents/{path}?ref={BRANCH}"
        with urllib.request.urlopen(urllib.request.Request(url, headers={**UA, "Accept": "application/vnd.github+json"}),
                                    timeout=timeout) as r:
            return base64.b64decode(json.loads(r.read())["content"]).decode()
    except Exception:
        url = f"https://raw.githubusercontent.com/{REPO}/{BRANCH}/{path}?t={int(_t.time())}"
        with urllib.request.urlopen(urllib.request.Request(url, headers={**UA, "Cache-Control": "no-cache"}),
                                    timeout=timeout) as r:
            return r.read().decode()


def remote_version(timeout=6):
    return _fetch_text("VERSION", timeout).strip()


def remote_notes(timeout=6):
    try:
        return _fetch_text("CHANGELOG.md", timeout)[:3000]
    except Exception:
        return ""


def _latest_release(timeout=8):
    url = f"https://api.github.com/repos/{RELEASES_REPO}/releases/latest"
    with urllib.request.urlopen(urllib.request.Request(url, headers={**UA, "Accept": "application/vnd.github+json"}),
                                timeout=timeout) as r:
        rel = json.loads(r.read())
    asset = next((a for a in rel.get("assets", []) if a["name"].lower().endswith(".exe")), None)
    return {"version": rel["tag_name"].lstrip("vV"), "notes": (rel.get("body") or "")[:3000],
            "url": asset and asset["browser_download_url"]}


def _check_release():
    cur = local_version()
    try:
        rel = _latest_release()
    except Exception as e:
        return {"current": cur, "available": None, "update": False, "error": str(e)}
    return {"current": cur, "available": rel["version"], "update": bool(rel["url"]) and _v(rel["version"]) > _v(cur),
            "notes": rel["notes"]}


PROGRESS = {"stage": "idle", "pct": 0, "done": 0, "total": 0, "error": None, "version": None}


def _download(url, dst, timeout=60):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r, open(dst, "wb") as f:
        total = int(r.headers.get("Content-Length") or 0)
        PROGRESS.update(total=total, done=0, pct=0)
        while True:
            b = r.read(1 << 20)
            if not b:
                break
            f.write(b)
            PROGRESS["done"] += len(b)
            if total:
                PROGRESS["pct"] = min(100, int(PROGRESS["done"] * 100 / total))


def _can_write(d):
    """Can this (non-admin) process replace files in the install folder?"""
    try:
        t = Path(d) / f".write-test-{os.getpid()}"
        t.write_bytes(b"")
        t.unlink()
        return True
    except Exception:
        return False


def _apply_release(log=print):
    import tempfile
    rel = _latest_release()
    if not rel["url"]:
        raise RuntimeError("לא נמצא קובץ התקנה בגרסה החדשה")
    log("מוריד עדכון…")
    dst = Path(tempfile.gettempdir()) / f"PodStudio-Setup-{rel['version']}.exe"
    PROGRESS.update(stage="download", version=rel["version"])
    _download(rel["url"], dst)
    if dst.stat().st_size < 5_000_000:
        raise RuntimeError("קובץ העדכון לא תקין")
    # the installer waits for PodStudio to close, installs over it and starts it again (see installer.iss)
    from .appdirs import LOCAL
    logf = LOCAL / "logs" / "update-install.log"
    try:
        logf.parent.mkdir(parents=True, exist_ok=True)
    except Exception:
        pass
    args = ["/SILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/NOCLOSEAPPLICATIONS", "/UPDATE=1", f"/LOG={logf}"]
    if _can_write(Path(sys.executable).parent):
        subprocess.Popen([str(dst)] + args,
                         close_fds=True, creationflags=0x00000008 | 0x00000200)  # DETACHED_PROCESS | NEW_PROCESS_GROUP
    else:
        # installed in a protected folder (e.g. C:\Program Files): only the installer runs as administrator,
        # Windows asks once (UAC). The app itself keeps normal rights (installer.iss: runasoriginaluser).
        PROGRESS.update(stage="admin")
        import ctypes
        params = subprocess.list2cmdline(args)
        rc = ctypes.windll.shell32.ShellExecuteW(None, "runas", str(dst), params, None, 1)
        if rc <= 32:  # declined or failed: keep running this version
            PROGRESS.update(stage="install")
            raise RuntimeError("העדכון צריך אישור של Windows (הרשאות מנהל). אפשר לנסות שוב ולאשר בחלון שנפתח")
        PROGRESS.update(stage="install")
    log(f"מתקין גרסה {rel['version']}…")
    return rel["version"]


RELAUNCH = False   # set by a code update of the installed app: restart PodStudio to run the new code


def _live():
    """packaging/livecode.py (part of the installed EXE), when this EXE can take code updates from GitHub."""
    if not FROZEN:
        return None
    try:
        import livecode
        return livecode if livecode.enabled() else None
    except ImportError:
        return None


def _check_live():
    """Newer code on GitHub main that runs in this EXE (no installer needed). None: can't tell / not possible."""
    lc = _live()
    if not lc:
        return None
    try:
        rem = lc.remote(6)
    except Exception as e:
        return {"error": str(e)}
    if not lc.compatible(rem):
        return None  # main needs other libraries: that one comes as an installer
    run = os.environ.get("PODSTUDIO_LIVE")
    now = lc.key_of(rem)
    if (run and Path(run).name == now) or (not run and lc.is_builtin(rem)):
        return {"current": local_version(), "available": local_version(), "update": False}
    try:
        rv = remote_version()
    except Exception:
        rv = local_version()
    return {"current": local_version(), "available": rv, "update": True, "notes": remote_notes(), "live": True}


def check():
    if FROZEN:
        rel, live = _check_release(), _check_live()
        if live and live.get("update") and not (rel.get("update") and _v(rel["available"]) > _v(live["available"])):
            return live
        return rel
    cur = local_version()
    try:
        rem = remote_version()
    except Exception as e:
        return {"current": cur, "available": None, "update": False, "error": str(e)}
    return {"current": cur, "available": rem, "update": _v(rem) > _v(cur), "notes": remote_notes()}


def _sha(p):
    try:
        return hashlib.sha1(p.read_bytes()).hexdigest()
    except Exception:
        return None


def _apply_live(log=print):
    global RELAUNCH
    lc = _live()
    rem = lc.remote(8)
    log("מוריד עדכון…")
    PROGRESS.update(stage="download", total=0, done=0, pct=0)
    d = lc.download(rem, progress=lambda f: PROGRESS.update(pct=int(f * 100)))
    lc.select(d)
    RELAUNCH = True
    return lc.version_of(d) or local_version()


def apply(log=print):
    if FROZEN:
        live = _check_live()
        if live and live.get("update"):
            rel = _check_release()
            if not (rel.get("update") and _v(rel["available"]) > _v(live["available"])):
                return _apply_live(log)
        return _apply_release(log)
    url = f"https://codeload.github.com/{REPO}/zip/refs/heads/{BRANCH}"
    log("מוריד עדכון…")
    PROGRESS.update(stage="download")
    buf = io.BytesIO()
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        total = int(r.headers.get("Content-Length") or 0)
        PROGRESS.update(total=total, done=0, pct=0)
        while True:
            b = r.read(1 << 18)
            if not b:
                break
            buf.write(b)
            PROGRESS["done"] += len(b)
            if total:
                PROGRESS["pct"] = min(100, int(PROGRESS["done"] * 100 / total))
    PROGRESS.update(stage="install")
    z = zipfile.ZipFile(buf)
    prefix = z.namelist()[0].split("/")[0] + "/"
    old_req = _sha(ROOT / "requirements.txt")
    staging = ROOT / ".update_tmp"
    shutil.rmtree(staging, ignore_errors=True)
    for name in z.namelist():
        rel = name[len(prefix):]
        if not rel or rel.endswith("/") or rel.split("/")[0] in KEEP:
            continue
        dst = staging / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(z.read(name))
    if not (staging / "server" / "main.py").exists():
        shutil.rmtree(staging, ignore_errors=True)
        raise RuntimeError("קובץ העדכון לא תקין")
    for f in staging.rglob("*"):
        if f.is_file():
            dst = ROOT / f.relative_to(staging)
            dst.parent.mkdir(parents=True, exist_ok=True)
            os.replace(f, dst)
    shutil.rmtree(staging, ignore_errors=True)
    if _sha(ROOT / "requirements.txt") != old_req:
        log("מעדכן רכיבים…")
        flags = ["--user"] if (ROOT / ".python_path").exists() else []
        subprocess.run([sys.executable, "-m", "pip", "install", "-q"] + flags + ["-r", str(ROOT / "requirements.txt")])
    log(f"עודכן לגרסה {local_version()}")
    return local_version()


if __name__ == "__main__":
    if os.environ.get("PODSTUDIO_NO_UPDATE"):
        sys.exit(0)
    c = check()
    if c.get("update"):
        print(f"  New version {c['available']} (current {c['current']}) - updating...")
        try:
            apply(lambda m: None)
            print("  Updated.")
        except Exception as e:
            print("  Update failed, starting current version:", e)
    elif c.get("error"):
        print("  (Update check skipped: offline)")
