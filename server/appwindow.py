"""The installed app's window and lifetime (used only in the packaged Windows build).

The UI opens in its own app window (Microsoft Edge or Chrome in --app mode: no tabs, no address bar, its own
profile), with the default browser as a fallback. There is no console window, so the server quits by itself
once no PodStudio window has been open for a short while: the page pings /api/ping, and says goodbye on close.
"""
import logging, os, shutil, subprocess, sys, threading, time, webbrowser

from .appdirs import LOCAL

_last_ping = None          # time of the last ping from an open window (None = no window seen yet)
_bye_at = None             # a window said goodbye at this time
_started = time.time()
GRACE_AFTER_BYE = 8        # seconds to wait for another window (or a reload) after a goodbye
NO_PING_LIMIT = 200        # browsers ping at least once a minute even when minimised
FIRST_WINDOW_LIMIT = 180   # no window at all this long after start -> quit


def log_to_file():
    """No console in the installed app: send output to %LOCALAPPDATA%/PodStudio/logs/podstudio.log."""
    d = LOCAL / "logs"
    try:
        d.mkdir(parents=True, exist_ok=True)
        f = d / "podstudio.log"
        if f.exists() and f.stat().st_size > 5_000_000:
            os.replace(f, d / "podstudio.old.log")
        stream = open(f, "a", encoding="utf-8", buffering=1)
    except Exception:
        stream = open(os.devnull, "w")
    sys.stdout = sys.stderr = stream
    logging.basicConfig(stream=stream, level=logging.WARNING, format="%(asctime)s %(name)s %(message)s")
    print(f"\n==== PodStudio start {time.strftime('%Y-%m-%d %H:%M:%S')} ====")


def _app_path(exe):
    """Where Windows says an app is installed (App Paths in the registry), or None."""
    try:
        import winreg
        for root in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
            try:
                with winreg.OpenKey(root, rf"Software\Microsoft\Windows\CurrentVersion\App Paths\{exe}") as k:
                    p = winreg.QueryValue(k, None)
                    if p and os.path.isfile(p.strip('"')):
                        return p.strip('"')
            except OSError:
                pass
    except Exception:
        pass
    return None


def _find_app_browser():
    """Google Chrome when installed, otherwise Microsoft Edge (always on Windows 10/11)."""
    if sys.platform != "win32":
        return shutil.which("google-chrome") or shutil.which("chromium") or shutil.which("msedge")
    pf = [os.environ.get(k) for k in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA")]
    for exe, rel in (("chrome.exe", r"Google\Chrome\Application\chrome.exe"),
                     ("msedge.exe", r"Microsoft\Edge\Application\msedge.exe")):
        found = _app_path(exe) or next((os.path.join(b, rel) for b in pf if b and os.path.isfile(os.path.join(b, rel))), None)
        if found:
            return found
    return shutil.which("chrome") or shutil.which("msedge")


PREFS = LOCAL / "window.json"


def prefs():
    """Window options kept across launches: {"gpu": True|False} (hardware acceleration of the app window)."""
    try:
        import json
        return {"gpu": True, **json.loads(PREFS.read_text("utf-8"))}
    except Exception:
        return {"gpu": True}


def set_prefs(d):
    import json
    cur = prefs()
    cur.update({k: v for k, v in d.items() if k in ("gpu",)})
    PREFS.parent.mkdir(parents=True, exist_ok=True)
    PREFS.write_text(json.dumps(cur), "utf-8")
    return cur


def relaunch(url, delay=2.5):
    """Open the window again once the current one has closed (new flags need a fresh browser process)."""
    threading.Timer(delay, lambda: open_window(url)).start()


def open_window(url):
    exe = _find_app_browser()
    if exe:
        # its own profile per browser (Chrome and Edge can't share one)
        prof = LOCAL / ("window-chrome" if "chrome" in os.path.basename(exe).lower() else "window")
        try:
            prof.mkdir(parents=True, exist_ok=True)
            subprocess.Popen([exe, f"--app={url}", f"--user-data-dir={prof}", "--no-first-run",
                              "--no-default-browser-check", "--disable-background-mode",
                              "--disable-features=msEdgeStartupBoost,Translate", "--lang=he", "--start-maximized"]
                             + ([] if prefs().get("gpu", True) else ["--disable-gpu", "--disable-gpu-compositing"]),
                             close_fds=True)
            return
        except Exception as e:
            print("App window failed, using the browser:", e)
    webbrowser.open(url)


def open_if_no_window(url, wait=25):
    """After an update the old window reconnects on its own; open a new one only if none shows up."""
    t0 = time.time()
    while time.time() - t0 < wait:
        if _last_ping and _last_ping > t0:
            return
        time.sleep(1)
    open_window(url)


def ping():
    global _last_ping, _bye_at
    _last_ping, _bye_at = time.time(), None


def bye():
    global _bye_at
    _bye_at = time.time()


def busy():
    """True while a render / long job runs: never quit under it."""
    try:
        from . import main
        from .recorder import REC
        if REC.state != "idle":
            return True
        return any(j.status in ("running", "queued") for j in main.JOBS.values())
    except Exception:
        return False


def quit_now(code=0):
    threading.Timer(0.5, lambda: os._exit(code)).start()


def start_idle_watch():
    def loop():
        while True:
            time.sleep(2)
            now = time.time()
            if busy():
                continue
            if _bye_at and now - _bye_at > GRACE_AFTER_BYE and (_last_ping or 0) < _bye_at:
                os._exit(0)
            if _last_ping and now - _last_ping > NO_PING_LIMIT:
                os._exit(0)
            if not _last_ping and now - _started > FIRST_WINDOW_LIMIT:
                os._exit(0)
    threading.Thread(target=loop, daemon=True).start()
