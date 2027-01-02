#!/usr/bin/env python3
"""Build the daily log from the day files. A day is a data change, not a rebuild.

  python3 publish.py                 # rebuild days/index.json and report
  python3 publish.py --deploy        # ... then gate and publish to both domains
  python3 publish.py --check         # validate only, change nothing

One file per day lives in days/YYYY-MM-DD.json. This reads them, checks them,
and writes days/index.json, which is the only thing the site reads. A date with
no file is a gap and is reported as a gap: nothing is ever filled in.
"""
import argparse, html, json, os, re, subprocess, sys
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



def paint_projects():
    """One list, two surfaces.

    The homepage LAB band and the /lab/ page were written by hand in two places, so they
    drifted: the band listed two tools while the page listed three, and neither showed the
    newest one. Both are now painted from assets/data/projects.json between markers, newest
    first, and qa/check-projects.mjs refuses a dead link or a surface that disagrees.
    """
    here = os.path.dirname(os.path.abspath(__file__))
    src = os.path.join(here, "assets", "data", "projects.json")
    if not os.path.exists(src):
        return
    data = json.load(open(src, encoding="utf-8"))
    items = sorted(data.get("lab") or [], key=lambda p: (p.get("added") or ""), reverse=True)
    if not items:
        return
    esc = lambda t: html.escape(str(t or ""), quote=True)
    band = []
    page = []
    for p in items:
        when = p.get("added") or ""
        try:
            when = datetime.strptime(when, "%Y-%m-%d").strftime("%d %b %Y")
        except Exception:
            pass
        band.append(
            '    <a class="labcard" href="%s">\n'
            '      <p class="lab-k">%s \u00b7 %s</p>\n'
            '      <h3 class="lab-t">%s</h3>\n'
            '      <p class="lab-d">%s</p>\n'
            '      <span class="lab-go">OPEN \u2197</span>\n'
            '    </a>' % (esc(p["href"]), esc(p.get("kind")), esc(when), esc(p.get("title")), esc(p.get("short") or p.get("desc")))
        )
        page.append(
            '  <a class="card" href="%s">\n'
            '    <span class="kind">%s</span>\n'
            '    <h2>%s</h2>\n'
            '    <p>%s</p>\n'
            '    <span class="meta">%s</span>\n'
            '  </a>' % (esc(p["href"]), esc(p.get("kind")), esc(p.get("title")), esc(p.get("desc")), esc(p.get("meta")))
        )

    def paint(path, start, end, blocks):
        if not os.path.exists(path):
            return False
        text = open(path, encoding="utf-8").read()
        m = re.search(r"(%s)(.*?)(%s)" % (re.escape(start), re.escape(end)), text, re.S)
        if not m:
            return False
        body = "\n" + "\n".join(blocks) + "\n    "
        out = text[:m.start(2)] + body + text[m.end(2):]
        if out != text:
            open(path, "w", encoding="utf-8").write(out)
        return True

    a = paint(os.path.join(here, "index.html"), "<!-- lab:start -->", "<!-- lab:end -->", band[:3])
    b = paint(os.path.join(here, "lab", "index.html"), "<!-- labpage:start -->", "<!-- labpage:end -->", page)

    # the /lab/ subtitle counts the list instead of remembering a number, and the method page
    # says which pieces are held from the same file. (31 Dec)
    words = {1: "One", 2: "Two", 3: "Three", 4: "Four", 5: "Five", 6: "Six", 7: "Seven", 8: "Eight", 9: "Nine"}
    nb = sum(1 for x in items if x.get("runs") != "download")
    nd = len(items) - nb
    sub = "%s run%s in the browser; %s download%s." % (
        words.get(nb, str(nb)), "" if nb == 1 else "", words.get(nd, str(nd)).lower() if nd else "none", "s" if nd == 1 else "")
    held = [h for h in (data.get("held") or [])]
    if held:
        heldline = ("one piece in this list is still held and not on the site" if len(held) == 1
                    else "%d pieces in this list are still held and not on the site" % len(held))
    else:
        heldline = "nothing in this list is held: every piece measured here is on the site"

    def paint_one(path, start, end, text_body):
        if not os.path.exists(path):
            return False
        text = open(path, encoding="utf-8").read()
        m = re.search(r"(%s)(.*?)(%s)" % (re.escape(start), re.escape(end)), text, re.S)
        if not m:
            return False
        out = text[:m.start(2)] + text_body + text[m.end(2):]
        if out != text:
            open(path, "w", encoding="utf-8").write(out)
        return True

    paint_one(os.path.join(here, "lab", "index.html"), "<!-- labsub:start -->", "<!-- labsub:end -->", sub)
    paint_one(os.path.join(here, "lab", "how-i-judge", "index.html"), "<!-- heldline:start -->", "<!-- heldline:end -->", heldline)
    for h in [x.get("title") for x in items] + ["UNLAY"]:
        if not h:
            continue
        paint_one(os.path.join(here, "lab", "how-i-judge", "index.html"),
                  "<!-- heldcell:%s:start -->" % h, "<!-- heldcell:%s:end -->" % h,
                  "mine, held" if h in held else "")
    if a or b:
        print("lab: %d entries, band shows %d newest, page shows all; newest %s (%s); subtitle: %s" % (len(items), min(3, len(items)), items[0].get("title"), items[0].get("added"), sub))

def paint_fallback(idx):
    """Write the newest published day into the front block's static HTML.

    The front is painted by site.js after it fetches the log, but the HTML that arrives
    first carries a fallback - and that fallback was hard-coded to the first day ever
    published. A visitor on a slow connection saw an eighteen-day-old piece and a title
    that is not on the site any more before the fetch landed. The fallback is now the
    newest day that has arrived, written here at build time, so it is never older than
    the log itself. (31 Dec)
    """
    path = os.path.join(SITE, "index.html")
    if not os.path.exists(path):
        return
    html = open(path, encoding="utf-8").read()
    shown = [e for e in (idx.get("days") or []) if e.get("hasPiece") and e.get("date") and e["date"] <= idx["last"]]
    if not shown:
        return
    newest = shown[-1]
    # The fallback box is statically class "front-media tall"; site.js only swaps that class
    # after the log has answered. So before JS lands the box is 9:16 for every piece, and the
    # poster - the piece's own frame at its own ratio - is the only asset that fills it without
    # a strip of empty stage. The 1080x584 card belongs to the wide grid tile, not here. (3 Jan)
    poster = newest.get("poster") or newest.get("cardPoster")
    if not poster:
        return
    import re
    day_label = "DAY %02d \u00b7 %s" % (newest["day"], datetime.strptime(newest["date"], "%Y-%m-%d").strftime("%d %b %Y").upper())
    out = re.sub(r'(<img src="assets/media/)[^"]+(" alt="" data-front-fallback>)', r'\g<1>' + poster.split("/")[-1] + r'\g<2>', html, count=1)
    out = re.sub(r'(<p class="front-day" id="frontDay">)[^<]*(</p>)', r'\g<1>' + day_label + r'\g<2>', out, count=1)
    out = re.sub(r'(<h2 class="front-title" id="frontTitle">)[^<]*(</h2>)',
                 lambda m: m.group(1) + newest.get("title", "") + m.group(2), out, count=1)
    if out != html:
        open(path, "w", encoding="utf-8").write(out)
        print(f"front fallback: {newest['title']} ({newest['date']}), poster {poster.split('/')[-1]}")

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
        paint_fallback(idx)
    paint_projects()

    for step in ("genworks.mjs", "gen-lab-size.mjs", "check-data.mjs", "check-projects.mjs", "check-claims.mjs", "check-demo-banner.mjs", "check-faststart.mjs"):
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
