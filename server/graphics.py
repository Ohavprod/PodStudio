"""On-screen graphics: text templates (name / role lower-thirds, titles, quotes, tags) and the logo.

Text graphics are drawn by libass, in the same .ass file as the subtitles: a rounded box (ASS drawing)
plus the text. Box sizes are measured from the Heebo fonts so the box fits the text.
The browser preview uses the same template table (served by /api/gfx_templates).
"""
from functools import lru_cache
from pathlib import Path

from . import fonts

from .appdirs import ROOT as _ROOT
FONTS = _ROOT / "fonts"
FONT_FILES = {"Heebo Black": "Heebo-Black.ttf", "Heebo ExtraBold": "Heebo-ExtraBold.ttf",
              "Heebo Bold": "Heebo-Bold.ttf", "Heebo Regular": "Heebo-Regular.ttf"}
NAVY, INK, DARK, WHITE = "#16223d", "#11160a", "#0b0f17", "#ffffff"
FADE = 0.25
LINE_H = 1.46875  # Heebo (winAscent+winDescent)/em: libass line height, also used by the preview
FS_K = 1.46875     # libass \fs is that line height, CSS font-size is the em

# parts are stacked top to bottom. size/padding in px at 1080 (short side). r: radius px or "pill".
# fg/bg: a colour, or "accent" / "navy" / "dark" / "white" / "ink"; bg None = no box.
TEMPLATES = {
    "lower": {"label": "שם ותפקיד", "anchor": "bs", "parts": [
        {"role": "title", "size": 52, "font": "Heebo Black", "fg": "white", "bg": "navy", "px": 30, "py": 5, "r": 16},
        {"role": "sub", "size": 34, "font": "Heebo Bold", "fg": "ink", "bg": "accent", "px": 22, "py": 2, "r": 12}],
        "sample": ["אבי כהן", "מנחה הפודקאסט"]},
    "name": {"label": "שם", "anchor": "bs", "parts": [
        {"role": "title", "size": 46, "font": "Heebo Black", "fg": "ink", "bg": "accent", "px": 28, "py": 3, "r": "pill"}],
        "sample": ["דנה לוי"]},
    "title": {"label": "כותרת", "anchor": "c", "parts": [
        {"role": "sub", "size": 40, "font": "Heebo Bold", "fg": "accent", "bg": None},
        {"role": "title", "size": 96, "font": "Heebo Black", "fg": "white", "bg": None, "shadow": 6}],
        "sample": ["פרק 12", "איך הכל התחיל"]},
    "quote": {"label": "ציטוט", "anchor": "bc", "parts": [
        {"role": "title", "size": 50, "font": "Heebo Bold", "fg": "white", "bg": "dark", "px": 36, "py": 14, "r": 22}],
        "sample": ["״פשוט להתחיל״"]},
    "tag": {"label": "תגית", "anchor": "ts", "parts": [
        {"role": "title", "size": 32, "font": "Heebo Bold", "fg": "white", "bg": "dark", "px": 22, "py": 2, "r": "pill"}],
        "sample": ["פרק 12 · עונה 2"]},
    "handle": {"label": "רשת חברתית", "anchor": "be", "parts": [
        {"role": "title", "size": 38, "font": "Heebo Black", "fg": INK, "bg": "white", "px": 26, "py": 3, "r": "pill"}],
        "sample": ["@podstudio"]},
    # designed templates (v1.31): stroke = text outline px at 1080, sc = its colour
    "breaking": {"label": "מבזק", "anchor": "bs", "parts": [
        {"role": "sub", "size": 30, "font": "Heebo Black", "fg": "ink", "bg": "accent", "px": 18, "py": 2, "r": 6},
        {"role": "title", "size": 56, "font": "Heebo Black", "fg": "white", "bg": "navy", "px": 28, "py": 6, "r": 6}],
        "sample": ["הסוד שאף אחד לא מספר", "חדש"]},
    "question": {"label": "שאלה", "anchor": "bc", "parts": [
        {"role": "sub", "size": 30, "font": "Heebo Bold", "fg": "ink", "bg": "accent", "px": 18, "py": 2, "r": "pill"},
        {"role": "title", "size": 50, "font": "Heebo Bold", "fg": "white", "bg": "dark", "px": 36, "py": 14, "r": 22}],
        "sample": ["מה הייתם עושים במקומו?", "שאלה מהקהל"]},
    "chapter": {"label": "פרק", "anchor": "c", "parts": [
        {"role": "sub", "size": 36, "font": "Heebo Bold", "fg": "white", "bg": None, "shadow": 4},
        {"role": "title", "size": 76, "font": "Heebo Black", "fg": "ink", "bg": "accent", "px": 34, "py": 6, "r": 10}],
        "sample": ["איך מתחילים", "חלק 2"]},
    "stat": {"label": "מספר גדול", "anchor": "c", "parts": [
        {"role": "title", "size": 140, "font": "Heebo Black", "fg": "accent", "bg": None, "shadow": 6},
        {"role": "sub", "size": 38, "font": "Heebo Bold", "fg": "white", "bg": "dark", "px": 24, "py": 4, "r": "pill"}],
        "sample": ["87%", "מהמאזינים שומעים עד הסוף"]},
    "outline": {"label": "טקסט עם מתאר", "anchor": "c", "parts": [
        {"role": "title", "size": 110, "font": "Heebo Black", "fg": "white", "bg": None, "stroke": 8, "sc": "#000000", "shadow": 5}],
        "sample": ["וואו!"]},
    "neon": {"label": "ניאון", "anchor": "c", "parts": [
        {"role": "title", "size": 84, "font": "Heebo Black", "fg": "white", "bg": None, "stroke": 5, "sc": "accent", "shadow": 0}],
        "sample": ["הרגע הכי חזק"]},
    "subscribe": {"label": "הירשמו", "anchor": "be", "parts": [
        {"role": "title", "size": 44, "font": "Heebo Black", "fg": "#ffffff", "bg": "#ff2b2b", "px": 30, "py": 6, "r": 12},
        {"role": "sub", "size": 28, "font": "Heebo Bold", "fg": "#ffffff", "bg": "dark", "px": 18, "py": 2, "r": "pill"}],
        "sample": ["הירשמו לערוץ", "ולחצו על הפעמון"]},
    "caption": {"label": "פס לבן", "anchor": "bc", "parts": [
        {"role": "title", "size": 54, "font": "Heebo Black", "fg": "ink", "bg": "white", "px": 26, "py": 4, "r": 4}],
        "sample": ["בפרק הבא: הכל על הקלטה"]},
}
ANCHORS = ("bs", "bc", "be", "ts", "tc", "te", "c")


def color(name, accent, s=None):
    """Template colour names -> hex. navy/white follow the user's box / text colours (settings gfx_bg / gfx_fg)."""
    s = s or {}
    return {"accent": accent, "navy": s.get("gfx_bg") or NAVY, "dark": DARK, "white": s.get("gfx_fg") or WHITE,
            "ink": INK}.get(name, name)


@lru_cache(maxsize=8)
def _metrics(font):
    from fontTools.ttLib import TTFont
    f = TTFont(str(fonts.path_of(font)), lazy=True)
    cmap = f.getBestCmap()
    hmtx = f["hmtx"].metrics
    upm = f["head"].unitsPerEm
    return cmap, hmtx, upm


def text_width(text, font, size):
    try:
        cmap, hmtx, upm = _metrics(font)
    except Exception:  # fontTools missing: rough estimate
        return len(text) * size * 0.52
    w = 0
    for ch in text:
        g = cmap.get(ord(ch))
        w += hmtx[g][0] if g in hmtx else upm * 0.5
    return w * size / upm


def layout(g, W, H, accent, s=None):
    """Boxes for one graphic: [(x, y, w, h, part, lines, fg, bg)] in output pixels."""
    s = {**(s or {}), **{k2: g[k1] for k1, k2 in (("bg", "gfx_bg"), ("fg", "gfx_fg")) if g.get(k1)}}
    accent = g.get("acc") or accent
    t = TEMPLATES.get(g.get("template")) or TEMPLATES["name"]
    sc = min(W, H) / 1080
    texts = [g.get("text") or "", g.get("sub") or ""]
    gap = 10 * sc
    boxes = []
    for part in t["parts"]:
        raw = texts[0] if part["role"] == "title" else texts[1]
        if not raw.strip():
            continue
        lines = [ln for ln in raw.split("\n") if ln.strip()] or [raw]
        size = part["size"] * sc * float(g.get("scale") or 1)
        px, py = part.get("px", 0) * sc, part.get("py", 0) * sc
        font = g.get("font") or (s or {}).get("gfx_font") or part["font"]
        w = max(text_width(ln, font, size) for ln in lines) + 2 * px
        h = len(lines) * size * fonts.font_k(font) + 2 * py
        boxes.append([w, h, {**part, "font": font}, lines, size])
    if not boxes:
        return []
    bw = max(b[0] for b in boxes)
    bh = sum(b[1] for b in boxes) + gap * (len(boxes) - 1)
    a = g.get("anchor") or t["anchor"]
    mx, my = 64 * sc, 90 * sc
    if a.endswith("s"):      # start = right side (Hebrew)
        right = W - mx
        x0 = right - bw
    elif a.endswith("e"):
        x0 = mx
    else:
        x0 = (W - bw) / 2
    y0 = my if a.startswith("t") else (H - bh) / 2 if a == "c" else H - my - bh
    if g.get("fx") is not None and g.get("fy") is not None:  # dragged to a free position (top-left corner)
        x0 = min(max(0.0, float(g["fx"]) * W), max(0.0, W - bw))
        y0 = min(max(0.0, float(g["fy"]) * H), max(0.0, H - bh))
    out, y = [], y0
    for w, h, part, lines, size in boxes:
        if a.endswith("s"):
            x = x0 + bw - w
        elif a.endswith("e"):
            x = x0
        else:
            x = x0 + (bw - w) / 2
        out.append((x, y, w, h, part, lines, size, color(part["fg"], accent, s), color(part["bg"], accent, s) if part["bg"] else None))
        y += h + gap
    return out


def _ass_c(hexc):
    h = hexc.lstrip("#")
    return f"&H{h[4:6]}{h[2:4]}{h[0:2]}&".upper()


def _rrect(w, h, r):
    r = min(r, w / 2, h / 2)
    k = r * 0.45  # bezier handle
    f = lambda v: f"{v:.1f}"
    return (f"m {f(r)} 0 l {f(w - r)} 0 b {f(w - k)} 0 {f(w)} {f(k)} {f(w)} {f(r)} l {f(w)} {f(h - r)} "
            f"b {f(w)} {f(h - k)} {f(w - k)} {f(h)} {f(w - r)} {f(h)} l {f(r)} {f(h)} b {f(k)} {f(h)} 0 {f(h - k)} 0 {f(h - r)} "
            f"l 0 {f(r)} b 0 {f(k)} {f(k)} 0 {f(r)} 0")


def _ts(t):
    t = max(0.0, t)
    h, r = divmod(t, 3600)
    m, s = divmod(r, 60)
    return f"{int(h)}:{int(m):02}:{s:05.2f}"


STYLE = ("Style: gfx,Heebo Bold,40,&H00FFFFFF,&H000000FF,&H00000000,&H90000000,0,0,0,0,100,100,0,0,1,0,0,5,0,0,0,-1")


MIN_TURN = 1.5  # seconds a speaker must talk before their card shows


def speaker_cards(p):
    """Name cards generated from who is talking (settings spk_*). Same rule as spkCards() in the UI."""
    s = p["settings"]
    act = p.get("activity")
    if not s.get("spk_on") or not act:
        return []
    hop, L = act["hop"], act["labels"]
    sp = {x["id"]: x for x in p["speakers"]}
    turns, st = [], 0
    for i in range(1, len(L) + 1):
        if i == len(L) or L[i] != L[st]:
            if L[st] in sp and (i - st) * hop >= MIN_TURN:
                if turns and turns[-1][0] == L[st]:
                    turns[-1][2] = i * hop
                else:
                    turns.append([L[st], st * hop, i * hop])
            st = i
    out = []
    for k, (sid, a, b) in enumerate(turns):
        mode = sp[sid].get("card") or s.get("spk_mode") or "always"  # per speaker: always / turn / off
        if mode == "off":
            continue
        always = mode == "always"
        nxt = turns[k + 1][1] if k + 1 < len(turns) else len(L) * hop
        end = nxt if always else min(nxt, a + float(s.get("spk_dur") or 5))
        out.append({"kind": "text", "template": s.get("spk_tpl") or "lower", "text": sp[sid]["name"],
                    "sub": sp[sid].get("role") or "", "anchor": s.get("spk_anchor") or "bs",
                    "scale": s.get("spk_scale") or 1, "fx": s.get("spk_fx"), "fy": s.get("spk_fy"),
                    **{k: s[f"spk_{k}"] for k in ("acc", "bg", "fg", "op") if s.get(f"spk_{k}") not in (None, "")},
                    "start": round(a, 2), "end": round(end, 2), "spk": sid})
    return out


def turns(p):
    """[speaker, start, end] turns of talk (blips shorter than MIN_TURN ignored), as in spkTurns() in the UI."""
    act = p.get("activity")
    if not act:
        return []
    hop, L = act["hop"], act["labels"]
    sp = {x["id"] for x in p["speakers"]}
    out, st = [], 0
    for i in range(1, len(L) + 1):
        if i == len(L) or L[i] != L[st]:
            if L[st] in sp and (i - st) * hop >= MIN_TURN:
                if out and out[-1][0] == L[st]:
                    out[-1][2] = i * hop
                else:
                    out.append([L[st], st * hop, i * hop])
            st = i
    return out


NAME_TPL = ("lower", "name")


def tag_end(p, g, allg, tr):
    """A name tag ends when the next tag starts or someone else starts talking (never two on screen)."""
    if g.get("template") not in NAME_TPL:
        return g["end"]
    e = g["end"]
    for o in allg:
        if o is not g and o.get("template") in NAME_TPL and g["start"] + 0.05 < o["start"] < e:
            e = o["start"]
    sid = g.get("spk") or next((x["id"] for x in p["speakers"] if x.get("name") and x["name"] == g.get("text")), None)
    if sid:
        for who, a, _ in tr:
            if g["start"] + 0.5 < a < e and who != sid:
                e = a
                break
    return max(e, min(g["end"], g["start"] + 0.5))


def live(p):
    """All text graphics with name tags cut as tag_end says."""
    allg = (p.get("graphics") or []) + speaker_cards(p)
    tr = turns(p)
    return [{**g, "end": tag_end(p, g, allg, tr)} for g in allg]


def ass_events(p, W, H, t0=0.0, t1=None):
    """Dialogue lines for all text graphics inside [t0, t1)."""
    accent = p["settings"].get("gfx_accent") or "#c6f432"
    ev = []
    if p["settings"].get("gfx_off"):
        return ev
    for g in live(p):
        if g.get("kind", "text") != "text" or g["end"] <= t0 or (t1 is not None and g["start"] >= t1):
            continue
        a, b = _ts(g["start"] - t0), _ts(g["end"] - t0)
        fi = int(FADE * 1000)
        op = max(0.0, min(1.0, float(g.get("op", 1) if g.get("op") is not None else 1)))
        al = lambda base: f"&H{int(round(255 - (255 - base) * op)):02X}&"  # ASS alpha: 0 = solid
        for x, y, w, h, part, lines, size, fg, bg in layout(g, W, H, accent, p["settings"]):
            if bg:
                alpha = al(0x30) if part["bg"] == "dark" else al(0)
                r = h / 2 if part.get("r") == "pill" else part.get("r", 12) * min(W, H) / 1080
                ev.append(f"Dialogue: 1,{a},{b},gfx,,0,0,0,,{{\\an7\\pos({x:.1f},{y:.1f})\\bord0\\shad0\\c{_ass_c(bg)}"
                          f"\\1a{alpha}\\fad({fi},{fi})\\p1}}{_rrect(w, h, r)}{{\\p0}}")
            sh = part.get("shadow", 0) * min(W, H) / 1080
            st = part.get("stroke", 0) * min(W, H) / 1080 * float(g.get("scale") or 1)
            bord = (f"\\bord{st:.1f}\\3c{_ass_c(color(part.get('sc') or '#000000', g.get('acc') or accent, p['settings']))}"
                    if st else "\\bord0")
            text = "\\N".join("\u200f" + ln.replace("{", "(").replace("}", ")") + "\u200f" for ln in lines)
            ev.append(f"Dialogue: 2,{a},{b},gfx,,0,0,0,,{{\\an5\\pos({x + w / 2:.1f},{y + h / 2:.1f})\\fn{part['font']}"
                      f"\\fs{size * fonts.font_k(part['font']):.1f}\\c{_ass_c(fg)}\\1a{al(0)}{bord}\\3a{al(0)}\\shad{sh:.1f}\\4c&H000000&\\4a{al(0x70)}\\fad({fi},{fi})}}{text}")
    return ev


def logo_filter(p, W, H, in_label, logo_idx, out_label):
    """ffmpeg filter chain that puts the project logo on the video, or None."""
    s = p["settings"]
    if not s.get("logo_on") or not s.get("logo_file"):
        return None
    lw = max(16, int(W * float(s.get("logo_size") or 0.14)) // 2 * 2)
    m = int(min(W, H) * 0.045)
    pos = s.get("logo_pos") or "te"
    x = f"main_w-overlay_w-{m}" if pos.endswith("s") else f"{m}"
    y = f"{m}" if pos.startswith("t") else f"main_h-overlay_h-{m}"
    if s.get("logo_fx") is not None and s.get("logo_fy") is not None:  # dragged on the preview (top-left corner)
        x, y = f"{float(s['logo_fx']) * W:.0f}", f"{float(s['logo_fy']) * H:.0f}"
    op = max(0.05, min(1.0, float(s.get("logo_opacity") or 1)))
    from .media import RGB709
    return (f"[{logo_idx}:v]scale={lw}:-2,format=rgba,colorchannelmixer=aa={op:.2f},{RGB709}[lg];"
            f"[{in_label}][lg]overlay=x={x}:y={y}:eof_action=repeat:format=auto[{out_label}]")


def templates_json():
    return {k: {"label": v["label"], "anchor": v["anchor"], "parts": v["parts"], "sample": v["sample"]}
            for k, v in TEMPLATES.items()}
