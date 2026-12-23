# Work data for the 3D city

`works.json` is the portfolio's work list, generated from `works.js` (the file the site itself renders from). The city reads this so billboards, screens and drive-up playback never drift from the site.

Rebuild it after adding a piece:

```bash
node gen-works.js   # regenerates works.json from works.js
```

## Shape

```json
{
  "generated": "2026-12-18",
  "site": "https://krisnaaroraa-cpu.github.io/",
  "count": 25,
  "categories": ["edit", "motion", "3d", "web"],
  "counts": { "edit": 13, "motion": 2, "3d": 10 },
  "pieces": [ /* newest first */ ]
}
```

Each piece:

| field | meaning |
| --- | --- |
| `id` | stable slug, never reused (`kadak`, `the-drop`, `armillary`) |
| `title` | as printed on the site, including any "(spec ad)" label |
| `category` | `edit` \| `motion` \| `3d` \| `web` |
| `kind` | `video` \| `image` \| `site` |
| `ratio` | `9:16`, `4:5`, `16:9`, `16:10`, `3:2` |
| `aspect` | the same ratio as a number (width / height) |
| `src` | absolute URL of the playable media (mp4 or image) |
| `poster` | absolute URL of the still to show before play |
| `meta` | one line under the title (type, length, orientation) |
| `blurb` | two or three sentences of description |
| `note` | caveat that must be shown wherever the piece is shown (spec ad, stock footage, illustrative data); empty string when there is none |
| `tools` | software credits |
| `featured` | appears in the site's featured band |
| `anchor` / `openUrl` | deep link that opens this piece on the site (`#piece-<id>`) |

## Rules the city must keep

- **Always render `note`** next to any billboard that shows that piece. The spec ad and the illustrative-data pieces are labelled on the site and must stay labelled in the world.
- Video is 720-wide, vertical or wide as the ratio says; loop with `muted` until the viewer drives up, then play with sound only if the visitor has interacted.
- Keep the billboard's own frame ratio to `aspect`, and use `poster` as the pre-play frame.
- Nothing here is client work except the campaign cuts, which say so in `note`. Do not invent client names.

## Adding a piece

Add it to the top of `pieces` in `assets/data/works.js`, drop the media in `assets/media/`, run `node gen-works.js`. The site's grid, filters, counts and this file all follow.
