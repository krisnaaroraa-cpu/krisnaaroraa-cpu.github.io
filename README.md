# krisnaaroraa-cpu.github.io

The live site is at **https://krisnaaroraa-cpu.github.io/**

Raaghav Arora — video editor and 3D artist, Kanpur. Short-form edits, motion graphics and Blender 3D.

- `index.html` — the portfolio
- `assets/` — css, js, the work index (`assets/data/works.js`), media and the social preview image
- `web/` — five niche demo sites
- `teleprompter/`, `darkroom.html` — small tools
- `privacy.html`, `terms.html`, `uploader/` — pages for the Personal Video Uploader app, which Google's OAuth consent screen points at. Do not move or delete these without updating the console first.

No build step. Push to `main` and GitHub Pages serves it.

## What is the site, and what is not

Everything at the root of this tree is the portfolio, served at https://krisnaaroraa-cpu.github.io/ and built and published from https://krisnaaroraa-cpu.github.io/. The paths that make up the site are:

- `index.html` and the pages it links: `privacy.html`, `terms.html`, `racing/`, `teleprompter/`, `lab/timecode/`, `web/<slug>/` (the six demo sites), `uploader/`.
- `assets/` — media, styles, scripts and the data the site reads: `assets/data/works.js` is the source of the work list, `assets/data/works.json` is generated from it, `days/` holds the archive.
- `MANIFEST.sha256` — the hash of every file in the tree.

`uploader/index.html` is not part of the portfolio and is not linked from it. It is the Google API disclosure page for a private YouTube upload app; it lives on this host only because the app needs a public URL to point at.

Not published: `days-pending/` (material, not product), `.surge/`, and the working scripts in this folder.
