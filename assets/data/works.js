/* ─────────────────────────────────────────────────────────────
   THE WORK — one entry per piece.
   Adding a piece: drop <slug>.mp4 + <slug>-poster.jpg (or <slug>.jpg)
   into assets/media/, then append an object to PIECES below.
   Nothing else on the site needs touching.
   ───────────────────────────────────────────────────────────── */
window.WORKS = {
  updated: "25 December 2026",
  reel: {
    src: "assets/media/reel.mp4",
    poster: "assets/media/reel-poster.jpg",
    meta: "REEL 2026 · 0:45 · CUT FROM THE PIECES BELOW"
  },
  pieces: [
    {
      id: "carrier", title: "CARRIER", category: "motion", kind: "video",
      type: "video",
      url: "/assets/media/carrier-9x16.mp4",
      added: "2026-12-27",
      src: "assets/media/carrier-9x16.mp4", poster: "assets/media/carrier-poster.jpg",
      cardPoster: "assets/media/carrier-card.jpg", cardRatio: "1080:584", ratio: "9:16",
      meta: "Motion \u00b7 signal study \u00b7 0:24 \u00b7 vertical \u00b7 sound",
      cardLabel: "Spec work \u00b7 signal study",
      blurb: "A carrier signal locks, tears, chroma-splits, collapses to a single scanline and re-locks. Five full-frame compositions in twenty-four seconds, drawn frame by frame in code.",
      note: "Spec work for no client: an invented transmission study. The tube, the scanlines, the chroma separation and the tear are drawn in code rather than shot or filtered, and every sound is synthesised. Three shapes render natively from one source: 9:16, 4:5 and 16:9.",
      honesty: "Spec work. No client, no brief, no campaign. Every frame and every sound is generated in code; the only third-party asset is the Archivo Black typeface (SIL Open Font License 1.1).",
      tools: ["Python", "NumPy", "Pillow", "FFmpeg"],
      set: [
        { label: "9:16 \u00b7 1080x1920", src: "/assets/media/carrier-9x16.mp4", poster: "assets/media/carrier-poster.jpg", meta: "Signal study \u00b7 0:24 \u00b7 1080x1920 \u00b7 sound" },
        { label: "4:5 \u00b7 1080x1350", src: "/assets/media/carrier-4x5.mp4", poster: "assets/media/carrier-4x5-poster.jpg", meta: "Signal study \u00b7 0:24 \u00b7 1080x1350 \u00b7 sound" },
        { label: "16:9 \u00b7 1920x1080", src: "/assets/media/carrier-16x9.mp4", poster: "assets/media/carrier-16x9-poster.jpg", meta: "Signal study \u00b7 0:24 \u00b7 1920x1080 \u00b7 sound" }
      ]
    },
    {
      id: "spec-neel", title: "NEEL", category: "motion", kind: "video",
      type: "video",
      url: "/assets/media/spec-neel.mp4",
      added: "2026-12-26",
      src: "assets/media/spec-neel.mp4", poster: "assets/media/spec-neel-poster.jpg",
      cardPoster: "assets/media/spec-neel-card.jpg", cardRatio: "1080:584", ratio: "9:16",
      meta: "Spec ad \u00b7 invented brand \u00b7 0:30 \u00b7 vertical \u00b7 sound \u00b7 with 0:06 bumper",
      cardLabel: "Spec work \u00b7 invented brand",
      blurb: "One invented ink house, delivered as a set: a thirty-second ad, a six-second bumper and a poster, all from the same look and the same rule.",
      note: "An ink brand that does not exist, made as a set rather than a single film, because a set is what a buyer actually asks for. Every frame is computed in code - the paper's tooth and fibre, the ink's bloom, its wet edge and its wicking are generated, not photographed - and the sound is synthesised. The ad runs thirty seconds with no cuts: the ink's rim advances the whole time and the type fades up through the paper on its own beats. The bumper is the same bloom at speed, six seconds, no copy. The poster is the same frame, composed for the card rather than cropped from it. It ends on its own honesty line.",
      honesty: "Spec work. Neel is an invented brand; this set was made for this piece. Every frame and every sound is generated in code.",
      tools: ["Python", "Pillow", "FFmpeg"],
      set: [
        { label: "0:30 \u00b7 the ad", src: "/assets/media/spec-neel.mp4", poster: "assets/media/spec-neel-poster.jpg", meta: "Spec ad \u00b7 invented brand \u00b7 0:30 \u00b7 vertical \u00b7 sound" },
        { label: "0:06 \u00b7 the bumper", src: "/assets/media/spec-neel-bumper.mp4", poster: "assets/media/spec-neel-poster.jpg", meta: "Bumper \u00b7 invented brand \u00b7 0:06 \u00b7 vertical \u00b7 sound" },
        { label: "The poster", src: "/assets/media/spec-neel-poster.jpg", poster: "assets/media/spec-neel-poster.jpg", meta: "Poster \u00b7 invented brand \u00b7 1080x1920" }
      ]
    },
    {
      id: "spec-bhor", title: "BHOR", category: "motion", kind: "video",
      chipCorner: "br",
      type: "video",
      url: "/assets/media/spec-bhor.mp4",
      added: "2026-12-25",
      src: "assets/media/spec-bhor.mp4", poster: "assets/media/spec-bhor-poster.jpg",
      cardPoster: "assets/media/spec-bhor-card.jpg", cardRatio: "1080:584", ratio: "9:16",
      meta: "Spec ad \u00b7 invented brand \u00b7 0:30 \u00b7 vertical \u00b7 sound",
      blurb: "Thirty seconds, vertical, for a speaker brand that does not exist: a product turning, one line of copy and a cut built around the object.",
      note: "A spec ad made end to end here. The product is his own Blender render of a portable speaker; the brand, the copy, the edit and the score were made for this piece. The product footage is a turntable re-rendered from his own Blender file; the type, the compositing and the sound were made here - no stock footage, no library track, no client material. It ends on its own honesty card so nothing in it can be read as a client job.",
      honesty: "Spec work. Bhor is an invented brand and this is not a client campaign. The product render is his own.",
      tools: ["Blender", "Python", "Pillow", "FFmpeg"]
    },
    {
      id: "spec-study02", title: "STUDY 02", category: "motion", kind: "video",
      chipCorner: "br",
      type: "video",
      url: "/assets/media/spec-study02.mp4",
      added: "2026-12-25",
      src: "assets/media/spec-study02.mp4", poster: "assets/media/spec-study02-poster.jpg",
      cardPoster: "assets/media/spec-study02-card.jpg", cardRatio: "1080:584", ratio: "9:16",
      meta: "Spec ad \u00b7 title sequence \u00b7 0:30 \u00b7 vertical \u00b7 sound",
      blurb: "The motion one: a title sequence study built around his own SPILL piece - one shot, no cuts.",
      note: "Second of the two spec ads, and the one with no invented brand on it. The footage is his own SPILL piece, played muted inside the frame; the copy, the timing and the score are made for this piece. It is filed as a study rather than a campaign because there is no client behind it and nothing invented in front of it. Written to show the thing a still cannot: that the work moves.",
      honesty: "Spec work. No client. The footage is his own SPILL piece, not client material.",
      tools: ["Python", "Pillow", "FFmpeg"]
    },
    {
      id: "stack", title: "STACK", category: "3d", kind: "video",
      type: "video",
      url: "/assets/media/stack30-web.mp4",
      added: "2026-12-25",
      src: "assets/media/stack30-web.mp4", poster: "assets/media/stack30-poster.jpg",
      cardPoster: "assets/media/stack30-thumb.jpg", cardRatio: "1080:584", ratio: "4:5",
      meta: "3D · stacked stone type · 0:15 · vertical · sound",
      blurb: "Twenty-two stone blocks fall into a stack and the tower bends under its own weight; when it settles, the name cut through the top block is what the frame closes on.",
      note: "Twenty-two bevelled blocks drop one at a time and build a tower that does not want to stand: it leans, shears and comes back. The name is cut through the top block and stays readable as the stack moves under it. Everything in the frame is procedural geometry built in a Python script inside Blender, with a noise-and-Voronoi stone shader and three placed lights; nothing imported, no scanned model, no image textures, no HDRIs. Rendered in Cycles at 1080 by 1350, three native shapes from the one scene. The sound is synthesised sample by sample in Python: an impact timed to each block's settle, a grind under the shear, and one hit at 13.2 s on the frame the name lands.",
      honesty: "Modelled, lit and rendered in Blender for this portfolio, not client work. Every sound synthesised rather than recorded.",
      tools: ["Blender"]
    },
    {
      id: "slate-thirty", title: "SLATE", category: "motion", kind: "video",
      type: "video",
      url: "/assets/media/slate30-web.mp4",
      added: "2026-12-24",
      src: "assets/media/slate30-web.mp4", poster: "assets/media/slate30-poster.jpg",
      cardPoster: "assets/media/slate30-card.jpg", cardRatio: "1080:584", ratio: "4:5",
      meta: "Motion · carved and gilded type · 0:30 · vertical · sound",
      blurb: "Carved and gilded in code - a name cut into stone, then filled with gold. Built from code, not stock or a template.",
      note: "A stone slab takes a chisel for thirteen seconds: the letters are cut in, the upper wall of each groove falls into shadow while the lower wall catches the raking light. Then the second act - gold sweeps through the cuts and the name turns to metal. One continuous shot, no cuts, 24 fps. Every frame is generated in code: the stone is fractal noise, the carve is a moving threshold on a diagonal field, the gild is a second sweep that only fills what has already been cut. The score is synthesised in code too - a strike, chisel ticks that follow the cut, and a struck chord when the gold lands. Exported in three shapes from the same source: 1080x1350 site master, 1080x1920 and 1920x1080.",
      honesty: "Every frame generated in code from seeded noise and a typeface, and the score synthesised in code. The only third-party asset is the Archivo Black typeface (SIL OFL).",
      tools: ["Python", "NumPy", "Pillow", "FFmpeg"]
    },
    {
      id: "the-room-remembers", title: "The Room Remembers", category: "3d", kind: "video",
      type: "video",
      url: "/assets/media/the-room-remembers.mp4",
      added: "2026-12-22",
      src: "assets/media/the-room-remembers.mp4", poster: "assets/media/the-room-remembers-poster.png",
      cardPoster: "assets/media/the-room-remembers-thumb.png", ratio: "16:9",
      meta: "3D · silhouette short · 0:35 · 16:9 · silent",
      blurb: "A one-take silhouette short: one window, one practical, held exposure. A lamp clicks on an empty chair, a man enters and sits, and the shadows form a second seated shape beside him.",
      note: "A Blender short made for this showreel. One take, one room, one window and one practical, held exposure. Rendered and shipped ungraded: no colour correction, no brightening for the web, no grade of any kind. Silent, and nothing stock, nothing third-party, no client material.",
      honesty: "A Blender short, one take, shipped ungraded: no colour correction, no brightening.",
      tools: ["Blender"]
    },
    {
      id: "fold-thirty", title: "FOLD / THIRTY", category: "3d", kind: "video",
      held: "hide",
      type: "video",
      url: "/assets/media/fold30-web.mp4",
      added: "2026-12-22",
      src: "assets/media/fold30-web.mp4", poster: "assets/media/fold30-poster.jpg",
      cardPoster: "assets/media/fold30-thumb.jpg", ratio: "4:5",
      meta: "3D · design study · 0:30 · vertical · sound",
      blurb: "A steel plate stands in a dark room and folds open along a single seam. The light travels down the face as it moves, and the name comes up under it.",
      note: "A 3D design study made for this portfolio: not client work, not a commission. One continuous shot, modelled and rendered in 3D, 1080 by 1350 at 24 frames a second: a steel plate in a dark room folds open along one seam and takes his name. No footage, no stock, no found type.",
      honesty: "Modelled and rendered in 3D. Made for this portfolio, not client work.",
      tools: []
    },
    {
      id: "spill-thirty", title: "SPILL", category: "motion", kind: "video",
      type: "video",
      url: "/assets/media/spill-thirty.mp4",
      added: "2026-12-21",
      src: "assets/media/spill-thirty.mp4", poster: "assets/media/spill-thirty-poster.jpg", ratio: "4:5",
      meta: "Motion · embossed type, light and sound · 0:30 · vertical · sound",
      blurb: "SPILL cut into a ridged wall, lit by a band of light that travels across it. The word sags, runs down the wall and stops being a word, and the same ridges then resolve into RAAGHAV ARORA.",
      note: "One continuous shot, no cuts. Every frame drawn in code, every sound synthesised: no stock footage, no third-party music, no logos. Score and grade by him.",
      honesty: "Every frame drawn in code. Every sound synthesised.",
      cardLabel: "Every frame drawn in code \u00b7 every sound synthesised",
      tools: ["Python", "FFmpeg"]
    },
    {
      id: "weight-thirty", title: "WEIGHT", category: "motion", kind: "video",
      type: "video",
      url: "/assets/media/weight-thirty.mp4",
      added: "2026-12-21",
      src: "assets/media/weight-thirty.mp4", poster: "assets/media/weight-thirty-poster.jpg", ratio: "4:5",
      meta: "Motion · light, tension and sound · 0:30 · vertical · sound",
      blurb: "A weight lands on a taut sheet and leaves. The impression keeps spreading after it is gone, the creases run out to the edges, and what is left is the dent: off centre, held, and not put right.",
      note: "One continuous shot, no cuts. Every frame drawn in code, every sound synthesised: no stock footage, no third-party music, no logos. The name arrives as a credit after the material has stopped moving. Score and grade by him.",
      honesty: "Every frame drawn in code. Every sound synthesised.",
      tools: ["Python", "FFmpeg"]
    },
    {
      id: "digital-arrest", title: "Digital Arrest", category: "motion", kind: "video",
      type: "video",
      url: "/assets/media/cyber-safe-reel.mp4",
      added: "2026-12-21",
      src: "assets/media/cyber-safe-reel.mp4", poster: "assets/media/cyber-safe-reel-poster.jpg", ratio: "9:16",
      meta: "Motion · kinetic type and sound design · 1:10 · vertical · sound",
      blurb: "A video call from an unknown number, a drugs parcel in your name, two lakh demanded on the spot. The reel walks the digital arrest scam, then the four red flags, the facts, and what to do instead.",
      note: "A cyber-safety short made for the I4C Cyber Suraksha reel competition 2026, which could not be entered: no submission route was ever confirmed and the organisers never answered. Every frame is code-generated motion, the narration is AI, and the scam call is a re-enactment, not real footage. The scam script, the red flags and the helpline numbers are checked against the I4C / NCTAU advisory TAU/ADV/003, which is credited on screen. Not client work, and it won nothing.",
      tools: ["Python", "FFmpeg"],
      queued: "2026-12-21",
      honesty: "Every frame drawn in code. AI narration. The scam call is a re-enactment, not real footage.",
    },
    {
      id: "room-build", title: "Room Build", category: "3d", kind: "image",
      held: "hide",
      type: "image", url: "/assets/media/room-build.jpg",
      added: "2026-12-18",
      src: "assets/media/room-build.jpg", poster: "assets/media/room-build.jpg", ratio: "596:364",
      meta: "3D · Blender interior, modelled and lit",
      blurb: "A living room built from an empty file: walls, furniture, cloth and the light that falls across them, modelled and lit in Blender.",
      note: "Modelled, textured and lit in Blender. The still is the finished scene captured from the working view with the editor chrome cropped away; a clean render out of the scene is still to come.",
      tools: ["Blender"],
      honesty: "Modelled and lit in Blender for this portfolio.",
    },
    {
      id: "web-lohavira", title: "Lohavira", category: "web", kind: "site",
      held: "hide",
      type: "site",
      url: "/web/lohavira/",
      added: "2026-12-18",
      href: "web/lohavira/", poster: "assets/media/web-lohavira.jpg", ratio: "16:9",
      tools: ["HTML", "CSS", "JavaScript"],
      meta: "Demo website · strength studio · Kanpur",
      blurb: "A strength and conditioning studio site: programmes, timetable, coaches and a free-trial sign-up flow, with a motion layer that reacts to scroll.",
      note: "Demo site, not client work. Lohavira is an invented brand; the forms are mock-ups and do not send or book anything."
    },
    {
      id: "web-bhunno", title: "Bhunno", category: "web", kind: "site",
      held: "hide",
      type: "site",
      url: "/web/bhunno/",
      added: "2026-12-18",
      href: "web/bhunno/", poster: "assets/media/web-bhunno.jpg", ratio: "16:9",
      tools: ["HTML", "CSS", "JavaScript"],
      meta: "Demo website · restaurant & terrace · Kanpur",
      blurb: "A restaurant and terrace site built around the menu, private dining and table requests, with a warm room-at-night palette.",
      note: "Demo site, not client work. Bhunno is an invented brand; the forms are mock-ups and do not send or book anything."
    },
    {
      id: "web-aalind", title: "Aalind Studio", category: "web", kind: "site",
      held: "hide",
      type: "site",
      url: "/web/aalind-studio/",
      added: "2026-12-18",
      href: "web/aalind-studio/", poster: "assets/media/web-aalind.jpg", ratio: "16:9",
      tools: ["HTML", "CSS", "JavaScript"],
      meta: "Demo website · architecture & interiors · Kanpur",
      blurb: "An architecture and interiors site built around a project gallery and a four-stage process, with a bone and cobalt palette.",
      note: "Demo site, not client work. Aalind Studio is an invented brand; the forms are mock-ups and do not send or book anything."
    },
    {
      id: "web-chhaon", title: "Chhaon", category: "web", kind: "site",
      held: "hide",
      type: "site",
      url: "/web/chhaon/",
      added: "2026-12-18",
      href: "web/chhaon/", poster: "assets/media/web-chhaon.jpg", ratio: "16:9",
      tools: ["HTML", "CSS", "JavaScript"],
      meta: "Demo website · car & two-wheeler detailing · Kanpur",
      blurb: "A detailing site with an interactive paint comparison, priced packages and a vehicle enquiry form, built to sell a premium service in one scroll.",
      note: "Demo site, not client work. Chhaon is an invented brand; the forms are mock-ups and do not send or book anything."
    },
    {
      id: "web-shwetdant", title: "Shwetdant", category: "web", kind: "site",
      held: "hide",
      type: "site",
      url: "/web/shwetdant/",
      added: "2026-12-20",
      href: "web/shwetdant/", poster: "assets/media/web-shwetdant.jpg", ratio: "16:9",
      meta: "Web · dental studio · single file, no framework",
      blurb: "A dental studio site built around the two things patients actually want answered: will it hurt, and what will it cost. Prices on the page, four steps of a visit, and a list of what the practice does not do.",
      note: "Original build: designed and coded by Raaghav Arora for this portfolio. Invented brand for a demo; no client, no brief, no campaign. Stock photographs from Pexels, licensed for reuse, inlined as base64 and labelled as stock on the page.",
      tools: ["HTML", "CSS", "Python", "Pillow"]
    },
    {
      id: "web-shikshavira", title: "Shikshavira", category: "web", kind: "site",
      held: "hide",
      type: "site",
      url: "/web/shikshavira/",
      added: "2026-12-19",
      href: "web/shikshavira/", poster: "assets/media/web-shikshavira.jpg", ratio: "16:9",
      tools: ["HTML", "CSS", "JavaScript"],
      meta: "Demo website · JEE and NEET coaching · Kanpur",
      blurb: "A coaching institute site that sells the test series rather than a topper: batch sizes, the week hour by hour, how the Sunday paper is set and marked, and a diagnostic-test booking flow.",
      note: "Demo site, not client work. Shikshavira is an invented brand; the forms are mock-ups and do not send or book anything."
    }
  ]
};
