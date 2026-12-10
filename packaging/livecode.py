"""Code updates for the installed app straight from GitHub, without a new installer.

The installed app (PodStudio.exe) carries Python, the libraries and ffmpeg. Its own code (server/), its screens
(web/) and the VST host's script (vsthost/) can come newer from the repo's main branch, as long as main still
needs exactly the libraries this EXE carries: requirements.txt and the two PyInstaller specs must be the ones it
was built from (build/tree.json records them). Anything that changes those needs a new installer.

At start (packaging/podstudio_entry.py, before the app's code is imported) boot() looks at main (a few seconds at
most; offline: the last downloaded code), downloads what changed, checks every file against its git blob hash,
and returns the folder to run from: %LOCALAPPDATA%/PodStudio/code-live/<key>/. The entry puts it first on
sys.path, so `import server` loads it instead of the compiled copy in the EXE. If that code fails to import, it
is marked bad and the built-in code runs. While the app runs, server/update.py uses check() / download() to offer
the newest code ("update available"); taking it restarts the app.

This module is part of the EXE (not of the downloaded code), so it is kept small and careful.
Switch off: PODSTUDIO_LIVE_CODE=0.
"""
import hashlib, json, os, shutil, sys, time, urllib.error, urllib.request
from pathlib import Path

REPO = os.environ.get("PODSTUDIO_REPO", "Ohavprod/PodStudio")
BRANCH = os.environ.get("PODSTUDIO_BRANCH", "main")
PARTS = ("server", "web", "vsthost")
FILES = ("VERSION", "CHANGELOG.md")
DEPS = ("requirements.txt", "packaging/podstudio.spec", "packaging/vsthost.spec")
UA = {"User-Agent": "PodStudio-livecode"}
FROZEN = bool(getattr(sys, "frozen", False))
LIVE = Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "share") / "PodStudio" / "code-live"


def enabled():
    return FROZEN and os.environ.get("PODSTUDIO_LIVE_CODE", "1") != "0" and built() is not None


_built = None


def built():
    """{"server", "web", "vsthost", "deps": {...}, "live": 1} of the code inside this EXE, or None."""
    global _built
    if _built is None:
        try:
            b = json.loads((Path(getattr(sys, "_MEIPASS", "")) / "tree.json").read_text("utf-8"))
            _built = b if b.get("live") and b.get("deps") and all(b.get(p) for p in PARTS) else {}
        except Exception:
            _built = {}
    return _built or None


def _base_id(b):
    return hashlib.sha1(json.dumps([b.get(p) for p in PARTS] + [b.get("deps")], sort_keys=True).encode()).hexdigest()[:16]


def _get(url, timeout, headers=None):
    with urllib.request.urlopen(urllib.request.Request(url, headers={**UA, **(headers or {})}), timeout=timeout) as r:
        return r.read(), r.headers


def _blob_sha(data):
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def _state():
    try:
        return json.loads((LIVE / "state.json").read_text("utf-8"))
    except Exception:
        return {}


def _save_state(st):
    try:
        LIVE.mkdir(parents=True, exist_ok=True)
        t = LIVE / "state.tmp"
        t.write_text(json.dumps(st), "utf-8")
        os.replace(t, LIVE / "state.json")
    except Exception:
        pass


def remote(timeout=4):
    """What main holds now: {"parts": {server, web, vsthost}, "files": {...}, "deps": {...}} (git shas).
    Unchanged answers (304) don't count against GitHub's limit of 60 checks an hour."""
    st = _state()
    hdr = {"Accept": "application/vnd.github+json"}
    if st.get("etag") and st.get("remote"):
        hdr["If-None-Match"] = st["etag"]
    try:
        data, h = _get(f"https://api.github.com/repos/{REPO}/git/trees/{BRANCH}", timeout, hdr)
    except urllib.error.HTTPError as e:
        if e.code == 304:
            return st["remote"]
        raise
    top = {e["path"]: e["sha"] for e in json.loads(data).get("tree", [])}
    deps = {"requirements.txt": top.get("requirements.txt")}
    pk = top.get("packaging")
    if pk:
        if st.get("packaging_tree") == pk and st.get("packaging_deps"):
            deps.update(st["packaging_deps"])
        else:
            t = json.loads(_get(f"https://api.github.com/repos/{REPO}/git/trees/{pk}", timeout,
                                {"Accept": "application/vnd.github+json"})[0])
            sub = {f"packaging/{e['path']}": e["sha"] for e in t.get("tree", [])}
            pd = {k: sub.get(k) for k in DEPS if k.startswith("packaging/")}
            deps.update(pd)
            st.update(packaging_tree=pk, packaging_deps=pd)
    rem = {"parts": {p: top.get(p) for p in PARTS}, "files": {f: top.get(f) for f in FILES}, "deps": deps}
    st.update(etag=h.get("ETag"), remote=rem, checked=time.time())
    _save_state(st)
    return rem


def compatible(rem, b=None):
    """Can this EXE run main's code? (same libraries)"""
    b = b or built()
    return bool(b) and all(rem["parts"].get(p) for p in PARTS) and rem["deps"] == {k: b["deps"].get(k) for k in DEPS}


def key_of(rem):
    return hashlib.sha1(json.dumps([rem["parts"], rem["files"]], sort_keys=True).encode()).hexdigest()[:16]


def is_builtin(rem, b=None):
    b = b or built()
    return all(rem["parts"].get(p) == b.get(p) for p in PARTS)


def _bad():
    return set(_state().get("bad") or [])


def mark_bad(d):
    st = _state()
    st["bad"] = sorted(set(st.get("bad") or []) | {Path(d).name})
    _save_state(st)
    try:
        (LIVE / "current").unlink()
    except OSError:
        pass


def valid(d, b=None):
    b = b or built()
    try:
        meta = json.loads((Path(d) / ".live.json").read_text("utf-8"))
        return (meta.get("base") == _base_id(b) and (Path(d) / "server" / "main.py").is_file()
                and Path(d).name not in _bad())
    except Exception:
        return False


def current(b=None):
    """The downloaded code to run, or None for the code built into the EXE."""
    b = b or built()
    if not b:
        return None
    try:
        name = (LIVE / "current").read_text("utf-8").strip()
    except OSError:
        return None
    d = LIVE / name
    return d if name and valid(d, b) else None


def version_of(d):
    try:
        return (Path(d) / "VERSION").read_text("utf-8").strip()
    except Exception:
        return None


def download(rem, progress=None, timeout=20):
    """Fetch main's code into its own folder (kept if already there). Returns the folder."""
    b = built()
    key = key_of(rem)
    d = LIVE / key
    if valid(d, b):
        return d
    if key in _bad():
        raise RuntimeError("הגרסה הזאת לא נטענה כאן קודם (נשארים בגרסה המותקנת)")
    tmp = LIVE / (key + ".tmp")
    shutil.rmtree(tmp, ignore_errors=True)
    todo = []
    for p in PARTS:
        t = json.loads(_get(f"https://api.github.com/repos/{REPO}/git/trees/{rem['parts'][p]}?recursive=1", timeout,
                            {"Accept": "application/vnd.github+json"})[0])
        if t.get("truncated"):
            raise RuntimeError("tree truncated")
        todo += [(f"{p}/{e['path']}", e["sha"]) for e in t.get("tree", []) if e["type"] == "blob"]
    todo += [(f, sha) for f, sha in rem["files"].items() if sha]
    def fetch(item):
        path, sha = item
        for url in (f"https://raw.githubusercontent.com/{REPO}/{BRANCH}/{path}?t={int(time.time())}",
                    f"https://api.github.com/repos/{REPO}/git/blobs/{sha}"):
            try:
                hdr = {"Accept": "application/vnd.github.raw"} if "api.github.com" in url else None
                blob = _get(url, timeout, hdr)[0]
            except Exception:
                continue
            if _blob_sha(blob) == sha:
                return path, blob
        return path, None

    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(8) as ex:
        for k, (path, data) in enumerate(ex.map(fetch, todo)):
            if data is None:  # main moved while downloading (or offline): try again later
                shutil.rmtree(tmp, ignore_errors=True)
                raise RuntimeError("main changed during the download")
            f = tmp / path
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(data)
            if progress:
                progress((k + 1) / len(todo))
    (tmp / ".live.json").write_text(json.dumps({"base": _base_id(b), "remote": rem, "at": time.time()}), "utf-8")
    shutil.rmtree(d, ignore_errors=True)
    os.replace(tmp, d)
    return d


def select(d):
    """Run `d` from the next start on (None: the code built into the EXE). Old folders are removed, except the
    one this process runs from (its files may still be imported)."""
    LIVE.mkdir(parents=True, exist_ok=True)
    (LIVE / "current").write_text(Path(d).name if d else "", "utf-8")
    keep = {Path(d).name if d else None, Path(os.environ.get("PODSTUDIO_LIVE") or "").name}
    for old in LIVE.iterdir():
        if old.is_dir() and old.name not in keep:
            shutil.rmtree(old, ignore_errors=True)


def boot(timeout=3.0):
    """At start: the folder to run the app's code from, or None for the built-in code."""
    if not enabled():
        return None
    b = built()
    try:
        rem = remote(timeout)
        if compatible(rem, b):
            if is_builtin(rem, b):
                select(None)
            else:
                select(download(rem, timeout=max(timeout, 8)))
    except Exception as e:  # offline, GitHub busy, ...: run what we have
        print("live code:", e)
    return current(b)
