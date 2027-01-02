#!/usr/bin/env python3
"""Does any frame of a hero clip carry lettering in the band that sits under
the nav? Samples frames, measures edge energy in the top band against the band
below it, and fails if the top reads like type.

Usage: herocheck_video.py <video> [--label 390] [--top 60]
"""
import subprocess, sys, os, tempfile
from PIL import Image, ImageFilter

def frames(path, n=12):
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                                "-of", "csv=p=0", path], capture_output=True, text=True).stdout.strip())
    out = []
    # a directory of this call's own: two gate units running at once wrote the same
    # /tmp/hv_frame_<i>.png and read each other's half-written files, which surfaced as
    # "unrecognized data stream contents" on a piece that was fine. (2 Jan)
    d = tempfile.mkdtemp(prefix="hv_frames_")
    for i in range(n):
        t = dur * (i + 0.5) / n
        tmp = os.path.join(d, f"frame_{i}.png")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", path,
                        "-frames:v", "1", tmp], check=True)
        out.append(tmp)
    return out

def density(im, y0, y1):
    g = im.crop((0, y0, im.size[0], y1)).convert("L").filter(ImageFilter.FIND_EDGES)
    d = g.load(); w, h = g.size
    strong = sum(1 for y in range(h) for x in range(w) if d[x, y] > 60)
    return strong / (w * h)

def check(path, top=60, label=""):
    worst = (0, None, 0)
    for f in frames(path):
        im = Image.open(f).convert("RGB")
        W, H = im.size
        band = int(H * (top / 720.0))          # the band as it lands in a 720-tall hero
        a = density(im, 0, band)
        b = density(im, band, band * 2)
        if a > 0.030 and a > b * 1.8 and a > worst[0]:
            worst = (a, f, b)
    return worst

if __name__ == "__main__":
    path = sys.argv[1]
    label = sys.argv[sys.argv.index("--label") + 1] if "--label" in sys.argv else os.path.basename(path)
    a, f, b = check(path, label=label)
    if a:
        print(f"✗ {label}: top band carries lettering (edge {a:.3f} vs {b:.3f} below) in {f}")
        sys.exit(1)
    print(f"✓ {label}: top band clean across sampled frames")
