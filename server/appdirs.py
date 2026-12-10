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
# where the app's own code, screens, VERSION and CHANGELOG.md are: in the installed app this is a newer copy
# downloaded from GitHub when one fits the EXE (packaging/livecode.py sets PODSTUDIO_LIVE), else ROOT
_live = os.environ.get("PODSTUDIO_LIVE") if FROZEN else None
CODE = Path(_live) if _live and Path(_live).is_dir() else ROOT
