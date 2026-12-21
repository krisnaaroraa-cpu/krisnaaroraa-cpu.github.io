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
      id: "digital-arrest", title: "Digital Arrest", category: "motion", kind: "video",
      type: "video",
      url: "/assets/media/cyber-safe-reel.mp4",
      added: "2026-12-21",
      src: "assets/media/cyber-safe-reel.mp4", poster: "assets/media/cyber-safe-reel-poster.jpg", ratio: "9:16",
      meta: "Motion · kinetic type and sound design · 1:10 · vertical · sound",
      blurb: "A video call from an unknown number, a drugs parcel in your name, two lakh demanded on the spot. The reel walks the digital arrest scam, then the four red flags, the facts, and what to do instead.",
      note: "Made for the I4C / Ministry of Home Affairs Cyber Suraksha Reel Making Competition 2026. Every frame is code-generated motion and every sound is synthesised: no stock footage, no third-party music, no logos. The scam script, the red flags and the helpline numbers are checked against the I4C / NCTAU advisory TAU/ADV/003, which is credited on screen. The competition result is not out; this is an entry, not client work.",
      tools: ["Python", "FFmpeg"],
      queued: "2026-12-21"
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
    }
  ]
};
