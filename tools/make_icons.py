"""Generate the PodStudio app icon: web/logo.svg, web/logo-256.png and web/podstudio.ico.

    python tools/make_icons.py            # needs Pillow + a Chrome/Chromium binary (or cairosvg)

The SVG is the source of truth; PNG/ICO are rendered from it.
"""
import io, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ACCENT = "#c6f432"
NAVY_A, NAVY_B = "#2a4682", "#101a30"


def svg(accent=ACCENT):
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{NAVY_A}"/><stop offset="1" stop-color="{NAVY_B}"/>
    </linearGradient>
    <linearGradient id="gl" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect x="8" y="8" width="240" height="240" rx="60" fill="url(#bg)"/>
  <rect x="8" y="8" width="240" height="240" rx="60" fill="url(#gl)"/>
  <rect x="9.5" y="9.5" width="237" height="237" rx="58.5" fill="none" stroke="#fff" stroke-opacity=".10" stroke-width="3"/>
  <rect x="70" y="50" width="62" height="104" rx="31" fill="{accent}"/>
  <path d="M48 120a53 53 0 0 0 106 0" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round"/>
  <path d="M101 174v30M76 206h50" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round"/>
  <g fill="{accent}">
    <rect x="172" y="100" width="14" height="56" rx="7" opacity=".55"/>
    <rect x="196" y="78" width="14" height="100" rx="7" opacity=".8"/>
    <rect x="220" y="112" width="14" height="32" rx="7" opacity=".55"/>
  </g>
</svg>
"""


def render_png(svg_text, size):
    try:
        import cairosvg
        return cairosvg.svg2png(bytestring=svg_text.encode(), output_width=size, output_height=size)
    except Exception:
        pass
    chrome = next((shutil.which(n) for n in ("google-chrome", "chromium", "chromium-browser", "chrome") if shutil.which(n)), None)
    if not chrome:
        sys.exit("need cairosvg or Chrome to render the icon")
    with tempfile.TemporaryDirectory() as d:
        html = Path(d) / "i.html"
        html.write_text(f"<html><body style='margin:0;background:transparent'>"
                        f"<img src='data:image/svg+xml;utf8,{svg_text.replace(chr(35), '%23').replace(chr(10), ' ')}' "
                        f"width={size} height={size}></body></html>")
        out = Path(d) / "o.png"
        subprocess.run([chrome, "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
                        "--default-background-color=00000000", f"--window-size={size},{size}",
                        f"--screenshot={out}", html.as_uri()], check=True, capture_output=True)
        return out.read_bytes()


def main(accent=ACCENT):
    from PIL import Image
    s = svg(accent)
    (ROOT / "web" / "logo.svg").write_text(s, "utf-8")
    big = Image.open(io.BytesIO(render_png(s, 512))).convert("RGBA")
    big.resize((256, 256), Image.LANCZOS).save(ROOT / "web" / "logo-256.png")
    big.save(ROOT / "web" / "podstudio.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print("icons written")


if __name__ == "__main__":
    main(*(sys.argv[1:2]))
