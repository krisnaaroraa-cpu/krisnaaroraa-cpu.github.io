#!/usr/bin/env python3
"""Two defects the eye catches and a DOM check cannot:

  1. a hero tile that renders flat and empty (a bright slab with no picture in it)
  2. burned-in lettering in the top band of a hero clip, under the nav

Both are measured on the rendered screenshot, not on the markup.
Usage: herocheck.py <screenshot.png> [--top 60] [--label 390]
Exit code 1 if either defect is found.
"""
import sys
from PIL import Image, ImageFilter

def lum(px):
    return 0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2]

def analyse(path, top_band=60, label=""):
    im = Image.open(path).convert("RGB")
    W, H = im.size
    px = im.load()
    problems = []

    # ── 1. flat bright panel down either edge of the hero ────────────
    hero_h = min(H, int(H * 0.55))
    for side in ("right", "left"):
        xs = range(W - 40, W) if side == "right" else range(0, 40)
        vals = [lum(px[x, y]) for x in xs for y in range(0, hero_h, 3)]
        n = len(vals)
        mean = sum(vals) / n
        var = sum((v - mean) ** 2 for v in vals) / n
        std = var ** 0.5
        if std < 6 and mean > 70:
            problems.append(f"{label} {side} edge is a flat panel: mean {mean:.0f}, spread {std:.1f}")

    # ── 2. lettering in the top band ────────────────────────────────
    def edge_density(y0, y1):
        g = im.crop((0, y0, W, y1)).convert("L").filter(ImageFilter.FIND_EDGES)
        d = g.load()
        w, h = g.size
        strong = 0
        for y in range(h):
            for x in range(w):
                if d[x, y] > 60:
                    strong += 1
        return strong / (w * h)

    band = edge_density(0, min(top_band, H))
    below = edge_density(min(top_band, H), min(top_band * 2, H))
    if band > 0.045 and band > below * 2.0:
        problems.append(f"{label} top {top_band}px carries lettering: edge density {band:.3f} vs {below:.3f} below")

    return problems

if __name__ == "__main__":
    path = sys.argv[1]
    label = ""
    if "--label" in sys.argv:
        label = sys.argv[sys.argv.index("--label") + 1]
    found = analyse(path, label=label)
    for p in found:
        print("✗ " + p)
    if not found:
        print(f"✓ {label or path}: hero clean")
    sys.exit(1 if found else 0)
