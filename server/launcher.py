"""Start PodStudio.  python -m server [--no-browser] [--open path/to/file.pod]   (see __main__.py)"""
import json, os, socket, sys, threading, time, urllib.request, webbrowser

from .appdirs import ROOT, FROZEN, CODE

BASE_PORT = int(os.environ.get("PODSTUDIO_PORT", 8765))
PORT = BASE_PORT
URL = f"http://127.0.0.1:{PORT}"


def _version_at(port):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/version", timeout=1.5) as r:
            return json.loads(r.read()).get("version")
    except Exception:
        return None


def _is_podstudio(port):
    return _version_at(port) is not None


def _disk_version():
    try:
        return (CODE / "VERSION").read_text().strip()
    except Exception:
        return None


def _restart_stale(port):
    """An older PodStudio is still running from before the update: ask it to update and restart.
    Returns True if a fresh copy answers on that port, False if the port was freed (we start our own)."""
    print("  An older PodStudio is still running - restarting it on the new version...")
    try:
        urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{port}/api/update/apply", data=b"{}",
                                                      headers={"content-type": "application/json"}, method="POST"),
                               timeout=120).read()
    except Exception as e:
        print("  Could not restart it:", e)
    want = _disk_version()
    for _ in range(80):
        time.sleep(0.5)
        v = _version_at(port)
        if v and v == want:
            return True
        if v is None and _free(port):
            return False
    return _is_podstudio(port)


def _free(port):
    with socket.socket() as s:
        try:
            s.bind(("127.0.0.1", port))
            return True
        except OSError:
            return False


def _pick_port():
    """Reuse a PodStudio that is already running, else the first free port from 8765 up."""
    for port in range(BASE_PORT, BASE_PORT + 15):
        if _is_podstudio(port):
            return port, True
        if _free(port):
            return port, False
    raise SystemExit("No free port for PodStudio (8765-8779). Restart the computer and try again.")


def _arg(name):
    if name in sys.argv:
        i = sys.argv.index(name)
        return sys.argv[i + 1] if i + 1 < len(sys.argv) else None
    return None


def _running():
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", PORT)) == 0


def _open_in_running(pod):
    req = urllib.request.Request(URL + "/api/open_pod", data=json.dumps({"path": pod}).encode(),
                                 headers={"content-type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read())


def _show(url):
    """Open the UI: its own app window in the installed app, the default browser otherwise."""
    if FROZEN:
        from . import appwindow
        appwindow.open_window(url)
    else:
        webbrowser.open(url)


def _ask_quit(port):
    """Installed app: an older copy is still running after an update - ask it to close."""
    try:
        urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{port}/api/quit", data=b"{}",
                                                      headers={"content-type": "application/json"}, method="POST"),
                               timeout=5).read()
    except Exception:
        pass
    for _ in range(40):
        time.sleep(0.25)
        if _free(port):
            return False
    return _is_podstudio(port)


def main():
    global PORT, URL
    if FROZEN:
        from . import appwindow
        appwindow.log_to_file()
    pod = _arg("--open")
    # a bare path argument (double-clicked .pod) also works
    if not pod:
        pod = next((a for a in sys.argv[1:] if a.lower().endswith(".pod")), None)
    PORT, already = _pick_port()
    URL = f"http://127.0.0.1:{PORT}"
    if already:
        running, disk = _version_at(PORT), _disk_version()
        if running and disk and running != disk:
            already = _ask_quit(PORT) if FROZEN else _restart_stale(PORT)
            if not already:
                PORT, already = _pick_port()
                URL = f"http://127.0.0.1:{PORT}"
    if already:  # already open -> hand the file over and focus the browser
        target = URL
        if pod:
            try:
                target = f"{URL}/#/p/{_open_in_running(pod)['project']}/edit"
            except Exception as e:
                print("Could not open project:", e)
        _show(target)
        sys.exit(0)

    def boot():
        for _ in range(60):
            if _running():
                break
            time.sleep(0.25)
        target = URL
        if pod:
            try:
                target = f"{URL}/#/p/{_open_in_running(pod)['project']}/edit"
            except Exception as e:
                print("Could not open project:", e)
        if "--no-browser" not in sys.argv or pod:
            _show(target)
        elif FROZEN:  # restarted after an update: the old window reconnects by itself; open one if it is gone
            from . import appwindow
            appwindow.open_if_no_window(target)

    threading.Thread(target=boot, daemon=True).start()
    if FROZEN:
        from . import appwindow
        appwindow.start_idle_watch()
    if FROZEN:  # newer screens from GitHub, when they fit this version (see liveweb.py)
        from . import liveweb
        liveweb.start()
    import uvicorn
    from .main import app
    print(f"\n  PodStudio:  {URL}\n  (to quit, close this window)\n")
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning", log_config=None if FROZEN else uvicorn.config.LOGGING_CONFIG)


if __name__ == "__main__":
    main()
