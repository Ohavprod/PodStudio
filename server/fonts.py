"""Fonts for subtitles and graphics: the bundled Heebo weights, free Google Fonts installed on demand,
and the user's own font files.

A font is identified by its full name (name table ID 4, e.g. "Rubik Bold"): libass matches \\fn and the
Style font against full names, and the browser preview gets an @font-face with that same name.
User fonts live in <PODSTUDIO_HOME>/fonts with a small registry (fonts.json).
"""
import json
import re
import shutil
import time
import urllib.parse
import urllib.request
from functools import lru_cache
from pathlib import Path

from . import store

from .appdirs import ROOT as _ROOT
APP_FONTS = _ROOT / "fonts"
USER = store.BASE / "fonts"
REG = USER / "fonts.json"
CATALOG = USER / "catalog.json"
UA = {"User-Agent": "Mozilla/4.0 (PodStudio)"}  # an old UA makes Google serve plain, complete .ttf files

BUILTIN = [
    {"name": "Heebo Black", "family": "Heebo", "weight": 900, "file": "Heebo-Black.ttf"},
    {"name": "Heebo ExtraBold", "family": "Heebo", "weight": 800, "file": "Heebo-ExtraBold.ttf"},
    {"name": "Heebo Bold", "family": "Heebo", "weight": 700, "file": "Heebo-Bold.ttf"},
    {"name": "Heebo Regular", "family": "Heebo", "weight": 400, "file": "Heebo-Regular.ttf"},
]

# used when fonts.google.com can't be reached: popular families, every one of them with Hebrew
FALLBACK = ["Heebo", "Rubik", "Assistant", "Secular One", "Suez One", "Varela Round", "Frank Ruhl Libre", "Alef",
            "Amatic SC", "Bellefair", "David Libre", "Miriam Libre", "Noto Sans Hebrew", "Noto Serif Hebrew",
            "IBM Plex Sans Hebrew", "Karantina", "Fredoka", "Playpen Sans Hebrew", "Tinos", "Arimo", "Cousine",
            "M PLUS 1p", "Noto Rashi Hebrew", "Solitreo", "Bona Nova", "Taamey Frank CLM", "Rubik Dirt",
            "Rubik Glitch", "Rubik Wet Paint", "Rubik Bubbles", "Rubik Beastly", "Rubik Moonrocks",
            "Rubik Spray Paint", "Rubik Vinyl", "Rubik Microbe", "Rubik Puddles", "Rubik Maze", "Rubik Iso",
            "Rubik Doodle Shadow", "Rubik Scribble", "Rubik 80s Fade", "Rubik Gemstones", "Rubik Broken Fax",
            "Rubik Burned", "Rubik Distressed", "Rubik Marker Hatch", "Rubik Maps", "Rubik Pixels",
            "Rubik Storm", "Rubik Lines", "Rubik Mono One", "Montserrat", "Roboto", "Open Sans", "Poppins",
            "Inter", "Bebas Neue", "Oswald", "Anton", "Lato", "Raleway", "Playfair Display", "Nunito"]


def _info(path):
    from fontTools.ttLib import TTFont
    f = TTFont(str(path), lazy=True)
    names = {}
    for r in f["name"].names:
        if r.nameID in (1, 2, 4, 16) and (r.nameID not in names or r.platformID == 3):
            try:
                names[r.nameID] = r.toUnicode().strip()
            except Exception:
                pass
    full = names.get(4) or f"{names.get(1, path.stem)} {names.get(2, '')}".strip()
    os2 = f["OS/2"] if "OS/2" in f else None
    upm = f["head"].unitsPerEm
    k = ((os2.usWinAscent + os2.usWinDescent) / upm) if os2 and os2.usWinAscent else 1.2
    return {"name": full, "family": names.get(16) or names.get(1) or full,
            "weight": int(os2.usWeightClass) if os2 else 400, "k": round(k, 5),
            "hebrew": 0x05D0 in (f.getBestCmap() or {})}


def _load_reg():
    try:
        return [x for x in json.loads(REG.read_text("utf-8")) if (USER / x["file"]).is_file()]
    except Exception:
        return []


def _save_reg(reg):
    USER.mkdir(parents=True, exist_ok=True)
    REG.write_text(json.dumps(reg, ensure_ascii=False, indent=1), "utf-8")
    font_k.cache_clear()
    path_of.cache_clear()


def list_fonts():
    out = []
    for b in BUILTIN:
        out.append({**b, "builtin": True, "k": font_k(b["name"]), "hebrew": True})
    out += [{**x, "builtin": False} for x in _load_reg()]
    return out


@lru_cache(maxsize=64)
def path_of(name):
    for b in BUILTIN:
        if b["name"] == name:
            return APP_FONTS / b["file"]
    for x in _load_reg():
        if x["name"] == name:
            return USER / x["file"]
    return APP_FONTS / "Heebo-Bold.ttf"


@lru_cache(maxsize=64)
def font_k(name):
    """libass line height / em for a font (Heebo: 1.46875). Converts a CSS em size to an ASS \\fs."""
    try:
        return _info(path_of(name))["k"]
    except Exception:
        return 1.46875


def add_file(src, source="upload", orig_name=None):
    """Register a .ttf/.otf file. Returns the registry entry (an existing one when the font is already there)."""
    info = _info(Path(src))  # raises on a file that is not a font
    reg = _load_reg()
    hit = next((x for x in reg if x["name"] == info["name"]), None)
    if hit:
        return hit
    USER.mkdir(parents=True, exist_ok=True)
    ext = Path(orig_name or str(src)).suffix.lower() if Path(orig_name or str(src)).suffix.lower() in (".ttf", ".otf") else ".ttf"
    safe = re.sub(r"[^\w\-]+", "_", info["name"]).strip("_") or "font"
    dst = USER / (safe + ext)
    n = 1
    while dst.exists():
        dst = USER / f"{safe}_{n}{ext}"
        n += 1
    shutil.copyfile(src, dst)
    entry = {**info, "file": dst.name, "source": source, "added": time.time()}
    reg.append(entry)
    _save_reg(reg)
    return entry


def remove(name):
    reg = _load_reg()
    hit = next((x for x in reg if x["name"] == name), None)
    if not hit:
        return False
    (USER / hit["file"]).unlink(missing_ok=True)
    _save_reg([x for x in reg if x is not hit])
    return True


def install_google(family, weight=700):
    q = urllib.parse.quote(family)
    css_url = f"https://fonts.googleapis.com/css2?family={q}:wght@{int(weight)}"
    try:
        with urllib.request.urlopen(urllib.request.Request(css_url, headers=UA), timeout=20) as r:
            css = r.read().decode("utf-8", "replace")
    except Exception:
        # some families have a single fixed weight: ask without a weight
        with urllib.request.urlopen(urllib.request.Request(f"https://fonts.googleapis.com/css2?family={q}",
                                                           headers=UA), timeout=20) as r:
            css = r.read().decode("utf-8", "replace")
    urls = re.findall(r"url\((https://[^)]+\.(?:ttf|otf))\)", css)
    if not urls:
        raise RuntimeError("הגופן לא נמצא ב-Google Fonts")
    USER.mkdir(parents=True, exist_ok=True)
    tmp = USER / f".dl_{int(time.time() * 1000)}.ttf"
    try:
        with urllib.request.urlopen(urllib.request.Request(urls[0], headers=UA), timeout=60) as r:
            tmp.write_bytes(r.read())
        return add_file(tmp, "google")
    finally:
        tmp.unlink(missing_ok=True)


def catalog(refresh=False):
    """Every Google Fonts family: [{f: family, h: has Hebrew, w: [weights], c: category}], most popular first."""
    if not refresh and CATALOG.is_file() and time.time() - CATALOG.stat().st_mtime < 14 * 86400:
        try:
            return json.loads(CATALOG.read_text("utf-8"))
        except Exception:
            pass
    try:
        with urllib.request.urlopen(urllib.request.Request("https://fonts.google.com/metadata/fonts", headers=UA),
                                    timeout=20) as r:
            raw = r.read().decode("utf-8", "replace")
        raw = raw[raw.index("{"):]
        fams = json.loads(raw).get("familyMetadataList") or []
        fams.sort(key=lambda x: x.get("popularity") or 1e9)
        out = []
        for x in fams:
            ws = sorted({int(k) for k in (x.get("fonts") or {}) if k.isdigit()})
            out.append({"f": x["family"], "h": "hebrew" in (x.get("subsets") or []), "w": ws or [400],
                        "c": x.get("category") or ""})
        USER.mkdir(parents=True, exist_ok=True)
        CATALOG.write_text(json.dumps(out, ensure_ascii=False), "utf-8")
        return out
    except Exception:
        if CATALOG.is_file():
            return json.loads(CATALOG.read_text("utf-8"))
        latin = {"Rubik Mono One", "Montserrat", "Roboto", "Open Sans", "Poppins", "Inter", "Bebas Neue", "Oswald",
                 "Anton", "Lato", "Raleway", "Playfair Display", "Nunito"}
        return [{"f": f, "h": f not in latin, "w": [400, 700, 900], "c": "", "offline": True} for f in FALLBACK]


def copy_to(dst):
    """Put the user's fonts next to the bundled ones for libass (fontsdir)."""
    dst = Path(dst)
    dst.mkdir(parents=True, exist_ok=True)
    for x in _load_reg():
        s, d = USER / x["file"], dst / x["file"]
        if not d.exists() or d.stat().st_size != s.stat().st_size:
            shutil.copyfile(s, d)

