"""Where the app's own files live.

From source: the repo root.  In the installed Windows app (PyInstaller): the bundle folder (sys._MEIPASS),
which holds web/, fonts/, VERSION, CHANGELOG.md and ffmpeg/.
"""
import os, sys
from pathlib import Path

FROZEN = bool(getattr(sys, "frozen", False))
ROOT = Path(getattr(sys, "_MEIPASS", "")) if FROZEN else Path(__file__).resolve().parent.parent
# per-user writable folder for logs and the app window profile (the install folder may be read-only)
LOCAL = Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "share") / "PodStudio"
