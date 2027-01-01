#!/usr/bin/env python3
"""Pre-publish bar gate for one piece.

Applies the owner's rules to the delivered rulers (barscan.py, newpic.py) and to
ffprobe/ffmpeg for width and audio. It does not invent a ruler: it compares their
numbers against fixed thresholds and nothing else.

HARD (any one fails the piece):
  1. barscan.motion_index_mean > 0.0023
  2. no freeze: barscan.freezes empty AND barscan.freeze_total_s == 0
     AND newpic longest identical run <= 0.40 s
     The two rulers are independent: barscan works on its own downscaled frames,
     newpic on a 240-wide gray pass, so a freeze that one of them misses the other
     still reports. barscan only learned to close a run at the end of the piece and
     to compare perceptually rather than bit-identically on 2 Jan, after a freeze
     that ran to the end went unreported; the identical-run line stays as the
     second opinion.
  3. newpic longest no-new-pic <= 1.0 s
  4. width >= 1080, audio stream present, mean_volume > -50 dB (not silent)

STRUCTURE (at least one must hold):
  a. barscan.events > 0
  b. barscan.first_second_vs_mean >= 1.4 or <= 0.6

REPORT-ONLY (never gates): events, longest_quiet_s, first_second_vs_mean,
p90/mean, near_static_pct, and distance to the SPILL/STACK reference numbers.
Those two numbers are the best pieces' measurements, not a maximum: a piece above
them is not worse.

The rulers are not shipped in this repo. Point at them with --barscan/--newpic or
BARSCAN/NEWPIC, or drop barscan.py and newpic.py next to this file.

usage: python3 qa/bar-gate.py FILE.mp4 [FILE.mp4 ...] [--json]
                                  [--barscan PATH] [--newpic PATH]
exit 0 = PASS, 1 = FAIL, 2 = a ruler is missing
"""
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))

FLOOR = 0.0023
NEWPIC_MAX = 1.0
IDENTICAL_MAX = 0.40
SILENT_DB = -50.0
MIN_W = 1080
REF = {"SPILL": 0.01329, "STACK": 0.01252}


def find_ruler(flag_value, env_name, filename):
    """Explicit flag, then environment, then a copy sitting next to this script."""
    for candidate in (flag_value, os.environ.get(env_name),
                      os.path.join(HERE, filename)):
        if candidate and os.path.exists(candidate):
            return candidate
    return None


def probe(path):
    v = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0",
                        "-show_entries", "stream=width,height,r_frame_rate",
                        "-of", "csv=p=0", path], capture_output=True, text=True).stdout.strip()
    w, h, fps = v.split(",")[:3]
    a = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a",
                        "-show_entries", "stream=index", "-of", "csv=p=0", path],
                       capture_output=True, text=True).stdout.strip()
    mean_db = None
    if a:
        out = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path,
                              "-af", "volumedetect", "-f", "null", "-"],
                             capture_output=True, text=True).stderr
        m = re.search(r"mean_volume:\s*(-?[\d.]+) dB", out)
        if m:
            mean_db = float(m.group(1))
    return int(w), int(h), fps, bool(a), mean_db


def barscan(ruler, path):
    out = subprocess.run([sys.executable, ruler, path], capture_output=True, text=True)
    return json.loads(out.stdout)[0]


def newpic(ruler, path):
    out = subprocess.run([sys.executable, ruler, path], capture_output=True, text=True).stdout
    m = re.search(r"longest no-new-pic\s+([\d.]+) s", out)
    i = re.search(r"identical consecutive frames\s+(\d+) longest identical run\s+([\d.]+) s", out)
    return (float(m.group(1)) if m else None,
            int(i.group(1)) if i else None,
            float(i.group(2)) if i else None)


def gate(path, barscan_ruler, newpic_ruler):
    b = barscan(barscan_ruler, path)
    nn, ident_n, ident_s = newpic(newpic_ruler, path)
    w, h, fps, has_audio, mean_db = probe(path)

    motion = b["motion_index_mean"]
    freezes = b.get("freezes") or []
    events = b.get("events") or []
    fsm = b.get("first_second_vs_mean")

    hard, struct, report = [], [], {}
    if not motion > FLOOR:
        hard.append("motion %.5f <= floor %.4f" % (motion, FLOOR))
    if freezes:
        hard.append("barscan freezes: %s" % (freezes,))
    freeze_total = b.get("freeze_total_s")
    if freeze_total is None:
        hard.append("barscan freeze_total_s missing (ruler predates the 2 Jan fix)")
    elif freeze_total > 0:
        hard.append("freeze: barscan freeze_total_s %.2f s > 0" % freeze_total)
    if ident_s is not None and ident_s > IDENTICAL_MAX:
        hard.append("freeze: longest identical run %.2f s > %.2f s" % (ident_s, IDENTICAL_MAX))
    if nn is None or nn > NEWPIC_MAX:
        hard.append("no-new-pic %s s > %.1f" % (nn, NEWPIC_MAX))
    if w < MIN_W:
        hard.append("width %d < %d" % (w, MIN_W))
    if not has_audio:
        hard.append("no audio stream")
    elif mean_db is None:
        hard.append("audio present but loudness unreadable")
    elif mean_db <= SILENT_DB:
        hard.append("audio silent (mean %.1f dB <= %.0f)" % (mean_db, SILENT_DB))

    hook_events = len(events) > 0
    hook_open = fsm is not None and (fsm >= 1.4 or fsm <= 0.6)
    if not (hook_events or hook_open):
        struct.append("no moment: events %d, first_second_vs_mean %s" % (len(events), fsm))

    report["events"] = len(events)
    report["longest_quiet_s"] = b.get("longest_quiet_s")
    report["first_second_vs_mean"] = fsm
    report["p90_over_mean"] = (round(b["motion_index_p90"] / motion, 3) if motion else None)
    report["near_static_pct"] = b.get("near_static_pct")
    report["freeze_total_s"] = freeze_total
    report["newpic_pct_min"] = b.get("newpic_pct_min")
    report["ceiling_distance"] = {k: round(motion - v, 5) for k, v in REF.items()}

    return {"file": os.path.basename(path),
            "verdict": "FAIL" if (hard or struct) else "PASS",
            "hard_fails": hard, "structure_fails": struct,
            "motion_index_mean": motion, "newpic_longest_no_new_pic_s": nn,
            "identical_frames": ident_n, "identical_longest_s": ident_s,
            "width": w, "height": h, "fps": fps, "audio": has_audio,
            "mean_volume_db": mean_db, "report_only": report}


def main():
    files, as_json = [], "--json" in sys.argv
    barscan_ruler = newpic_ruler = None
    args = sys.argv[1:]
    i = 0
    while i < len(args):
        a = args[i]
        if a == "--json":
            i += 1
        elif a == "--barscan":
            barscan_ruler = args[i + 1]
            i += 2
        elif a == "--newpic":
            newpic_ruler = args[i + 1]
            i += 2
        else:
            files.append(a)
            i += 1

    barscan_ruler = find_ruler(barscan_ruler, "BARSCAN", "barscan.py")
    newpic_ruler = find_ruler(newpic_ruler, "NEWPIC", "newpic.py")
    missing = [n for n, v in (("barscan.py", barscan_ruler), ("newpic.py", newpic_ruler)) if not v]
    if missing:
        print("missing ruler: %s. Pass --barscan/--newpic, set BARSCAN/NEWPIC, "
              "or put the file next to this script." % ", ".join(missing), file=sys.stderr)
        return 2
    if not files:
        print(__doc__.strip().splitlines()[-3], file=sys.stderr)
        return 2

    res = [gate(p, barscan_ruler, newpic_ruler) for p in files]
    if as_json:
        print(json.dumps(res, indent=2))
    else:
        for r in res:
            print("%-26s %s" % (r["file"], r["verdict"]))
            print("   motion %.5f (floor %.4f)   no-new-pic %.2f s (max %.1f)   identical %d frames / %.2f s"
                  % (r["motion_index_mean"], FLOOR, r["newpic_longest_no_new_pic_s"], NEWPIC_MAX,
                     r["identical_frames"], r["identical_longest_s"]))
            print("   %dx%d  fps %s  audio %s  mean %s dB"
                  % (r["width"], r["height"], r["fps"], "yes" if r["audio"] else "NO",
                     r["mean_volume_db"] if r["mean_volume_db"] is not None else "-"))
            ro = r["report_only"]
            print("   report-only: events %d  quiet %s s  1st/mean %s  p90/mean %s  near-static %s%%  "
                  "freeze_total %s s  newpic_min %s%%  vs ref %s"
                  % (ro["events"], ro["longest_quiet_s"], ro["first_second_vs_mean"],
                     ro["p90_over_mean"], ro["near_static_pct"], ro["freeze_total_s"],
                     ro["newpic_pct_min"], ro["ceiling_distance"]))
            for h in r["hard_fails"]:
                print("   HARD FAIL: " + h)
            for s in r["structure_fails"]:
                print("   STRUCTURE FAIL: " + s)
    return 1 if any(r["verdict"] == "FAIL" for r in res) else 0


if __name__ == "__main__":
    sys.exit(main())
