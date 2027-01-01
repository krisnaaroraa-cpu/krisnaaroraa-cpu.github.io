#!/usr/bin/env python3
"""Write MANIFEST.sha256: every file in the repo, hashed, sorted by path.

  python3 qa/make-manifest.py          # rewrite MANIFEST.sha256
  python3 qa/make-manifest.py --check  # compare, change nothing, exit 1 on a difference

The manifest is the list of files the site hands over, and it does not list itself: it is
written from the others. A manifest that a human edits by hand drifts the first time a file
is added or renamed, and then `sha256sum -c` fails on a tree that is actually fine. This
script is the only writer, so the list is whatever the repo holds at that moment. (2 Jan)

Skipped: .git, node_modules, deltas (patch scratch, never shipped) and MANIFEST.sha256.
"""
import hashlib
import os
import sys

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {".git", "node_modules", "deltas"}
SKIP_FILES = {"MANIFEST.sha256"}
TARGET = os.path.join(SITE, "MANIFEST.sha256")


def digest(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def build():
    paths = []
    for root, dirs, files in os.walk(SITE):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
        for name in files:
            rel = os.path.relpath(os.path.join(root, name), SITE)
            if rel in SKIP_FILES:
                continue
            paths.append(rel)
    paths.sort()
    return "".join(f"{digest(os.path.join(SITE, p))}  {p}\n" for p in paths)


def main():
    text = build()
    count = text.count("\n")
    if "--check" in sys.argv:
        try:
            current = open(TARGET, encoding="utf-8").read()
        except FileNotFoundError:
            current = ""
        if current != text:
            print(f"MANIFEST.sha256 is out of date ({count} files on disk)")
            sys.exit(1)
        print(f"MANIFEST.sha256 is current: {count} files")
        return
    with open(TARGET, "w", encoding="utf-8") as f:
        f.write(text)
    print(f"wrote MANIFEST.sha256: {count} files")


if __name__ == "__main__":
    main()
