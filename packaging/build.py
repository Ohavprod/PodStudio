"""Build the installed app.   python packaging/build.py [--no-installer] [--no-ffmpeg]

1. compiles the app's code (server/) to a native module with Nuitka, so no Python source ships
2. copies the UI and minifies the JavaScript (when Node is available)
3. downloads ffmpeg (Windows) with its licence
4. bundles everything with PyInstaller into build/dist/PodStudio/
   plus the VST host (vsthost/, GPL v3 like pedalboard) as a separate program in build/dist/PodStudio/vst/
5. builds the Windows installer with Inno Setup -> build/PodStudio-Setup-<version>.exe
"""
import io, json, os, shutil, subprocess, sys, urllib.request, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
WIN = sys.platform == "win32"
VERSION = (ROOT / "VERSION").read_text().strip()
FFMPEG_URL = os.environ.get("FFMPEG_URL")  # default: newest release build from github.com/BtbN/FFmpeg-Builds


def run(cmd, **kw):
    print(">>", " ".join(map(str, cmd)), flush=True)
    subprocess.run(cmd, check=True, **kw)


def compile_app():
    out = BUILD / "compiled"
    shutil.rmtree(out, ignore_errors=True)
    run([sys.executable, "-m", "nuitka", "--mode=module", str(ROOT / "server"), "--include-package=server",
         f"--output-dir={out}", "--remove-output",
         "--assume-yes-for-downloads", "--python-flag=no_docstrings", "--lto=no"], cwd=ROOT)
    for p in out.iterdir():  # keep only the compiled extension
        if not (p.suffix in (".pyd", ".so") and p.name.startswith("server")):
            shutil.rmtree(p, ignore_errors=True) if p.is_dir() else p.unlink()
    print("compiled:", [p.name for p in out.iterdir()])


def copy_web():
    dst = BUILD / "web"
    shutil.rmtree(dst, ignore_errors=True)
    shutil.copytree(ROOT / "web", dst)
    npx = shutil.which("npx")
    if not npx:
        print("(no Node: UI JavaScript not minified)")
        return
    js = dst / "app.js"
    run([npx, "--yes", "terser@5", str(js), "--compress", "--mangle", "--output", str(js)])


def _get(url, tries=4):
    import time
    hdr = {"User-Agent": "PodStudio-build"}
    if os.environ.get("GITHUB_TOKEN") and "api.github.com" in url:
        hdr["Authorization"] = "Bearer " + os.environ["GITHUB_TOKEN"]
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=hdr), timeout=300).read()
        except Exception as e:
            if i == tries - 1:
                raise
            print("retrying after:", e, flush=True)
            time.sleep(10 * (i + 1))


def _ffmpeg_url():
    """Newest numbered release of FFMPEG_MAJOR (e.g. ffmpeg-n8.0-latest-win64-gpl-8.0.zip) from BtbN's builds.
    Pinned to the major version the app is tested with; raise it deliberately."""
    want = int(os.environ.get("FFMPEG_MAJOR", "8"))
    import json, re
    rel = json.loads(_get("https://api.github.com/repos/BtbN/FFmpeg-Builds/releases/tags/latest"))
    best, any_ = None, None
    for a in rel["assets"]:
        m = re.fullmatch(r"ffmpeg-n(\d+)\.(\d+)-latest-win64-gpl-\d+\.\d+\.zip", a["name"])
        if m and (any_ is None or (int(m[1]), int(m[2])) > any_[0]):
            any_ = ((int(m[1]), int(m[2])), a["browser_download_url"])
        if m and int(m[1]) == want and (best is None or (int(m[1]), int(m[2])) > best[0]):
            best = ((int(m[1]), int(m[2])), a["browser_download_url"])
    if not best:
        print(f"WARNING: no ffmpeg {want}.x build, using the newest", flush=True)
        best = any_
    assert best, "no ffmpeg build found"
    return best[1]


def get_ffmpeg():
    dst = BUILD / "ffmpeg"
    if (dst / "ffmpeg.exe").exists():
        return
    shutil.rmtree(dst, ignore_errors=True)
    dst.mkdir(parents=True)
    url = FFMPEG_URL or _ffmpeg_url()
    print("downloading", url, flush=True)
    z = zipfile.ZipFile(io.BytesIO(_get(url)))
    for n in z.namelist():
        base = n.rsplit("/", 1)[-1]
        if n.endswith(("/bin/ffmpeg.exe", "/bin/ffprobe.exe")) or base in ("LICENSE", "LICENSE.txt"):
            (dst / (base if base != "LICENSE" else "LICENSE.txt")).write_bytes(z.read(n))
    (dst / "SOURCE.txt").write_text(
        "PodStudio runs FFmpeg (https://ffmpeg.org) as a separate program. It is licensed under the GNU GPL v3,\n"
        "see LICENSE.txt. This build comes from " + url + "\n"
        "Source code: https://ffmpeg.org/download.html and https://github.com/BtbN/FFmpeg-Builds\n", "utf-8")
    assert (dst / "ffmpeg.exe").exists() and (dst / "ffprobe.exe").exists(), "ffmpeg download incomplete"


def tree_info():
    """Git tree hashes of server/ and web/ this build is made from: lets the installed app take newer screens
    from GitHub only while its server code is unchanged (server/liveweb.py)."""
    try:
        sha = lambda k: subprocess.run(["git", "rev-parse", f"HEAD:{k}"], cwd=ROOT, capture_output=True, text=True,
                                       check=True).stdout.strip()
        t = {k: sha(k) for k in ("server", "web", "vsthost")}
        # what the code needs from the EXE: newer code from GitHub runs in it only while these are unchanged
        # (packaging/livecode.py)
        t["deps"] = {k: sha(k) for k in ("requirements.txt", "packaging/podstudio.spec", "packaging/vsthost.spec")}
        t["live"] = 1
        dirty = subprocess.run(["git", "status", "--porcelain", "server", "web", "vsthost", "requirements.txt",
                                "packaging/podstudio.spec", "packaging/vsthost.spec"], cwd=ROOT, capture_output=True,
                               text=True).stdout.strip()
        if dirty:
            print("(uncommitted changes: updates from GitHub without an installer are off for this build)")
            return
        (BUILD / "tree.json").write_text(json.dumps(t), "utf-8")
        print("tree:", t)
    except Exception as e:
        print("(no git: quick screen updates off for this build)", e)


def version_info():
    v = (VERSION.split(".") + ["0"] * 4)[:4]
    t = ", ".join(v)
    (BUILD / "version_info.txt").write_text(f"""VSVersionInfo(
  ffi=FixedFileInfo(filevers=({t}), prodvers=({t}), mask=0x3f, flags=0x0, OS=0x40004, fileType=0x1, subtype=0x0),
  kids=[StringFileInfo([StringTable('040904B0', [
    StringStruct('CompanyName', 'PodStudio'), StringStruct('FileDescription', 'PodStudio'),
    StringStruct('FileVersion', '{VERSION}'), StringStruct('InternalName', 'PodStudio'),
    StringStruct('LegalCopyright', 'PodStudio'), StringStruct('OriginalFilename', 'PodStudio.exe'),
    StringStruct('ProductName', 'PodStudio'), StringStruct('ProductVersion', '{VERSION}')])]),
    VarFileInfo([VarStruct('Translation', [1033, 1200])])])
""", "utf-8")


def bundle():
    run([sys.executable, "-m", "PyInstaller", str(ROOT / "packaging" / "podstudio.spec"), "--noconfirm",
         "--distpath", str(BUILD / "dist"), "--workpath", str(BUILD / "pyi")], cwd=ROOT)
    app = BUILD / "dist" / "PodStudio"
    leaks = [p for p in app.rglob("*") if p.suffix == ".py" and "server" in p.parts]
    assert not leaks, f"app source leaked into the bundle: {leaks}"


def bundle_vst():
    """The VST host: its own program (vst/PodStudioVST.exe), shipped with its source and licence, like ffmpeg.
    PodStudio never imports pedalboard: it only starts this program and exchanges files with it."""
    run([sys.executable, "-m", "PyInstaller", str(ROOT / "packaging" / "vsthost.spec"), "--noconfirm",
         "--distpath", str(BUILD / "vstdist"), "--workpath", str(BUILD / "vstpyi")], cwd=ROOT)
    dst = BUILD / "dist" / "PodStudio" / "vst"
    shutil.rmtree(dst, ignore_errors=True)
    shutil.copytree(BUILD / "vstdist" / "PodStudioVST", dst)
    shutil.copy2(ROOT / "vsthost" / "vsthost.py", dst / "vsthost.py")
    import importlib.metadata as md
    lic = [f for f in (md.files("pedalboard") or []) if f.name.upper().startswith(("LICENSE", "COPYING"))]
    if lic:
        (dst / "LICENSE.txt").write_text(Path(lic[0].locate()).read_text("utf-8", errors="replace"), "utf-8")
    (dst / "SOURCE.txt").write_text(
        "PodStudioVST is a separate program that runs VST3 plugins for PodStudio. It is licensed under the GNU GPL\n"
        "v3 (LICENSE.txt). Its full source is vsthost.py in this folder. It uses pedalboard " + md.version("pedalboard")
        + "\n(https://github.com/spotify/pedalboard, GPL v3), whose source is at that address.\n"
        "VST is a trademark of Steinberg Media Technologies GmbH.\n", "utf-8")
    print("vst host:", dst)


def installer():
    iscc = shutil.which("iscc") or r"C:\Program Files (x86)\Inno Setup 6\ISCC.exe"
    run([iscc, f"/DAppVersion={VERSION}", f"/DSourceDir={BUILD / 'dist' / 'PodStudio'}", f"/O{BUILD}",
         str(ROOT / "packaging" / "installer.iss")])
    print("installer:", BUILD / f"PodStudio-Setup-{VERSION}.exe")


if __name__ == "__main__":
    BUILD.mkdir(exist_ok=True)
    compile_app()
    copy_web()
    if WIN and "--no-ffmpeg" not in sys.argv:
        get_ffmpeg()
    version_info()
    (BUILD / "tree.json").unlink(missing_ok=True)
    tree_info()
    bundle()
    bundle_vst()
    if WIN and "--no-installer" not in sys.argv:
        installer()
