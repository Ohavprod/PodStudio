"""Colour correction of timeline clips: adjustments (brightness, contrast, saturation, temperature, tint)
and imported LUTs (.cube).

The look of a clip is c["col"] = {br, ct, sat, tmp, tint, lut, li} (all optional, 0 = untouched, li = LUT
strength 0..1). For export it is baked into one 3D LUT per look (ffmpeg lut3d). The preview in the browser
uses an SVG colour matrix with the same maths (web/app.js colMatrix); an imported LUT is shown there by its
best affine fit, stored with the LUT as "m"."""
import hashlib
import json
from pathlib import Path

import numpy as np

from . import store

N = 33  # size of the baked LUT


def active(col):
    if not col:
        return False
    if col.get("lut") and float(col.get("li", 1)) > 0:
        return True
    return any(abs(float(col.get(k) or 0)) > 1e-4 for k in ("br", "ct", "sat", "tmp", "tint"))


def affine(col):
    """3x3 matrix A and offset o of the adjustments: out = A @ rgb + o (then clipped to 0..1)."""
    br, ct, sat = float(col.get("br") or 0), float(col.get("ct") or 0), float(col.get("sat") or 0)
    tmp, tint = float(col.get("tmp") or 0), float(col.get("tint") or 0)
    A = np.diag([1 + 0.12 * tmp, 1 - 0.1 * tint, 1 - 0.12 * tmp])  # warm/cool, green/magenta
    o = np.zeros(3)
    s = 1 + sat
    Y = np.array([0.2126, 0.7152, 0.0722])
    S = np.outer(np.ones(3), Y) * (1 - s) + np.eye(3) * s  # saturation around the luma
    A, o = S @ A, S @ o
    k = 1 + 0.7 * ct  # contrast around mid grey
    A, o = A * k, o * k + 0.5 * (1 - k)
    o = o + 0.3 * br  # brightness
    return A, o


# ---------------- .cube files ----------------

def parse_cube(text):
    """-> (size, table[b, g, r, 3]) of a 3D .cube LUT, values mapped to 0..1."""
    size, lo, hi, rows = 0, np.zeros(3), np.ones(3), []
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        head = line.split()[0].upper()
        if head == "LUT_3D_SIZE":
            size = int(line.split()[1])
        elif head == "DOMAIN_MIN":
            lo = np.array([float(v) for v in line.split()[1:4]])
        elif head == "DOMAIN_MAX":
            hi = np.array([float(v) for v in line.split()[1:4]])
        elif head in ("TITLE", "LUT_1D_SIZE", "LUT_1D_INPUT_RANGE", "LUT_3D_INPUT_RANGE"):
            if head == "LUT_1D_SIZE":
                raise ValueError("זה LUT חד־ממדי. צריך LUT תלת־ממדי (3D .cube)")
            continue
        else:
            try:
                rows.append([float(v) for v in line.split()[:3]])
            except ValueError:
                continue
    if size < 2 or len(rows) != size ** 3:
        raise ValueError("קובץ ה-LUT לא תקין (צריך קובץ ‎.cube‎ תלת־ממדי)")
    t = (np.array(rows).reshape(size, size, size, 3) - lo) / np.maximum(hi - lo, 1e-6)
    return size, np.clip(t, 0, 1)


def sample(table, rgb):
    """Trilinear lookup of points rgb[..., 3] (0..1) in table[b, g, r, 3]."""
    n = table.shape[0]
    x = np.clip(rgb, 0, 1) * (n - 1)
    i0 = np.minimum(np.floor(x).astype(int), n - 2)
    f = x - i0
    r0, g0, b0 = i0[..., 0], i0[..., 1], i0[..., 2]
    fr, fg, fb = f[..., 0:1], f[..., 1:2], f[..., 2:3]
    out = 0
    for db, wb in ((0, 1 - fb), (1, fb)):
        for dg, wg in ((0, 1 - fg), (1, fg)):
            for dr, wr in ((0, 1 - fr), (1, fr)):
                out = out + table[b0 + db, g0 + dg, r0 + dr] * (wb * wg * wr)
    return out


def fit(table):
    """Best affine approximation (3 rows of [a, b, c, offset]) of a LUT, for the live preview."""
    n = table.shape[0]
    g = np.linspace(0, 1, n)
    B, G, R = np.meshgrid(g, g, g, indexing="ij")
    X = np.stack([R.ravel(), G.ravel(), B.ravel(), np.ones(R.size)], 1)
    Y = table.reshape(-1, 3)
    M, *_ = np.linalg.lstsq(X, Y, rcond=None)
    return [[round(float(v), 5) for v in M[:, ch]] for ch in range(3)]


def import_lut(pid, rel, name):
    text = store.path(pid, rel).read_text("utf-8", errors="replace")
    _, table = parse_cube(text)
    return {"id": "u" + hashlib.md5(text.encode()).hexdigest()[:7], "name": name, "file": rel, "m": fit(table)}


# ---------------- export ----------------

def _lut_table(p, lid):
    it = next((x for x in p.get("luts") or [] if x["id"] == lid), None)
    if not it:
        return None
    path = store.media_path(p, it)
    if not path.exists():
        return None
    return parse_cube(path.read_text("utf-8", errors="replace"))[1]


def baked(p, col, cache: Path):
    """File name (inside cache, for the ffmpeg cwd) of a .cube with the whole look, or None."""
    if not active(col):
        return None
    key = hashlib.md5(json.dumps(col, sort_keys=True).encode()).hexdigest()[:10]
    name = f"look_{key}.cube"
    f = cache / name
    if f.exists():
        return name
    g = np.linspace(0, 1, N)
    B, G, R = np.meshgrid(g, g, g, indexing="ij")
    rgb = np.stack([R, G, B], -1)
    v = rgb
    table = _lut_table(p, col.get("lut")) if col.get("lut") else None
    if table is not None:
        li = max(0.0, min(1.0, float(col.get("li", 1))))
        v = v * (1 - li) + sample(table, v) * li
    A, o = affine(col)
    v = np.clip(v @ A.T + o, 0, 1)
    lines = [f"LUT_3D_SIZE {N}"] + [f"{a:.5f} {b:.5f} {c:.5f}" for a, b, c in v.reshape(-1, 3)]
    f.write_text("\n".join(lines) + "\n", "utf-8")
    return name


def filt(p, c, cache):
    """'lut3d=...,' for a clip with a look, else ''."""
    name = baked(p, c.get("col"), cache)
    return f"lut3d=file={name}:interp=tetrahedral," if name else ""


# ---------------- chroma key ----------------

def key_filt(c):
    """Green/blue screen removal of a clip (c["key"] = {on, color, sim, blend, spill}): filters, or ''.
    Same maths as the preview (web/app.js keyFrame): ffmpeg colorkey, then despill on the edges."""
    k = c.get("key") or {}
    if not k.get("on"):
        return ""
    col = (k.get("color") or "#00ff00").lstrip("#")[:6].ljust(6, "0")
    sim = max(0.01, min(1.0, float(k.get("sim", 0.3))))
    bl = max(0.0, min(1.0, float(k.get("blend", 0.1))))
    sp = max(0.0, min(1.0, float(k.get("spill", 0.5))))
    f = f"format=rgba,colorkey=0x{col}:{sim:.3f}:{bl:.3f},"
    if sp > 0.01:
        g, b = int(col[2:4], 16), int(col[4:6], 16)
        typ = "green" if g >= b else "blue"
        f += f"despill=type={typ}:mix=0.5:expand=0:green={-sp if typ == 'green' else 0:.3f}:blue={-sp if typ == 'blue' else 0:.3f},"
    return f
