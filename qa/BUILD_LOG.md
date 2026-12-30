# Build log

What each build actually rested on, including the parts that make a green result
weaker than it looks. Newest first.

## 30 Dec 2026 — colour tags are part of the build

A video that does not declare its colour is a video the browser guesses at. Two
files arrived tonight tagged `bt470bg` (BT.601, SD) at 1080x1920, one of them with
`color_transfer=unknown`; the player then renders HD material through an SD matrix
and the picture comes out wrong on some screens and right on others, which is the
worst kind of wrong.

The rule: `color_space=bt709`, `color_transfer=bt709`, `color_primaries=bt709`.
Range `pc` or `tv` are both acceptable as long as it is declared. A file that cannot
say what its colour is does not ship.

How the check runs (`qa/check-claims.mjs`, section 17, and therefore the gate's
`claims` unit): for every video a piece or a day file names, it reads the stream
tags with ffprobe and refuses the build when `color_primaries`, `color_transfer` or
`color_space` is anything other than `bt709`, or when `color_range` is absent. The
failure names the file and the exact fields:

    video does not declare bt709 colour (primaries=none, transfer=none, matrix=bt470bg)
    - re-encode with -color_primaries bt709 -color_trc bt709 -colorspace bt709

It covers every piece. The sixteen files made before the rule were re-tagged on
30 Dec, and the way they were re-tagged is the point: streams copied, only the VUI
tags written.

    ffmpeg -i in.mp4 -map 0 -c copy -movflags +faststart \
      -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range pc out.mp4

No frame is touched by that, and each file was proved untouched rather than assumed:
the video stream md5 and the audio stream md5 were taken before and after and came
out identical on all sixteen, with the same frame count and the same duration, and
every output decoded clean. A file that will not take the tag this way is named and
left alone rather than re-encoded; none of them refused.

The first attempt at this note said the older pieces could not be re-tagged because
their source frames were gone. That was wrong: a stream copy needs no source frames,
only the delivered file. The exemption list is empty now and a new piece has to
arrive tagged.

An exception is allowed only with the date it dies (`{ until: 'YYYY-MM-DD', why }`).
CHLADNI's exception died with its 1 Jan rebuild and has been removed; a file still
untagged on the day its exception expires is refused, so an exception cannot quietly
become permanent.

Broken on purpose, twice: the whole rule moved back to 21 Dec, which refused
Digital Arrest, KADAK, BOARDED and PRESS by name; and earlier, a day file pointed at
media that did not exist, which the same unit refused.

## 30 Dec 2026 — the colour check was looking in the wrong places

The colour check shipped, passed, and was wrong within the hour. It read a list of
fields somebody had written by hand: `works.pieces[].src` and the `src` of each
piece inside `days/*.json`. Four videos the site really serves were outside that
list and stayed untagged while the check reported green:

- `assets/media/reel.mp4` - the showreel, named by `works.reel` and linked from
  `index.html`. This is the first thing the site plays.
- `assets/media/carrier-16x9.mp4` and `assets/media/carrier-4x5.mp4` - inside
  `cuts[]` on the CARRIER day and in works.js.
- `assets/media/spec-neel-bumper.mp4` - inside `cuts[]` and named by provenance.json.

Then a second pass found thirty more under `assets/media/paperwork/`, named by
`assets/data/paperwork.js`, a data file the site ships.

The list is not written by hand any more. The collector walks every `.js` and `.json`
file in `assets/data/`, every day file and `days/index.json`, takes every string that
matches `assets/media/*.(mp4|webm|mov|m4v)` anywhere in that data, and probes each one.
No field name appears in the check, so a field nobody has written yet is covered on
the day it appears. It found 53 referenced videos; the GitHub lane's own independent
`colour-scan.py`, written without seeing this one, also found 53.

All 33 that were untagged were re-tagged by copying the streams and writing the VUI
tags, with the video stream md5 and the audio stream md5 identical before and after
on every one.

Broken on purpose, on the file that had escaped: `reel.mp4` re-copied with bt470bg -

    assets/media/reel.mp4: video does not declare bt709 colour
    (primaries=bt470bg, transfer=bt470bg, matrix=bt470bg), referenced by works.js
    - re-encode with -color_primaries bt709 -color_trc bt709 -colorspace bt709

and it passed again once the file was restored. That is the break test the first
version could not have passed, because it never looked at `works.reel`.

One referenced file cannot be fixed by tagging: `assets/media/paperwork/seal-720.mp4`
is 262,192 bytes with `moov atom not found`, while `paperwork.js` claims 1.82 MB for
it. It is a truncated file, not a colour problem, so the check names it and carries
on rather than refusing the build:

    assets/media/paperwork/seal-720.mp4: referenced by paperwork.js but unreadable

It needs a re-export from the piece's owner. Until then the colour line reads
`52 of 53 referenced video files declare bt709 ...`.

## 30 Dec 2026 — how each gate unit was last broken

A check nobody has seen fail is a name, not a check. This is the record of the last
time each unit was deliberately broken, and what the gate said. Where no break is
recorded, it says so rather than implying one.

| unit | last broken by | what the gate said |
|---|---|---|
| layout@320…1920 | pointing the nav at a page that is not in the tree (`/nope/`) | `320w: nav link points at a page that is not in the tree: Days->/nope/` |
| layout@1280 (future days) | removing the archive's IST filter so the three future days rendered | `the day archive renders 3 day(s) after today: 2026-12-31, 2027-01-01, 2027-01-02` |
| claims | pointing `days/2027-01-02.json`'s src at a file that does not exist | `2027-01-02: src assets/media/not-there.mp4 is not in the tree - that day would render a broken piece` |
| claims (empty media) | a poster file present but zero bytes | `2027-01-02: poster assets/media/EMPTY-test.jpg is an empty file` |
| claims (card poster) | declaring a card poster `1:1` when the file is 1080x584 | `card poster is 1080x584 but declared 1:1` |
| claims (day pieces) | deleting PRESS from works.js while its day file stayed | `2026-12-30: "PRESS" ... is in the day log but NOT in works.js` |
| claims (archive) | deleting days/index.html | `days/index.html is missing - the day archive has no page` |
| claims (fonts) | putting the Google Fonts link back | `index.html: loads webfonts from a third-party host again` |
| claims (faststart) | the un-remuxed room mp4 | `NOT faststart - moov at 10504430, mdat at 44` |
| interact | nothing deliberate since the font change; it failed twice on its own with `0 problems` and passed 56/0 on a re-run | no deliberate break recorded - open item |
| stack | no break recorded in this log | - |
| pieces | no break recorded in this log | - |
| honesty | no break recorded in this log | - |
| sound | the loudness floor caught two quiet pieces on 29 Dec | refused below the floor (recorded in the 29 Dec entry) |

Two rules come out of this table. A unit with no recorded break is a unit nobody can
say is real; stack, pieces and honesty are named here until they are broken on
purpose. And a break is only worth recording with the message the gate printed,
because the message is what a person will see at 1 a.m.

## 30 Dec 2026 — the manifest is generated last

`qa/gate-ledger.mjs` changed after the manifest was written, so the manifest
recorded a hash the file no longer had: three lines pointed at files that were never
committed at all. The rule from here: MANIFEST.sha256 is the last file written in a
build. If anything changes after it, it is regenerated, and `sha256sum -c` on the
whole tree has to show zero mismatches and zero missing files before the build is
called done.

## 29 Dec 2026 — a set attribute is not a working feature

BOARDED's player opened as a dead black box at 0:00. The obvious reading was that
the poster was missing, so the poster was set on the element. Checked on the live
site in a real Chrome afterwards: the poster attribute was there, the poster file
answered 200 and 152 KB came down the wire, and the player was still black at
readyState 0. The attribute was present and doing nothing.

The fix that works is a DOM layer: the poster is an image stacked over the player
and it is removed only when the picture is actually moving. An element either
paints or it does not, and that can be seen; an attribute can be present and inert,
which is why it read as fixed when it was not.

The rule this leaves: when a fix is a property or an attribute, verify the rendered
result, not the property. "It is set" and "it works" are different claims, and only
the second one is worth reporting.

## 29 Dec 2026 — the gate's "zero problems" is not a guarantee while the fonts come from a CDN

The site sets its type in two web fonts fetched from a third-party font CDN. The
gate runs in a real browser against the tree it lives in, so a throttled font
request (HTTP 429) lands in that browser's console and the interact unit fails on
it.

That happened four times on 29 Dec: the interact run failed with two console 429s in
the afternoon, and three more times that evening, at 21:41, 21:58 and 22:13. Each
time the same files, unchanged, passed 56/0 on the next run. Nothing in the build was
at fault; the CDN was, and its limit tightened through the evening.

A visitor gets no second run, which is why the numbers are written out here as they
happened rather than as the passing run alone.

So read a green gate with that caveat: while the fonts come from a third party, a
pass means "no problems at the time it ran", not "no problems a visitor can hit".
A visitor whose font request is throttled gets the fallback face, which on a
portfolio is a bad first impression and is invisible to the gate.

Removing the dependency: self-host the same font files from this domain, with the
same metrics and the same rendering, so the look does not change. Until that
ships, treat the interact result as provisional and say so whenever it is quoted.

## Deploy source

Deploy sources only from `days/`. `days-pending/` is scratch: drafts live there, they are never served and must never be deployed. A day file is published by writing `days/<date>.json`, nothing else. On 30 Dec a stale draft (`days-pending/2026-12-31.json`, an abandoned piece) sat beside the real 31 Dec file; the file name is the same either way, so publishing the wrong one would have been silent.
