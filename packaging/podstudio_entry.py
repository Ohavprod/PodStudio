"""Entry point of the installed app (PodStudio.exe). The app itself is the compiled `server` module."""
import sys

def _wait_pid(pid, limit=20.0):
    import time
    t0 = time.time()
    if sys.platform == "win32" and pid:
        import ctypes
        h = ctypes.windll.kernel32.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
        if h:
            ctypes.windll.kernel32.WaitForSingleObject(h, int(limit * 1000))
            ctypes.windll.kernel32.CloseHandle(h)
    while time.time() - t0 < 1.0:
        time.sleep(0.2)


def _live_code():
    """Newer app code from GitHub, when it fits this EXE (packaging/livecode.py). Falls back to the built-in code."""
    import os, traceback
    try:
        import livecode
        d = livecode.boot()
    except Exception:
        traceback.print_exc()
        return
    if not d:
        return
    sys.path.insert(0, str(d))
    os.environ["PODSTUDIO_LIVE"] = str(d)
    try:
        import server.main  # noqa: F401  (imports all of the app's code: a broken download shows up here)
    except Exception:
        traceback.print_exc()
        livecode.mark_bad(d)
        sys.path.remove(str(d))
        os.environ.pop("PODSTUDIO_LIVE", None)
        for m in [m for m in sys.modules if m == "server" or m.startswith("server.")]:
            del sys.modules[m]


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--file-dialog":  # helper process for the native open/save dialog
        from server.podfile import dialog_main
        a = (sys.argv[2:] + ["", "", "", ""])[:4]
        dialog_main(*a)
        sys.exit(0)
    if len(sys.argv) > 2 and sys.argv[1] == "--self-test":  # used by the build pipeline: PodStudio.exe --self-test out.txt
        lines = []
        for name, fn in [
            ("ffmpeg", lambda: __import__("server.media", fromlist=["x"]).ffbin()),
            ("ffmpeg_major", lambda: __import__("server.media", fromlist=["x"]).ff_major()),
            ("server", lambda: __import__("server.main", fromlist=["x"]).app.title),
            ("whisper", lambda: __import__("faster_whisper").__version__),
            ("ctranslate2", lambda: __import__("ctranslate2").__version__),
            ("soundfile", lambda: __import__("soundfile").__libsndfile_version__),
            ("sounddevice", lambda: __import__("sounddevice").get_portaudio_version()[1]),
            ("scipy", lambda: __import__("scipy.signal", fromlist=["x"]).__name__),
            ("tkinter", lambda: __import__("tkinter").TkVersion),
            ("vst_host", lambda: __import__("server.vst", fromlist=["x"]).host_version()),
            ("source_hidden", lambda: __import__("server").__file__),
        ]:
            try:
                lines.append(f"OK   {name}: {fn()}")
            except BaseException as e:
                lines.append(f"FAIL {name}: {type(e).__name__}: {e}")
        open(sys.argv[2], "w", encoding="utf-8").write("\n".join(lines) + "\n")
        sys.exit(1 if any(l.startswith("FAIL") for l in lines) else 0)
    if "--wait-pid" in sys.argv:  # restarted after a code update: let the old PodStudio close first
        i = sys.argv.index("--wait-pid")
        pid = int(sys.argv[i + 1]) if i + 1 < len(sys.argv) and sys.argv[i + 1].isdigit() else 0
        del sys.argv[i:i + 2]
        _wait_pid(pid)
    _live_code()
    from server.launcher import main
    main()
