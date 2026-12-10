"""Entry point of the installed app (PodStudio.exe). The app itself is the compiled `server` module."""
import sys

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
    from server.launcher import main
    main()
