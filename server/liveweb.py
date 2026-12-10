"""Quick UI updates for the installed app (while the GitHub repo is public).

The installed app is a built EXE, so a normal update needs a new installer. Changes that touch only the
screens (web/: HTML, JS, CSS) can arrive faster: this pulls web/ straight from GitHub main, but ONLY when the
server code on main is exactly the code this EXE was built from (same git tree hash of server/). So the
screens always match the installed server; anything else waits for the next installer.

Downloaded screens live in %LOCALAPPDATA%/PodStudio/web-live/<web tree sha>/, every file checked against its
git blob hash. If anything is wrong the app uses the screens built into the EXE.
Switch off: PODSTUDIO_LIVE_WEB=0, or LIVE_WEB = False below. A private repo answers 404, which also turns it off.
"""
import hashlib, json, os, shutil, threading, time, urllib.error, urllib.request
from pathlib import Path

from .appdirs import ROOT, LOCAL, FROZEN, CODE

LIVE_WEB = True
REPO = os.environ.get("PODSTUDIO_REPO", "Ohavprod/PodStudio")
UA = {"User-Agent": "PodStudio-liveweb"}
CHECK_EVERY = 120          # seconds; GitHub doesn't count unchanged (304) answers against its rate limit
LIVE = LOCAL / "web-live"

_built = None              # {"server": tree sha, "web": tree sha} this EXE was built from
_etag = None
_static = None             # the StaticFiles app serving "/" (its directory is switched in place)
rev = None                 # web tree sha now being served (None = the built-in screens)


def enabled():
    if CODE != ROOT:  # the whole app's code comes from GitHub already (packaging/livecode.py), screens included
        return False
    return FROZEN and LIVE_WEB and os.environ.get("PODSTUDIO_LIVE_WEB", "1") != "0" and built() is not None


def built():
    global _built
    if _built is None:
        try:
            _built = json.loads((ROOT / "tree.json").read_text("utf-8"))
        except Exception:
            _built = {}
    return _built or None


def _valid(d):
    try:
        meta = json.loads((d / ".live.json").read_text("utf-8"))
        return meta.get("server") == built()["server"] and (d / "index.html").is_file()
    except Exception:
        return False


def web_dir():
    """The folder to serve the UI from: the newest valid downloaded screens, else the built-in ones."""
    global rev
    if CODE != ROOT and (CODE / "web" / "index.html").is_file():
        rev = None
        return CODE / "web"
    if enabled():
        try:
            cur = (LIVE / "current").read_text("utf-8").strip()
            d = LIVE / cur
            if cur and cur != built().get("web") and _valid(d):
                rev = cur
                return d
        except Exception:
            pass
    rev = None
    return ROOT / "web"


def attach(static_app):
    global _static
    _static = static_app


def _switch(d):
    if _static is not None:
        _static.directory = str(d)
        _static.all_directories = [str(d)]


def _get(url, timeout=15, headers=None):
    with urllib.request.urlopen(urllib.request.Request(url, headers={**UA, **(headers or {})}), timeout=timeout) as r:
        return r.read(), r.headers


def _blob_sha(data):
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def check_once():
    """Look at GitHub main; download newer screens when they fit this EXE. Returns True if new screens are live."""
    global _etag, rev
    if not enabled():
        return False
    hdr = {"Accept": "application/vnd.github+json"}
    if _etag:
        hdr["If-None-Match"] = _etag
    try:
        data, h = _get(f"https://api.github.com/repos/{REPO}/git/trees/main", headers=hdr)
    except urllib.error.HTTPError as e:
        if e.code != 304:
            print("live web: check failed:", e.code)
        return False
    except Exception as e:
        print("live web: offline:", e)
        return False
    _etag = h.get("ETag")
    top = {e["path"]: e["sha"] for e in json.loads(data).get("tree", [])}
    srv, web = top.get("server"), top.get("web")
    if not web or srv != built()["server"]:
        return False  # server code changed on main: these screens need the next installer
    if web == (rev or built()["web"]):
        return False
    d = LIVE / web
    if not _valid(d):
        tree = json.loads(_get(f"https://api.github.com/repos/{REPO}/git/trees/{web}?recursive=1",
                               headers={"Accept": "application/vnd.github+json"})[0])
        tmp = LIVE / (web + ".tmp")
        shutil.rmtree(tmp, ignore_errors=True)
        for e in tree.get("tree", []):
            if e["type"] != "blob":
                continue
            blob = _get(f"https://raw.githubusercontent.com/{REPO}/main/web/{e['path']}?t={int(time.time())}")[0]
            if _blob_sha(blob) != e["sha"]:
                shutil.rmtree(tmp, ignore_errors=True)
                print("live web: main moved while downloading, retrying later")
                return False
            f = tmp / e["path"]
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(blob)
        (tmp / ".live.json").write_text(json.dumps({"server": srv, "web": web, "at": time.time()}), "utf-8")
        shutil.rmtree(d, ignore_errors=True)
        os.replace(tmp, d)
    (LIVE / "current").write_text(web, "utf-8")
    for old in LIVE.iterdir():  # keep the folder small
        if old.is_dir() and old.name not in (web, rev):
            shutil.rmtree(old, ignore_errors=True)
    rev = web
    _switch(d)
    print("live web: now serving screens", web[:8])
    return True


def start(first_wait=4.0):
    """Check now (waiting up to first_wait seconds so the first window gets the newest screens), then keep checking."""
    if not enabled():
        return
    LIVE.mkdir(parents=True, exist_ok=True)
    done = threading.Event()

    def loop():
        while True:
            try:
                check_once()
            except Exception as e:
                print("live web:", e)
            done.set()
            time.sleep(CHECK_EVERY)
    threading.Thread(target=loop, daemon=True).start()
    done.wait(first_wait)
