# PyInstaller spec of the VST host, a separate program (GPL v3, like the pedalboard library it uses).
# packaging/build.py builds it after the app and puts it in build/dist/PodStudio/vst/ with its source and licence.
import sys
from pathlib import Path
from PyInstaller.utils.hooks import collect_submodules, collect_data_files, collect_dynamic_libs

ROOT = Path(SPECPATH).parent
hidden = ["numpy", "soundfile", "sounddevice", "ctypes", "ctypes.wintypes", "runpy", "struct", "base64",
          "concurrent.futures", "importlib.util"]  # VST2 (ctypes) and newer host scripts from GitHub (--script)
for pkg in ("pedalboard", "pedalboard_native"):
    try:
        hidden += collect_submodules(pkg)
    except Exception:
        pass
datas, binaries = [], []
for pkg in ("_soundfile_data", "_sounddevice_data", "pedalboard"):
    try:
        datas += collect_data_files(pkg)
    except Exception:
        pass
for pkg in ("pedalboard", "pedalboard_native"):
    try:
        binaries += collect_dynamic_libs(pkg)
    except Exception:
        pass

a = Analysis([str(ROOT / "vsthost" / "vsthost.py")], binaries=binaries, datas=datas, hiddenimports=hidden,
             excludes=["tkinter", "matplotlib", "IPython", "pytest", "torch", "tensorflow", "scipy"], noarchive=False)
pyz = PYZ(a.pure)
# a console program, started with CREATE_NO_WINDOW: its progress lines go through stdout, and no black window shows
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="PodStudioVST", console=True,
          icon=str(ROOT / "web" / "podstudio.ico") if sys.platform == "win32" else None, upx=False)
coll = COLLECT(exe, a.binaries, a.datas, upx=False, name="PodStudioVST")
