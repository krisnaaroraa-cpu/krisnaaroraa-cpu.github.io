# qa/

The gate and the checkers that refuse a deploy.

## Running the gate

From the repo root:

    node qa/gate.mjs layout        # every width, layout + hero band + lightbox legibility
    node qa/gate.mjs interact      # front, log, lightbox cycle, game, spec line, deep links
    node qa/gate.mjs honesty       # honesty lines on every piece, day log, front
    node qa/gate.mjs pieces        # multi-piece days and their navigation
    node qa/gate.mjs stack         # narrow-height stacks at the widths in GATE_STACK_WIDTHS
    node qa/gate.mjs all

The gate runs against **the tree it lives in**: `qa/gate.mjs` inside a site tree means that tree, so the same
command works on a checkout and on the copy that gets deployed. `GATE_ROOT` overrides it, which the mutation
harness uses to point at a throwaway copy. Screenshots and the JSON report go to `$GATE_OUT`, default
`<tmp>/gate-out`; nothing is written into the repo.

Narrowing is opt-in and it is a narrowing: `GATE_WIDTHS=390,1280` cuts the nine-width layout run down to two
widths and roughly halves the check count. If you quote a number, quote what ran - a 39-check run is not the
81-check gate.

## What it needs

* **puppeteer-core**, and a Chrome to drive. `npm i puppeteer-core`, and either have Chrome at
  `/usr/bin/google-chrome` or set `CHROME=/path/to/chrome`.
* **Python 3** with **Pillow** and **numpy** for the three pixel checkers the layout phase shells out to:
  `qa/herocheck.py`, `qa/navcheck.py`, `qa/herocheck_video.py`. They live beside the gate and are resolved
  relative to it, never from an absolute path.
* **node_modules must not be committed.** In a working tree where the package is installed somewhere else, a
  local `node_modules` symlink is fine and is the only local-only thing the gate relies on; it stays out of the
  repo.

The other checkers (`check-data.mjs`, `check-claims.mjs`, `check-demo-banner.mjs`, `check-faststart.mjs`,
`genworks.mjs`, `gen-lab-size.mjs`, `check-poster-foot.py`) are run by `publish.py` and need no browser.

## Mutations: the test of the tests

`mutate.sh <mode> <path> <old-file>` copies the tree, drops an OLD version of one file in, runs the gate and
asserts it **fails**. A check that cannot fail on the previous version of the file it guards is not a check.

    ./mutate.sh interact assets/js/site.js /tmp/old-site.js
    ./mutate.sh interact assets/css/site.css /tmp/old-site.css

Every new check gets one mutation. That is the whole policy; the harness is not a project.

## What the gate cannot see

The spec-work line check reads the DOM. It cannot see text baked into a card image, and its pass line says so.
When a rule is about pixels rather than markup, the check has to say which layer it read.
