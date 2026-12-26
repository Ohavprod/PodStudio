"""PodStudio local server (FastAPI). Run:  python -m server"""
import asyncio, json, os, shutil, subprocess, sys, threading, time, traceback, uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, UploadFile, File, Form
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

from . import store, media, sync, speakers, edit, subtitles, render, podfile, update, loudness, graphics, shorts, fonts
from . import timeline, color, matte, silence, voice, chapters, stabilize, youtube, vst, convert, enhance
from .recorder import REC

from .appdirs import ROOT, FROZEN, CODE
app = FastAPI(title="PodStudio")
pool = ThreadPoolExecutor(max_workers=2)
# exports wait in their own line, one at a time: two full renders side by side starve each other (and the
# PC's memory), and a second export started from another tab must never stop the first one
render_pool = ThreadPoolExecutor(max_workers=1)
threading.Thread(target=media.hw_encoder, daemon=True).start()  # find the graphics card encoder early
JOBS = {}


# ---------------- jobs ----------------
class Job:
    def __init__(self, pid, kind, title):
        self.id = uuid.uuid4().hex[:10]
        self.pid, self.kind, self.title = pid, kind, title
        self.status, self.progress, self.step, self.error = "queued", 0.0, "", None
        self.log, self.result, self.cancelled = [], None, False
        self.created = time.time()
        JOBS[self.id] = self

    def to(self):
        return {k: getattr(self, k) for k in
                ("id", "pid", "kind", "title", "status", "progress", "step", "error", "log", "result", "created")}

    def say(self, m):
        self.log.append(m)
        self.log = self.log[-30:]


def submit(job, fn, where=None):
    def run():
        if job.cancelled:
            job.status = "cancelled"
            return
        job.status = "running"
        try:
            job.result = fn(job)
            job.status, job.progress = "done", 1.0
        except Exception as e:
            job.status = "cancelled" if job.cancelled else "error"
            job.error = str(e)
            traceback.print_exc()
    (where or pool).submit(run)
    return job.to()


# ---------------- projects ----------------
@app.get("/api/projects")
def projects():
    return store.list_projects()


@app.post("/api/projects")
async def create(req: Request):
    b = await req.json()
    return store.new_project(b.get("name"))


def _mark_missing(p):
    """Flag media whose file is gone (moved, renamed, other computer) so the UI can offer to pick it again."""
    for key in ("cameras", "audio", "library"):
        for it in p.get(key) or []:
            try:
                ok = store.media_path(p, it).is_file()
            except Exception:
                ok = False
            if ok:
                it.pop("missing", None)
            else:
                it["missing"] = True
            if it.get("enh"):  # the improved sound is there (else the original plays, and an export makes it again)
                it["enh"]["ok"] = bool(enhance.ready(p, it))
    return p


@app.get("/api/projects/{pid}")
def get_project(pid: str):
    try:
        p = _mark_missing(store.load(pid))
    except FileNotFoundError:
        raise HTTPException(404)
    # editor files added before 1.41 have no channel count (needed to split stereo into mono clips)
    todo = [it for it in p.get("library") or [] if "channels" not in it and it.get("kind") != "image" and not it.get("missing")]
    if todo:
        found = {}
        for it in todo:
            try:
                a = media.probe(store.media_path(p, it))["audio"]
                found[it["id"]] = a["channels"] if a else 0
            except Exception:
                pass
        for it in todo:
            if it["id"] in found:
                it["channels"] = found[it["id"]]

        def fn(q):
            for it in q.get("library") or []:
                if it["id"] in found:
                    it["channels"] = found[it["id"]]
        store.update(pid, fn)
    return p


def _find_item(p, mid):
    for key in ("cameras", "audio", "library"):
        for it in p.get(key) or []:
            if it["id"] == mid:
                return key, it
    return None, None


def _relink_one(pid, mid, path):
    """Point a media item at a new file on disk. Keeps everything else (speaker, channel map, sync, edits)."""
    p = store.load(pid)
    key, it = _find_item(p, mid)
    if not it:
        raise HTTPException(404, "הקובץ לא נמצא בפרויקט")
    path = os.path.abspath(path)
    try:
        path, conv = _ready_media(pid, "audio" if key == "audio" or it.get("kind") == "audio" else "clip", path, it["name"])
        info = _info(_full(pid, path))
    except Exception as e:
        raise HTTPException(400, f"לא הצלחתי לקרוא את הקובץ: {e}")
    kind = it.get("kind") or ("video" if key == "cameras" else "audio")
    if kind in ("video", "image") and not info["video"]:
        raise HTTPException(400, "בקובץ שבחרת אין וידאו. צריך לבחור קובץ וידאו")
    if kind == "audio" and not info["audio"]:
        raise HTTPException(400, "בקובץ שבחרת אין אודיו")
    old_dur = it.get("duration") or 0
    upd = {"file": path}
    if kind != "image":
        upd["duration"] = info["duration"]
    if info["video"] and kind != "audio":
        upd.update(width=info["video"]["width"], height=info["video"]["height"])
        if key == "cameras":
            upd.update(info["video"])
    if key == "cameras":
        upd["has_audio"] = bool(info["audio"])
    if key == "library":
        upd["has_audio"] = bool(info["audio"])
    if key == "audio":
        ch = info["audio"]["channels"]
        cm = list(it.get("channel_map") or [])
        upd["channels"] = ch
        upd["channel_map"] = (cm + [None] * ch)[:ch]

    # the same file moved (same length): keep its preview, masks and stabilized copies
    same = kind == "image" or abs((upd.get("duration") or old_dur) - old_dur) <= 1.0
    keep = key == "audio" or (same and (kind == "image" or (it.get("proxy") and store.path(pid, it["proxy"]).is_file())))

    def fn(q):
        for x in q.get(key) or []:
            if x["id"] == mid:
                x.update(upd)
                x.pop("missing", None)
                x.pop("conv", None)
                x.pop("orig", None)
                x.update(conv)
                if not keep:
                    for k in ("proxy", "mask", "stab"):
                        x.pop(k, None)
                if not same:
                    x.pop("enh", None)
                    if kind != "image":
                        x.pop("thumb", None)
                if kind == "image":
                    x["thumb"] = None if os.path.isabs(path) else path
    store.update(pid, fn)
    _, fresh = _find_item(store.load(pid), mid)
    if not keep or conv.get("conv") == "wait" or (kind == "image" and not fresh.get("thumb")):
        start_proxy(pid, fresh, key)
    return {"id": mid, "name": it["name"], "changed": abs((upd.get("duration") or old_dur) - old_dur) > 1.0}


@app.post("/api/projects/{pid}/relink")
async def relink(pid: str, req: Request):
    """Pick the file of a missing (or any) media item again. Without "path" a native file dialog opens.
    Other missing files with the same name in the chosen folder are relinked too."""
    b = await req.json()
    p = store.load(pid)
    key, it = _find_item(p, b.get("mid"))
    if not it:
        raise HTTPException(404, "הקובץ לא נמצא בפרויקט")
    path = (b.get("path") or "").strip().strip('"')
    if not path:
        old = store.media_path(p, it)
        start = str(old.parent) if old.parent.is_dir() else (str(Path(p["pod_path"]).parent) if p.get("pod_path") else None)
        kind = it.get("kind") or ("video" if key == "cameras" else "audio")
        r = podfile.pick_media(kind, start, f"איפה נמצא הקובץ {Path(it['file']).name}?")
        if r.get("error") or not r.get("path"):
            return r
        path = r["path"]
    if not os.path.isfile(path):
        raise HTTPException(400, "הקובץ לא נמצא בנתיב הזה")
    done = [_relink_one(pid, it["id"], path)]
    folder = Path(path).parent
    for k2 in ("cameras", "audio", "library"):  # the rest of the missing files are often in the same folder
        for x in _mark_missing(store.load(pid)).get(k2) or []:
            if x.get("missing"):
                cand = folder / Path(x["file"]).name
                if cand.is_file():
                    try:
                        done.append(_relink_one(pid, x["id"], str(cand)))
                    except HTTPException:
                        pass
    return {"relinked": done, "project": _mark_missing(store.load(pid))}


@app.post("/api/pick_dir")
async def pick_dir(req: Request):
    b = await req.json() if (await req.body()) else {}
    return podfile.pick_folder(b.get("initial") or None, b.get("title") or "בחירת תיקייה")


EDITABLE_TOP = ("name", "speakers", "segments", "subtitles", "graphics", "timeline", "chapters", "markers")
CAM_FIELDS = ("speaker", "name", "fx", "fy", "cz", "face", "manual_offset")
AUD_FIELDS = ("channel_map", "name", "gain_db", "muted", "manual_offset", "ch_muted", "mixed", "fx")


@app.patch("/api/projects/{pid}")
async def patch(pid: str, req: Request):
    b = await req.json()

    def fn(p):
        for k in EDITABLE_TOP:
            if k in b:
                p[k] = b[k]
        if "settings" in b:
            p["settings"].update(b["settings"])
        if "activity_labels" in b and p.get("activity"):
            labels = b["activity_labels"]
            if isinstance(labels, list) and len(labels) == len(p["activity"]["labels"]):
                p["activity"]["labels"] = [str(x or "") for x in labels]
        for key, fields in (("cameras", CAM_FIELDS), ("audio", AUD_FIELDS)):
            for upd in b.get(key, []):
                for it in p[key]:
                    if it["id"] == upd.get("id"):
                        for f in fields:
                            if f in upd:
                                it[f] = upd[f]
                        if key == "audio" and upd.get("mixed"):  # everybody in one file: no channel per speaker
                            it["channel_map"] = [None] * len(it.get("channel_map") or [])
                        elif key == "audio" and any(upd.get("channel_map") or []):
                            it["mixed"] = False
    return store.update(pid, fn)


@app.delete("/api/projects/{pid}")
def delete(pid: str):
    store.delete_project(pid)
    return {"ok": True}


def _same_lr(path):
    """True when both channels of a stereo file hold (almost) the same signal, e.g. a recorder's mixed track."""
    import numpy as np
    try:
        x = media.read_audio(path, 8000, 2, dur=180)
        a, b = x[:, 0].astype(np.float64), x[:, 1].astype(np.float64)
        if a.std() < 1e-4 or b.std() < 1e-4:
            return False
        return abs(float(np.corrcoef(a, b)[0, 1])) > 0.97  # same signal, also with one side inverted
    except Exception:
        return False


def _full(pid, rel_or_abs):
    return Path(rel_or_abs) if os.path.isabs(rel_or_abs) else store.path(pid, rel_or_abs)


def _info(full):
    info = media.probe(full)
    if info["duration"] <= 0 and Path(full).suffix.lower() not in timeline.IMAGE_EXT:
        info["duration"] = convert.measure(full)  # recordings made in a browser do not say how long they are
    return info


def _conv_name(pid, name, ext):
    safe = "".join(ch for ch in name if ch not in '\\/:*?"<>|').strip()[:80] or "file"
    return f"media/{uuid.uuid4().hex[:4]}_{safe}.{ext}"


def _ready_media(pid, kind, rel_or_abs, name):
    """Recognise a less common format and swap it for a converted copy in the project's folder. Sound and pictures
    are converted here (seconds); a long video is only marked (conv "wait") and start_proxy converts it in the
    background, until then the original is used. Returns (file to use, fields for the media item)."""
    full = _full(pid, rel_or_abs)
    if kind == "logo" and full.suffix.lower() == ".svg":
        return rel_or_abs, {}
    target = convert.plan(full, "audio" if kind == "audio" else "clip")
    if not target or (target == "wav" and kind not in ("audio", "clip")):  # sound where a picture is needed: refused later
        return rel_or_abs, {}
    if target == "mp4" and kind != "intro":
        return rel_or_abs, {"conv": "wait"}
    rel = _conv_name(pid, name, {"anim": "mp4"}.get(target, target))
    job = Job(pid, "convert", f"המרה {convert.label(full, target)} – {name}")
    job.status = "running"
    try:
        convert.run(full, store.path(pid, rel), target, lambda f: setattr(job, "progress", f), lambda: job.cancelled)
        job.status, job.progress = "done", 1.0
    except Exception as e:
        job.status, job.error = "cancelled" if job.cancelled else "error", str(e)
        raise
    out = {"conv": convert.label(full, target)}
    if os.path.isabs(rel_or_abs):
        out["orig"] = rel_or_abs
    else:  # the copy that was uploaded into the project is not needed any more
        store.unlink(full)
    return rel, out


def _add_media(pid, kind, rel_or_abs, name):
    rel_or_abs, conv = _ready_media(pid, kind, rel_or_abs, name)
    info = _info(_full(pid, rel_or_abs))
    mid = kind[0] + uuid.uuid4().hex[:6]
    if kind == "logo":
        if not info["video"]:
            raise HTTPException(400, "זה לא קובץ תמונה")
        store.update(pid, lambda p: p["settings"].update(logo_file=rel_or_abs, logo_on=True))
        return {"logo": rel_or_abs}
    if kind == "intro":
        if not info["video"]:
            raise HTTPException(400, "בקובץ הפתיח אין וידאו. צריך קובץ סרטון (mp4, mov)")
        def fn(p):
            p["settings"]["intro_file"] = rel_or_abs
        store.update(pid, fn)
        return {"intro": rel_or_abs}
    if kind == "clip":  # free timeline: any video, picture or sound
        return _add_clip_media(pid, rel_or_abs, name, info, conv=conv)
    if kind == "camera" and not info["video"]:
        raise HTTPException(400, "בקובץ הזה אין וידאו")
    if kind == "audio" and not info["audio"]:
        raise HTTPException(400, "בקובץ הזה אין אודיו")
    item = {"id": mid, "file": rel_or_abs, "name": name, "duration": info["duration"], **conv}
    if kind == "camera":
        item.update(info["video"])
        item["has_audio"] = bool(info["audio"])
    else:
        item["channels"] = info["audio"]["channels"]
        item["channel_map"] = [None] * item["channels"]
        if item["channels"] == 2 and _same_lr(store.media_path({"id": pid}, item)):
            item["mixed"] = True  # L and R carry the same sound: a stereo recording of everybody

    def fn(p):
        if kind == "camera":
            n = len(p["cameras"])
            sp = p["speakers"][n]["id"] if n < len(p["speakers"]) else "wide"
            item["speaker"] = sp
            p["cameras"].append(item)
        else:
            if item.get("mixed") and any(a.get("mixed") or any(a.get("channel_map") or []) for a in p["audio"]):
                item["mixed"] = False  # the project already has its own speaker setup
            if item["channels"] <= 8:
                # guess: mono/stereo file per speaker -> leave unmapped; multichannel: map first channels
                if item["channels"] >= 2 and len(p["speakers"]) >= 2 and item["channels"] > 2:
                    for i, s in enumerate(p["speakers"][: item["channels"]]):
                        item["channel_map"][i] = s["id"]
            p["audio"].append(item)
        p["sync"] = None
    store.update(pid, fn)
    if kind == "camera":
        start_proxy(pid, item)
    return item


def _add_clip_media(pid, rel_or_abs, name, info, reuse=None, conv=None):
    ext = Path(rel_or_abs).suffix.lower()
    if info["video"] and (ext in timeline.IMAGE_EXT or info["duration"] < 0.05):
        kind = "image"
    elif info["video"]:
        kind = "video"
    elif info["audio"]:
        kind = "audio"
    else:
        raise HTTPException(400, "אין בקובץ הזה וידאו, תמונה או צליל")
    item = {"id": "l" + uuid.uuid4().hex[:6], "file": rel_or_abs, "name": name, "kind": kind,
            "duration": timeline.IMAGE_LEN if kind == "image" else info["duration"],
            "has_audio": bool(info["audio"]), **(conv or {})}
    if info["audio"]:
        item["channels"] = info["audio"]["channels"]
    if info["video"]:
        item.update(width=info["video"]["width"], height=info["video"]["height"])
    if kind == "image":
        item["thumb"] = rel_or_abs if not os.path.isabs(rel_or_abs) else None
    shared = bool(reuse and kind == "video" and reuse.get("proxy"))
    if shared:  # a podcast camera: its preview video and thumbnail already exist
        item.update({k: reuse[k] for k in ("proxy", "thumb") if reuse.get(k)})
    store.update(pid, lambda p: p.setdefault("library", []).append(item))
    if shared:
        return item
    if kind != "image" or not item["thumb"]:
        start_proxy(pid, item, "library")
    return item


def start_proxy(pid, item, key="cameras"):
    mid, name, dur = item["id"], item["name"], item["duration"]
    full = store.media_path(store.load(pid), item)
    kind = item.get("kind", "video")
    job = Job(pid, "proxy", f"הכנת תצוגה מקדימה – {name}")

    def work(j):
        nonlocal full, dur
        upd, swap = {}, None
        if item.get("conv") == "wait":
            swap = _conv_name(pid, name, "mp4")
            j.step = f"המרה {convert.label(full, 'mp4')}"
            try:
                convert.run(full, store.path(pid, swap), "mp4", lambda f: setattr(j, "progress", f), lambda: j.cancelled)
                info = media.probe(store.path(pid, swap))
                upd = {"file": swap, "conv": convert.label(full, "mp4"), "duration": info["duration"]}
                upd.update(info["video"] if key == "cameras" else {k: info["video"][k] for k in ("width", "height")})
                if os.path.isabs(item["file"]):
                    upd["orig"] = item["file"]
                full, dur = store.path(pid, swap), info["duration"]
            except Exception as e:  # keep working from the original, as with any other file
                if j.cancelled:
                    raise
                j.say(f"ההמרה לא הצליחה, ממשיכים עם הקובץ המקורי: {e}")
                swap, upd = None, {"conv": None}
            j.step, j.progress = "", 0.0
        th = store.path(pid, "proxies", f"{mid}.jpg")
        if kind in ("video", "image"):
            media.thumb(full, th, min(3, dur / 2) if kind == "video" else 0)
            upd["thumb"] = f"proxies/{mid}.jpg"
        if kind == "video":
            media.make_proxy(full, store.path(pid, "proxies", f"{mid}.mp4"), dur, lambda f: setattr(j, "progress", f))
            upd["proxy"] = f"proxies/{mid}.mp4"
        elif kind == "audio":
            media.run_ffmpeg(["-i", str(full), "-vn", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart",
                              str(store.path(pid, "proxies", f"{mid}.m4a"))], dur, lambda f: setattr(j, "progress", f))
            upd["proxy"] = f"proxies/{mid}.m4a"

        found = []

        def done(p):
            for c in p.get(key) or []:
                if c["id"] == mid and (not swap or c["file"] == item["file"]):
                    c.update(upd)
                    found.append(c)
        store.update(pid, done)
        if swap:
            used = [x["file"] for k in ("cameras", "audio", "library") for x in store.load(pid).get(k) or []]
            busy = any(x.pid == pid and x.status == "running" and x.kind not in ("proxy", "convert") for x in JOBS.values())
            if not found:  # taken out of the project while it was converted
                store.unlink(full)
            elif not os.path.isabs(item["file"]) and item["file"] not in used and not busy:
                store.unlink(store.path(pid, item["file"]))  # the uploaded copy; an export may still be reading it
    submit(job, work)


@app.post("/api/projects/{pid}/stabilize")
async def stabilize_clip(pid: str, req: Request):
    """Stabilized copy of a library video at a strength (0..1); the clip then plays and exports from it."""
    b = await req.json()
    p = store.load(pid)
    it = next((x for x in p.get("library") or [] if x["id"] == b.get("lid")), None)
    if not it or it.get("kind") != "video":
        raise HTTPException(400, "ייצוב עובד על סרטונים")
    s, k = float(b.get("s") or 0.5), stabilize.key(b.get("s") or 0.5)

    def work(j):
        j.step = "ניתוח תנועה" if stabilize.has_vidstab() else "ייצוב"
        stabilize.run(store.load(pid), it, s, lambda f: (setattr(j, "progress", f), setattr(j, "step", "ייצוב" if f >= 0.6 or not stabilize.has_vidstab() else "ניתוח תנועה")), lambda: j.cancelled)

        def done(q):
            for x in q.get("library") or []:
                if x["id"] == it["id"]:
                    x["stab"] = sorted(set(x.get("stab") or []) | {k})
        store.update(pid, done)
        return {"lid": it["id"], "k": k}
    return submit(Job(pid, "stab", f"ייצוב – {it['name']}"), work)


def _enh_items(p, mids):
    out = [(k, x) for k in ("cameras", "audio", "library") for x in p.get(k) or [] if x["id"] in mids]
    out = [(k, x) for k, x in out if x.get("has_audio", k == "audio" or x.get("kind") == "audio")]
    if not out:
        raise HTTPException(400, "אין בקובץ הזה סאונד")
    return out


@app.post("/api/projects/{pid}/enhance")
async def enhance_audio(pid: str, req: Request):
    """Cleaner, clearer sound for whole files (server/enhance.py). {mids, nr, q, pre} or {mids, off: true}."""
    b = await req.json()
    p = store.load(pid)
    items, off = _enh_items(p, set(b.get("mids") or [])), bool(b.get("off"))
    e = enhance.params(b)
    if not off and e["nr"] <= 0.01 and e["q"] <= 0.01:
        off = True
    for _, it in items:
        if not off and not store.media_path(p, it).is_file():
            raise HTTPException(400, f'הקובץ "{it["name"]}" לא נמצא')

    def work(j):
        done = {}
        used = {a["id"] for a in render._tracks(p)} if p.get("sync") and (p["audio"] or p["cameras"]) else set()
        remix = [it["id"] for k, it in items if k != "library" and it["id"] in used]
        part = 0.85 if remix else 1.0
        for i, (_, it) in enumerate(items):
            if not off:
                j.step = it["name"] if len(items) > 1 else ""
                new = {**e, "file": enhance.rel(p, it, e)}
                enhance.run(p, it, new, lambda f, i=i: setattr(j, "progress", (i + f) / len(items) * part), lambda: j.cancelled)
                done[it["id"]] = new
        ids = {it["id"] for _, it in items}

        def put(q):
            for k in ("cameras", "audio", "library"):
                for x in q.get(k) or []:
                    if x["id"] in ids:
                        x.pop("enh", None)
                        if x["id"] in done:
                            x["enh"] = done[x["id"]]
        store.update(pid, put)
        if remix:
            j.step = "עדכון המיקס"
            render.build_mix(store.load(pid), lambda f: setattr(j, "progress", part + f * (1 - part)))
        enhance.prune(store.load(pid))
        return {"mids": sorted(ids), "mix": bool(remix), "net": enhance._net_ok}
    names = items[0][1]["name"] if len(items) == 1 else f"{len(items)} קבצים"
    return submit(Job(pid, "enhance", f"{'ביטול שיפור השמע' if off else 'שיפור השמע'} – {names}"), work)


@app.post("/api/projects/{pid}/enhance_try")
def enhance_try(pid: str, b: dict):
    """A few seconds before / after, to listen to before choosing. {mid, t, nr, q}"""
    p = store.load(pid)
    _, it = _enh_items(p, {b.get("mid")})[0]
    f = store.media_path(p, it)
    if not f.is_file():
        raise HTTPException(400, "הקובץ לא נמצא")
    dur, e = float(it.get("duration") or 0), enhance.params(b)
    n = min(12.0, dur or 12.0)
    t = max(0.0, min(float(b.get("t") or 0), dur - n))
    d = store.path(pid, "cache", "enh")
    d.mkdir(parents=True, exist_ok=True)
    tag = f"{it['id']}_{int(t * 100)}"
    a, z = d / f"try_{tag}.m4a", d / f"try_{tag}_{int(e['nr'] * 100)}_{int(e['q'] * 100)}.m4a"
    now = time.time()
    for old in d.glob("try_*"):  # earlier listens
        if old not in (a, z) and now - old.stat().st_mtime > 600:
            store.unlink(old)
    ch = min(2, enhance.channels(p, it))
    try:
        if not a.is_file():
            media.run_ffmpeg(["-ss", f"{t:.3f}", "-t", f"{n:.3f}", "-i", str(f), "-vn", "-ac", str(ch), "-ar", "48000",
                              "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(a)])
        if not z.is_file():
            enhance.process(f, ch, e, z, dur, t0=t, length=n)
    except RuntimeError as x:
        raise HTTPException(500, f"ההשמעה לא הצליחה: {x}")
    u = lambda x: f"/files/{pid}/cache/enh/{x.name}?v={int(x.stat().st_mtime)}"
    return {"before": u(a), "after": u(z), "t": round(t, 2), "dur": round(n, 2), "net": enhance._net_ok}


@app.post("/api/projects/{pid}/upload")
async def upload(pid: str, kind: str, file: UploadFile = File(...)):
    safe = "".join(ch for ch in file.filename if ch not in '\\/:*?"<>|') or "file"
    rel = f"media/{uuid.uuid4().hex[:4]}_{safe}"
    dst = store.path(pid, rel)
    with open(dst, "wb") as f:
        while True:
            chunk = await file.read(8 << 20)
            if not chunk:
                break
            f.write(chunk)
    if kind == "lut":  # colour look (.cube) for the clips
        try:
            it = color.import_lut(pid, rel, Path(file.filename).stem)
        except Exception as e:
            dst.unlink(missing_ok=True)
            raise HTTPException(400, str(e))

        def add_lut(p):
            p["luts"] = [x for x in p.get("luts") or [] if x["id"] != it["id"]] + [it]
        store.update(pid, add_lut)
        return {"lut": it}
    try:
        return await asyncio.to_thread(_add_media, pid, kind, rel, Path(file.filename).stem)
    except HTTPException:
        dst.unlink(missing_ok=True)
        raise
    except Exception as e:  # e.g. ffprobe can't read the file -> show the reason instead of a bare 500
        dst.unlink(missing_ok=True)
        raise HTTPException(400, f"לא הצלחתי לקרוא את הקובץ {file.filename}: {e}")


_LAST_DIR = {"dir": None}


@app.post("/api/projects/{pid}/import_pick")
async def import_pick(pid: str, req: Request):
    """Import through the system's file dialog: the files stay where they are (nothing is copied to the
    project folder on C:), the project points at them."""
    b = await req.json()
    kind = b.get("kind") or "clip"
    look = {"camera": "video", "audio": "audio", "clip": "any", "intro": "video", "logo": "image"}.get(kind, "any")
    r = podfile.pick_medias(look, _LAST_DIR["dir"], "ייבוא קבצים (הקבצים נשארים במקומם)")
    if r.get("error"):
        return r
    added, errors = [], []
    for pth in r["paths"]:
        try:
            added.append(await asyncio.to_thread(_add_media, pid, kind, os.path.abspath(pth), Path(pth).stem))
            _LAST_DIR["dir"] = str(Path(pth).parent)
        except HTTPException as e:
            errors.append(f"{Path(pth).name}: {e.detail}")
        except Exception as e:
            errors.append(f"{Path(pth).name}: {e}")
    return {"added": added, "errors": errors}


@app.post("/api/convert")
async def convert_files(req: Request):
    """The converter: pick files, each becomes an MP3 / WAV / MP4 next to the original. No project needed."""
    b = await req.json()
    to = b.get("to")
    if to not in ("mp3", "wav", "mp4"):
        raise HTTPException(400, "אפשר להמיר ל-MP3, WAV או MP4")
    paths = b.get("paths")
    if not paths:
        r = await asyncio.to_thread(podfile.pick_medias, "any", _LAST_DIR["dir"], f"אילו קבצים להמיר ל-{to.upper()}?")
        if r.get("error"):
            return r
        paths = r["paths"]
    out = []
    for pth in paths:
        if not os.path.isfile(pth):
            raise HTTPException(400, f"הקובץ לא נמצא: {pth}")
        _LAST_DIR["dir"] = str(Path(pth).parent)
        job = Job(None, "convert", f"המרה {convert.label(pth, to)} – {Path(pth).stem}")

        def work(j, src=pth):
            return {"path": str(convert.convert(src, to, lambda f: setattr(j, "progress", f), lambda: j.cancelled))}
        out.append(submit(job, work))
    return {"jobs": out}


@app.get("/api/convert")
def convert_status(ids: str):
    return [JOBS[i].to() for i in ids.split(",") if i in JOBS and JOBS[i].kind == "convert"]


@app.post("/api/projects/{pid}/ensure_proxies")
def ensure_proxies(pid: str):
    """Previews (proxies) that were cleaned up to free space are made again when the project is opened."""
    p = store.load(pid)
    n = 0
    for key in ("cameras", "library"):
        for it in p.get(key) or []:
            if it.get("missing") or it.get("kind") == "image":
                continue
            pr = it.get("proxy")
            if (not pr or not store.path(pid, pr).is_file()) and store.media_path(p, it).is_file():
                if pr:
                    store.update(pid, lambda q, k=key, i=it["id"]: [x.pop("proxy", None) for x in q.get(k) or [] if x["id"] == i])
                start_proxy(pid, it, key)
                n += 1
    return {"started": n}


def _size(d):
    try:
        return sum(f.stat().st_size for f in Path(d).rglob("*") if f.is_file())
    except Exception:
        return 0


TEMP_GLOBS = ("graph_*.txt", "cmd_*.txt", "subs_*.ass", "agraph_*.txt", "tlgraph_*.txt", "piece_*.mp4", "aexp_*.wav",
              "tlaudio_*.wav", "text_*.ass", "duck_*.f32", "mix_float.wav", "rec_*.wav", "prof*.mp4", "g_*.txt",
              "rmask_*.png", "stab_*.mp4", "stab_*.trf", "fx/*.wav", "fx/*.m4a")  # fx/: VST renders, made again


@app.get("/api/storage")
def storage():
    """Disk use per project: copied media, previews, work files and exports."""
    out = []
    for pr in store.list_projects():
        d = store.PROJECTS / pr["id"]
        out.append({"id": pr["id"], "name": pr.get("name"), "media": _size(d / "media"), "proxies": _size(d / "proxies"),
                    "cache": _size(d / "cache"), "exports": _size(d / "exports"),
                    "temp": sum(f.stat().st_size for g in TEMP_GLOBS for f in (d / "cache").glob(g) if f.is_file())})
    return {"projects": out, "base": str(store.PROJECTS)}


@app.post("/api/storage/clean")
async def storage_clean(req: Request):
    """Free space: work files (always safe) and previews (made again when the project is opened)."""
    b = await req.json()
    pid, what = b["pid"], set(b.get("what") or ["temp"])
    d = store.PROJECTS / pid
    freed = 0
    if "temp" in what:
        for g in TEMP_GLOBS:
            for f in (d / "cache").glob(g):
                if f.is_file():
                    freed += f.stat().st_size
                    store.unlink(f)

        def nostab(p):
            for it in p.get("library") or []:
                it.pop("stab", None)
        store.update(pid, nostab)
    if "proxies" in what:
        for f in (d / "proxies").glob("*"):
            if f.is_file() and f.suffix.lower() in (".mp4", ".m4a"):
                freed += f.stat().st_size
                store.unlink(f)

        def noprox(p):
            for k in ("cameras", "library"):
                for it in p.get(k) or []:
                    it.pop("proxy", None)
        store.update(pid, noprox)
    return {"freed": freed}


@app.post("/api/storage/move_media")
async def storage_move(req: Request):
    """Move the files a project copied into its folder (on C:) to a folder the user picks, and point the
    project at them there. The project keeps working; C: gets the space back."""
    import shutil
    b = await req.json()
    pid = b["pid"]
    r = podfile.pick_folder(None, "לאן להעביר את קבצי המדיה של הפרויקט?")
    if r.get("error") or not r.get("path"):
        return r
    dst = Path(r["path"])
    p = store.load(pid)
    moved, freed = {}, 0
    for key in ("cameras", "audio", "library"):
        for it in p.get(key) or []:
            f = it["file"]
            if os.path.isabs(f) or f in moved:
                continue
            src = store.path(pid, f)
            if not src.is_file():
                continue
            import re as _re
            name = _re.sub(r"^[0-9a-f]{4}_", "", src.name) or src.name  # uploads got a 4-character prefix
            tgt = dst / name
            n = 1
            while tgt.exists():
                tgt = dst / f"{Path(name).stem} ({n}){Path(name).suffix}"
                n += 1
            freed += src.stat().st_size
            shutil.move(str(src), str(tgt))
            moved[f] = str(tgt)

    def fn(q):
        for key in ("cameras", "audio", "library"):
            for it in q.get(key) or []:
                if it["file"] in moved:
                    if it.get("thumb") == it["file"]:  # a picture was its own thumbnail
                        it["thumb"] = None
                    it["file"] = moved[it["file"]]
    store.update(pid, fn)
    for it in store.load(pid).get("library") or []:
        if it.get("kind") == "image" and not it.get("thumb"):
            start_proxy(pid, it, "library")
    return {"moved": len(moved), "freed": freed, "path": str(dst)}


@app.post("/api/projects/{pid}/lib_from")
async def lib_from(pid: str, req: Request):
    """A podcast camera / mic file as an editor file (same file on disk, no copy), so it can go on the timeline."""
    b = await req.json()
    p = store.load(pid)
    key, it = _find_item(p, b.get("mid"))
    if key not in ("cameras", "audio"):
        raise HTTPException(404, "הקובץ לא נמצא בפרויקט")
    old = next((x for x in p.get("library") or [] if x["file"] == it["file"]), None)
    if old:
        return old
    new = _add_clip_media(pid, it["file"], it["name"], media.probe(store.media_path(p, it)), reuse=it)
    if it.get("enh"):  # same file, same improved copy
        def fn(q):
            for x in q.get("library") or []:
                if x["id"] == new["id"]:
                    x["enh"] = dict(it["enh"])
        store.update(pid, fn)
        new = {**new, "enh": {**it["enh"], "ok": bool(enhance.ready(p, it))}}
    return new


@app.post("/api/projects/{pid}/link")
async def link(pid: str, req: Request):
    b = await req.json()
    pth = b["path"].strip().strip('"')
    if not os.path.isfile(pth):
        raise HTTPException(400, "הקובץ לא נמצא בנתיב הזה")
    return await asyncio.to_thread(_add_media, pid, b["kind"], os.path.abspath(pth), Path(pth).stem)


@app.delete("/api/projects/{pid}/media/{mid}")
def remove_media(pid: str, mid: str):
    def drop_file(p, f):  # delete a copied file only when no other camera / mic / editor file still uses it
        if os.path.isabs(f) or any(x["file"] == f for k in ("cameras", "audio", "library") for x in p.get(k) or []):
            return
        store.unlink(store.path(pid, f))

    def fn(p):
        lib = next((it for it in p.get("library") or [] if it["id"] == mid), None)
        if lib:  # a clip of the free timeline: take it off the timeline too
            p["library"].remove(lib)
            if p.get("timeline"):
                p["timeline"]["clips"] = [c for c in p["timeline"]["clips"] if c["src"] != mid]
            drop_file(p, lib["file"])
            return
        for key in ("cameras", "audio"):
            for it in list(p[key]):
                if it["id"] == mid:
                    p[key].remove(it)
                    drop_file(p, it["file"])
        p["sync"] = None
    return store.update(pid, fn)


@app.post("/api/projects/{pid}/promote")
async def promote(pid: str, req: Request):
    """A video of the free timeline becomes the project's main video (a camera), so the automatic edit can
    sync, transcribe and subtitle it. Its clips leave the timeline; the synced video takes their place."""
    b = await req.json()
    p = store.load(pid)
    it = next((x for x in p.get("library") or [] if x["id"] == b.get("lid")), None)
    if not it or it.get("kind") not in ("video", "audio"):
        raise HTTPException(400, "אפשר להפוך לקובץ הראשי רק סרטון או הקלטה")
    cam = _add_media(pid, "camera" if it["kind"] == "video" else "audio", it["file"], it["name"])

    def fn(q):
        q["library"] = [x for x in q.get("library") or [] if x["id"] != it["id"]]
        tl = q.get("timeline")
        if tl:
            tl["clips"] = [c for c in tl.get("clips") or [] if c.get("src") != it["id"]]
            if not tl["clips"]:
                q["timeline"] = None
        for c in q["cameras"] + q["audio"]:  # reuse the preview that the editor already made
            if c["id"] == cam["id"]:
                if it.get("enh"):
                    c["enh"] = it["enh"]
                for k in ("proxy", "thumb"):
                    if it.get(k) and not c.get(k):
                        c[k] = it[k]
    return store.update(pid, fn)


# ---------------- pipeline ----------------
STEPS = {"sync": "סנכרון", "mix": "מיקס וניקוי סאונד", "speakers": "זיהוי דוברים", "edit": "עריכת מולטיקאם",
         "subs": "תמלול וכתוביות"}


def is_general(p):
    """One ordinary video, or (mode "audio") a sound recording: no speakers to tell apart, no multicam."""
    return (p.get("settings") or {}).get("mode") in ("general", "audio")


def _place_pod(p, dur):
    """After a sync the synced recording must be on the timeline. A timeline that was started by hand (free
    editing) has no podcast piece yet: put it first on V1 and move everything else after it."""
    tl = p.get("timeline")
    if not tl or dur <= 0:
        return
    clips = tl.get("clips") or []
    if any(c.get("src") == "pod" for c in clips):
        return
    if not clips:
        p["timeline"] = None
        return
    d = round(dur, 4)
    for c in clips:
        c["start"] = round(float(c.get("start") or 0) + d, 4)
    for k in ("markers", "chapters"):
        for m in p.get(k) or []:
            if isinstance(m, dict) and "t" in m:
                m["t"] = round(float(m["t"]) + d, 4)
    clips.insert(0, {"id": "pod" + uuid.uuid4().hex[:5], "track": "V1", "src": "pod", "start": 0, "in": 0, "out": d, "vol": 1})
    tl["clips"] = clips


def do_steps(pid, steps, j):
    n = len(steps)
    for k, st in enumerate(steps):
        if j.cancelled:
            raise RuntimeError("בוטל")
        j.step = STEPS[st]
        j.say(f"▶ {STEPS[st]}")
        prog = lambda f, k=k: setattr(j, "progress", (k + f) / n)
        p = store.load(pid)
        if st == "sync":
            res = sync.run(p, prog)
            bad = [sid for sid, r in res["sources"].items() if not r.get("ok")]
            for sid, r in res["sources"].items():
                if not r.get("reference"):
                    j.say(f"  {sid}: מתחיל ב-{r['start']:+.3f} שנ׳ (ביטחון {r['confidence']})")
            if bad:
                j.say("⚠ לא בטוח בסנכרון של: " + ", ".join(bad) + " — בדוק בתצוגה")
            def put(p):
                p["sync"] = res
                tl = p.get("timeline")  # the whole podcast as one clip: follow the new length
                if tl and len(tl.get("clips") or []) == 1 and tl["clips"][0]["src"] == "pod" and tl["clips"][0]["in"] <= 0.01:
                    tl["clips"][0]["out"] = res["duration"]
                _place_pod(p, res["duration"])
            store.update(pid, put)
        elif st == "mix":
            render.build_mix(p, prog)
        elif st == "speakers":
            act = speakers.run(p, prog)
            store.update(pid, lambda p: p.update(activity=act))
            j.say(f"  שיטה: {'ערוץ מיקרופון לכל דובר' if act['mode'] == 'channels' else 'זיהוי לפי הקול (כל הדוברים בקובץ אחד)'}")
            if act["mode"] == "cluster":
                j.say("  ⓘ אם הדוברים יצאו הפוכים: 'החלף בין הדוברים' בעריכה")
        elif st == "edit" and is_general(p):  # one ordinary video: no multicam, the first camera all along
            segs = [{"start": 0.0, "end": round(p["sync"]["duration"], 2), "shot": p["cameras"][0]["id"], "zoom": 0}] if p["cameras"] else []
            store.update(pid, lambda p: p.update(segments=segs))
        elif st == "edit":
            segs = edit.auto_edit(p)
            store.update(pid, lambda p: p.update(segments=segs))
            j.say(f"  {len(segs)} שוטים")
        elif st == "subs":
            wav = store.path(pid, "cache", "mix16k.wav")
            if not wav.exists():
                render.build_mix(p)
            words = subtitles.transcribe(p, wav, prog, j.say)
            store.path(pid, "cache", "words.json").write_text(json.dumps(words, ensure_ascii=False), "utf-8")
            s = p["settings"]
            subs = subtitles.chunk(words, p.get("activity"), s["sub_max_words"], s["sub_max_chars"])
            store.update(pid, lambda p: p.update(subtitles=subs))
            j.say(f"  {len(words)} מילים, {len(subs)} כתוביות")
    return {"ok": True}


@app.post("/api/projects/{pid}/run")
async def run_steps(pid: str, req: Request):
    b = await req.json()
    steps = [s for s in b.get("steps", list(STEPS)) if s in STEPS]
    p = store.load(pid)
    if not p["cameras"] and not p["audio"]:
        raise HTTPException(400, "קודם מוסיפים קבצים")
    if any(s in steps for s in ("mix", "speakers", "edit", "subs")) and not p.get("sync") and "sync" not in steps:
        steps = ["sync"] + steps
    if is_general(p):  # an ordinary video: nobody to tell apart, no multicam
        steps = [s for s in steps if s != "speakers"]
    if "mix" in steps and p["settings"].get("clean_gate") and not p.get("activity") and "speakers" not in steps and not is_general(p):
        steps.insert(steps.index("mix"), "speakers")
    if ("edit" in steps or "subs" in steps) and "mix" not in steps and \
            not store.path(pid, "cache", "mix.wav").exists():
        steps.insert(steps.index("edit" if "edit" in steps else "subs"), "mix")
    order = ["sync", "speakers", "mix", "edit", "subs"]
    steps = sorted(dict.fromkeys(steps), key=order.index)
    title = "עריכה אוטומטית" if len(steps) > 2 else " + ".join(STEPS[s] for s in steps)
    return submit(Job(pid, "pipeline", title), lambda j: do_steps(pid, steps, j))


@app.post("/api/projects/{pid}/reedit")
def reedit(pid: str):
    p = store.load(pid)
    if not p.get("activity"):
        raise HTTPException(400, "עדיין אין זיהוי דוברים")
    segs = edit.auto_edit(p)
    return store.update(pid, lambda p: p.update(segments=segs))


@app.post("/api/projects/{pid}/resub")
def resub(pid: str):
    p = store.load(pid)
    wf = store.path(pid, "cache", "words.json")
    if not wf.exists():
        raise HTTPException(400, "עדיין אין תמלול")
    words = json.loads(wf.read_text("utf-8"))
    s = p["settings"]
    subs = subtitles.chunk(words, p.get("activity"), s["sub_max_words"], s["sub_max_chars"])
    return store.update(pid, lambda p: p.update(subtitles=subs))


@app.post("/api/projects/{pid}/swap_speakers")
async def swap(pid: str, req: Request):
    b = await req.json()
    a, c = b["a"], b["b"]

    def fn(p):
        if p.get("activity"):
            speakers.swap(p["activity"], a, c)
        for s in p["subtitles"]:
            s["speaker"] = {a: c, c: a}.get(s.get("speaker"), s.get("speaker"))
        if p.get("activity"):
            p["segments"] = edit.auto_edit(p)
    return store.update(pid, fn)


def _exp_dir(pid, p):
    """Where exports go: the folder the user chose (settings.export_dir) or the project's exports folder."""
    d = (p.get("settings") or {}).get("export_dir")
    if d:
        try:
            Path(d).mkdir(parents=True, exist_ok=True)
            return Path(d), True
        except OSError:
            pass
    return store.path(pid, "exports"), False


def _ext_ref(pid, f):
    """Remember a file written outside the project (so the export list shows it) and return its /files ref."""
    f = str(Path(f).resolve())
    def fn(p):
        lst = [x for x in (p.get("exports_ext") or []) if x != f and Path(x).exists()]
        p["exports_ext"] = lst + [f]
    store.update(pid, fn)
    return "ext:" + f.replace("\\", "/")


def _ref(pid, f, ext):
    return _ext_ref(pid, f) if ext else f"exports/{Path(f).name}"


def _export_path(pid, ref):
    """A file of the export list ("exports/..." or "ext:...") -> its path, or 404."""
    if ref.startswith("ext:"):
        hit = [x for x in (store.load(pid).get("exports_ext") or []) if x.replace("\\", "/") == ref[4:]]
        f = Path(hit[0]) if hit else None
    else:
        f = store.path(pid, ref).resolve()
        if store.path(pid, "exports").resolve() not in f.parents:
            f = None
    if not f or not f.is_file():
        raise HTTPException(404, "הקובץ לא נמצא")
    return f


# ---------------- YouTube upload ----------------
@app.get("/api/encoder")
def encoder():
    """Which video encoder exports use: the graphics card (tested once on this computer) or the processor."""
    return {"hw": media.hw_encoder()}


@app.get("/api/youtube")
def yt_status():
    return youtube.status()


@app.post("/api/youtube/client")
async def yt_client(req: Request):
    b = await req.json()
    if not (b.get("client_id") or "").strip() or not (b.get("client_secret") or "").strip():
        raise HTTPException(400, "צריך גם Client ID וגם Client Secret")
    youtube.set_client(b["client_id"], b["client_secret"])
    return youtube.status()


@app.get("/api/youtube/auth")
def yt_auth(req: Request):
    try:
        return {"url": youtube.auth_url(f"http://127.0.0.1:{req.url.port or 8765}/api/youtube/callback")}
    except youtube.YTError as e:
        raise HTTPException(400, str(e))


@app.get("/api/youtube/callback")
def yt_callback(code: str = "", state: str = "", error: str = ""):
    if error:
        msg, ok = ("ההתחברות בוטלה" if error == "access_denied" else f"גוגל החזיר שגיאה: {error}"), False
    else:
        try:
            ch = youtube.finish_auth(code, state)
            msg, ok = f"מחוברים ליוטיוב{f' – {ch}' if ch else ''}. אפשר לסגור את החלון ולחזור ל-PodStudio.", True
        except youtube.YTError as e:
            msg, ok = str(e), False
    return HTMLResponse(f"""<!doctype html><html dir="rtl" lang="he"><meta charset="utf-8"><title>PodStudio · YouTube</title>
<body style="background:#0f1115;color:#e9ecf1;font:16px system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0">
<div style="text-align:center"><div style="font-size:42px">{'✓' if ok else '!'}</div><p>{msg}</p></div>
<script>setTimeout(() => window.close(), {2500 if ok else 15000})</script></body></html>""")


@app.post("/api/youtube/disconnect")
def yt_disconnect():
    youtube.disconnect()
    return youtube.status()


def _yt_job(pid, f, b):
    title = (b.get("title") or f.stem)[:100]
    def work(j):
        j.step = "העלאה ליוטיוב"
        vid = youtube.upload(f, title, b.get("description") or "", b.get("privacy") or "private",
                             [t for t in (b.get("tags") or "").split(",")] if isinstance(b.get("tags"), str) else b.get("tags"),
                             bool(b.get("kids")), lambda x: setattr(j, "progress", x), lambda: j.cancelled)
        return {"youtube": vid, "url": f"https://youtu.be/{vid}", "studio": f"https://studio.youtube.com/video/{vid}/edit"}
    return submit(Job(pid, "youtube", f"יוטיוב – {title}"), work)


@app.post("/api/projects/{pid}/youtube_upload")
async def yt_upload(pid: str, req: Request):
    b = await req.json()
    if not youtube.status()["connected"]:
        raise HTTPException(400, "קודם מתחברים ליוטיוב")
    return _yt_job(pid, _export_path(pid, b.get("file") or ""), b)


@app.get("/api/projects/{pid}/youtube_desc")
def yt_desc(pid: str, file: str):
    """Default description for an export: the chapters text saved next to it, if any."""
    f = _export_path(pid, file)
    c = f.with_suffix(".chapters.txt")
    return {"title": f.stem.rsplit("_", 2)[0] if f.stem.count("_") >= 2 else f.stem,
            "description": c.read_text("utf-8") if c.exists() else ""}


@app.post("/api/projects/{pid}/pick_export_dir")
def pick_export_dir(pid: str, b: dict = None):
    b = b or {}
    if b.get("reset"):  # back to the project's own exports folder
        store.update(pid, lambda p: p["settings"].update(export_dir=None))
        return {"path": None}
    r = podfile.pick_folder(b.get("initial") or (store.load(pid)["settings"].get("export_dir")) or None)
    if r.get("path"):
        d = r["path"]
        store.update(pid, lambda p: p["settings"].update(export_dir=d))
    return r


@app.post("/api/projects/{pid}/export")
async def export(pid: str, req: Request):
    b = await req.json()
    p = store.load(pid)
    # the free timeline (clips, cuts, extra tracks); shorts and untouched podcasts use the classic render
    use_tl = not b.get("master") and not timeline.is_trivial(p)
    if not p.get("sync") and not (use_tl and timeline.get(p)["clips"]):
        raise HTTPException(400, "קודם מריצים עריכה אוטומטית / סנכרון, או מוסיפים קליפים לציר הזמן")
    if p.get("sync") and not store.path(pid, "cache", "mix.wav").exists():
        render.build_mix(p)
    name = "".join(ch for ch in (b.get("name") or p["name"]) if ch not in '\\/:*?"<>|')
    fmt = b.get("format") or p["settings"]["format"]
    stamp = time.strftime("%H%M%S")
    xdir, xext = _exp_dir(pid, p)
    out = xdir / f"{name}_{fmt.replace(':', 'x')}_{stamp}.mp4"
    short = int(b.get("short") or 1080)
    yt = b.get("youtube")  # {title, description, privacy}: upload as soon as the render is done
    if yt and not youtube.status()["connected"]:
        raise HTTPException(400, "קודם מתחברים ליוטיוב (בלשונית ייצוא)")

    def _after(out):
        ref = _ref(pid, out, xext)
        if yt:
            c = out.with_suffix(".chapters.txt")
            d = (yt.get("description") or "").rstrip()
            if c.exists() and b.get("chapters"):
                d = (d + "\n\n" if d else "") + c.read_text("utf-8")
            _yt_job(pid, out, {**yt, "description": d, "title": yt.get("title") or name})
        return {"file": ref}

    def work(j):
        q = store.load(pid)
        q["settings"]["format"] = fmt
        if b.get("speed"):
            q["settings"]["render_speed"] = b["speed"]
        j.step = "רינדור"
        if use_tl:
            t0 = float(b.get("t0") or 0)
            t1 = float(b.get("t1") or timeline.duration(q))
            timeline.render(q, out, t0, t1, b.get("subs", True), b.get("intro", False),
                            lambda f: setattr(j, "progress", f), lambda: j.cancelled, short)
            subs = timeline.mapped_subs(q, timeline.get(q), t0, t1)
            if b.get("srt", True) and subs:
                out.with_suffix(".srt").write_text(subtitles.to_srt(subs, t0), "utf-8")
            if b.get("chapters") and q.get("chapters"):
                j.step = "פרקים"
                chapters.embed(out, q["chapters"], t0, t1)
            return _after(out)
        render.render(q, out, float(b.get("t0") or 0), b.get("t1"), b.get("subs", True), b.get("intro", False),
                      lambda f: setattr(j, "progress", f), lambda: j.cancelled, short)
        if b.get("srt", True) and q.get("subtitles"):
            out.with_suffix(".srt").write_text(
                subtitles.to_srt(q["subtitles"], float(b.get("t0") or 0), float(b.get("t0") or 0),
                                 b.get("t1") or 1e9), "utf-8")
        if b.get("chapters") and q.get("chapters") and not b.get("master"):
            j.step = "פרקים"
            chapters.embed(out, q["chapters"], float(b.get("t0") or 0), b.get("t1"))
        return _after(out)
    return submit(Job(pid, "export", f"ייצוא {fmt} – {name}"), work, render_pool)


@app.post("/api/projects/{pid}/export_audio")
async def export_audio(pid: str, req: Request):
    """Audio-only export: the mix or one file per speaker, cleaned or untouched, whole episode or a range,
    as WAV (16/24/32-bit) or MP3 (128-320 kbps), optionally loudness-normalized (mix only)."""
    b = await req.json()
    p = store.load(pid)
    kind = b.get("kind", "mix")          # mix | stems
    use_tl = kind == "mix" and not timeline.is_trivial(p)  # the free timeline's sound (cuts, clips, music)
    if not p.get("sync") and not (use_tl and timeline.get(p)["clips"]):
        raise HTTPException(400, "קודם מריצים סנכרון / עריכה אוטומטית")
    clean = bool(b.get("clean", True))
    t0 = float(b.get("t0") or 0)
    t1 = b.get("t1")
    fmt = "mp3" if b.get("format") == "mp3" else "wav"
    bits = int(b.get("bits") or 24)
    kbps = int(b.get("kbps") or 192)
    if kbps not in (128, 192, 256, 320):
        kbps = 192
    loud = b.get("loud")                 # None/"" = off, else a loudness.TARGETS id
    tgt = loudness.TARGETS.get(loud) if (loud and kind == "mix") else None
    name = "".join(ch for ch in (b.get("name") or p["name"]) if ch not in '\\/:*?"<>|').strip() or "export"
    tag = "נקי" if clean else "מקורי"
    stamp = time.strftime("%H%M%S")
    exp, xext = _exp_dir(pid, p)
    ext = "." + fmt

    def finish(src, dst, af=None, dur=None, prog=lambda f: None):
        """Encode a float temp WAV into the requested format (and gain) and delete it."""
        args = ["-i", str(src), "-af", (af or loudness.limiter(-1.0)) + ",aresample=48000"]
        if fmt == "mp3":
            args += ["-c:a", "libmp3lame", "-b:a", f"{kbps}k", "-ar", "48000"]
        else:
            args += ["-c:a", {16: "pcm_s16le", 24: "pcm_s24le", 32: "pcm_f32le"}.get(bits, "pcm_s24le")]
        try:
            media.run_ffmpeg(args + [str(dst)], dur, prog)
        finally:
            store.unlink(Path(src))

    def work(j):
        q = store.load(pid)
        if use_tl:
            j.step = "ייצוא אודיו"
            T1 = float(t1 or timeline.duration(q))
            tmp = store.path(pid, "cache", f"aexp_{stamp}.wav")
            timeline.build_audio(q, tmp, t0, T1, lambda f: setattr(j, "progress", f * 0.6), lambda: j.cancelled)
            j.step = "מדידת עוצמה" if tgt else "קידוד"
            af = loudness.chain(tmp, tgt=(tgt[1], tgt[2]) if tgt else ())
            j.step = "קידוד"
            out = exp / f"{name}_מיקס{f'_{loud}' if tgt else ''}_{stamp}{ext}"
            finish(tmp, out, af, T1 - t0, lambda f: setattr(j, "progress", 0.7 + f * 0.3))
            return {"file": _ref(pid, out, xext)}
        if clean and q["settings"].get("clean_gate") and not q.get("activity"):
            j.step = "זיהוי דוברים"
            act = speakers.run(q, lambda f: setattr(j, "progress", f * 0.2))
            store.update(pid, lambda x: x.update(activity=act))
            q = store.load(pid)
        j.step = "ייצוא אודיו"
        dur = min(float(t1 or q["sync"]["duration"]), q["sync"]["duration"]) - t0
        direct = kind == "stems" and fmt == "wav"  # a mix always goes through the float file + limiter
        sub = {16: "PCM_16", 24: "PCM_24", 32: "FLOAT"}.get(bits, "PCM_24") if direct else "FLOAT"
        prog = lambda f: setattr(j, "progress", 0.2 + f * (0.8 if direct else 0.55))
        if kind == "stems":
            folder = exp / f"{name}_דוברים_{tag}_{stamp}"
            folder.mkdir(parents=True, exist_ok=True)
            stems, finals = {}, {}
            for k, label in render.stem_keys(q):
                safe = "".join(ch for ch in label if ch not in '\\/:*?"<>|') or k
                finals[k] = folder / f"{safe}{ext}"
                stems[k] = finals[k] if direct else folder / f".tmp_{safe}.wav"
            render.process_audio(q, prog, clean=clean, t0=t0, t1=t1, stems=stems, subtype=sub)
            if not direct:
                j.step = "קידוד"
                for i, k in enumerate(stems):
                    finish(stems[k], finals[k], None, dur,
                           lambda f, i=i: setattr(j, "progress", 0.75 + (i + f) / len(stems) * 0.25))
            return {"folder": str(folder), "files": [_ref(pid, v, True) if xext else f"exports/{folder.name}/{v.name}" for v in finals.values()]}
        suffix = f"_{loud}" if tgt else ""
        out = exp / f"{name}_מיקס_{tag}{suffix}_{stamp}{ext}"
        if direct:
            render.process_audio(q, prog, clean=clean, t0=t0, t1=t1, mix_out=out, subtype=sub)
            return {"file": _ref(pid, out, xext)}
        tmp = store.path(pid, "cache", f"aexp_{stamp}.wav")
        render.process_audio(q, prog, clean=clean, t0=t0, t1=t1, mix_out=tmp, subtype=sub)
        j.step = "מדידת עוצמה" if tgt else "קידוד"
        af = loudness.chain(tmp, tgt=(tgt[1], tgt[2]) if tgt else ())
        j.step = "קידוד"
        finish(tmp, out, af, dur, lambda f: setattr(j, "progress", 0.8 + f * 0.2))
        return {"file": _ref(pid, out, xext)}
    what = "מיקס" if kind == "mix" else "דוברים בנפרד"
    extra = f", {loudness.TARGETS[loud][0]}" if tgt else ""
    return submit(Job(pid, "export", f"{fmt.upper()} {what} ({tag}{extra}) – {name}"), work, render_pool)


@app.get("/api/projects/{pid}/shorts")
def shorts_suggest(pid: str, min_len: float = 20, max_len: float = 60, n: int = 6):
    p = store.load(pid)
    if not p.get("sync"):
        raise HTTPException(400, "קודם מריצים עריכה אוטומטית")
    if len(p.get("subtitles") or []) < 3:
        raise HTTPException(400, "צריך תמלול כדי להציע קטעים. מריצים 'תמלל' במסך הכתוביות")
    return shorts.suggest(p, max(5.0, min_len), max(min_len + 5, max_len), max(1, min(12, n)))


# ---------------- fonts ----------------
@app.get("/api/fonts")
def fonts_list():
    return fonts.list_fonts()


@app.get("/api/fonts/catalog")
def fonts_catalog(refresh: int = 0):
    return fonts.catalog(bool(refresh))


@app.post("/api/fonts/google")
async def fonts_google(req: Request):
    b = await req.json()
    try:
        return fonts.install_google(str(b["family"]), int(b.get("weight") or 700))
    except Exception as e:
        raise HTTPException(400, f"לא הצלחתי להוריד את הגופן: {e}")


@app.post("/api/fonts/upload")
async def fonts_upload(file: UploadFile = File(...)):
    import tempfile
    suf = Path(file.filename or "").suffix.lower()
    if suf not in (".ttf", ".otf"):
        raise HTTPException(400, "צריך קובץ גופן מסוג TTF או OTF")
    with tempfile.NamedTemporaryFile(delete=False, suffix=suf) as t:
        t.write(await file.read())
    try:
        return fonts.add_file(t.name, "upload", file.filename)
    except Exception as e:
        raise HTTPException(400, f"הקובץ הזה לא נקרא כגופן: {e}")
    finally:
        store.unlink(t.name)


@app.delete("/api/fonts/{name}")
def fonts_remove(name: str):
    return {"ok": fonts.remove(name)}


@app.get("/userfonts/{fname}")
def userfont(fname: str):
    f = (fonts.USER / fname).resolve()
    if f.parent != fonts.USER.resolve() or not f.is_file():
        raise HTTPException(404)
    return FileResponse(f)


USER_TPL = store.BASE / "text_templates.json"


@app.get("/api/gfx_user")
def gfx_user():
    try:
        return json.loads(USER_TPL.read_text("utf-8"))
    except Exception:
        return []


@app.post("/api/gfx_user")
async def gfx_user_save(req: Request):
    """The whole list of the user's own text templates (saved from a graphic: base template + text, size, colours)."""
    lst = await req.json()
    if not isinstance(lst, list):
        raise HTTPException(400)
    USER_TPL.parent.mkdir(parents=True, exist_ok=True)
    USER_TPL.write_text(json.dumps(lst[:200], ensure_ascii=False), "utf-8")
    return lst


@app.get("/api/gfx_templates")
def gfx_templates():
    return graphics.templates_json()


@app.get("/api/loudness_targets")
def loudness_targets():
    return [{"id": k, "label": v[0], "lufs": v[1], "tp": v[2]} for k, v in loudness.TARGETS.items()]


@app.get("/api/projects/{pid}/exports")
def exports(pid: str):
    d = store.path(pid, "exports")
    files = [f for f in d.rglob("*") if f.suffix.lower() in (".mp4", ".wav", ".mp3") and f.is_file()
             and not f.name.startswith(".tmp_")]
    out = [{"file": "exports/" + f.relative_to(d).as_posix(), "name": f.relative_to(d).as_posix(),
            "size": f.stat().st_size, "time": f.stat().st_mtime, "audio": f.suffix.lower() in (".wav", ".mp3")}
           for f in files]
    for x in store.load(pid).get("exports_ext") or []:   # files saved in a folder the user chose
        f = Path(x)
        if f.is_file():
            out.append({"file": "ext:" + x.replace("\\", "/"), "name": f.name, "dir": str(f.parent),
                        "size": f.stat().st_size, "time": f.stat().st_mtime, "audio": f.suffix.lower() in (".wav", ".mp3")})
    return sorted(out, key=lambda e: (-e["time"], e["name"]))


@app.get("/api/projects/{pid}/srt")
def srt(pid: str):
    p = store.load(pid)
    return PlainTextResponse(subtitles.to_srt(p["subtitles"]), media_type="application/x-subrip",
                             headers={"Content-Disposition": "attachment; filename=subtitles.srt"})


@app.post("/api/projects/{pid}/open_folder")
def open_folder(pid: str):
    d = str(_exp_dir(pid, store.load(pid))[0])
    try:
        if sys.platform == "win32":
            os.startfile(d)
        elif sys.platform == "darwin":
            subprocess.Popen(["open", d])
        else:
            subprocess.Popen(["xdg-open", d])
    except Exception:
        pass
    return {"path": d}


# ---------------- .pod project files ----------------
def _open_pod(path):
    pid, needs, missing = podfile.read(path)
    p = store.load(pid)
    for c in p["cameras"]:
        if not c.get("proxy") and not c.get("missing"):
            start_proxy(pid, c)
    if needs:
        submit(Job(pid, "pipeline", "הכנת הפרויקט במחשב הזה"), lambda j: do_steps(pid, needs, j))
    return {"project": pid, "missing": missing}


@app.post("/api/open_pod")
async def open_pod(req: Request):
    b = await req.json() if (await req.body()) else {}
    path = b.get("path")
    if not path:
        d = podfile.dialog(False)
        if d.get("error"):
            return {"need_path": True}
        path = d.get("path")
        if not path:
            return {"cancelled": True}
    path = path.strip().strip('"')
    if not os.path.isfile(path):
        raise HTTPException(400, "הקובץ לא נמצא")
    try:
        return _open_pod(path)
    except Exception as e:
        raise HTTPException(400, f"לא הצלחתי לפתוח את הקובץ: {e}")


@app.post("/api/projects/{pid}/save_as")
async def save_as(pid: str, req: Request):
    b = await req.json() if (await req.body()) else {}
    p = store.load(pid)
    path = b.get("path")
    if not path:
        cur = p.get("pod_path")
        d = podfile.dialog(True, Path(cur).name if cur else f"{p['name']}.pod",
                           str(Path(cur).parent) if cur else str(Path.home() / "Documents"))
        if d.get("error"):
            return {"need_path": True}
        path = d.get("path")
        if not path:
            return {"cancelled": True}
    path = path.strip().strip('"')
    if not path.lower().endswith(".pod"):
        path += ".pod"
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    p["pod_path"] = str(Path(path).resolve())
    store.save(p)
    return {"path": p["pod_path"]}


@app.post("/api/projects/{pid}/save")
def save_pod(pid: str):
    p = store.load(pid)
    if not p.get("pod_path"):
        return {"need_save_as": True}
    return {"path": podfile.write(p)}


# ---------------- updates ----------------
@app.get("/api/update/check")
def update_check():
    return update.check()


@app.post("/api/update/apply")
def update_apply(bg: int = 0):
    """bg=1 (1.34.2+ windows): run in the background and report /api/update/progress. Older windows wait for the reply."""
    import threading
    if update.PROGRESS["stage"] in ("download", "install", "restart"):
        return {"started": True}

    def run():
        try:
            ver = update.apply()
            update.PROGRESS.update(stage="restart", pct=100, version=ver)
            if FROZEN and update.RELAUNCH:  # a code update: start again (the new process waits for this one)
                import subprocess
                vst.EDITOR.close()
                subprocess.Popen([sys.executable, "--wait-pid", str(os.getpid()), "--no-browser"], close_fds=True,
                                 creationflags=0x00000008 | 0x00000200)  # DETACHED_PROCESS | NEW_PROCESS_GROUP
            # source: PodStudio.bat restarts on exit code 3. Installed app: the installer closes and relaunches us.
            threading.Timer(2.5, lambda: os._exit(0 if FROZEN else 3)).start()
        except Exception as e:
            update.PROGRESS.update(stage="error", error=str(e))
    update.PROGRESS.update(stage="download", pct=0, done=0, total=0, error=None)
    t = threading.Thread(target=run, daemon=True)
    t.start()
    if not bg:
        t.join()
        if update.PROGRESS["stage"] == "error":
            raise HTTPException(500, update.PROGRESS["error"])
    return {"started": True, "version": update.PROGRESS.get("version")}


@app.get("/api/update/progress")
def update_progress():
    return update.PROGRESS


# ---------------- app window lifetime (installed app) ----------------
@app.post("/api/ping")
def ping():
    if FROZEN:
        from . import appwindow
        appwindow.ping()
    return {"ok": True, "frozen": FROZEN}


@app.get("/api/window/prefs")
def window_prefs():
    from . import appwindow
    return {**appwindow.prefs(), "frozen": FROZEN}


@app.post("/api/window/prefs")
async def window_prefs_set(req: Request):
    """Save the window options; with relaunch=1 the installed app opens a fresh window (the page closes itself)."""
    from . import appwindow
    b = await req.json()
    out = appwindow.set_prefs(b)
    if b.get("relaunch") and FROZEN:
        appwindow.relaunch(str(req.base_url).rstrip("/") + "/")
    return {**out, "frozen": FROZEN, "relaunching": bool(b.get("relaunch") and FROZEN)}


@app.post("/api/bye")
async def bye():
    if FROZEN:
        from . import appwindow
        appwindow.bye()
    return {"ok": True}


@app.post("/api/quit")
def quit_app():
    try:
        vst.EDITOR.close()  # an open plugin window keeps its settings and closes with the app
    except Exception:
        pass
    if FROZEN:
        from . import appwindow
        appwindow.quit_now()
    return {"ok": FROZEN}


@app.get("/api/changelog")
def changelog():
    f = CODE / "CHANGELOG.md"
    return PlainTextResponse(f.read_text("utf-8") if f.exists() else "")


@app.get("/api/webrev")
def webrev():
    from . import liveweb
    return {"rev": liveweb.rev}


@app.get("/api/version")
def version():
    return {"version": update.local_version()}


# ---------------- audio previews ----------------
def _enh_tag(p, it):
    f = enhance.ready(p, it)
    return "_e" + f.stem[:8] if f else ""


@app.get("/api/projects/{pid}/preview_audio")
def preview_audio(pid: str, mid: str, ch: str = "all", aligned: int = 1):
    """Browser-friendly AAC of one audio track / one channel, optionally aligned to the master timeline."""
    p = store.load(pid)
    it = next((x for x in p["audio"] + p["cameras"] if x["id"] == mid), None)
    if not it:
        raise HTTPException(404)
    src = enhance.heard(p, it)
    aligned = bool(aligned and p.get("sync"))
    key = f"pv_{mid}_{ch}_{'a' if aligned else 'r'}{_enh_tag(p, it)}.m4a"
    out = store.path(pid, "cache", key)
    if not out.exists() or out.stat().st_mtime < src.stat().st_mtime:
        f = []
        nch = it.get("channels") or 2
        if ch != "all":
            c = int(ch)
            if c >= nch:
                raise HTTPException(400, "ערוץ לא קיים")
            f.append(f"pan=mono|c0=c{c}")
        else:
            used = [i for i, sid in enumerate(it.get("channel_map") or []) if sid]
            if used:
                e = "+".join(f"c{i}" for i in used)
                f.append(f"pan=stereo|c0={e}|c1={e}")
            else:
                f.append("aformat=channel_layouts=stereo")
        f.append("aresample=48000")
        dur = it["duration"]
        if aligned:
            st = p["sync"]["sources"].get(mid, {"start": 0})
            s0 = st["start"]
            if s0 > 0:
                f.append(f"adelay={int(s0 * 1000)}:all=1")
            elif s0 < 0:
                f.append(f"atrim=start={-s0:.4f},asetpts=PTS-STARTPTS")
            dur = p["sync"]["duration"]
            f.append(f"apad,atrim=0:{dur:.3f}")
        tmp = out.with_name("tmp_" + key)
        media.run_ffmpeg(["-i", str(src), "-vn", "-af", ",".join(f), "-c:a", "aac", "-b:a", "128k",
                          "-movflags", "+faststart", str(tmp)], dur)
        os.replace(tmp, out)
    return {"url": f"/files/{pid}/cache/{key}?v={int(out.stat().st_mtime)}", "rel": f"cache/{key}"}


@app.get("/api/projects/{pid}/waveform")
def waveform(pid: str, rel: str = "", rate: int = 50, ch: int = -1, mid: str = ""):
    """Peak envelope (0-255, `rate` values per second) of an audio file of the project (one channel: ch).
    rel: a file inside the project folder; mid: an imported media item (also files linked from elsewhere)."""
    if mid:
        p = store.load(pid)
        it = next((x for x in p["cameras"] + p["audio"] + (p.get("library") or []) if x["id"] == mid), None)
        if not it:
            raise HTTPException(404)
        f = Path(enhance.heard(p, it)).resolve()
        cache = store.path(pid, "cache") / f"wave2_{mid}{_enh_tag(p, it)}_{rate}{'' if ch < 0 else f'_c{ch}'}.json"
    else:
        f = store.path(pid, rel).resolve()
        if store.path(pid).resolve() not in f.parents:
            raise HTTPException(404)
        cache = f.with_name(f.name + f".wave2_{rate}{'' if ch < 0 else f'.c{ch}'}.json")
    if not f.exists():
        raise HTTPException(404)
    if cache.exists() and cache.stat().st_mtime >= f.stat().st_mtime:
        return json.loads(cache.read_text())
    import numpy as np
    sr = 4000
    if ch >= 0:
        out = subprocess.run([media.ffbin(), "-v", "error", "-i", str(f), "-vn", "-af", f"pan=mono|c0=c{int(ch)}",
                              "-ar", str(sr), "-f", "f32le", "-"], capture_output=True, **media.NOWIN)
        x = np.abs(np.frombuffer(out.stdout, dtype=np.float32))
    else:
        x = np.abs(media.read_audio(f, sr, 1))
    n = sr // rate
    x = x[: len(x) // n * n].reshape(-1, n).max(1) if len(x) >= n else np.zeros(1)
    peak = float(np.percentile(x, 99.7)) or 1.0
    vals = np.clip(x / peak * 255, 0, 255).astype(int).tolist()
    res = {"rate": rate, "peaks": vals}
    cache.write_text(json.dumps(res))
    return res


@app.get("/files/{pid}/{rel:path}")
def files(pid: str, rel: str):
    if rel.startswith("media:"):
        p = store.load(pid)
        mid = rel.split(":", 1)[1]
        it = next((x for x in p["cameras"] + p["audio"] + (p.get("library") or []) if x["id"] == mid), None)
        if not it:
            raise HTTPException(404)
        f = store.media_path(p, it)
    elif rel.startswith("ext:"):  # an export saved outside the project: only files the app wrote itself
        want = rel[4:]
        hit = [x for x in (store.load(pid).get("exports_ext") or []) if x.replace("\\", "/") == want]
        if not hit:
            raise HTTPException(403)
        f = Path(hit[0])
    else:
        f = store.path(pid, rel).resolve()
        if store.path(pid).resolve() not in f.parents:
            raise HTTPException(403)
    if not f.exists():
        raise HTTPException(404)
    return FileResponse(f)


# ---------------- silences and filler sounds ----------------
@app.post("/api/projects/{pid}/silences")
async def find_silences(pid: str, req: Request):
    b = await req.json()
    p = store.load(pid)
    rs = silence.find(p, b.get("timeline"), float(b.get("thr", -38)), float(b.get("min", 0.6)),
                      float(b.get("pad", 0.15)), bool(b.get("fillers", True)))
    return {"ranges": rs, "total": round(sum(r["b"] - r["a"] for r in rs), 2),
            "words": store.path(pid, "cache", "words.json").exists()}


@app.post("/api/projects/{pid}/voice")
def voice_ranges(pid: str, b: dict):
    """Where someone talks on the timeline (for the ducking preview)."""
    p = store.load(pid)
    q = dict(p)
    if b.get("timeline"):
        q["timeline"] = b["timeline"]
    return {"ranges": voice.voice(p, timeline.get(q)), "att": voice.ATT, "rel": voice.REL}


# ---------------- transcript, chapters, thumbnail ----------------
# ---------------- VST effects on audio channels ----------------
@app.get("/api/vst/plugins")
def vst_plugins(rescan: int = 0):
    res = vst.scan(force=bool(rescan))
    custom = set(vst._cfg().get("dirs", []))
    return {"available": vst.available(), "plugins": res.get("plugins", []), "vst2_32": res.get("vst2_32", 0),
            "time": res.get("time"),
            "dirs": [{"path": str(d), "exists": d.is_dir(), "custom": str(d) in custom} for d in vst.dirs()]}


@app.post("/api/vst/dirs")
def vst_dirs(b: dict):
    if b.get("remove"):
        vst.remove_dir(b["remove"])
    elif b.get("add"):
        d = b["add"] if isinstance(b["add"], str) else podfile.pick_folder(None, "תיקייה של פלאגינים (VST3 / VST2)").get("path")
        if not d:
            return vst_plugins(0)
        vst.add_dir(d)
    return vst_plugins(1)


@app.post("/api/vst/probe")
def vst_probe(b: dict):
    path = b.get("path") or ""
    if not path.lower().endswith(vst.EXT_ANY) or not Path(path).exists():
        raise HTTPException(400, "קובץ פלאגין לא נמצא")
    r = vst.probe(path)
    if r.get("error"):
        raise HTTPException(400, r["error"])
    return r


def _listen_src(p, target, b):
    """What the plugin window plays while it's open: the channel itself, from the playhead."""
    if target.startswith("mic:"):
        _, aid, ch = target.split(":")
        a = next((x for x in p["audio"] if x["id"] == aid), None)
        if not a:
            return None
        src = enhance.heard(p, a)
        r = ((p.get("sync") or {}).get("sources") or {}).get(aid) or {"start": 0, "drift": 0}
        t = (float(b.get("mt") or 0) - float(r.get("start") or 0)) / (1 + float(r.get("drift") or 0))
        pre, n = vst.mic_pre(src, int(ch))
        return {"src": str(src), "pre": pre, "chans": n, "t": max(0.0, t)}
    if target.startswith("track:"):
        tid, T = target[6:], float(b.get("T") or 0)
        tl = timeline.get(p)
        cs = [c for c in tl["clips"] if c["track"] == tid and c["src"] not in ("pod", "text")]
        if not cs:
            return None
        c = next((c for c in cs if c["start"] <= T < c["start"] + timeline.clip_len(c)), None)
        t = timeline.src_at(c, T) if c else None
        c = c or min(cs, key=lambda c: c["start"])
        it = timeline.lib_item(p, c["src"])
        if not it:
            return None
        pre, n = vst.track_pre(c)
        return {"src": str(enhance.heard(p, it)), "pre": pre, "chans": n, "t": float(c["in"] if t is None else t)}
    return None


@app.post("/api/projects/{pid}/vst/edit")
def vst_edit(pid: str, b: dict):
    p = store.load(pid)
    chain, k, target = b.get("chain") or [], int(b.get("index", 0)), b.get("target", "")
    if not (0 <= k < len(chain)):
        raise HTTPException(400, "אין פלאגין כזה")
    try:
        listen = _listen_src(p, target, b)
    except Exception as e:
        print("listen:", e); listen = None
    try:
        return vst.EDITOR.start({"pid": pid, "target": target, "name": chain[k].get("name", ""), "item": chain[k]["id"],
                                 "can_listen": bool(listen)}, chain, k, listen)
    except RuntimeError as e:
        raise HTTPException(400, str(e))


@app.get("/api/vst/editor")
def vst_editor():
    return vst.EDITOR.status()


@app.post("/api/vst/editor")
def vst_editor_ctl(b: dict):
    if b.get("close"):
        vst.EDITOR.close()
        return vst.EDITOR.status()
    return vst.EDITOR.control(play=b.get("play"), t=b.get("t"))


@app.post("/api/projects/{pid}/fx/apply")
def fx_apply(pid: str):
    """Render the audio tracks' effects (for the preview and the export) in the background."""
    p = store.load(pid)
    tl = timeline.get(p)
    js = vst.track_jobs(p, tl)
    if not js:
        return {"none": True}
    st = vst.track_status(p, tl)
    if all(k in st for k, *_ in js):  # all rendered already (the usual case after a plain timeline edit)
        return {"fx": st}

    def go(j):
        n = vst.prepare_tracks(p, tl, lambda f: setattr(j, "progress", f), lambda: j.cancelled)
        vst.prune(store.load(pid))
        j.say(f"  {n} קבצים עם אפקטים")
        return {"fx": vst.track_status(p, tl)}
    return submit(Job(pid, "fx", "אפקטים (VST)"), go)


@app.get("/api/projects/{pid}/fx/status")
def fx_status(pid: str):
    p = store.load(pid)
    return vst.track_status(p, timeline.get(p))


@app.get("/api/projects/{pid}/words")
def get_words(pid: str):
    """Word timings of the podcast (master time), as transcribed."""
    wf = store.path(pid, "cache", "words.json")
    return json.loads(wf.read_text("utf-8")) if wf.exists() else []


@app.put("/api/projects/{pid}/words")
async def put_words(pid: str, req: Request):
    """Replace the transcript (e.g. after loading an SRT): [{start, end, text}] in master time."""
    b = await req.json()
    words = [{"start": round(float(w["start"]), 3), "end": round(float(w["end"]), 3), "text": str(w["text"])}
             for w in (b if isinstance(b, list) else b.get("words") or []) if str(w.get("text") or "").strip()]
    wf = store.path(pid, "cache", "words.json")
    if wf.exists() and not store.path(pid, "cache", "words_asr.json").exists():
        shutil.copyfile(wf, store.path(pid, "cache", "words_asr.json"))  # keep the original transcription
    wf.write_text(json.dumps(words, ensure_ascii=False), "utf-8")
    return {"ok": True, "words": len(words)}


@app.get("/api/projects/{pid}/frame")
def timeline_frame(pid: str, t: float = 0.0):
    """One finished frame of the timeline at time t (for the thumbnail maker): JPEG, without subtitles."""
    p = store.load(pid)
    cache = store.path(pid, "cache")
    tag = uuid.uuid4().hex[:6]
    vid, jpg = cache / f"frame_{tag}.mp4", cache / f"frame_{tag}.jpg"
    try:
        tot = timeline.duration(p)
        t = max(0.0, min(float(t), max(0.0, tot - 0.25)))
        if timeline.is_trivial(p):
            render.render(p, vid, t, t + 0.2, with_subs=False, short=1080)
        else:
            timeline.render(p, vid, t, t + 0.2, with_subs=False, short=1080)
        media.run_ffmpeg(["-i", str(vid), "-frames:v", "1", "-q:v", "2", str(jpg)], 0.2)
        data = jpg.read_bytes()
    except Exception as e:
        raise HTTPException(400, f"לא הצלחתי להכין את התמונה: {e}")
    finally:
        store.unlink(vid)
        store.unlink(jpg)
    from fastapi.responses import Response
    return Response(data, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


# ---------------- smart background removal ----------------
@app.get("/api/ai/bg")
def bg_status():
    return {"ready": matte.ready()}


@app.post("/api/ai/bg/setup")
def bg_setup():
    try:
        matte.setup()
    except Exception as e:
        raise HTTPException(400, f"לא הצלחתי להוריד את רכיב הסרת הרקע (צריך חיבור לאינטרנט): {e}")
    return {"ready": True}


@app.get("/vendor/mp/{name}")
def bg_file(name: str):
    f = (matte.vdir() / name).resolve()
    if f.parent != matte.vdir().resolve() or not f.exists():
        raise HTTPException(404)
    mt = {"wasm": "application/wasm", "mjs": "text/javascript", "js": "text/javascript"}.get(name.rsplit(".", 1)[-1])
    return FileResponse(f, media_type=mt)


@app.post("/api/projects/{pid}/mask/{lid}")
async def bg_mask(pid: str, lid: str, meta: str = Form(...), data: UploadFile = File(...)):
    try:
        rel = matte.save_mask(pid, lid, json.loads(meta), await data.read())
    except Exception as e:
        raise HTTPException(400, str(e))
    return {"mask": rel, "library": store.load(pid).get("library") or []}


# ---------------- jobs api ----------------
@app.get("/api/jobs")
def jobs(project: str = None):
    js = [j.to() for j in JOBS.values() if not project or j.pid == project]
    return sorted(js, key=lambda j: -j["created"])[:20]


@app.post("/api/jobs/{jid}/cancel")
def cancel(jid: str):
    if jid in JOBS:
        JOBS[jid].cancelled = True
    return {"ok": True}


# ---------------- recording ----------------
@app.get("/api/rec/devices")
def rec_devices(refresh: int = 0):
    return REC.devices(bool(refresh))


@app.post("/api/rec/open")
async def rec_open(req: Request):
    b = await req.json()
    try:
        REC.open(int(b["device"]), [int(c) for c in b.get("channels", [])], int(b.get("rate", 48000)))
    except Exception as e:
        raise HTTPException(400, f"לא הצלחתי לפתוח את כרטיס הקול: {e}")
    return REC.status()


@app.get("/api/rec/status")
def rec_status():
    return REC.status()


@app.post("/api/rec/start")
async def rec_start(req: Request):
    b = await req.json()
    pid = b.get("project")
    if not pid:
        pid = store.new_project(b.get("name") or "הקלטה " + time.strftime("%d.%m %H:%M"))["id"]
    fmt = b.get("fmt") if b.get("fmt") in ("wav", "flac", "mp3") else "wav"
    bits = int(b.get("bits") or 24)
    record = [int(c) for c in b.get("record", [])]
    if fmt == "mp3" and len(record) > 2:
        raise HTTPException(400, "MP3 שומר עד 2 ערוצים. כשמקליטים ערוץ לכל מיקרופון בוחרים WAV או FLAC")
    out_dir = (b.get("dir") or "").strip()
    if out_dir:  # the user's own folder for this project's recordings
        try:
            Path(out_dir).mkdir(parents=True, exist_ok=True)
            probe = Path(out_dir) / ".podstudio_write_test"
            probe.write_bytes(b""); probe.unlink()
        except Exception:
            raise HTTPException(400, f"אי אפשר לשמור בתיקייה {out_dir}. בוחרים תיקייה אחרת")
    stamp = time.strftime('%Y%m%d_%H%M%S')
    name = f"rec_{stamp}.{fmt}"
    final = str(Path(out_dir) / name) if out_dir else f"media/{name}"  # absolute = linked, relative = inside the project
    # MP3 can't be written while recording: record a WAV next to the project and convert it when recording stops
    rec_path = store.path(pid, "cache", f"rec_{stamp}.wav") if fmt == "mp3" else (Path(final) if out_dir else store.path(pid, final))
    subtype = {16: "PCM_16", 24: "PCM_24", 32: "FLOAT"}.get(bits, "PCM_24")
    if fmt == "flac" and subtype == "FLOAT":
        subtype = "PCM_24"  # FLAC has no float
    if fmt == "mp3":
        subtype = "PCM_24"
    try:
        Path(rec_path).parent.mkdir(parents=True, exist_ok=True)
        REC.start(rec_path, record, subtype)
    except Exception as e:
        raise HTTPException(400, str(e))
    REC.cfg.update(project=pid, rel=final, tmp=str(rec_path) if fmt == "mp3" else None, fmt=fmt, bits=bits,
                   assign=b.get("assign", []), names=b.get("names", []))
    return REC.status()


@app.post("/api/rec/marker")
async def rec_marker(req: Request):
    b = await req.json()
    REC.marker(b.get("label", ""))
    return REC.status()


@app.post("/api/rec/reset_clips")
def rec_reset():
    REC.reset_clips()
    return REC.status()


@app.post("/api/rec/stop")
def rec_stop():
    cfg = dict(REC.cfg or {})
    res = REC.stop()
    if not res:
        raise HTTPException(400, "לא מקליט")
    pid = cfg["project"]
    if cfg.get("tmp"):  # MP3: convert the recorded WAV, then drop it
        dst = Path(cfg["rel"]) if os.path.isabs(cfg["rel"]) else store.path(pid, cfg["rel"])
        try:
            media.run_ffmpeg(["-i", cfg["tmp"], "-c:a", "libmp3lame", "-b:a", "320k", str(dst)], res["duration"], None)
            Path(cfg["tmp"]).unlink(missing_ok=True)
        except Exception as e:  # keep the WAV rather than lose the recording
            print("MP3 conversion failed, keeping WAV:", e)
            cfg["rel"] = cfg["tmp"]
    item = _add_media(pid, "audio", cfg["rel"], "הקלטת אולפן " + time.strftime("%H:%M"))
    assign = cfg.get("assign") or []

    def fn(p):
        for a in p["audio"]:
            if a["id"] == item["id"]:
                a["channel_map"] = [(assign[i] if i < len(assign) else None) for i in range(a["channels"])]
                a["markers"] = res["markers"]
        # recorded track becomes the reference (first audio)
        p["audio"].sort(key=lambda a: a["id"] != item["id"])
    store.update(pid, fn)
    return {"project": pid, "duration": res["duration"]}


@app.post("/api/rec/close")
def rec_close():
    REC.close()
    return REC.status()


# ---------------- static ----------------
@app.exception_handler(Exception)
async def _any_error(request: Request, exc: Exception):
    """An unexpected error: log the traceback and show its text, not just "Internal Server Error"."""
    traceback.print_exception(type(exc), exc, exc.__traceback__)
    return JSONResponse({"detail": f"{type(exc).__name__}: {exc}"}, status_code=500)


@app.middleware("http")
async def no_cache_ui(request, call_next):
    """The UI files change with every update - never let the browser keep an old copy."""
    resp = await call_next(request)
    path = request.url.path
    if path == "/" or path.endswith((".html", ".js", ".css")):
        resp.headers["Cache-Control"] = "no-store, must-revalidate"
    return resp


app.mount("/fonts", StaticFiles(directory=ROOT / "fonts"), name="fonts")
# the UI: built-in screens, or newer ones pulled from GitHub that fit this server (installed app, see liveweb.py)
from . import liveweb
_web = StaticFiles(directory=liveweb.web_dir(), html=True)
liveweb.attach(_web)
app.mount("/", _web, name="web")
