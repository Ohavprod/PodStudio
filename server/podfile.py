"""PodStudio project files (*.pod): a small JSON file that holds the whole edit and points at the media
on disk. Media is never copied into the .pod. Paths are stored both absolute and relative to the .pod,
so a folder with the .pod + media can be moved or opened on another computer."""
import json, os, subprocess, sys, time
from pathlib import Path
from . import store
from .convert import VIDEO_GLOB, AUDIO_GLOB, IMAGE_GLOB
from .appdirs import ROOT, FROZEN, CODE

FORMAT = "podstudio-project"


def _app_version():
    try:
        return (CODE / "VERSION").read_text().strip()
    except Exception:
        return "?"


def write(p, path=None):
    path = Path(path or p.get("pod_path"))
    if path.suffix.lower() != ".pod":
        path = path.with_suffix(".pod")
    d = json.loads(json.dumps(p))  # deep copy
    base = path.parent
    for key in ("cameras", "audio", "library", "luts"):
        for it in d.get(key) or []:
            ab = store.media_path(p, it)
            it["abs"] = str(ab)
            try:
                it["rel"] = os.path.relpath(ab, base)
            except ValueError:  # other drive on Windows
                it["rel"] = None
    intro = d["settings"].get("intro_file")
    if intro and not os.path.isabs(intro):
        d["settings"]["intro_file"] = str(store.path(p["id"], intro))
    logo = d["settings"].get("logo_file")
    if logo:  # small image: travel inside the .pod so the project opens complete on another computer
        lp = store.path(p["id"], logo)
        if lp.is_file() and lp.stat().st_size < 4 << 20:
            import base64
            d["logo_embed"] = {"name": lp.name, "data": base64.b64encode(lp.read_bytes()).decode()}
    try:  # fonts the user installed: travel inside the .pod too
        from . import fonts
        used = {d["settings"].get("sub_font"), d["settings"].get("gfx_font")}
        emb = []
        for x in fonts.list_fonts():
            if not x["builtin"] and x["name"] in used:
                fp = fonts.USER / x["file"]
                if fp.stat().st_size < 8 << 20:
                    import base64
                    emb.append({"file": x["file"], "data": base64.b64encode(fp.read_bytes()).decode()})
        if emb:
            d["fonts_embed"] = emb
    except Exception:
        pass
    d.pop("pod_path", None)
    doc = {"format": FORMAT, "version": 1, "app_version": _app_version(), "saved": time.time(), "project": d}
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(doc, ensure_ascii=False), "utf-8")
    os.replace(tmp, path)
    return str(path)


def _resolve(it, base):
    for cand in (it.get("abs"), (base / it["rel"]) if it.get("rel") else None, base / Path(it.get("abs") or it["file"]).name,
                 it.get("orig")):  # last: a converted copy that is gone, use the file it was made from
        if cand and Path(cand).is_file():
            return str(Path(cand).resolve())
    return None


def read(path):
    """Import a .pod into the local store. Returns (project_id, needs) where needs lists rebuild steps."""
    path = Path(path)
    doc = json.loads(path.read_text("utf-8"))
    if doc.get("format") != FORMAT:
        raise RuntimeError("זה לא קובץ פרויקט של PodStudio")
    p = doc["project"]
    base = path.parent
    missing = []
    for key in ("cameras", "audio", "library", "luts"):
        for it in p.get(key) or []:
            r = _resolve(it, base)
            if r:
                it["file"] = r
                it.pop("missing", None)
            else:
                it["missing"] = True
                missing.append(it["name"])
            it.pop("abs", None); it.pop("rel", None)
            for k in ("proxy", "thumb", "mask"):
                if it.get(k) and not (store.PROJECTS / p["id"] / it[k]).exists():
                    it.pop(k, None)
    intro = p["settings"].get("intro_file")
    if intro and not Path(intro).exists():
        p["settings"]["intro_file"] = None
    pdir = store.PROJECTS / p["id"]
    for sub in ("media", "cache", "exports", "proxies"):
        (pdir / sub).mkdir(parents=True, exist_ok=True)
    for fe in p.pop("fonts_embed", None) or []:  # install fonts that came inside the .pod
        try:
            import base64, tempfile
            from . import fonts
            with tempfile.NamedTemporaryFile(delete=False, suffix=Path(fe["file"]).suffix or ".ttf") as t:
                t.write(base64.b64decode(fe["data"]))
            fonts.add_file(t.name, "pod", fe["file"])
            store.unlink(t.name)
        except Exception:
            pass
    emb = p.pop("logo_embed", None)
    logo = p["settings"].get("logo_file")
    if logo and not (pdir / logo).is_file():
        if emb:
            import base64
            rel = "media/" + "".join(ch for ch in emb["name"] if ch not in '\\/:*?"<>|')
            (pdir / rel).write_bytes(base64.b64decode(emb["data"]))
            p["settings"]["logo_file"] = rel
        else:
            p["settings"]["logo_file"] = None
    p["pod_path"] = str(path.resolve())
    store.save(p, write_pod=False)
    needs = []
    if p.get("sync") and not (pdir / "cache" / "mix.wav").exists():
        needs.append("mix")
    return p["id"], needs, missing


def dialog(save, initial_name="episode.pod", initial_dir=None):
    """Native file dialog on the user's machine (the server runs locally). Returns path or None."""
    code = (
        "import sys,tkinter as tk\nfrom tkinter import filedialog\n"
        "r=tk.Tk();r.withdraw();r.attributes('-topmost',True)\n"
        "ft=[('PodStudio project','*.pod')]\n"
        + (f"p=filedialog.asksaveasfilename(defaultextension='.pod',filetypes=ft,initialfile={initial_name!r},"
           f"initialdir={initial_dir!r},title='שמירת פרויקט')\n" if save else
           f"p=filedialog.askopenfilename(filetypes=ft,initialdir={initial_dir!r},title='פתיחת פרויקט')\n")
        + "sys.stdout.buffer.write((p or '').encode('utf-8'))\n")  # Hebrew paths: always UTF-8 on the pipe
    try:
        if FROZEN:  # installed app: the exe itself shows the dialog and writes the answer to a temp file
            import tempfile
            fd, res = tempfile.mkstemp(suffix=".txt"); os.close(fd)
            try:
                rc = subprocess.run([sys.executable, "--file-dialog", "save" if save else "open", res,
                                     initial_name or "", initial_dir or ""], timeout=600).returncode
                txt = Path(res).read_text("utf-8").strip()
            finally:
                store.unlink(Path(res))
            return {"error": "no-dialog"} if rc != 0 else {"path": txt or None}
        out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, timeout=600,
                             encoding="utf-8", errors="replace")
        if out.returncode != 0:
            return {"error": "no-dialog"}
        return {"path": out.stdout.strip() or None}
    except Exception:
        return {"error": "no-dialog"}


MEDIA_TYPES = {
    "video": [("וידאו", VIDEO_GLOB), ("כל הקבצים", "*.*")],
    "audio": [("אודיו", AUDIO_GLOB), ("וידאו", VIDEO_GLOB), ("כל הקבצים", "*.*")],
    "image": [("תמונה", IMAGE_GLOB), ("כל הקבצים", "*.*")],
    "any": [("מדיה", f"{VIDEO_GLOB} {AUDIO_GLOB} {IMAGE_GLOB}"), ("וידאו", VIDEO_GLOB), ("אודיו", AUDIO_GLOB),
            ("תמונה", IMAGE_GLOB), ("כל הקבצים", "*.*")],
}


def _ask(mode, title, initial_dir):
    """Run one native dialog in a helper process. mode: dir | media:<kind>."""
    if mode == "dir":
        call = f"p=filedialog.askdirectory(initialdir={initial_dir!r},title={title!r},mustexist=True)\n"
    elif mode.startswith("medias"):
        ft = MEDIA_TYPES.get(mode.split(":", 1)[-1], MEDIA_TYPES["any"])
        call = (f"p=filedialog.askopenfilenames(initialdir={initial_dir!r},title={title!r},filetypes={ft!r})\n"
                "p='\\n'.join(p) if p else ''\n")
    else:
        ft = MEDIA_TYPES.get(mode.split(":", 1)[-1], MEDIA_TYPES["any"])
        call = f"p=filedialog.askopenfilename(initialdir={initial_dir!r},title={title!r},filetypes={ft!r})\n"
    code = ("import sys,tkinter as tk\nfrom tkinter import filedialog\n"
            "r=tk.Tk();r.withdraw();r.attributes('-topmost',True)\n" + call +
            "sys.stdout.buffer.write((p or '').encode('utf-8'))\n")
    try:
        if FROZEN:
            import tempfile
            fd, res = tempfile.mkstemp(suffix=".txt"); os.close(fd)
            try:
                rc = subprocess.run([sys.executable, "--file-dialog", mode, res, title or "", initial_dir or ""],
                                    timeout=600).returncode
                txt = Path(res).read_text("utf-8").strip()
            finally:
                store.unlink(Path(res))
            return {"error": "no-dialog"} if rc != 0 else {"path": txt or None}
        out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, timeout=600,
                             encoding="utf-8", errors="replace")
        if out.returncode != 0:
            return {"error": "no-dialog"}
        return {"path": out.stdout.strip() or None}
    except Exception:
        return {"error": "no-dialog"}


def pick_folder(initial_dir=None, title="לאן לשמור את הקבצים המיוצאים?"):
    """Native folder picker. Returns {"path"} / {"path": None} / {"error"}."""
    return _ask("dir", title, initial_dir)


def pick_medias(kind="any", initial_dir=None, title="בחירת קבצים"):
    """Native multi-file picker. Returns {"paths": [...]} / {"paths": []} / {"error"}."""
    r = _ask("medias:" + kind, title, initial_dir)
    if r.get("error"):
        return r
    return {"paths": [x for x in (r.get("path") or "").split("\n") if x.strip()]}


def pick_media(kind="any", initial_dir=None, title="בחירת קובץ"):
    """Native open-file picker for a video / audio / image file."""
    return _ask("media:" + kind, title, initial_dir)


def dialog_main(mode, out_file, initial_name, initial_dir):
    """Body of the dialog process in the installed app (PodStudio.exe --file-dialog ...)."""
    import tkinter as tk
    from tkinter import filedialog
    r = tk.Tk(); r.withdraw(); r.attributes("-topmost", True)
    ft = [("PodStudio project", "*.pod")]
    if mode == "dir":
        p = filedialog.askdirectory(initialdir=initial_dir or None, title=initial_name or "בחירת תיקייה", mustexist=True)
    elif mode.startswith("medias"):
        p = "\n".join(filedialog.askopenfilenames(initialdir=initial_dir or None, title=initial_name or "בחירת קבצים",
                                                    filetypes=MEDIA_TYPES.get(mode.split(":", 1)[-1], MEDIA_TYPES["any"])) or ())
    elif mode.startswith("media"):
        p = filedialog.askopenfilename(initialdir=initial_dir or None, title=initial_name or "בחירת קובץ",
                                       filetypes=MEDIA_TYPES.get(mode.split(":", 1)[-1], MEDIA_TYPES["any"]))
    elif mode == "save":
        p = filedialog.asksaveasfilename(defaultextension=".pod", filetypes=ft, initialfile=initial_name or "episode.pod",
                                         initialdir=initial_dir or None, title="שמירת פרויקט")
    else:
        p = filedialog.askopenfilename(filetypes=ft, initialdir=initial_dir or None, title="פתיחת פרויקט")
    Path(out_file).write_text(p or "", "utf-8")
