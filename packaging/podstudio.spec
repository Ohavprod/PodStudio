# PyInstaller spec for the installed app.  Run from the repo root:  pyinstaller packaging/podstudio.spec
# The app's own code is NOT bundled as Python: packaging/build.py first compiles the `server` package to a
# native extension (server.*.pyd / .so) with Nuitka and puts it in build/compiled/, which is searched first.
import ast, os, sys
from pathlib import Path
from PyInstaller.utils.hooks import collect_submodules, collect_data_files, collect_dynamic_libs

ROOT = Path(SPECPATH).parent
COMPILED = ROOT / "build" / "compiled"
WIN = sys.platform == "win32"

# The compiled module hides its imports from PyInstaller, so list them from the source.
imports = set()
for f in (ROOT / "server").glob("*.py"):
    for node in ast.walk(ast.parse(f.read_text("utf-8"))):
        if isinstance(node, ast.Import):
            imports.update(a.name for a in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
            imports.add(node.module)
imports = {m for m in imports if m.split(".")[0] not in ("server", "static_ffmpeg")}

hidden = sorted(imports) + ["tkinter", "tkinter.filedialog", "livecode"]
# newer app code can arrive from GitHub without a new EXE (packaging/livecode.py); it may use parts of Python's
# standard library that the code this EXE was built from did not, so bring the commonly useful ones along
hidden += ["ctypes", "ctypes.wintypes", "ctypes.util", "importlib.util", "importlib.metadata", "runpy", "sqlite3", "csv",
           "zipfile", "tarfile", "gzip", "bz2", "lzma", "wave", "struct", "queue", "socket", "ssl", "http.client",
           "http.server", "email", "email.mime.text", "email.mime.multipart", "base64", "hashlib", "hmac", "secrets",
           "statistics", "fractions", "decimal", "colorsys", "difflib", "textwrap", "unicodedata", "html",
           "html.parser", "xml.etree.ElementTree", "xml.dom.minidom", "shlex", "glob", "fnmatch", "bisect", "heapq",
           "itertools", "functools", "dataclasses", "enum", "typing", "asyncio", "concurrent.futures",
           "multiprocessing", "platform", "locale", "mimetypes", "webbrowser", "urllib.parse", "urllib.request",
           "urllib.error", "copy", "pprint", "string", "calendar", "zoneinfo", "logging", "logging.handlers",
           "argparse", "configparser", "pickle", "array", "codecs", "contextlib", "weakref", "inspect", "ast",
           "signal", "selectors", "socketserver", "winreg", "uuid", "tempfile", "traceback", "plistlib", "graphlib",
           "filecmp", "shutil", "stat", "numbers", "math", "cmath", "random", "operator", "collections.abc"]
hidden = [m for m in hidden if not (m == "winreg" and not WIN)]
for pkg in ("uvicorn", "fastapi", "starlette", "anyio", "multipart", "python_multipart", "h11",
            "faster_whisper", "ctranslate2", "av", "sounddevice", "soundfile", "fontTools.ttLib", "tokenizers",
            "huggingface_hub", "onnxruntime", "scipy.signal", "scipy.ndimage", "email.mime"):
    try:
        hidden += collect_submodules(pkg)
    except Exception:
        pass

WEB = ROOT / "build" / "web" if (ROOT / "build" / "web").exists() else ROOT / "web"
datas = [(str(WEB), "web"), (str(ROOT / "fonts"), "fonts"),
         (str(ROOT / "VERSION"), "."), (str(ROOT / "CHANGELOG.md"), ".")]
if (ROOT / "build" / "tree.json").exists():
    datas.append((str(ROOT / "build" / "tree.json"), "."))
ff = ROOT / "build" / "ffmpeg"
if ff.exists():
    datas.append((str(ff), "ffmpeg"))
for pkg in ("faster_whisper", "_soundfile_data", "_sounddevice_data", "ctranslate2", "onnxruntime"):
    try:
        datas += collect_data_files(pkg)
    except Exception:
        pass
# the compiled app itself (server.*.pyd on Windows)
binaries = [(str(p), ".") for p in COMPILED.glob("server*") if p.suffix in (".pyd", ".so")]
assert binaries, "run packaging/build.py: the compiled app module is missing"
for pkg in ("ctranslate2", "onnxruntime", "av"):
    try:
        binaries += collect_dynamic_libs(pkg)
    except Exception:
        pass

a = Analysis([str(ROOT / "packaging" / "podstudio_entry.py")],
             pathex=[str(COMPILED)], binaries=binaries, datas=datas, hiddenimports=hidden,
             excludes=["static_ffmpeg", "matplotlib", "IPython", "pytest", "torch", "tensorflow"],
             noarchive=False)
# make sure no plain-Python copy of the app slips in
a.pure = [x for x in a.pure if not x[0].split(".")[0] == "server"]
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="PodStudio", console=False,
          icon=str(ROOT / "web" / "podstudio.ico"), version=str(ROOT / "build" / "version_info.txt") if WIN else None,
          upx=False)
coll = COLLECT(exe, a.binaries, a.datas, upx=False, name="PodStudio")
