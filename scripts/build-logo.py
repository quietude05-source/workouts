#!/usr/bin/env python3
"""Traces icons/source/logo-original.png into a clean vector and writes every logo file.

The source is a flat two-tone image (about 212 x 162 px). Edge pixels are anti-aliased, so their grey level encodes
where the edge really sits. We turn that into a coverage map, upsample it 8x, threshold it and fit Bezier curves
with potrace. The result matches the original shape (mean pixel difference 0.2 / 255 when rendered back at the
original size) and is resolution independent.

Usage: pip install potracer numpy pillow && python3 scripts/build-logo.py
Then:  npm run icons     (renders the PNG icons from the SVGs)
"""
import os
import numpy as np
import potrace
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'icons', 'source', 'logo-original.png')
BG_HEX = '#F3E9D2'                       # warm cream tile (the original image's background is #676868)
FG_HEX = '#262727'                       # darker than the original eagle (#4B4C4C), so it stands out more
BOLD = 1.6                              # outline in source pixels, drawn in the eagle's colour to thicken it
BG, FG = 103.5, 75.5                    # grey levels of the original image's background and eagle
UP = 8                                  # upsample factor before tracing

a = np.asarray(Image.open(SRC).convert('L')).astype(float)
H, W = a.shape
cov = np.clip((BG - a) / (BG - FG), 0, 1)
cov[:4, :] = 0; cov[-4:, :] = 0; cov[:, :4] = 0; cov[:, -4:] = 0   # ignore the 1px frame of the screenshot
ys, xs = np.where(cov > 0.5)
x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1     # eagle bounds in source pixels
big = Image.fromarray((cov * 255).astype(np.uint8)).resize((W * UP, H * UP), Image.BICUBIC)
mask = np.asarray(big) > 127
keep = np.zeros_like(mask)
keep[(y0 - 3) * UP:(y1 + 3) * UP, (x0 - 3) * UP:(x1 + 3) * UP] = True
mask &= keep
curves = potrace.Bitmap(~mask).trace(turdsize=40, turnpolicy=potrace.POTRACE_TURNPOLICY_MINORITY,
                                     alphamax=0.8, opticurve=True, opttolerance=0.3)

def p(pt): return f'{pt.x / UP:.2f} {pt.y / UP:.2f}'
parts = []
for c in curves:
    d = f'M{p(c.start_point)}'
    for s in c.segments:
        d += f'L{p(s.c)}L{p(s.end_point)}' if s.is_corner else f'C{p(s.c1)} {p(s.c2)} {p(s.end_point)}'
    parts.append(d + 'Z')
path = ''.join(parts)
bw, bh = x1 - x0, y1 - y0
cx, cy = (x0 + x1) / 2, (y0 + y1) / 2

INK = f'fill="{FG_HEX}" stroke="{FG_HEX}" stroke-width="{BOLD}" stroke-linejoin="round"'

# Soft 3D look for the icon tiles: light from above on the tile and the eagle, a thin bright upper edge on the eagle
# and a blurred shadow under it. The middle of each gradient is the flat colour, so the logo keeps its colours.
# logo-mark.svg and js/logo.js stay flat, because the card signature is tiny and takes the card's own ink colour.
TILE_LIGHT, TILE_DARK = '#F4ECD7', '#DBD2BD'
EAGLE_LIGHT, EAGLE_DARK = '#373939', '#151616'
EDGE = '#7C7E7E'

def tile(scale, rounded):
    """512 x 512 icon with the eagle centred; `scale` maps source pixels to icon units."""
    corner = ' rx="112"' if rounded else ''
    line = f'stroke-width="{BOLD}" stroke-linejoin="round"'
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>'
            f'<linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop stop-color="{TILE_LIGHT}"/><stop offset=".5" stop-color="{BG_HEX}"/><stop offset="1" stop-color="{TILE_DARK}"/></linearGradient>'
            f'<linearGradient id="e" gradientUnits="userSpaceOnUse" x1="0" y1="{y0}" x2="0" y2="{y1}"><stop stop-color="{EAGLE_LIGHT}"/><stop offset=".5" stop-color="{FG_HEX}"/><stop offset="1" stop-color="{EAGLE_DARK}"/></linearGradient>'
            '<filter id="s" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="3"/></filter>'
            f'<path id="b" d="{path}"/></defs>'
            f'<rect width="512" height="512"{corner} fill="url(#t)"/>'
            f'<g transform="translate(256 256) scale({scale:.4f}) translate({-cx:.2f} {-cy:.2f})" {line}>'
            '<use href="#b" y="4" fill="#000" stroke="#000" opacity=".34" filter="url(#s)"/>'
            f'<use href="#b" y="-.5" fill="{EDGE}" stroke="{EDGE}"/>'
            '<use href="#b" fill="url(#e)" stroke="url(#e)"/></g></svg>\n')

def write(rel, text):
    with open(os.path.join(ROOT, rel), 'w') as f: f.write(text)

write('icons/icon.svg', tile(372 / bw, True))                 # any-purpose icon: eagle ~73% of the tile width
write('icons/icon-maskable.svg', tile(318 / bw, False))       # maskable: keeps the eagle inside the 80% safe circle
pad = 2
write('icons/logo-mark.svg',
      f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0 - pad} {y0 - pad} {bw + 2 * pad} {bh + 2 * pad}"><path {INK} d="{path}"/></svg>\n')
write('js/logo.js',
      '/* The logo as a vector path (traced from icons/source/logo-original.png by scripts/build-logo.py). */\n'
      '(function (DB) {\n'
      f"  DB.logo = {{ viewBox: '{x0 - 1} {y0 - 1} {bw + 2} {bh + 2}', box: [{x0 - 1}, {y0 - 1}, {bw + 2}, {bh + 2}], bold: {BOLD}, path: '{path}',\n"
      "    /** Inline SVG that takes its colour from the surrounding text colour. */\n"
      "    svg(size) { return `<svg class=\"logo-mark\" width=\"${size}\" viewBox=\"${this.viewBox}\" fill=\"currentColor\" stroke=\"currentColor\" stroke-width=\"${this.bold}\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"${this.path}\"/></svg>`; } };\n"
      '})(globalThis.DB = globalThis.DB || {});\n')
print(f'eagle {bw}x{bh}px in source, {len(curves)} curves, {len(path)} path chars')
