"""Test the VST host's VST2 support with testgain.c (built by the caller):
    python vsthost/tests/test_vst2.py path/to/testgain.(so|dll)
Checks: probe, offline render (same length, delay taken out, gain), settings round trip, and on Windows the
plugin window (opened, idled, closed through control.json, settings written)."""
import base64, json, os, shutil, subprocess, sys, tempfile, threading, time
from pathlib import Path

import numpy as np
import soundfile as sf

HERE = Path(__file__).resolve().parent
HOST = HERE.parent / "vsthost.py"
plug = os.path.abspath(sys.argv[1])
try:  # CI: ffmpeg from the static_ffmpeg package
    import static_ffmpeg
    static_ffmpeg.add_paths()
except Exception:
    pass
ff = shutil.which("ffmpeg")
tmp = Path(tempfile.mkdtemp())


def run(cmd, job, timeout=60):
    jf = tmp / f"{cmd}.json"
    jf.write_text(json.dumps(job), "utf-8")
    r = subprocess.run([sys.executable, str(HOST), cmd, str(jf)], capture_output=True, text=True, timeout=timeout,
                       encoding="utf-8", errors="replace")
    print(cmd, "->", r.returncode, (r.stdout + r.stderr).strip()[-400:].encode("ascii", "backslashreplace").decode())
    assert r.returncode == 0, cmd


run("probe", {"path": plug, "out": str(tmp / "probe_out.json")})
pr = json.loads((tmp / "probe_out.json").read_text("utf-8"))
assert pr["name"] == "TestGain" and pr["vendor"] == "PodTest", pr

rng = np.random.default_rng(1)
x = (rng.standard_normal(48000 * 3) * 0.1).astype(np.float32)
sf.write(tmp / "in.wav", x, 48000, subtype="FLOAT")
if ff:
    chain = [{"id": "a", "path": plug, "on": True}]
    run("render", {"chain": chain, "src": str(tmp / "in.wav"), "pre": "pan=mono|c0=c0", "chans": 1,
                   "out": str(tmp / "out.wav"), "dur": 3, "ffmpeg": ff})
    y, _ = sf.read(tmp / "out.wav")
    assert len(y) == len(x), (len(y), len(x))
    err = np.abs(y[:-100] - x[:-100]).max()
    print("render: max difference to the input", err)
    assert err < 1e-4, "the delay was not taken out (or the gain is wrong)"
    st = base64.b64encode(b"V2C1GAIN" + np.float32(0.5).tobytes()).decode()
    chain[0]["state"] = st
    run("render", {"chain": chain, "src": str(tmp / "in.wav"), "pre": "pan=mono|c0=c0", "chans": 1,
                   "out": str(tmp / "out2.wav"), "dur": 3, "ffmpeg": ff})
    y2, _ = sf.read(tmp / "out2.wav")
    g = np.std(y2) / np.std(x)
    print("render with saved settings: gain", g)
    assert abs(g - 2) < 0.01
else:
    print("(no ffmpeg: render not tested)")

if sys.platform == "win32":
    ctrl, res = tmp / "control.json", tmp / "result.json"
    ctrl.write_text(json.dumps({"play": False, "seq": 0}), "utf-8")

    def close_later():
        time.sleep(3)
        ctrl.write_text(json.dumps({"play": False, "seq": 1, "close": True}), "utf-8")
    threading.Thread(target=close_later).start()
    t0 = time.time()
    run("edit", {"chain": [{"id": "a", "path": plug, "on": True}], "index": 0, "listen": None,
                 "control": str(ctrl), "result": str(res), "ffmpeg": ff or "ffmpeg"}, timeout=30)
    out = json.loads(res.read_text("utf-8"))
    print("editor: open for", round(time.time() - t0, 1), "s, states", out)
    assert time.time() - t0 > 2.5, "the window closed by itself"
    assert base64.b64decode(out["states"][0]["state"]).startswith(b"V2C1GAIN")
print("OK")
