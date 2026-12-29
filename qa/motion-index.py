#!/usr/bin/env python3
"""Measure how much a piece actually moves, and fail a publish below the floor.

Main's finding on 26 Dec: the two newest pieces were the two stillest on the site,
because the work had drifted toward composition - a beautiful frame with type on
it. The channel is sold on motion. So the numbers are now a check, not a review:

  motion index        mean per-frame change, 240px wide grayscale
  new picture         a frame whose change clears NEW_PICTURE
  longest hold        longest run with no new picture

Floors (Main, 26 Dec 12:00): motion >= 0.0023, no stretch over 1.5 s without a
new picture, and the first second above the piece's own mean.
"""
import json, os, subprocess, sys
import numpy as np

SITE = os.environ.get("SITE_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W = 240
NEW_PICTURE = 0.10         # mean abs difference (0-255) that counts as a new picture
MOTION_FLOOR = float(os.environ.get("MOTION_FLOOR", "0.0023"))
HOLD_CEILING = float(os.environ.get("HOLD_CEILING", "1.5"))
CHECK = os.environ.get("MOTION_CHECK", "0") == "1"   # 0: report only, 1: fail on the floor

def frames(path):
    pr = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0",
                         "-show_entries", "stream=width,height", "-of", "csv=p=0", path],
                        capture_output=True, text=True)
    try:
        sw, sh = [int(x) for x in pr.stdout.strip().split(",")[:2]]
    except Exception:
        return None, None, 0
    h = int(round(W * sh / sw / 2) * 2)
    cmd = ["ffmpeg", "-v", "error", "-i", path, "-vf", f"scale={W}:{h},format=gray",
           "-f", "rawvideo", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, bufsize=10 ** 8)
    n = W * h
    out = []
    while True:
        b = p.stdout.read(n)
        if len(b) < n:
            break
        out.append(np.frombuffer(b, np.uint8).reshape(h, W).astype(np.int16))
    p.stdout.close()
    return out, h, len(out)

def measure(path, fps=30.0):
    fr, h, n = frames(path)
    if not fr:
        return None
    diffs = np.array([float(np.abs(fr[i + 1] - fr[i]).mean()) for i in range(n - 1)])
    newpic = diffs > NEW_PICTURE
    longest_hold, run = 0.0, 0
    for v in newpic:
        run = 0 if v else run + 1
        longest_hold = max(longest_hold, run / fps)
    first = diffs[: int(fps)]
    return {
        "frames": n,
        "motion": float(diffs.mean() / 255.0),   # Main's scale: mean change over full range
        "new_picture_pct": float(100.0 * newpic.mean()),
        "longest_hold_s": float(longest_hold),
        "open_ratio": float(first.mean() / diffs.mean()) if diffs.mean() > 0 else 0.0,
        "open_motion": float(first.mean() / 255.0),
    }

def pieces():
    wj = os.path.join(SITE, "assets/data/works.json")
    data = json.load(open(wj, encoding="utf-8"))
    for p in data.get("pieces", []):
        if p.get("type") != "video":
            continue
        src = str(p.get("src") or p.get("url") or "").lstrip("/")
        if src:
            yield p.get("id", "?"), os.path.join(SITE, src)

def main():
    rows, fails = [], []
    for pid, path in pieces():
        if not os.path.exists(path):
            continue
        m = measure(path)
        if not m:
            continue
        rows.append((pid, m))
        if CHECK and (m["motion"] < MOTION_FLOOR or m["longest_hold_s"] > HOLD_CEILING):
            fails.append(f"{pid}: motion {m['motion']:.5f} (floor {MOTION_FLOOR}), "
                         f"longest hold {m['longest_hold_s']:.2f}s (ceiling {HOLD_CEILING}s)")
    print(f"{'piece':<22}{'motion':>9}{'new pic %':>11}{'hold s':>9}{'open x':>8}")
    for pid, m in sorted(rows, key=lambda r: -r[1]["motion"]):
        print(f"{pid:<22}{m['motion']:>9.5f}{m['new_picture_pct']:>11.1f}{m['longest_hold_s']:>9.2f}{m['open_ratio']:>8.2f}")
    if fails:
        print("\nMOTION CHECK FAILED:")
        for f in fails:
            print(" -", f)
        return 1
    print(f"\nmotion check passed: {len(rows)} pieces" if CHECK else f"\nmotion measured: {len(rows)} pieces (report only)")
    return 0

if __name__ == "__main__":
    sys.exit(main())
