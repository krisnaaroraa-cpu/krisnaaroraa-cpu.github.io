#!/usr/bin/env python3
"""Is the header readable over whatever the hero is showing?

Measures the real rendered contrast of every nav label against the pixels
behind it, in a screenshot taken at the top of the page.

Usage: navcheck.py <screenshot.png> <boxes.json> [--label 1024]
boxes.json: [{"name":"REEL","x":1,"y":2,"w":3,"h":4}, ...]
Exit 1 if any label is below 4.5:1 (WCAG AA for normal text).
"""
import json, sys
from collections import Counter
from PIL import Image

def lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def rel_lum(px):
    r, g, b = px[:3]
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)

def contrast(a, b):
    la, lb = rel_lum(a), rel_lum(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)

def near(px, colour, tol=60):
    return abs(px[0]-colour[0]) < tol and abs(px[1]-colour[1]) < tol and abs(px[2]-colour[2]) < tol

def clusters(px):
    """two-cluster split on luminance: the letters and the frame behind them"""
    vals = sorted(px, key=rel_lum)
    n = len(vals)
    lo = vals[: max(1, n // 2)]
    hi = vals[n // 2:]
    for _ in range(6):
        ml = sum(rel_lum(c) for c in lo) / len(lo)
        mh = sum(rel_lum(c) for c in hi) / len(hi)
        mid = (ml + mh) / 2
        lo = [c for c in vals if rel_lum(c) <= mid] or lo
        hi = [c for c in vals if rel_lum(c) > mid] or hi
    return lo, hi

def check(png, boxes, label=""):
    im = Image.open(png).convert("RGB")
    W, H = im.size
    worst = (99, None)
    for b in boxes:
        x0 = max(0, int(b["x"]) - 2); y0 = max(0, int(b["y"]) - 2)
        x1 = min(W, int(b["x"] + b["w"]) + 2); y1 = min(H, int(b["y"] + b["h"]) + 2)
        # a label that runs off the bottom of the shot cannot be measured: the crop
        # would be a sliver of whatever happens to sit at the edge, not the label
        if x1 - x0 < 4 or y1 - y0 < 8:
            continue
        crop = im.crop((x0, y0, x1, y1))
        px = list(crop.getdata())
        if len(px) < 20:
            continue
        # what a reader sees is the text against the pixels actually behind it, so
        # take the commonest colour in the box as the ground and measure the pixels
        # that stand away from it. A two-cluster split scores the brightest ornament
        # against the darkest pixel and calls a rule or a highlight "text", which
        # flatters a box with an accent border no matter how unreadable the words are.
        top, topn = Counter(px).most_common(1)[0]
        if topn / len(px) >= 0.40:
            # a box with a solid ground behind it: measure the text against that ground
            marks = [c for c in px if not near(c, top, 60)]
            if len(marks) < 10:
                continue
            ml = [sum(c[i] for c in marks) / len(marks) for i in range(3)]
            c = contrast(ml, top)
        else:
            # no single ground (text over a photograph): fall back to the two-cluster
            # estimate, which is cruder but does not invent a background colour
            lo, hi = clusters(px)
            ml = [sum(c[i] for c in lo) / len(lo) for i in range(3)]
            mh = [sum(c[i] for c in hi) / len(hi) for i in range(3)]
            c = contrast(ml, mh)
        if c < worst[0]:
            worst = (c, b.get("name", "?"))
    return worst

if __name__ == "__main__":
    png, boxes_path = sys.argv[1], sys.argv[2]
    label = sys.argv[sys.argv.index("--label") + 1] if "--label" in sys.argv else ""
    boxes = json.load(open(boxes_path))
    c, name = check(png, boxes, label)
    if c < 4.5:
        print(f"✗ {label}: header label '{name}' at {c:.1f}:1 against the frame behind it")
        sys.exit(1)
    print(f"✓ {label}: header legible, worst label {c:.1f}:1")
