"""Build the installed app.   python packaging/build.py [--no-installer] [--no-ffmpeg]

1. compiles the app's code (server/) to a native module with Nuitka, so no Python source ships
2. copies the UI and minifies the JavaScript (when Node is available)
3. downloads ffmpeg (Windows) with its licence
4. bundles everything with PyInstaller into build/dist/PodStudio/
5. builds the Windows installer with Inno Setup -> build/PodStudio-Setup-<version>.exe
"""
import io, os, shutil, subprocess, sys, urllib.request, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
WIN = sys.platform == "win32"
VERSION = (ROOT / "VERSION").read_text().strip()
FFMPEG_URL = os.environ.get("FFMPEG_URL", "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip")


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


def get_ffmpeg():
    dst = BUILD / "ffmpeg"
    if (dst / "ffmpeg.exe").exists():
        return
    shutil.rmtree(dst, ignore_errors=True)
    dst.mkdir(parents=True)
    print("downloading", FFMPEG_URL, flush=True)
    req = urllib.request.Request(FFMPEG_URL, headers={"User-Agent": "PodStudio-build"})
    z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(req, timeout=300).read()))
    for n in z.namelist():
        base = n.rsplit("/", 1)[-1]
        if n.endswith(("/bin/ffmpeg.exe", "/bin/ffprobe.exe")) or base in ("LICENSE", "README.txt"):
            (dst / (base if base != "LICENSE" else "LICENSE.txt")).write_bytes(z.read(n))
    (dst / "SOURCE.txt").write_text(
        "PodStudio runs FFmpeg (https://ffmpeg.org) as a separate program. It is licensed under the GNU GPL v3,\n"
        "see LICENSE.txt. This build comes from " + FFMPEG_URL + "\n"
        "Source code: https://ffmpeg.org/download.html and https://www.gyan.dev/ffmpeg/builds/\n", "utf-8")
    assert (dst / "ffmpeg.exe").exists() and (dst / "ffprobe.exe").exists(), "ffmpeg download incomplete"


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
    bundle()
    if WIN and "--no-installer" not in sys.argv:
        installer()
