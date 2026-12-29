# Build log

What each build actually rested on, including the parts that make a green result
weaker than it looks. Newest first.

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
