"""Self-update from GitHub (Ohavprod/PodStudio, branch main).

The app folder is replaced file-by-file from the repo's zip; user data (.venv, projects in ~/PodStudio,
install logs) is never touched. If requirements.txt changed, packages are re-installed.
Run standalone:  python -m server.update   (used by PodStudio.bat before start)
"""
import hashlib, io, json, os, shutil, subprocess, sys, urllib.request, zipfile
from pathlib import Path

REPO = os.environ.get("PODSTUDIO_REPO", "Ohavprod/PodStudio")
BRANCH = os.environ.get("PODSTUDIO_BRANCH", "main")
ROOT = Path(__file__).resolve().parent.parent
KEEP = {".venv", ".python_path", "install_log.txt", ".git", "update.json"}
UA = {"User-Agent": "PodStudio-updater"}


def local_version():
    try:
        return (ROOT / "VERSION").read_text().strip()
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


def check():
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


def apply(log=print):
    url = f"https://codeload.github.com/{REPO}/zip/refs/heads/{BRANCH}"
    log("מוריד עדכון…")
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        data = r.read()
    z = zipfile.ZipFile(io.BytesIO(data))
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
