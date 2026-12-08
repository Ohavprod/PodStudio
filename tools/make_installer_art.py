"""Render the installer's wizard images into packaging/art/ (PNG, one per screen scale).

    python tools/make_installer_art.py        # needs Chrome/Chromium

wizard-<w>.png : the tall picture on the welcome / finish pages (164x314 at 100%)
small-<w>.png  : the logo in the corner of the other pages (58x58 at 100%)
"""
import shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "packaging" / "art"
SCALES = [1, 1.25, 1.5, 2, 2.5]
FONT = (ROOT / "fonts" / "Heebo-ExtraBold.ttf").as_uri()
FONT_R = (ROOT / "fonts" / "Heebo-Regular.ttf").as_uri()
LOGO = (ROOT / "web" / "logo.svg").as_uri()

WIZARD = f"""<html><head><style>
@font-face {{ font-family: H; src: url({FONT}); font-weight: 800; }}
@font-face {{ font-family: H; src: url({FONT_R}); font-weight: 400; }}
html, body {{ margin: 0; width: 164px; height: 314px; overflow: hidden; }}
body {{ background: radial-gradient(120% 70% at 50% 18%, #22345e 0%, #121a2e 55%, #0b0f1a 100%);
        font-family: H; color: #fff; text-align: center; position: relative; }}
img {{ width: 92px; height: 92px; margin-top: 58px; filter: drop-shadow(0 8px 18px rgba(0,0,0,.45)); }}
.n {{ font-weight: 800; font-size: 23px; letter-spacing: .2px; margin-top: 12px; }}
.n b {{ color: #c6f432; font-weight: 800; }}
.t {{ font-weight: 400; font-size: 12px; color: #9aa6bf; margin-top: 2px; direction: rtl; }}
.w {{ position: absolute; left: 0; right: 0; bottom: 26px; display: flex; gap: 4px; justify-content: center;
      align-items: center; height: 46px; }}
.w i {{ display: block; width: 4px; border-radius: 2px; background: #c6f432; }}
</style></head><body>
<img src="{LOGO}">
<div class="n">Pod<b>Studio</b></div>
<div class="t">עריכת פודקאסטים</div>
<div class="w">{''.join(f'<i style="height:{h}px;opacity:{o}"></i>' for h, o in
  [(8,.18),(14,.22),(22,.3),(12,.26),(30,.4),(18,.32),(40,.5),(24,.4),(34,.45),(16,.3),(26,.36),(10,.24),(18,.26),(8,.18)])}</div>
</body></html>"""

SMALL = f"""<html><body style="margin:0;background:transparent;width:58px;height:58px;overflow:hidden">
<img src="{LOGO}" style="width:58px;height:58px"></body></html>"""


def shot(html, w, h, scale, out):
    chrome = next((shutil.which(n) for n in ("google-chrome", "chromium", "chromium-browser", "chrome") if shutil.which(n)), None)
    if not chrome:
        sys.exit("need Chrome/Chromium")
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "a.html"
        f.write_text(html, "utf-8")
        subprocess.run([chrome, "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
                        "--allow-file-access-from-files", "--default-background-color=00000000",
                        f"--force-device-scale-factor={scale}", f"--window-size={w},{h}", f"--screenshot={out}",
                        f.as_uri()], check=True, capture_output=True)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for s in SCALES:
        shot(WIZARD, 164, 314, s, OUT / f"wizard-{round(164 * s)}.png")
        shot(SMALL, 58, 58, s, OUT / f"small-{round(58 * s)}.png")
    print("written:", sorted(p.name for p in OUT.iterdir()))
