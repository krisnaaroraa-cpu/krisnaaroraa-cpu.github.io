/* ─────────────────────────────────────────────────────────────
   THE WORK — one entry per piece.
   Adding a piece: drop <slug>.mp4 + <slug>-poster.jpg (or <slug>.jpg)
   into assets/media/, then append an object to PIECES below.
   Nothing else on the site needs touching.
   ───────────────────────────────────────────────────────────── */
window.WORKS = {
  updated: "21 December 2026",
  reel: {
    src: "assets/media/reel.mp4",
    poster: "assets/media/reel-poster.jpg",
    meta: "REEL 2026 · 0:45 · CUT FROM THE PIECES BELOW"
  },
  pieces: [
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
      note: "Made for the I4C / Ministry of Home Affairs Cyber Suraksha Reel Making Competition 2026. Every frame is code-generated motion and every sound is synthesised: no stock footage, no third-party music, no logos. The scam script, the red flags and the helpline numbers are checked against the I4C / NCTAU advisory TAU/ADV/003, which is credited on screen. The competition result is not out; this is an entry, not client work.",
      tools: ["Python", "FFmpeg"],
      queued: "2026-12-21",
      honesty: "Made for the I4C Cyber Suraksha competition, not for a client: every frame code-generated, every sound synthesised.",
    },
    {
      id: "room-build", title: "Room Build", category: "3d", kind: "image",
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
      type: "site",
      url: "/web/shikshavira/",
      added: "2026-12-19",
      href: "web/shikshavira/", poster: "assets/media/web-shikshavira.jpg", ratio: "16:9",
      tools: ["HTML", "CSS", "JavaScript"],
      meta: "Demo website · JEE and NEET coaching · Kanpur",
      blurb: "A coaching institute site that sells the test series rather than a topper: batch sizes, the week hour by hour, how the Sunday paper is set and marked, and a diagnostic-test booking flow.",
      note: "Demo site, not client work. Shikshavira is an invented brand; the forms are mock-ups and do not send or book anything."
    },
    {
      id: "world-meridian", title: "MERIDIAN", category: "3d", kind: "site",
      type: "site",
      url: "/world/",
      added: "2026-12-23",
      href: "world/", poster: "assets/media/world.jpg", ratio: "16:9",
      tools: ["JavaScript", "three.js"],
      meta: "Open world · a city, a car, and somewhere to be · keyboard and mouse",
      blurb: "A city you can drive: one grid of streets, a car, jobs to run and a circuit to lap. Walk to the marker, take the job, drive it, get paid.",
      note: "Built in code with three.js: the city, the car and the people are geometry and materials, not photographs or stock, and every shop sign is an invented business. Runs in the browser on keyboard and mouse, nothing to download, and no score is kept.",
      honesty: "Built in code with three.js: no photographs, no stock, invented businesses on every sign."
    }
  ]
};
