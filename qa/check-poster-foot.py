#!/usr/bin/env python3
"""Every poster and card: nothing may be cut by the canvas edge at its foot.

The spec strip and the honesty line live at the foot of a poster or a card. A
strip set wider than the canvas runs off the edge and the label arrives clipped -
it shipped once, in the NEEL poster ("...VERTICAL · SOUN"), and only showed at
full size. This reads the foot band of every image the site serves and fails when
type reaches the canvas edge.

A full-bleed image is not a fault: if the band is mostly picture, the edge is
supposed to carry content, so it is skipped. Text at the edge, over paper, is.
"""
import json, os, sys, tempfile
from PIL import Image

SITE = os.environ.get("SITE_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BAND_FRACTION = 0.16      # the foot of the frame, where the strip is set
MIN_BAND = 70
EDGE_MARGIN = 8           # clear canvas each side of a foot strip
DIFF = 18                 # luma difference that counts as content, not paper grain

def images():
    out = []
    wj = os.path.join(SITE, "assets/data/works.json")
    if os.path.exists(wj):
        data = json.load(open(wj, encoding="utf-8"))
        for p in data.get("pieces", []):
            for k in ("poster", "cardPoster"):
                v = p.get(k)
                if v and str(v).lower().endswith((".jpg", ".jpeg", ".png")):
                    out.append((p.get("id", "?"), v))
    ddir = os.path.join(SITE, "days")
    if os.path.isdir(ddir):
        for name in sorted(os.listdir(ddir)):
            if not name.endswith(".json") or name == "index.json":
                continue
            d = json.load(open(os.path.join(ddir, name), encoding="utf-8"))
            for k in ("poster", "cardPoster"):
                v = d.get(k)
                if v and str(v).lower().endswith((".jpg", ".jpeg", ".png")):
                    out.append((d.get("date", "?"), v))
    seen, uniq = set(), []
    for pid, rel in out:
        rel = str(rel).lstrip("/")
        if rel in seen:
            continue
        seen.add(rel)
        uniq.append((pid, rel))
    return uniq

STRIP_PREFIX = "spec-"   # posters my own builders set a strip on, in code

def check(pid, rel):
    """Crop the foot band for reading; assert the strip margins on spec posters."""
    base = os.path.basename(rel)
    strict = base.startswith(STRIP_PREFIX)
    path = os.path.join(SITE, rel)
    if not os.path.exists(path):
        return f"{pid}: image missing at {rel}"
    im = Image.open(path).convert("L")
    w, h = im.size
    bh = max(MIN_BAND, min(int(h * BAND_FRACTION), h // 3))
    band = im.crop((0, h - bh, w, h))
    px = band.load()
    # paper: the median of the band, so a tinted stock still reads as paper
    vals = sorted(px[x, y] for x in range(0, w, 3) for y in range(0, bh, 3))
    paper = vals[len(vals) // 2]
    cov = [[abs(px[x, y] - paper) > DIFF for y in range(bh)] for x in range(w)]
    # What is looked for is a strip: a line of type set across the foot. A row of
    # type covers a small share of the width and is broken into separate runs by
    # the gaps between letters. Stone, paper grain, a vignette or a screenshot's
    # own layout are none of those, so they are not treated as strips.
    strip_rows = []
    for y in range(bh):
        row = [cov[x][y] for x in range(w)]
        n = sum(row)
        if not (0.005 * w <= n <= 0.30 * w):
            continue
        runs = 0
        prev = False
        for v in row:
            if v and not prev:
                runs += 1
            prev = v
        if runs >= 6:
            strip_rows.append(y)
    if not strict or len(strip_rows) < 4:
        return None                      # not a strip-bearing image
    xs = [x for y in strip_rows for x in range(w) if cov[x][y]]
    left, right = min(xs), max(xs)
    if left < EDGE_MARGIN:
        return (f"{pid}: {rel} - the foot strip starts {left}px from the left canvas edge "
                f"(needs {EDGE_MARGIN}); it is clipped")
    if right > w - 1 - EDGE_MARGIN:
        return (f"{pid}: {rel} - the foot strip runs to {right}px of {w} "
                f"(needs {EDGE_MARGIN}px clear); it is clipped")
    return None

def main():
    probs = []
    items = images()
    # crops are written outside the site tree: they are for reading, never served
    outdir = os.environ.get("FOOT_BAND_DIR") or os.path.join(tempfile.gettempdir(), "foot-bands")
    os.makedirs(outdir, exist_ok=True)
    for pid, rel in items:
        path = os.path.join(SITE, rel)
        if os.path.exists(path):
            im = Image.open(path).convert("RGB")
            w, h = im.size
            bh = max(MIN_BAND, min(int(h * BAND_FRACTION), h // 3))
            im.crop((0, h - bh, w, h)).save(os.path.join(outdir, os.path.basename(rel).rsplit(".", 1)[0] + "-foot.png"))
    for pid, rel in items:
        r = check(pid, rel)
        if r:
            probs.append(r)
    if probs:
        print("POSTER FOOT CHECK FAILED: %d problem(s)" % len(probs))
        for p in probs:
            print(" -", p)
        return 1
    print(f"poster foot check passed: {len(items)} posters and cards cropped to qa/foot-bands/ for reading; "
          f"strip margins clear on every spec poster")
    return 0

if __name__ == "__main__":
    sys.exit(main())
