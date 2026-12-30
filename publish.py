#!/usr/bin/env python3
"""Build the daily log from the day files. A day is a data change, not a rebuild.

  python3 publish.py                 # rebuild days/index.json and report
  python3 publish.py --deploy        # ... then gate and publish to both domains
  python3 publish.py --check         # validate only, change nothing

One file per day lives in days/YYYY-MM-DD.json. This reads them, checks them,
and writes days/index.json, which is the only thing the site reads. A date with
no file is a gap and is reported as a gap: nothing is ever filled in.
"""
import argparse, json, os, subprocess, sys
from datetime import date, datetime, timedelta, timezone

SITE = os.path.dirname(os.path.abspath(__file__))
DAYS = os.path.join(SITE, "days")
REQUIRED = ["date", "title", "category", "kind", "meta", "blurb"]
CATEGORIES = {"edit", "motion", "3d", "web", "logo"}

def load_days():
    out, errors = [], []
    if not os.path.isdir(DAYS):
        return out, errors
    for name in sorted(os.listdir(DAYS)):
        if not name.endswith(".json") or name == "index.json":
            continue
        path = os.path.join(DAYS, name)
        try:
            d = json.load(open(path, encoding="utf-8"))
        except Exception as e:
            errors.append(f"{name}: not valid JSON ({e})")
            continue
        for k in REQUIRED:
            if not d.get(k):
                errors.append(f"{name}: missing {k}")
        if d.get("category") not in CATEGORIES:
            errors.append(f"{name}: category must be one of {sorted(CATEGORIES)}")
        if d.get("date") and name != f"{d['date']}.json":
            errors.append(f"{name}: date field says {d['date']}, filename disagrees")
        for key in ("src", "poster"):
            if d.get(key) and not os.path.exists(os.path.join(SITE, d[key])):
                errors.append(f"{name}: {key} points at a file that is not there: {d[key]}")
        if d.get("href"):
            p = os.path.join(SITE, d["href"])
            if not os.path.exists(p):
                errors.append(f"{name}: href does not exist: {d['href']}")
        out.append(d)
    return out, errors

def build(days):
    if not days:
        return None
    days = sorted(days, key=lambda d: d["date"])
    start = datetime.strptime(days[0]["date"], "%Y-%m-%d").date()
    by_date = {d["date"]: d for d in days}
    # every calendar day from the first piece to the last, gaps included
    last = datetime.strptime(days[-1]["date"], "%Y-%m-%d").date()
    entries = []
    cur = start
    while cur <= last:
        key = cur.isoformat()
        d = by_date.get(key)
        n = (cur - start).days + 1
        if d:
            pieces = d.get("pieces") or []
            cnt = len(pieces) if pieces else 1
            entry = {
                "date": key, "day": n, "hasPiece": True,
                "title": d["title"], "category": d["category"], "kind": d["kind"],
                "poster": d.get("poster") or d.get("src"),
                # the card poster is a composed card at its own fixed ratio, not a
                # crop of the poster: the archive shows it whole, so it travels here.
                "cardPoster": d.get("cardPoster"),
                "cardRatio": d.get("cardRatio"),
                "src": d.get("src"), "href": d.get("href"),
                "ratio": d.get("ratio"),
                "meta": d.get("meta", ""),
                "count": cnt,
            }
            # a day can hold more than one piece: the log says so and names them.
            # A shape variant is not a second work, so a day whose pieces carry no
            # titles (the same piece at 9:16, 4:5 and 16:9) names none rather than
            # rendering an empty "Also that day" line.
            if cnt > 1:
                names = [q.get("title", "") for q in pieces]
                if any(names):
                    entry["titles"] = names
                # Every piece of a multi-piece day travels with the entry. The log
                # strip builds one take per piece; without this a day that holds
                # three works opened only the first one, and the rest were reachable
                # from the grid but not from the place people look at old days.
                # Fields are copied from the day file as they stand; nothing new is
                # invented here.
                entry["pieces"] = [{
                    "order": q.get("order"),
                    "title": q.get("title", ""),
                    "category": q.get("category", d["category"]),
                    "kind": q.get("kind", d["kind"]),
                    "src": q.get("src"),
                    "poster": q.get("poster") or q.get("src"),
                    "cardPoster": q.get("cardPoster"),
                    "cardRatio": q.get("cardRatio"),
                    "ratio": q.get("ratio", d.get("ratio")),
                    "meta": q.get("meta", ""),
                    "blurb": q.get("blurb"),
                    "note": q.get("note"),
                    "honesty": q.get("honesty"),
                    "tools": q.get("tools"),
                } for q in pieces]
            entries.append(entry)
        # a day with no piece is simply not in the log: no placeholder, no
        # gap marker. (Main, 23 Dec 11:20.)
        cur += timedelta(days=1)
    # `last` is the last day that has ARRIVED, not the last day in the plan: three day
    # files are dated forward and go live on their own day, and a file that says the log
    # runs to 2 Jan tells a reader the site has already got there. (31 Dec)
    today = (datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)).date()
    last_live = min(last, today)
    published = [e for e in entries if e["date"] <= last_live.isoformat()]
    counts = {}
    for e in published:
        if not e["hasPiece"]:
            continue
        pieces = (by_date.get(e["date"]) or {}).get("pieces") or []
        if pieces:
            for q in pieces:
                c = q.get("category", e["category"])
                counts[c] = counts.get(c, 0) + 1
        else:
            counts[e["category"]] = counts.get(e["category"], 0) + 1
    return {
        "start": start.isoformat(),
        # the day the log has reached: the newest day that has arrived, never a day ahead
        "last": last_live.isoformat(),
        # every day in the plan, forward-dated ones included: the page shows the ones
        # that have arrived and keeps the rest off the wall until their own day
        "days": entries,
        # posted / span / gaps / counts describe what is on the site today, so they are
        # counted over the days that have arrived, not over the plan
        "posted": sum(e.get("count", 1) for e in published if e["hasPiece"]),
        "span": len(published),
        "gaps": (last_live - start).days + 1 - len(published),
        "counts": counts,
        # The newest day IN THE PLAN, which can be ahead of today: three days are dated
        # forward because they go live on their own day, and this file lists them the
        # moment they exist. It is named for what it is, a content date, not for when
        # the file was built - a key called `generated` holding 2027-01-02 read as a
        # build from the future. works.json keeps `generated` for the build date. (30 Dec)
        "latest_day": last.isoformat(),
    }

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--deploy", action="store_true")
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()

    # measured numbers first, then the claims that depend on them, then the build.
    # Any failure here stops the publish: a wrong number does not go out.
    # The tools live in qa/ beside this file, so a clone runs the same checks.
    here = os.path.dirname(os.path.abspath(__file__))

    # Build the index BEFORE the checks. The checks read days/index.json, so when a
    # piece is withdrawn the old index still names media that no longer exists and the
    # run refuses to build the very index that would fix it. (30 Dec: three pieces were
    # withdrawn and publish.py could not get past its own claim check.)
    days, errors = load_days()
    if errors:
        print("REFUSING: the day files are not clean")
        for e in errors:
            print("  -", e)
        sys.exit(1)
    idx = build(days)
    if idx is not None:
        os.makedirs(DAYS, exist_ok=True)
        with open(os.path.join(DAYS, "index.json"), "w", encoding="utf-8") as f:
            json.dump(idx, f, indent=1)
        print(f"{idx['posted']} pieces across {idx['span']} days, {idx['gaps']} gaps, from {idx['start']} to {idx['last']}")
        print("counts:", json.dumps(idx["counts"]))
        print("wrote days/index.json")

    for step in ("genworks.mjs", "gen-lab-size.mjs", "check-data.mjs", "check-claims.mjs", "check-demo-banner.mjs", "check-faststart.mjs"):
        r = subprocess.run(["node", os.path.join(here, "qa", step)], capture_output=True, text=True,
                           env={**os.environ, "SITE_ROOT": here})
        if r.returncode != 0:
            print("REFUSING: qa/" + step + " failed")
            print(r.stdout.strip())
            print(r.stderr.strip())
            sys.exit(1)
        print(r.stdout.strip().splitlines()[-1] if r.stdout.strip() else "qa/" + step + " ok")

    if a.check:
        print("checked, index rebuilt")
    if a.deploy:
        print("REFUSING to deploy: surge is retired (Main, 23 Dec 09:22) and github.io is published by the repo agent.")
        print("Send the changed files to Main as a delta with hashes instead.")
        sys.exit(1)

if __name__ == "__main__":
    main()
