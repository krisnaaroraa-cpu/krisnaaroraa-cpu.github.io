# How to verify what the live site is actually serving

Written 23 December 2026 after two independent tools reported the same wrong page on the
same morning. Read this before believing any single reading about a host.

## The rule

A status code is not a page, and a title is not a file. When two readings disagree about
what a host serves, settle it with **the sha256 of the body plus the `x-proxy-cache` and
`cache-control` response headers** - never with the title, the byte count, or the visible
content alone.

```bash
curl -s -o body -D hdr -w 'status=%{http_code} size=%{size_download} url=%{url_effective}\n' URL
sha256sum body
grep -iE '^(server|cache-control|age|etag|content-length|x-proxy-cache|last-modified)' hdr
```

Then compare that hash against the file in the tree. If they match, the host is serving
that file. If they do not, fetch again with a cache-busting query string and a fresh
profile before concluding anything.

## The two hosts

| Host | What it is |
|---|---|
| `https://krisnaaroraa-cpu.github.io/` | **The site.** GitHub Pages serves the repo root. This is the address on his profiles and in applications. |
| `https://raaghav-arora.surge.sh/` | **Retired 23 Dec 2026.** Returns 404 with Surge's own "page not found" page (8,247 bytes). Do not publish to it, do not link to it. |

## Known false readings, with the examples

**Example 1 - my own page fetcher, 23 Dec 08:48.** Fetching the github.io root returned a
page titled "Personal YouTube Uploader" with a very short body. `curl` returned the real
portfolio, 17,386 bytes, title "Raaghav Arora — Video Editor & 3D Artist". The fetcher was
serving a stale crawl entry from when the repo root really did hold the uploader tool. The
site was never wrong.

**Example 2 - another agent's crashed browser, 23 Dec 15:57.** Reported "surge returns 200
with the real portfolio" and "github.io root is Personal YouTube Uploader, 784 bytes". A
fresh incognito browser with caching disabled and raw curl both said: surge 404, github.io
200 with the portfolio. The first claim was a cache in front of a dying tab; the second was
the same stale crawl entry as Example 1, truncated to 784 bytes.

**The signature:** a short body (a few hundred bytes to ~1 KB), the uploader title, and a
sha256 that matches nothing in the tree. Two independent tools produced it in one day.

## Cache behaviour to expect

- The github.io root serves `cache-control: max-age=600`. A reading up to ten minutes old
  is possible from any tool that respects it. That is fine for a portfolio; it is only a
  reason to ask for a hash when two readings disagree.
- `x-proxy-cache: MISS` on a fresh fetch means the edge fetched from origin.
- Surge's 404 body is always 8,247 bytes with `<title>page not found</title>`.

## What a complete check looks like

1. `curl` status + headers + body hash for each URL.
2. Compare the hash to the file in the tree (`sha256sum <path>`).
3. Render in a fresh browser profile at 390 and 1280; report the title and the first heading.
4. If any two disagree, report both readings and the hashes rather than picking one.

## The visit counter is not audited data

`assets/js/analytics.js` posts one cookieless request per page view to a public counter
(`abacus.jasoncameron.dev`, namespace `krisnaaroraa-site`), keyed by the page path, plus a
`<path>__from__<referrer-host>` key when the visitor arrived from another site. No cookie,
no storage, no identifier, no fingerprint.

Two consequences, and neither is a defect:

- **The counts are readable by anyone who knows the namespace.** They are not private.
- **The counter host sees the requesting IP.** Nothing is stored on our side, but the
  request leaves the visitor's browser for a third-party host.

So never quote these numbers as audited or confidential figures. They answer "how many,
which pages, from where" and nothing about who; if a number is going to be repeated
outside this work, say where it came from and that it is a third-party count.

## Every video must be faststart

The moov atom has to come before the mdat. If it sits at the end, a browser
downloads almost the whole file before it can start playing, and some players
refuse it outright - Chrome reports `MEDIA_ERR_SRC_NOT_SUPPORTED` (error 4).
SLATE shipped that way on 24 Dec 2026: moov at byte 10,828,593, mdat at 44, in
a 10.8 MB file. It passed every other check and broke the gate's video checks,
which then made the hero checks in the same run fail too.

`qa/check-faststart.mjs` now runs in the publish chain and refuses it. The fix
is lossless - no re-encode, no quality change, nothing cropped:

```bash
ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4
```

Then confirm the atom order, do not assume it:

```bash
python3 - <<'EOF'
d=open('out.mp4','rb').read(); print('moov@',d.find(b'moov'),'mdat@',d.find(b'mdat'))
EOF
```

Check every new piece before it goes in, not only the ones that look big.

## The 30-second bar, and its one recorded exception

A piece goes up only if it is finished and honest, and the length bar is **30 seconds
minimum for anything cut from footage or made for a client**. Padding is not allowed to
reach it: a piece held open to hit a number is a worse piece.

STACK (25 Dec 2026) is the recorded exception, at 0:15. It is one continuous event - a
drop, a shear, a name - and stretching it to thirty seconds would mean holding shots or
repeating them, which is the one thing he rejects. A 15-second 3D study that does what it
sets out to do is a finished piece; a 30-second one built by padding is not.

So a piece under 30 seconds is a **decision to be recorded for that piece**, with the
reason, not a quiet drift. The bar itself has not moved for footage or client work.
