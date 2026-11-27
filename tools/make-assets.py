#!/usr/bin/env python3
"""Generate Dreikanter Camera's original icon set and built-in .cube LUTs.

Everything here is deterministic. No external assets are downloaded.
Run: python tools/make-assets.py
"""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "icons"
LUTS = ROOT / "luts"

BONE = (226, 221, 207)
BONE_DIM = (146, 150, 136)
OXIDE = (201, 82, 51)
INK = (12, 13, 12)

SS = 4


def _triangle(draw: ImageDraw.ImageDraw, pts, fill):
    draw.polygon([(round(x * SS), round(y * SS)) for x, y in pts], fill=fill)


def make_icon(size: int = 512) -> Image.Image:
    canvas = Image.new("RGB", (size * SS, size * SS), INK)
    d = ImageDraw.Draw(canvas)
    s = size / 512

    # A three-faceted prism, drawn as three planes with hairline gaps.
    a = (256 * s, 82 * s)
    b = (446 * s, 414 * s)
    c = (66 * s, 414 * s)
    ctr = (256 * s, 302 * s)

    _triangle(d, [a, b, ctr], BONE)
    _triangle(d, [b, c, ctr], BONE_DIM)
    _triangle(d, [c, a, ctr], BONE)
    # oxide edge on the right facet
    _triangle(d, [(b[0] - 6 * s, b[1] - 2 * s), b, ctr], OXIDE)

    # Cut hairlines back to ink.
    for p, q in ((a, ctr), (b, ctr), (c, ctr)):
        d.line(
            [(round(p[0] * SS), round(p[1] * SS)), (round(q[0] * SS), round(q[1] * SS))],
            fill=INK,
            width=round(5 * s * SS),
        )
    # Ground line
    d.rectangle(
        [round(132 * s * SS), round(432 * s * SS), round(380 * s * SS), round(438 * s * SS)],
        fill=BONE_DIM,
    )

    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def make_svg() -> str:
    return """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#0c0d0c"/>
  <path d="M256 82 446 414H256z" fill="#929688"/>
  <path d="M256 82 66 414h190z" fill="#e2ddcf"/>
  <path d="M256 82 66 414h190z" fill="#e2ddcf"/>
  <path d="M256 302 440 412H256z" fill="#c95233"/>
  <path d="M256 302 72 412h184z" fill="#e2ddcf"/>
  <path d="M256 302 446 414H256z" fill="#929688" opacity=".35"/>
  <g stroke="#0c0d0c" stroke-width="5">
    <path d="M256 82v220M256 302 66 414M256 302l190 112"/>
  </g>
  <rect x="132" y="432" width="248" height="6" fill="#929688"/>
</svg>
"""


def clamp(v: float) -> float:
    return 0.0 if v < 0 else 1.0 if v > 1 else v


def smoothstep(a, b, x):
    if a == b:
        return 1.0 if x >= b else 0.0
    t = clamp((x - a) / (b - a))
    return t * t * (3 - 2 * t)


def luma(r, g, b):
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def mix(a, b, t):
    return a + (b - a) * t


def tone_curve(x, lift=0.0, gamma=1.0, toe=0.0, shoulder=0.0):
    x = clamp(x)
    x = x ** gamma
    x = mix(x, 1.0 - (1.0 - x) ** 1.18, shoulder)
    x = x * (1.0 - toe) + toe
    x = x * (1.0 - lift) + lift
    return clamp(x)


def transform(name: str, r: float, g: float, b: float, t: float) -> tuple[float, float, float]:
    """A small family of original, deliberately gentle show LUTs."""
    if name == "dc-01-feld":
        # Field: ochre highlights, quiet green mids, warm lifted black.
        rr = tone_curve(r, 0.012, 1.03) * 1.035 + 0.006
        gg = tone_curve(g, 0.015, 1.0) * 1.005 + 0.004
        bb = tone_curve(b, 0.02, 0.97) * 0.94 + 0.004
        l = luma(rr, gg, bb)
        rr = mix(rr, l, 0.10) + 0.028 * smoothstep(0.2, 0.8, l) * t
        gg = mix(gg, l, 0.13) + 0.012 * smoothstep(0.2, 0.8, l) * t
        bb = mix(bb, l, 0.17) - 0.012 * smoothstep(0.2, 0.8, l) * t
    elif name == "dc-02-lake":
        # Lake: cool shadow, restrained cyan-green, clean highlight.
        rr = tone_curve(r, 0.005, 1.0) * 0.965 + 0.004
        gg = tone_curve(g, 0.008, 1.01) * 1.004 + 0.002
        bb = tone_curve(b, 0.012, 1.02) * 1.025 + 0.008
        l = luma(rr, gg, bb)
        shade = (1.0 - smoothstep(0.0, 0.55, l)) * t
        rr -= 0.018 * shade
        bb += 0.026 * shade
        rr = mix(rr, l, 0.07)
    elif name == "dc-03-night":
        # Night: deep toe, blue-black, amber window light.
        rr = tone_curve(r, 0.008, 1.12, toe=0.01, shoulder=0.3)
        gg = tone_curve(g, 0.008, 1.08, toe=0.01, shoulder=0.25)
        bb = tone_curve(b, 0.018, 1.04, toe=0.02, shoulder=0.18) * 1.03 + 0.01
        l = luma(rr, gg, bb)
        shade = (1.0 - smoothstep(0.0, 0.6, l)) * t
        high = smoothstep(0.55, 1.0, l) * t
        rr += 0.032 * high - 0.012 * shade
        gg += 0.014 * high - 0.004 * shade
        bb += 0.040 * shade - 0.024 * high
        rr = mix(rr, l, 0.10)
        gg = mix(gg, l, 0.10)
    elif name == "dc-04-paper":
        # Paper: matte, warm, low contrast. For printing, not for punching.
        l = luma(r, g, b)
        rr = mix(r, l * 1.035 + 0.055, 0.34)
        gg = mix(g, l * 1.0 + 0.048, 0.40)
        bb = mix(b, l * 0.92 + 0.042, 0.46)
        low = 1.0 - smoothstep(0.0, 0.75, l)
        rr += 0.016 * low
        bb -= 0.02 * low
        rr = tone_curve(rr, 0.06, 0.95)
        gg = tone_curve(gg, 0.058, 0.95)
        bb = tone_curve(bb, 0.052, 0.95)
    elif name == "dc-05-mono":
        # Mono: neutral to warm black and white, with a long shoulder.
        l = luma(r, g, b)
        l = tone_curve(l, 0.008, 1.02, shoulder=0.25)
        rr = l * 1.018 + 0.006
        gg = l * 1.006 + 0.004
        bb = l * 0.972 + 0.003
    else:
        rr, gg, bb = r, g, b
    return clamp(rr), clamp(gg), clamp(bb)


LOOKS = [
    ("dc-01-feld", "Dreikanter Camera — D-01 Feld"),
    ("dc-02-lake", "Dreikanter Camera — D-02 See"),
    ("dc-03-night", "Dreikanter Camera — D-03 Nacht"),
    ("dc-04-paper", "Dreikanter Camera — D-04 Papier"),
    ("dc-05-mono", "Dreikanter Camera — D-05 Graphit"),
]


def make_lut(name: str, title: str, size: int = 17) -> None:
    lines = [f'TITLE "{title}"', f"LUT_3D_SIZE {size}", "DOMAIN_MIN 0.0 0.0 0.0", "DOMAIN_MAX 1.0 1.0 1.0"]
    # .cube order: red varies fastest, then green, then blue.
    for bi in range(size):
        b = bi / (size - 1)
        for gi in range(size):
            g = gi / (size - 1)
            for ri in range(size):
                r = ri / (size - 1)
                rr, gg, bb = transform(name, r, g, b, 1.0)
                lines.append(f"{rr:.6f} {gg:.6f} {bb:.6f}")
    (LUTS / f"{name}.cube").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("lut", name, f"{(LUTS / (name + '.cube')).stat().st_size / 1024:.0f} KiB")


def main():
    ICONS.mkdir(exist_ok=True)
    LUTS.mkdir(exist_ok=True)
    icon = make_icon(512)
    icon.save(ICONS / "icon-512.png", optimize=True)
    icon.resize((192, 192), Image.Resampling.LANCZOS).save(ICONS / "icon-192.png", optimize=True)
    icon.resize((64, 64), Image.Resampling.LANCZOS).save(ICONS / "favicon-64.png", optimize=True)
    ico = make_icon(256)
    ico.save(ICONS / "app.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    (ICONS / "icon.svg").write_text(make_svg(), encoding="utf-8")
    for name, title in LOOKS:
        make_lut(name, title)
    print("icons written")


if __name__ == "__main__":
    main()
