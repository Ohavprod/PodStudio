"""Video effects of a clip: c["fx"] = {blur, vig, grain, sharp, glitch, shake: 0..1, bw: 0/1}.

Each one is an ffmpeg filter; the preview (web/app.js fxCSS / Player.fxEl) draws the same looks with CSS
filters and overlays."""
import math

KEYS = ("blur", "vig", "grain", "sharp", "glitch", "shake")


def _v(fx, k):
    try:
        return max(0.0, min(1.0, float(fx.get(k) or 0)))
    except (TypeError, ValueError):
        return 0.0


def active(c):
    fx = c.get("fx") or {}
    return bool(fx.get("bw")) or any(_v(fx, k) > 0.005 for k in KEYS)


def filt(c, W=None, H=None):
    """Filters ending with ',' (or ''). With W, H the picture is brought back to that size (the shake crops)."""
    fx = c.get("fx") or {}
    if not active(c):
        return ""
    f = []
    sh = _v(fx, "shake")
    if sh > 0.005:
        a = 0.03 + 0.05 * sh
        f.append(f"crop=w='trunc(iw*{1 - a:.4f}/2)*2':h='trunc(ih*{1 - a:.4f}/2)*2'"
                 f":x='(iw-ow)/2*(1+0.9*sin(t*{9 + 14 * sh:.2f})*sin(t*3.1))'"
                 f":y='(ih-oh)/2*(1+0.9*cos(t*{11 + 12 * sh:.2f})*sin(t*2.3))'")
        if W and H:
            f.append(f"scale={W}:{H}")
    b = _v(fx, "blur")
    if b > 0.005:
        f.append(f"boxblur=lr='max(1,min(w,h)*{0.035 * b:.4f})':lp=2")
    s = _v(fx, "sharp")
    if s > 0.005:
        f.append(f"unsharp=5:5:{0.4 + 1.6 * s:.2f}:5:5:0")
    if fx.get("bw"):
        f.append("hue=s=0")
    g = _v(fx, "glitch")
    if g > 0.005:
        n = max(1, int(round(2 + 14 * g)))
        f.append(f"rgbashift=rh=-{n}:bh={n}:edge=smear")
    v = _v(fx, "vig")
    if v > 0.005:
        f.append(f"vignette=angle={math.pi / 6 + v * math.pi / 3.2:.4f}")
    gr = _v(fx, "grain")
    if gr > 0.005:
        f.append(f"noise=alls={int(6 + 34 * gr)}:allf=t")
    return ",".join(f) + ","
