# krisnaaroraa-cpu.github.io

The live site is at **https://krisnaaroraa-cpu.github.io/**

Raaghav Arora — video editor and 3D artist, Kanpur. Short-form edits, motion graphics and Blender 3D.

- `index.html` — the portfolio
- `assets/` — css, js, the work index (`assets/data/works.js`), media and the social preview image
- `web/` — five niche demo sites
- `teleprompter/`, `darkroom.html` — small tools
- `privacy.html`, `terms.html` — the privacy policy and terms pages for the Personal Video Uploader app, which Google's OAuth consent screen points at. They carry `noindex` and nothing on the portfolio links to them; they exist only so those URLs resolve. Do not move or delete them without updating the console first.

No build step. Push to `main` and GitHub Pages serves it.

## What is the site, and what is not

Everything at the root of this tree is the portfolio, served at https://krisnaaroraa-cpu.github.io/ and built and published from https://krisnaaroraa-cpu.github.io/. The paths that make up the site are:

- `index.html` and the pages it links: `racing/`, `teleprompter/`, `lab/timecode/`, `web/<slug>/` (the six demo sites).
- `assets/` — media, styles, scripts and the data the site reads: `assets/data/works.js` is the source of the work list, `assets/data/works.json` is generated from it, `days/` holds the archive.
- `MANIFEST.sha256` — the hash of every file in the tree.

`privacy.html` and `terms.html` are not part of the portfolio and nothing links to them from it. They are the Google API disclosure pages for a private YouTube upload app; they live on this host only because the OAuth consent screen needs public URLs to point at, and they are marked `noindex,nofollow` so they never surface in place of the portfolio.

The uploader app's own pages (`uploader/`, and the earlier copies of these two) were removed on 30 Dec 2026: nothing in the site referred to them. The two policy pages came back on 31 Dec 2026 for the consent screen, unlinked and noindex. There is no `uploader/` directory in this tree.

Not published: `days-pending/` (material, not product), `.surge/`, and the working scripts in this folder.

## Running the gate

`qa/gate-ledger.mjs` is the deploy gate. It opens the site in a real browser, so it needs one dependency and a Chrome to drive:

```sh
npm ci
CHROME_PATH=/usr/bin/google-chrome node qa/gate-ledger.mjs
```

`CHROME_PATH` is only needed when Chrome is somewhere unusual: `qa/chrome.mjs` also looks at `/usr/bin/google-chrome`, `/usr/bin/google-chrome-stable`, `/usr/bin/chromium`, `/usr/bin/chromium-browser` and the Playwright download, and if it finds none it says which paths it tried instead of failing inside a page that never opened. The gate is the only thing in this repo with a dependency; the site itself has no build step.

Units run two at a time by default (`--jobs N` for more, never more than the machine can take). `--status` prints the ledger and stops, `--only layout@390,interact` runs named units, `--fresh` ignores the ledger. An interrupted run picks up where it stopped, and a run that sees the tree change under it fails instead of mixing results from two trees.
