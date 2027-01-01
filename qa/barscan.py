#!/usr/bin/env python3
"""barscan: measure a piece the way the bar read needs it.

Per piece:
  - spec (w,h,fps,duration,frames)
  - cuts (scene-detect + frame-spike), with timestamps
  - motion: per-frame mean abs diff (motion index), mean/median/p90, % near-static frames
  - motion type: % of frames that are global drift (whole-frame shift) vs local/object motion
  - active area: fraction of frame that ever changes
  - type zones: change events in the top and bottom band (copy beats), independent of the picture
  - flashes: luma jumps
  - repeats: perceptual-hash matches >2 s apart; freezes: runs of identical frames
  - first second: cuts, motion vs piece mean, first change event
  - event density: change events per second, longest quiet span
Output: JSON on stdout.

usage: python3 barscan.py FILE [FILE...]
"""
import json
import subprocess
import sys

import numpy as np

W = 120  # analysis width


def probe(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=width,height,r_frame_rate",
         "-show_entries", "format=duration", "-of", "json", path],
        capture_output=True, text=True, check=True).stdout
    d = json.loads(out)
    st = d["streams"][0]
    num, den = st["r_frame_rate"].split("/")
    return st["width"], st["height"], float(num) / float(den), float(d["format"]["duration"])


def frames(path, w, h):
    cmd = ["ffmpeg", "-v", "error", "-i", path, "-vf",
           f"scale={w}:{h},format=gray", "-f", "rawvideo", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, bufsize=10 ** 7)
    n = w * h
    while True:
        buf = p.stdout.read(n)
        if len(buf) < n:
            break
        yield np.frombuffer(buf, dtype=np.uint8).reshape(h, w).astype(np.int16)
    p.stdout.close()
    p.wait()


def newpic_pct(path, srcw, srch, w=240):
    """per-frame % of pixels that moved more than 4 levels, at a small width.
    Same rule as newpic.py: below 0.5 % the frame is not a new picture."""
    h = int(round(w * srch / srcw))
    prev = None
    out = []
    for fr in frames(path, w, h):
        if prev is not None:
            out.append(100.0 * (np.abs(fr - prev) > 4).mean())
        prev = fr
    return np.array(out)


def best_shift(a, b, r=8):
    """best integer (dy,dx) aligning a to b within +-r, and the residual there vs at 0."""
    h, w = a.shape
    c = a[r:h - r, r:w - r]
    base = np.abs(c - b[r:h - r, r:w - r]).mean()
    best = (base, 0, 0)
    for dy in range(-r, r + 1, 2):
        for dx in range(-r, r + 1, 2):
            s = np.abs(c - b[r + dy:h - r + dy, r + dx:w - r + dx]).mean()
            if s < best[0]:
                best = (s, dy, dx)
    if best[0] < base * 0.6 and (best[1] or best[2]):
        return best[0], best[1], best[2]
    return base, 0, 0


def dhash(fr):
    """64x64 downsample signature; repeats are matched on mean abs difference."""
    h, w = fr.shape
    ys = np.linspace(0, h - 1, 64).astype(int)
    xs = np.linspace(0, w - 1, 64).astype(int)
    return fr[np.ix_(ys, xs)].astype(np.int16)


def scan(path):
    W0, H0, fps, dur = probe(path)
    h = max(1, round(W * H0 / W0 / 2) * 2)
    res = {"file": path, "w": W0, "h": H0, "fps": round(fps, 3),
           "duration": round(dur, 3)}

    diffs, luma, shifts, hashes, times = [], [], [], [], []
    prev = None
    top_motion, bot_motion = [], []
    for i, fr in enumerate(frames(path, W, h)):
        t = i / fps
        times.append(t)
        luma.append(float(fr.mean()))
        hashes.append(dhash(fr))
        if prev is not None:
            d = np.abs(fr - prev)
            diffs.append(float(d.mean()) / 255.0)
            shifts.append(best_shift(prev, fr))
            # type bands: top 18% and bottom 22%
            tb = slice(0, int(h * 0.18))
            bb = slice(int(h * 0.78), h)
            top_motion.append(float(d[tb].mean()) / 255.0)
            bot_motion.append(float(d[bb].mean()) / 255.0)
        prev = fr

    if not diffs:
        return res
    diffs = np.array(diffs)
    luma = np.array(luma[1:])
    top = np.array(top_motion)
    bot = np.array(bot_motion)
    times = np.array(times[1:])
    dt = 1.0 / fps

    res["motion_index_mean"] = round(float(diffs.mean()), 5)
    res["motion_index_median"] = round(float(np.median(diffs)), 5)
    res["motion_index_p90"] = round(float(np.percentile(diffs, 90)), 5)
    res["near_static_pct"] = round(float((diffs < 0.0015).mean() * 100), 1)

    gl = np.array([1 if (s2[1] or s2[2]) else 0 for s2 in shifts])
    res["global_drift_pct"] = round(float(gl.mean() * 100), 1)
    if gl.any():
        mags = [np.hypot(s2[1], s2[2]) for s2 in shifts if (s2[1] or s2[2])]
        k = W0 / W
        res["drift_px_per_s_mean"] = round(float(np.mean(mags)) * k * fps, 1)
        res["drift_px_per_s_max"] = round(float(np.max(mags)) * k * fps, 1)

    # change events: frames whose motion is a strong local spike
    thr = max(np.median(diffs) * 4, np.percentile(diffs, 97))
    spikes = np.where(diffs > thr)[0]
    events = []
    for idx in spikes:
        if not events or times[idx] - events[-1] > 0.25:
            events.append(float(times[idx]))
    res["events"] = [round(e, 2) for e in events]
    res["events_per_second"] = round(len(events) / dur, 3)
    gaps = np.diff([0.0] + events + [dur])
    res["longest_quiet_s"] = round(float(gaps.max()), 2) if len(gaps) else round(dur, 2)

    # type-zone beats: spikes confined to the bands
    for name, band, other in (("top", top, bot), ("bottom", bot, top)):
        bthr = max(np.median(band) * 4, np.percentile(band, 98))
        idx = np.where(band > bthr)[0]
        beats = []
        for i2 in idx:
            if not beats or times[i2] - beats[-1] > 0.4:
                beats.append(float(times[i2]))
        res[f"{name}_beats"] = [round(b, 2) for b in beats]
        res[f"{name}_beat_count"] = len(beats)

    # flashes: luma jumps
    dl = np.abs(np.diff(luma))
    fthr = max(np.median(dl) * 6, 6.0)
    res["flashes"] = [round(float(times[i]), 2) for i in np.where(dl > fthr)[0]][:40]

    # active area: pixels that ever leave the temporal median
    mid = np.median(np.array([f for f in list(frames(path, W, h))]), axis=0)
    changed = 0
    tot = 0
    for fr in frames(path, W, h):
        changed += int((np.abs(fr - mid) > 14).sum())
        tot += fr.size
    res["active_area_pct"] = round(100.0 * changed / max(tot, 1), 1)

    # repeats: same hash >2 s apart
    H = np.array(hashes, dtype=np.int16)
    reps = []
    step = max(1, int(round(fps / 2)))
    for i in range(0, len(H) - step, step):
        for j in range(i + int(2 * fps), len(H), step):
            if np.abs(H[i] - H[j]).mean() < 1.2:
                reps.append((round(i / fps, 1), round(j / fps, 1)))
                break
    res["repeats"] = reps[:20]
    res["repeat_count"] = len(reps)

    # freezes: runs with no new picture. Bit-identical frames miss re-encoded
    # holds, so this uses newpic.py's rule (< 0.5 % of pixels moving > 4 levels).
    np_pct = newpic_pct(path, W0, H0)
    runs, start = [], None
    for i in range(len(np_pct) + 1):          # +1 flushes a run that reaches the end
        frozen = i < len(np_pct) and np_pct[i] < 0.5
        if frozen:
            start = i if start is None else start
        elif start is not None:
            if (i - start) * dt >= 0.4:
                runs.append((round(start * dt, 2), round(i * dt, 2)))
            start = None
    res["freezes"] = runs[:20]
    res["freeze_total_s"] = round(float(sum(b - a for a, b in runs)), 2)
    res["newpic_pct_min"] = round(float(np_pct.min()), 2) if np_pct.size else None

    # first second
    m1 = diffs[times <= 1.0]
    res["first_second_motion"] = round(float(m1.mean()), 5) if m1.size else None
    res["first_second_events"] = [e for e in res["events"] if e <= 1.0]
    res["first_second_vs_mean"] = (round(float(m1.mean() / diffs.mean()), 2)
                                  if m1.size and diffs.mean() else None)
    return res


if __name__ == "__main__":
    out = [scan(p) for p in sys.argv[1:]]
    print(json.dumps(out, indent=1))
