"""Project storage: each project is a folder with project.json + media/cache/exports."""
import json, os, time, uuid, threading, shutil
from pathlib import Path

BASE = Path(os.environ.get("PODSTUDIO_HOME", Path.home() / "PodStudio"))
PROJECTS = BASE / "projects"
PROJECTS.mkdir(parents=True, exist_ok=True)
_lock = threading.RLock()

# ---- deleting files on Windows ----
# A file that another program still has open (ffmpeg making a preview, the video player, an antivirus scan)
# can't be deleted on Windows (WinError 32). Such a file is remembered and deleted later, so the action
# that asked for the delete still succeeds.
_LATER = BASE / ".delete-later.txt"
_later_lk = threading.Lock()
_later_thread = None


def unlink(f):
    """Delete `f` now if possible, else later. True when it is gone now."""
    f = Path(f)
    try:
        f.unlink(missing_ok=True)
        return True
    except OSError:
        pass
    with _later_lk:
        try:
            old = set(_LATER.read_text("utf-8").splitlines()) if _LATER.exists() else set()
            old.add(str(f))
            _LATER.write_text("\n".join(sorted(old)), "utf-8")
        except OSError:
            pass
    _start_later()
    return False


def _retry_later():
    with _later_lk:
        try:
            todo = [l for l in _LATER.read_text("utf-8").splitlines() if l] if _LATER.exists() else []
        except OSError:
            return True
        left = []
        for l in todo:
            try:
                Path(l).unlink(missing_ok=True)
            except OSError:
                left.append(l)
        try:
            if left:
                _LATER.write_text("\n".join(left), "utf-8")
            else:
                _LATER.unlink(missing_ok=True)
        except OSError:
            pass
        return not left


def _start_later():
    global _later_thread
    if _later_thread and _later_thread.is_alive():
        return

    def run():
        for _ in range(240):  # every 30 s for up to 2 hours; the rest is retried at the next launch
            if _retry_later():
                return
            time.sleep(30)
    _later_thread = threading.Thread(target=run, daemon=True)
    _later_thread.start()

SPEAKER_COLORS = ["#FFFFFF", "#FFD84D", "#7FE3FF", "#FF9EC7", "#B4FF8A", "#FFB070"]

DEFAULT_SETTINGS = {
    "mode": "podcast",         # podcast (cameras per speaker + mics) | general (one ordinary video) | audio (sound only)
    "format": "9:16",          # 9:16 | 16:9 | 1:1 | 4:5
    "height": 1920,
    "fps": 30,
    "intro_split": 6.0,        # seconds of shared (split/wide) shot at the start
    "min_shot": 2.0,           # minimum seconds per shot
    "switch_delay": 0.5,       # new speaker must talk this long before cutting
    "punch_in": True,          # alternate wide/close-up during long monologues
    "punch_every": 9.0,
    "zoom": 1.18,
    "overlap_split": True,     # both talk at once -> split / wide
    "sub_enabled": True,
    "sub_size": 90,            # px at 1080 width
    "sub_pos": 0.70,           # vertical position (0 top .. 1 bottom), center of text
    "sub_max_words": 4,
    "sub_max_chars": 22,
    "sub_font": "Heebo ExtraBold",
    "sub_outline": 5,
    "sub_box": False,
    "sub_box_mode": "dark",    # dark | speaker (box filled with the speaker colour)
    "sub_shadow": 0,
    "sub_color": "speaker",    # speaker | white
    "sub_hl": False,           # highlight the word being spoken
    "sub_anim": "pop",         # pop | fade | none
    "sub_preset": "classic",
    "loudnorm": True,
    "lufs": -14,
    "loud_target": "streaming",  # loudness.TARGETS id used when loudnorm is on
    "whisper_model": "ivrit-ai/whisper-large-v3-turbo-ct2",
    "intro_file": None,
    "gfx_accent": "#c6f432",   # colour of text graphics (boxes / highlights)
    "logo_file": None,
    "logo_on": False,
    "logo_pos": "te",          # ts | te | bs | be  (s = right side, e = left side)
    "logo_size": 0.14,         # width as a fraction of the video width
    "logo_opacity": 0.9,
    "gfx_off": False,
    "gfx_bg": "#16223d",       # box colour of name cards / titles
    "gfx_fg": "#ffffff",       # their text colour
    "gfx_font": "",            # "" = the template's own fonts
    "sub_fg": "#FFFFFF",       # sub_color == "custom"
    "sub_box_col": "#000000",  # sub_box_mode == "custom"
    "sub_ol_col": "#000000",   # outline colour
    "sub_hl_col": "",          # colour of the spoken word, "" = automatic          # timeline: hide the graphics track
    "video_off": False,        # timeline: hide the video track (black picture, audio stays)
    "spk_on": False,           # per-speaker name card that follows who is talking
    "spk_mode": "always",      # always = stays on and switches with the speaker; turn = a few seconds per turn
    "spk_dur": 5,
    "spk_tpl": "lower",
    "spk_anchor": "bs",
    "spk_fx": None,            # free position (fraction of width/height of the card's top-left), None = anchor
    "spk_fy": None,
    "spk_scale": 1,
    "clean_on": True,          # audio cleanup
    "clean_nr": 10,            # hiss / broadband noise reduction (dB)
    "clean_gate": True,        # lower each mic when its speaker isn't talking
    "clean_floor": -18,        # how much to lower (dB)
    "clean_hpf": 80,           # high-pass (Hz), 0 = off
}


def _pdir(pid):
    return PROJECTS / pid


def new_project(name):
    pid = time.strftime("%Y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:4]
    d = _pdir(pid)
    for sub in ("media", "cache", "exports", "proxies"):
        (d / sub).mkdir(parents=True, exist_ok=True)
    p = {
        "id": pid, "name": name or "פרק חדש", "created": time.time(),
        "speakers": [
            {"id": "s1", "name": "מנחה", "color": SPEAKER_COLORS[0]},
            {"id": "s2", "name": "אורח", "color": SPEAKER_COLORS[1]},
        ],
        "cameras": [], "audio": [],
        "sync": None, "activity": None,
        "segments": [], "subtitles": [], "graphics": [],
        "settings": dict(DEFAULT_SETTINGS),
        "status": {},
    }
    save(p)
    return p


def load(pid):
    with _lock:
        p = json.loads((_pdir(pid) / "project.json").read_text("utf-8"))
    s = dict(DEFAULT_SETTINGS); s.update(p.get("settings") or {}); p["settings"] = s
    return p


def save(p, write_pod=True):
    with _lock:
        f = _pdir(p["id"]) / "project.json"
        tmp = f.with_suffix(".tmp")
        tmp.write_text(json.dumps(p, ensure_ascii=False, indent=1), "utf-8")
        os.replace(tmp, f)
        if write_pod and p.get("pod_path"):
            try:  # keep the user's .pod file always up to date
                from . import podfile
                podfile.write(p)
            except Exception:
                pass


def update(pid, fn):
    """Atomic read-modify-write."""
    with _lock:
        p = load(pid)
        fn(p)
        save(p)
        return p


def list_projects():
    out = []
    for d in sorted(PROJECTS.iterdir(), reverse=True):
        f = d / "project.json"
        if f.exists():
            try:
                p = json.loads(f.read_text("utf-8"))
                out.append({"id": p["id"], "name": p["name"], "created": p["created"],
                            "cameras": len(p["cameras"]), "audio": len(p["audio"]),
                            "duration": (p.get("sync") or {}).get("duration"), "pod_path": p.get("pod_path"),
                            "thumb": next((c.get("thumb") for c in p["cameras"] if c.get("thumb")), None)})
            except Exception:
                pass
    return out


def delete_project(pid):
    shutil.rmtree(_pdir(pid), ignore_errors=True)


def path(pid, *parts):
    return _pdir(pid).joinpath(*parts)


def media_path(p, item):
    """Absolute path of a media item (copied into project or linked by path)."""
    f = item["file"]
    return Path(f) if os.path.isabs(f) else _pdir(p["id"]) / f


if _LATER.exists():  # files that were locked last time
    _start_later()
