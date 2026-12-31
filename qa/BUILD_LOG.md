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

## 30 Dec 2026 - a video that never played, and the check that only reported it

`assets/media/paperwork/seal-720.mp4` was live at 262,192 bytes with no `moov` atom
at all. A 200 and a byte count made it look present; ffprobe refused it outright.
The 30 Dec health pass is what surfaced it, and only because every video is now
probed and not just requested.

The file was never complete. Its box layout is `ftyp` (32) + `free` (8) + `mdat`
with a declared size of 0 holding 262,152 bytes and no `moov` anywhere: that is a
mux that stopped before it wrote the header. Git says the same thing from the other
side - the file arrived as a new file in `03fded0` and the blob at HEAD is that same
blob, so no complete version of it ever existed in the repository to recover.

Nothing refused it, and the reasons are worth writing down:

- `MANIFEST.sha256` records the hash of the bytes on disk. It cannot tell a complete
  file from a truncated one; it always agrees with itself.
- The faststart check (section 10) opens only the videos referenced from `works.js`
  and `days/*.json`. A paperwork preview was not in its set.
- The colour collector added on 29 Dec does walk `paperwork.js`, and it did find the
  file - but it wrote a `note` ("referenced but unreadable") and carried on. A check
  that sees a broken file and keeps going is not a check.

So the reference number was not the defect. `paperwork.js` records `mb` as the size
of the **full** file in MiB (`bytes / 1048576`, two decimals); 1,907,332 bytes is
"1.82" and all fifteen entries match their full files exactly. The preview is a
separate, lighter file by design, and no page reads `mb`, so no visitor ever saw a
wrong size.

The fix is the preview rebuilt from the full file, which was present and healthy the
whole time (1,907,332 bytes, 1080x1920, 240 frames, 8.000 s, bt709/pc, decodes
clean): 957,774 bytes, 720x1280, h264 High, yuvj420p/pc, bt709 primaries, transfer,
matrix and range declared, 240 frames, 8.000 s, no audio (like its siblings), `moov`
before `mdat`, decode clean, SSIM 0.9604 against a lanczos-scaled reference (the
sibling previews measure 0.949-0.978). Frames at 4 s were compared by eye: same
framing, no crop, the preview only slightly softer.

And the check is now a refusal: an unreadable referenced video fails the deploy
instead of being noted. It was broken and watched failing before it was trusted -
with the old truncated file back in place the claims unit printed

    CLAIM CHECK FAILED: 1 problem(s)
     - assets/media/paperwork/seal-720.mp4: referenced by paperwork.js but cannot
       be read (...) - re-export it from the full file

and exited 1; with the new preview in place the same run passed with 53 of 53
referenced videos declaring bt709.

Gate on this tree: 15/15 units, gate code `ea160cec32268e0d`, tree
`6371fb1907803fd1`. One unit needed a second run: `interact` crashed with
"Attempted to use detached Frame" after 55 checks (exit 2), and passed 56 checks
with 0 problems on the re-run. The crash is a harness flake, and it fails closed -
a crash is red, never a silent pass - but it is the reason this build says 15/15
across two runs and not one.

Worth keeping in view: no page loads the paperwork data yet, so nothing broken was
ever in front of a visitor. The data ships, though, which is why it is fixed now.

## 30 Dec 2026 - a day with three pieces was one take, and a bound that never fired

The day log named the other pieces of a multi-piece day as buttons ("Also that day:
WEIGHT · Digital Arrest") and those buttons open the right piece, so nothing was
unreachable. What was missing was the route into the chain: `days/index.json` carried
`count` and `titles` but no `pieces[]`, and `chain()` builds one take per piece only
when that array is there. Three days hold more than one piece - 21 Dec (SPILL, WEIGHT,
Digital Arrest), 25 Dec (STACK, BHOR, STUDY 02), 27 Dec (CARRIER, BOARDED), eight
pieces across three days - and each of them contributed one take.

`publish.py` now copies each day's `pieces[]` into its index entry, ordered, with the
fields the page reads and nothing invented; the top-level fields are untouched. The
index that came out of it: 13 entries, 3 with `pieces[]`, 8 pieces in total, every one
with a `src` and a `meta`, and the five buttons still render on the cards.

A correction worth recording: the first report of this said the five pieces could not
be opened from the log at all. That was wrong - the buttons open them, and the gate's
`pieces` unit asserts exactly that and was passing. The defect was the missing take,
not a dead end.

The front-band check has two bounds, and only one of them has ever been seen to fail.

- Lower bound, proven red: with the band forced to 120px the gate refused the build at
  eight widths, naming the mount - "band only 120px tall (t1 portrait) - the piece is a
  thumbnail".
- Upper bound (band taller than 72% of the screen, only when the piece sits above the
  words): **never observed to fail, unverified.** Forcing the band to 88% of the
  viewport at every width left the gate green (49 checks, 0 problems). It may be inert.
  At 1280x800 the media measures 0-800, a full 100% of the viewport, with the words
  overlaid at 281-697 - so the "stacked" condition is false there by design, and the
  bound cannot fire. At 390x844 the media sits above the words (0-291, words 291-728),
  which is the case the bound is meant for; forcing 743px against a 607px bound there
  still passed, so either the override did not reach the layout or the stacked test is
  wrong. That question is open. Treat the upper bound as unproven until it is seen red.

Gate on this tree: 15/15 units in one run, gate code `ea160cec32268e0d`, tree
`65a8e8fbac18b3d2` (layout 29/29/31/29/29/29/34/29/29 checks, stack 49, pieces 7,
honesty 17, sound 6, claims 34, interact 56).

## 30 Dec 2026 - the front-band upper bound is gone

The front-band check had two bounds. The lower one - a band under 200px is a thumbnail,
not a piece - has been seen red: forced to 120px it refused the build at eight widths.
The upper one said a band taller than 72% of the screen has no room for the words, and
only when the piece sits above them. It never fired. Forcing the band to 88% of the
viewport at every width left the gate green, and the measurement says why: at 1280x800
the media is a full-bleed 0-800 with the words overlaid at 281-697, so "the piece sits
above the words" is false there by design, and at 390x844, where the media does sit
above the words, the stacked test still read false.

A rule its own condition keeps away from the state it was written to catch is not a
rule, so it is removed rather than left looking like coverage. The risk it named - no
clear space for the words - is covered by the layout checks and the lightbox contrast
check, which read the words' own boxes instead of inferring them from the band. The
lower bound is untouched, and the removal was checked the same way: with the band forced
to 120px the phase still reports 12 front-band failures, so the surviving rule still
works.

Gate on this tree: 15/15 units in one run, gate code `7d5111e4bafe37bd`, tree
`2939148efa8fda1e` (layout 29/29/31/29/29/29/34/29/29, stack 49, pieces 7, honesty 17,
sound 6, claims 34, interact 56).

## 30 Dec 2026 - The Room Remembers is off the site

The piece was a still with a title over it: three frames at 2.8 s, 12.6 s and 22.4 s are
the same silhouette against the same window, nothing measurable moves until 28.0 s, and
the title arrives at 32.2 s. Judged against the bar the site is held to, that is not a
piece, so it was taken down rather than re-encoded or left to age.

What went with it: its entry in `works.js` and `works.json` (the grid), its record in
`provenance.json` (including the `unlogged_pieces` note that said it belonged to the
grid and not the day log), its entry in the world scene's `pieces.js`, its id in
`SCENE_IDS`, and the three files - `the-room-remembers.mp4`, its poster and its card.
It never had a day file, so no day in the log changes and `days/index.json` still holds
13 days and 18 pieces.

The catalogue is 25 pieces now. The claim checker re-derived every remaining claim and
passed on 25; the colour scan reads 52 of 52 referenced videos; the faststart scan reads
18 videos. `publish.py` regenerated `works.json` from `works.js`, so the two agree.

Gate on this tree: 15/15 units, gate code `7d5111e4bafe37bd`, tree `7b9a7925e9f41484`
(layout 29/29/31/29/29/29/34/29/29, stack 49, pieces 7, honesty 17, sound 6, claims 32,
interact 56). The interact unit crashed twice with "Attempted to use detached Frame"
after 55 checks, both times on the last step of the intro game at 1280, and passed 56/0
on the third run. It fails closed - a crash is red - but this build's 15/15 is across
three interact runs, not one.

## 30 Dec 2026 - three pieces withdrawn, two days named, and a line that adds up

NEEL, WEIGHT and FOLD / THIRTY came off the site on the same rule that removed The
Room Remembers. Measured on the focus region the pieces declare, NEEL sits at 39-61%
near-static with up to 8.3 s of nothing moving, WEIGHT at 68-76% with a 14.4 s quiet
stretch, FOLD at 67-72% with 12.8 s. A piece that holds still for twelve seconds is a
still with a title on it, whatever the intent.

NEEL and FOLD were the only pieces on their days, so 22 Dec and 26 Dec leave the log
entirely: 11 days, 15 pieces, 2 gaps. WEIGHT came out of 21 Dec and the day stays
(SPILL, Digital Arrest). The catalogue is 22 pieces - the 15 day pieces, six web
builds that were never day pieces, and one still from before the log began.

**The two empty days are named, not hidden.** The archive page now prints, under its
count line, "Two days are empty: 22 Dec and 26 Dec. Those pieces didn't meet the bar
and were withdrawn." An empty day is a decision; saying so is stronger than leaving a
hole in a wall that a visitor might read as a broken page. Two bugs came out of writing
it: the gap scan started from the manifest's start date, which put 20 Dec - the day
before the run - in the list, and the date keys came from `toISOString()`, which turns
midnight IST into the previous UTC day. Both are fixed.

**The count line now has to add up.** It printed a total, a piece count and a breakdown
that did not sum: "8 days ... 8 with a piece ... 2 empty" is ten days by its own
numbers. The total is now with-a-piece + empty, and `check-claims.mjs` refuses the build
when the page's arithmetic disagrees with the index. Broken on purpose (total = with a
piece) it fails with one problem; restored, it reports "10 days = 8 with a piece + 2
empty, 12 pieces".

**`publish.py` builds before it checks.** It ran the checks first, and the checks read
`days/index.json` - so withdrawing a piece left the old index naming media that no longer
exists and the publish refused to build the index that would have fixed it. It now loads
the day files, builds and writes the index, then runs every check.

**`works.json` no longer carries a date from the future.** Its `generated` stamp took the
newest `added` in the catalogue, and three pieces are dated ahead (31 Dec, 1 Jan, 2 Jan)
because they go live on their own day. The public file said `2027-01-02`. It now stamps
the newest piece actually published, clamped to today in IST: `2026-12-30`.

**The uploader pages are gone.** `/uploader/`, `privacy.html` and `terms.html` were a
personal tool's pages, live on this domain, unlinked from the portfolio. Nothing in the
site referred to them except each other.

**The interact unit no longer dies on a navigation.** Its crash was "Attempted to use
detached Frame" while it polled the intro game's state every 25 ms: the page navigated
mid-poll and the harness ended as exit 2 with 0 problems, which reads as a broken build.
The poll now goes through a guard that records "the page navigated during the intro" as
a named problem, and the harness's catch records a navigation as a failure (exit 1)
rather than a crash (exit 2). Proved by forcing a reload into the page: before, exit 2;
after, exit 1 with the problem named.

Gate on this tree: 15/15 units in one run, gate code `48912bbc515396ec`, tree
`439137f67efcf2cb` (layout 29/29/31/29/29/29/34/29/29, stack 49, pieces 7, honesty 17,
sound 6, claims 35, interact 56).

## 30 Dec 2026 - the date that was in the future, and the name that was wrong

`days/index.json` carried `"generated": "2027-01-02"` and `works.json` carried
`"generated": "2026-12-30"`. Two public files, two answers to a question a reader is
entitled to ask. The first was not a bug in the value: the index lists the newest day in
the log, and three days are dated ahead because they go live on their own day. The bug
was the name - a key called `generated` means "when this was built", and a build from
2027 is a tell.

So the index's field is `latest_day` now: the newest day in the log, allowed to look
forward, named for what it is. `works.json` keeps `generated` as the build date, clamped
to today. `publish.py` says both things where it writes them, so the code and the output
agree.

The checker refuses the failure rather than the shape: any public data file whose
build-sounding key (`generated`, `updated`, `built`, `modified`, `created`,
`build_date`) holds a date after today fails the build, and the index must carry
`latest_day` equal to the newest day in its own log. Watched failing both ways - a future
`works.json generated` and a missing `latest_day` - and passing when restored. A content
date is allowed to be ahead; a build date is not.

Gate on this tree: 15/15 units in one run, gate code `48912bbc515396ec`, tree
`a34e8b00732d7c70`.

## 30 Dec 2026 - COIL joins the day it was made, as the second piece on it

COIL is a three-strand laid jute rope coiled on a dark surface, the camera orbiting 56
degrees so the turns stack and shadow each other. It is the second piece on 30 Dec -
PRESS went up this morning - so the day now carries two pieces and the log builds a take
for each.

Three things about the delivered file were not what the site takes, and each was settled
before publishing rather than worked around:

- **Ratio.** The file is 1080x1350, which is 4:5, not 9:16. The catalogue's `ratio` is
  the frame that ships, so it is recorded as 4:5; PRESS is 9:16 because its file is
  1080x1920. A ratio that disagrees with the file stretches the poster box and the
  archive thumb.
- **Colour.** The delivered file declared `color_primaries=unknown` and
  `color_transfer=unknown`, which the colour check refuses. It was re-tagged by stream
  copy: the video stream's md5 is `7bf6f7ea2257277d6175c247b2932214` before and after,
  the audio's is `510bb4f99d6d72deb1747a1a5b8e8925` before and after, 576 frames and
  24.000 s unchanged, faststart kept, and the file grew by 19 bytes for the colour atom.
  It now declares bt709 primaries, transfer, matrix and range.
- **Poster.** None was supplied. The poster is a still taken from 8.0 s of the piece
  itself, and the provenance record says so.

The catalogue is 23 pieces. Gate on this tree: 15/15 units in one run, gate code
`48912bbc515396ec`, tree `17a34377ae8e6ec0`.

Still open, and not part of this publish: the archive page draws one card per day and
links it to that day's first piece, so the second piece of a day cannot be opened from
the archive - true of 21, 25 and 27 Dec as well as today. The portfolio's log gives each
one its own control; the archive needs the same.

## 30 Dec 2026 (later) - every piece on a day is reachable, and the day's card is the piece's own frame

COIL went live on origin and was played on the real URL before this delta was written. Two
faults showed up on the live page, and both were in the site rather than in the piece.

- **A same-day take had no frame.** In a lightbox, "Next takes" lists the other pieces of
  that day before the days before it. Those entries were built as `{piece, title}` with no
  poster, so the strip drew a bare word while every other take drew a frame - visible on
  COIL (PRESS), BOARDED (CARRIER) and BHOR (STUDY 02, STACK). The fix is the field the
  renderer already reads: `poster: q.poster`.
- **The archive could only open a day's first piece.** `days/index.html` made the whole
  card one link to the first piece and printed "2 pieces: PRESS · COIL" as plain text, so
  the second piece of 21, 25, 27 and 30 Dec had no way in from the log. A day with more
  than one piece is now a plain card with a link on the first piece and, under the meta
  line, one "Also that day: <title>" link per other piece - the same words the portfolio
  log uses. The links resolve through the catalogue's own ids, so a piece with no catalogue
  entry on that date fails the claim check instead of silently rendering nothing.

**coil-card.png is gone.** It was a 1080x584 crop of the piece, 574 KB, and the card now
uses the piece's own poster at 4:5 like every other piece without card art. The file is
removed, its `cardPoster`/`cardRatio` entries are gone from `works.js`, the day file and
the index, and `provenance.json` no longer lists it as a measured file.

The claim check grew one rule: for every day that holds more than one piece, the day must
name each piece, the catalogue must have an entry dated that day under that title, and the
archive page must draw a per-piece link. It was broken twice before it was trusted - once
by dropping COIL from the day's pieces (failed: "says 2 pieces but names 1"), once by
renaming the link wording in the page (failed: "draws no per-piece link"). Gate on this
tree: 15/15 units, gate code `48912bbc515396ec`, tree `49864c996d115484`.

## 31 Dec 2026 - the log says the day it has reached, and the wall stops stretching cards

Two things a reader could catch without opening a piece.

- **`last` was a future date.** `days/index.json` said `last: 2027-01-02` while the site
  had reached 31 Dec, because `last` was the newest day in the plan and three day files
  are dated forward. The page's gap loop was guarded by today, so nothing rendered wrong,
  but the file claimed the log had run two days it had not. `last` is now the newest day
  that has arrived, never a day ahead. `posted`, `span`, `gaps` and `counts` were counted
  the same way - over the plan - so `posted` said 16 pieces when 14 had arrived; they are
  now counted over the days that have arrived. `latest_day` still names the newest day in
  the plan, which is what that key is for.
- **The wall stretched every card to the tallest one in its row.** The meta line was
  pushed to the bottom with `margin-top:auto`, so a card whose thumb is 1080x584 sat in a
  row with a 9:16 card and carried a hand's width of empty space above its meta - obvious
  on 25 Dec. The wall now sizes each card to its own content (`align-items:start`, no
  `height:100%`) and the meta sits 12 px under the title on every card.

`vessel-web.mp4` returns 404 on origin and nothing in the tree names it: no page, no
`works.js` entry, no day file. Nothing points at it, so there was nothing to remove.

The claim check grew three assertions on the index stamps: `last` may not be ahead of
today, `posted`/`span` must match the days that have arrived, and `counts` must add up to
`posted`. Each was broken before it was trusted - `last: 2027-01-02` failed with "the log
cannot have reached a day that has not happened", `posted: 16` failed with "the days that
have arrived hold 14 pieces".

### The front piece was a thumbnail on phones, and it took the day rollover to show it

The gate refused `stack` on the new tree: at 320, 360, 375, 390 and 420 the front band
was 97-179 px tall. The cause was the mount, not the piece. VESSEL is the first piece to
land on mount t2 with a 9:16 file, and at 520 px and below the media box had a height,
`width:auto`, `aspect-ratio:9/16` and `margin-inline:auto` inside a grid - with no
intrinsic width to fall back on it collapsed to **57x102 at 390** and the day's piece
became a thumbnail. The width is now stated with the height, at the file's own shape:
195x346 at 390, 148x262 at 320, 207x367 at 414. The piece stays `object-fit:contain`,
so nothing is cropped.

This one was live before it was caught: the gate's stack pass had been green on 30 Dec
because PRESS sat on mount t1. A check that only ever saw one mount did not cover the
other two.

## 31 Dec 2026 - the handover was not the tree, and nothing was reading the handover

The 0003 patch carried seven files. `assets/data/works.json` was not one of them, and
`MANIFEST.sha256` recorded its new hash: `publish.py` had regenerated the file at
midnight because its `generated` stamp is the newest published piece date, which rolled
from 30 Dec to 31 Dec. The gate was green, `sha256sum -c` was clean - **on the tree**. On
the patch it would have been 491 of 492. The lane rebuilt the file with the repo's own
`publish.py` and the bytes came out identical, so nothing shipped wrong; the check that
should have caught it did not exist.

`qa/handover-check.mjs` reads the thing that is handed over. It takes the patch and the
reader's manifest and refuses when:

- a file's hash changed in `MANIFEST.sha256` and the patch does not carry it,
- a file is new in the manifest and not in the patch, or gone from it and not deleted by it,
- the patch touches a file whose bytes did not change, or one the manifest does not list,
- and, given a base tree, when the patch does not apply to it and leave every file matching
  `MANIFEST.sha256`.

Run against the 0003 patch and the manifest it was built on, it fails with exactly the
line that was missed: "assets/data/works.json: its hash changed in MANIFEST but the patch
does not carry it - the reader's sha256sum -c will fail on it". Run against the 0004 patch
it passes.

This runs at handover, not inside `qa/gate.mjs`: the gate reads the tree on disk and has
no base to compare a patch against. Wiring it into the ledger needs a base manifest the
caller supplies (`GATE_BASE_MANIFEST`), which is the next delta's job.

## 31 Dec 2026 - the gate now checks every mount, and checks the patch

Two holes in the gate itself, both found by a failure that got past it.

- **The stack pass only ever saw one mount.** `gate.mjs stack` renders the front once per
  width, and which mount it gets is decided by the day number. On 30 Dec that was t1 all
  day and the pass was green; the next day VESSEL landed on t2 and the phone band
  collapsed to 57x102 with the gate still green. The ledger now runs the pass three times,
  `stack@t1`, `stack@t2`, `stack@t3`, using the `?treat=` switch the page already has.
  Broken and watched: with the CSS fix reverted, `stack@t2` at 390 fails with "band only
  102px tall (t2 portrait) - the piece is a thumbnail".
- **Nothing checked the handover.** The gate reads the tree on disk; the thing that ships
  is the patch. The new `handover` unit runs `qa/handover-check.mjs` when `GATE_PATCH` and
  `GATE_BASE_MANIFEST` are set. Without them it records a skip and says so in the ledger -
  "handover not checked: set GATE_PATCH and GATE_BASE_MANIFEST" - rather than passing
  quietly, because a unit that did not run must not look like one that did. Broken and
  watched: pointed at the 0003 patch and the manifest it was built on, the unit fails.

## 31 Dec 2026 - the two OAuth pages come back, unlinked and noindex

`privacy.html` and `terms.html` were removed with the uploader tool on 30 Dec. They are not
portfolio pages: they are the Google API disclosure pages a personal YouTube upload app's
OAuth consent screen points at, and a consent screen with a dead privacy-policy URL fails
verification. Both are back, byte-for-byte as they were, with one addition - `<meta
name="robots" content="noindex,nofollow">` - so they can never surface in place of the
portfolio in a search result or a link preview. Nothing in the portfolio links to them, and
no `uploader/` directory returns: the app itself stays retired.

The README described the old state - it listed `uploader/` as present and told a reader not
to delete pages that had already been deleted. It now says what is in the tree: two policy
pages, unlinked, noindex, kept for the consent screen, and no uploader directory.

Why this matters beyond tidiness: a crawler reading the root as "Personal YouTube Uploader"
is the failure mode this host has already produced once (qa/VERIFICATION.md, 23 Dec - a
stale fetch cache in front of a crawler, not the site). An indexable disclosure page with
that title sitting on the same host is exactly what a link preview could pick up instead of
the portfolio.

## 31 Dec 2026 - First Snow, the second piece on day 11

A six-second 3D piece, 1080x1920 at 24 fps, 144 frames, no sound. It joins VESSEL on
31 Dec, so the day carries two pieces and the archive card names both.

The provenance is the point of this entry, and it says what is true rather than what is
tidy:

- **The mesh and the rig are not his.** They are a free CGTrader asset - Christmas Snowman
  Low Poly Rigged Animated Character by LumenverseGames - used under its royalty-free
  licence, credited in the video description and in the piece's note. The scene, the
  ground, the lighting, the camera, the shiver and cheer animation on that existing rig,
  and the render are his. No sculpting, no texture painting and no custom rigging are
  claimed anywhere on the site.
- **No `.blend` existed when the frames were rendered.** `scene_dn2.py` ran inside
  Blender, imported `model/SK_Snowman.fbx`, built the ground, camera, lights and animation
  in code, and rendered the 144 frames. `first_snow.blend` was rebuilt on 31 Dec from that
  same script, after the render; the record says so, so anyone who opens the file and
  finds it dated 31 Dec reads the same story the site tells.
- The scene record carries `first_snow.blend`, `scene_dn2.py`, `model/SK_Snowman.fbx` and
  a **Blender Workbench solid-shading view** - labelled as that, not as a viewport
  screenshot, because headless Blender has no window to screenshot.

Two file facts worth recording: the delivered file declared no colour tags, so it was
re-tagged by stream copy (`-color_primaries bt709 -color_trc bt709 -colorspace bt709
-color_range tv -movflags +faststart`); the video stream's md5 is
`e0a247a3126329e06d9b5f32f1a19a90` before and after, the file grew by 19 bytes, and the
144 frames and 6.000 s are unchanged. It carries no audio stream at all, which is what the
card's "no sound" means.

## 31 Dec 2026 - the first screen is the showreel, and the front's fallback stops lying

The hero was the day's piece with a hard-coded fallback: `kadak-poster.jpg`, "DAY 01 ·
18 DEC 2026", the title "Kadak". The newest work is a fine thing to open with, but the
site's argument is the reel, and the fallback was eighteen days old by the time anyone
saw it.

- **New hero.** `<section class="reel-hero" id="hero">` sits before `#top`: the reel poster
  (1080x1920), a play button on the work itself, the slate, the line, "Watch on YouTube",
  and the credits. The poster paints first and **no third party is contacted until the
  button is pressed** - the iframe is created on click, exactly as the old reel band did.
  The old `#reel` band is gone; its content is the hero, and the nav's REEL link points at
  `#hero`. The day's piece keeps its own block, ids and lightbox below.
- **The embed is the forty-five-second reel.** Checked rather than assumed: the YouTube
  page for `qX3pRIxg5BQ` reads "Fifteen shots in forty-five seconds", duration 0:45,
  published 20 Dec; the local `reel.mp4` is 45.000 s at 1080x1920. There is no 27-second
  cut anywhere in the tree (`hero-cut.mp4` 5.97 s and `hero-vertical.mp4` 6.09 s are short
  loops, not the reel).
- **No grading claim.** The hero first said "the cut, the motion graphics, the grade and
  the sound are mine". The word is gone - here and everywhere else it appeared as a claim:
  the reel's card line in `site.js`, the SPILL note ("Score and grade by him" became
  "Score and animation by him"), the KADAK note, its `tools_basis`, the Chhaon demo's
  before/after label, and the copy in `world/src/data/pieces.js`. What is left is code
  comments in the two demos that describe their own post-processing, which claim nothing
  about his skill.
- **The fallback is generated, not written by hand.** `publish.py` now paints the front
  block's static HTML from the newest day that has arrived: poster, day label, title. It
  prefers the poster over the card crop when the piece is 9:16, because a 1080x584 card
  letterboxes inside the tall stage before the fetch lands.
- **Write `MANIFEST.sha256` before running the gate, not after.** The gate ledger keys
  its results on a hash of the tree, and that hash includes `MANIFEST.sha256`, so writing
  the manifest starts a new tree: a pass that was green a minute earlier no longer counts
  and the 18 units have to run again. Order for every delta: change the files, rebuild
  the manifest, check `sha256sum -c`, build the patch, run the gate, then hand the patch
  over. (Found on 31 Dec when the hero delta's layout and stack passes stopped counting
  the moment the manifest was rewritten.)
- **The hero is the page top, so `#top` is no longer the top.** With the front section below the
  hero, the footer's BACK TO THE TOP link and the nav brand still pointed at `#top` and landed
  on the front block, leaving the hero above the viewport (measured: scrollY 788 after the click).
  Both now point at `#hero`. The gate's interact unit caught this, and it also had to stop
  scrolling `#reel`, which this delta removed.
- **First Snow got its sound bed, and the log line that hid it.** The piece went up as a silent
  six-second clip while the rest of the catalogue sits at -18 LUFS. The replacement keeps the
  picture bit-for-bit (video bitstream md5 `e0a247a3…` identical, decoded frames identical) and
  adds AAC-LC 48 kHz stereo at -17.99 LUFS, faststart, 6.000 s; poster untouched. The day's own
  `meta` belonged to VESSEL, so the second piece now carries its own `meta` in `days/index.json`,
  and `days/index.html` prints that piece's line under its "Also that day" link instead of
  borrowing the day's. (31 Dec)
- **Every patch carries `MANIFEST.sha256`.** Patch 0007 left it out, so the tree a lane received
  after `git am` failed `sha256sum -c` until the manifest was rebuilt there. The manifest is part
  of the delta, not a side effect of it. (31 Dec)

## 31 Dec 2026 - the way out, the reel that only played elsewhere, and a day number that was already right

Three things were reported as live defects. Two were real in a different shape than reported, and
one had already been fixed by the hero delta. What the audit found, measured:

- **There was already a way out, but only at the bottom of the contact band.** `#contact` carries
  YouTube, Vimeo and Behance, and there is an email and a LinkedIn button above them. GitHub was
  linked only as two repositories, never as a person. The footer now carries a row - YouTube,
  Behance, Vimeo, GitHub - so every page ends with somewhere to go, and the four links are the
  same ones the contact band uses, not new destinations.
- **The reel is 45 seconds everywhere, and the site never played it.** `assets/media/reel.mp4` is
  45.000 s, 1080x1920, and scene detection at 0.35 finds fourteen distinct cuts (one transition
  detected twice, 66 ms apart), which is fifteen shots - the same count the hero prints. The
  YouTube upload's own title is "Fifteen shots in forty-five seconds", Behance and Vimeo host the
  same cut, and nothing on the site has ever claimed 18 seconds: `0:18`, "18 s" and "18 DEC" do
  not appear in the live HTML, and `works.js` says `REEL 2026 · 0:45`. The real fault was that
  the file was unreachable: the hero's play button loaded a YouTube iframe and the site's own copy
  was dead weight. The button now plays `assets/media/reel.mp4` in the frame, so the sentence and
  the player agree on the page itself, no third party is contacted, and "Watch on YouTube" stays
  as the way out.
- **There is one DAY 01, and it is 21 Dec.** The old front block carried a hard-coded fallback -
  `kadak-poster.jpg`, "DAY 01 · 18 DEC 2026", "Kadak" - and that string was the second day one.
  The hero delta replaced it with the generated fallback, which now prints the newest published
  day (DAY 11 · 31 DEC 2026, Vessel). The log's own day one is 21 Dec, SPILL, two pieces, and
  Kadak is day 3 (23 Dec). Checked on the live page: the only "DAY 01" left is the log's.
- **dev.to is in the row too.** `https://dev.to/raaghavarora` carries his site's link and a real
  post on building word-by-word captions with ffmpeg, limitations included - the one surface where
  the work reads as someone who writes code, not only as an editor. Verified live before it went
  in (200, profile names him, three links back to this site).
- **The frame had to stay portrait.** The first cut of the local reel landed in a 16:9 frame and
  letterboxed: the `#reel .cinema-frame.playing` rule that set 9:16 belonged to the band the hero
  replaced. The hero's portrait frame is now pinned at 9:16 with the video at `object-fit:cover`,
  so the picture fills the frame the poster filled.
- **The portrait rule was inside the desktop block.** The first cut put the hero's 9:16 pin inside
  `@media (min-width:900px)`, so at 390 the frame fell to `.cinema-frame.playing { aspect-ratio:
  16/9 }` and the reel played as a strip with black pillars - measured 350x197 with the video at
  `object-fit: contain`. The rule is now top level: frame 9:16 at every width, video `cover`.

## 31 Dec 2026 - the lab is one list, and it cannot fall behind

The homepage LAB band listed two tools while `/lab/` listed three, the teleprompter was on one
surface and not the other, and neither showed the newest thing in the lab. Both were written by
hand in two files, so they drifted exactly as far as nobody was looking.

- **One manifest.** `assets/data/projects.json` is the list: id, kind, title, href, `added` date,
  a short line for the band, a longer one for the page, and a meta line. `publish.py` paints both
  surfaces from it between markers (`<!-- lab:start/end -->` on the homepage,
  `<!-- labpage:start/end -->` on `/lab/`), newest first by date - not by memory.
- **The band shows the newest three, the page shows everything.** A new entry appears on both on
  the next build; nothing is remembered by hand.
- **`qa/check-projects.mjs` runs inside `publish.py`.** It fails the build if an entry does not
  resolve to a file in the tree, if the two surfaces disagree, if the band is not the newest three,
  or if an id repeats. Proved by breaking it: a bogus `/lab/ghost/` entry stopped the build with
  four complaints, and removing it passed again.
- **One thing was built and never listed: `/world/` (MERIDIAN, an open world you can walk), first
  committed 23 Dec and linked from nowhere.** It is in the manifest now and shows on both surfaces.
  `/cafe-reel/` is also live and unlinked, but it is a Hindi sales page offering a Rs 300 reel, not
  a piece of work, so it stays out of the lab until Main says otherwise.

## 1 Jan 2027 - the lab index had the same favicon hole

`/lab/` never declared a favicon, so every visit to it asked for `/favicon.ico` and got a 404 - the
same fault the two new tool pages had, and the one the gate did not catch because `labpages` only
opened those two pages.

- `/lab/` now declares `assets/favicon.svg`, like the rest of the site.
- `labpages` opens `/lab/` as well, so all three lab surfaces are checked at 390 and 1280 for a
  clean console and no horizontal overflow. The full-shell assertions (site nav, five footer links)
  stay on the two pages that are built in the site's clothes; `/lab/` carries its own small header
  and is not held to them. 11 checks.
- **Chladni went up at 720x1280 with quiet peaks; it now carries the 1080x1920 master.** The first
  file was half the family's linear resolution and peaked at -8.6 dBTP against VESSEL's -2.4 and
  First Snow's -4.98. The replacement is a re-render, not an upscale: 1080x1920, 30 fps, 720 frames,
  24.000 s, AAC 192k, all three bt709 tags, faststart, -18.1 LUFS / -4.8 dBTP. Only the media file
  changed - the day file, caption, credits and schema are untouched.
- **The index was a day stale and the gate said so.** `days/index.json` still carried
  `last: 2026-12-31` while listing 1 Jan, and `claims` failed on exactly that. Rebuilding the index
  set `last` to the day that has arrived, moved `posted` to 16 across 10 days, and repainted the
  front fallback to "DAY 12 · 01 JAN 2027 / Chladni".
- **COIL already passes the colour-tag gate.** Checked before changing anything: COIL carries
  color_space, color_transfer and color_primaries all at bt709, so the "unknown transfer" report was
  about a different encode. UNLAY is held and not on the site, so no live piece fails gate 2; when it
  ships it must carry all three tags. Nothing was re-encoded for this.
