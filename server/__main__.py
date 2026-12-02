"""Start PodStudio.  python -m server [--no-browser] [--open path/to/file.pod]"""
import json, os, socket, sys, threading, time, urllib.request, webbrowser

PORT = int(os.environ.get("PODSTUDIO_PORT", 8765))
URL = f"http://127.0.0.1:{PORT}"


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


if __name__ == "__main__":
    pod = _arg("--open")
    # a bare path argument (double-clicked .pod) also works
    if not pod:
        pod = next((a for a in sys.argv[1:] if a.lower().endswith(".pod")), None)
    if _running():  # already open -> hand the file over and focus the browser
        target = URL
        if pod:
            try:
                target = f"{URL}/#/p/{_open_in_running(pod)['project']}/edit"
            except Exception as e:
                print("Could not open project:", e)
        webbrowser.open(target)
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
            webbrowser.open(target)

    threading.Thread(target=boot, daemon=True).start()
    import uvicorn
    print(f"\n  PodStudio:  {URL}\n  (to quit, close this window)\n")
    uvicorn.run("server.main:app", host="127.0.0.1", port=PORT, log_level="warning")
