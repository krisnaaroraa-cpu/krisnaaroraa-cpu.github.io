/* ─────────────────────────────────────────────────────────────
   THE WORK — one entry per piece.
   Adding a piece: drop <slug>.mp4 + <slug>-poster.jpg (or <slug>.jpg)
   into assets/media/, then append an object to PIECES below.
   Nothing else on the site needs touching.
   ───────────────────────────────────────────────────────────── */
window.WORKS = {
  updated: "18 December 2026",
  reel: {
    src: "assets/media/reel.mp4",
    poster: "assets/media/reel-poster.jpg",
    meta: "REEL 2026 · 0:45 · CUT FROM THE PIECES BELOW"
  },
  pieces: [
    {
      id: "whole-symphony", title: "Whole Symphony", category: "motion", kind: "video",
      src: "assets/media/whole-symphony.mp4", poster: "assets/media/whole-symphony-poster.jpg", ratio: "9:16",
      meta: "Motion · built in code · 0:20 · vertical · sound",
      blurb: "He sits on the counter doing nothing at all, and then the coil goes orange and the whole body starts to hum. By the time the steam finds the spout he is not a kettle any more, he is an orchestra with a lid.",
      note: "Built from scratch: every frame drawn in Python, no footage of his, nothing from a client, nothing from a campaign. The kettle is a silhouette drawn by hand as one outline, with the lid, handle and spout keyed to it. Bubbles, steam and the water line are drawn, not filmed. Sound is synthesised: room tone, the coil switching on, bubbles coming up to the boil, the lid rattling, the whistle into steam. Nothing here is measured or filmed, it is all built.",
      tools: ["Python 3", "Pillow", "NumPy", "FFmpeg"],
      queued: "2026-12-20",
      cardPoster: "assets/media/whole-symphony-card.jpg"
    },
    {
      id: "perfect-ten", title: "A Perfect Ten", category: "motion", kind: "video",
      src: "assets/media/perfect-ten.mp4", poster: "assets/media/perfect-ten-poster.jpg", ratio: "9:16",
      meta: "Motion · built in code · 0:20 · vertical · sound",
      blurb: "A penguin commits to the dive of its life, and two seals hold up the scores. Paper ice, paper water, paper judges.",
      note: "Original build in code: Python and Pillow paper cut-outs with synthesised audio. Nothing stock and nothing from the Drive; the Drive clip was a design reference only.",
      tools: ["Python", "Pillow", "FFmpeg"],
      queued: "2027-01-08",
      cardPoster: "assets/media/perfect-ten-card.jpg"
    },
    {
      id: "high-volume", title: "High Volume", category: "edit", kind: "video",
      src: "assets/media/high-volume.mp4", poster: "assets/media/high-volume-poster.jpg", ratio: "9:16",
      meta: "Lyric cut · word-by-word captions · 0:12 · vertical",
      blurb: "His lyric cut with word-by-word captions over Donn Perignon footage.",
      note: "Edit, captions and type by Raaghav Arora, cut in Python and FFmpeg. The footage belongs to Donn Perignon. Re-presented at true size from a 576x1024 render, so the picture is upscaled rather than native 1080 detail.",
      tools: ["Python", "FFmpeg"],
      queued: "2026-12-19",
      cardPoster: "assets/media/high-volume-card.jpg"
    },
    {
      id: "apex", title: "Apex", category: "logo", kind: "video",
      src: "assets/media/apex.mp4", poster: "assets/media/apex-poster.jpg", ratio: "9:16",
      meta: "Logo animation · invented mark · 0:07 · vertical · sound",
      blurb: "Two strips swing in, the crossbar snaps, the cap drops into the apex. Then the frame stamps down and the mark locks up as an icon. Cut paper, layered, nothing printed.",
      note: "The mark is invented for this piece: it is not a client's logo and not his existing one, so nothing here claims a real brand. Every shape is drawn in code: two paper legs, an orange crossbar, a cap, and a rounded frame, each with a torn edge, paper grain and a hard offset shadow on a deep green field. No footage, no stock, no foundry type. Sound is synthesised: two paper whooshes, a click and low thump on the crossbar, a tick for the cap, a thud and a short metal ring for the frame, then a warm chord and a light shimmer as the highlight crosses the mark.",
      tools: ["Python 3", "Pillow", "NumPy", "FFmpeg"],
      queued: "2027-01-07"
    },
    {
      id: "one-more-hour", title: "One More Hour", category: "motion", kind: "video",
      src: "assets/media/one-more-hour.mp4", poster: "assets/media/one-more-hour-poster.jpg", ratio: "9:16",
      meta: "Motion · built in code · 0:20 · vertical · sound",
      blurb: "The room gives up on the day and the only thing still working is one small flame. It leans, it steadies, and it keeps the hour for itself.",
      note: "Built from scratch: every frame drawn in Python, nothing of his, no client or campaign material. The candle, wick, flame and saucer are drawn shapes on paper texture; the light on the wall is a drawn glow, not a real light. Sound is synthesised: a quiet dark room, a match scrape and flare, the wick catching, the flame breathing, a low warm chord underneath. Nothing measured or filmed.",
      tools: ["Python 3", "Pillow", "NumPy", "FFmpeg"],
      queued: "2027-01-06",
      cardPoster: "assets/media/one-more-hour-card.jpg"
    },
    {
      id: "air-support", title: "Air Support", category: "motion", kind: "video",
      src: "assets/media/air-support.mp4", poster: "assets/media/air-support-poster.jpg", ratio: "9:16",
      meta: "Motion · built in code · 0:20 · vertical · sound",
      blurb: "He sits on the desk all afternoon with his blades folded, doing nothing but holding the light. One click and he becomes the only thing in the room that is actually working.",
      note: "Built from scratch: every frame drawn in Python, nothing of his, no client or campaign material. The fan is a silhouette drawn by hand (cage, blades, foot), the face is on the hub. Blades are drawn at successive angles so the turn reads as paper motion, not a filmed fan. Sound is synthesised: room tone, the switch clicking twice, a motor climbing in pitch, air through the cage, the cage shivering when the head swings. Nothing measured or filmed, it is all built.",
      tools: ["Python 3", "Pillow", "NumPy", "FFmpeg"],
      queued: "2027-01-05",
      cardPoster: "assets/media/air-support-card.jpg"
    },
    {
      id: "kadak", title: "Kadak (spec ad)", category: "edit", kind: "video",
      src: "assets/media/kadak.mp4", poster: "assets/media/kadak-poster.jpg",
      ratio: "9:16", tools: ["Python", "ffmpeg"],
      meta: "Spec ad · invented brand · 0:21 · vertical",
      blurb: "A 21-second spec ad for an espresso bar that does not exist: pour, pull and beans cut to a hard beat, kinetic captions, warm filmic grade, original score and sound design. Made as a sample, not for a client.",
      note: "Kadak is an invented brand made up for this sample, not a client. Footage is free-licence stock; the cut, captions, grade, transitions and all sound are mine.",
      cardPoster: "assets/media/kadak-card.jpg"
    },
    {
      id: "signal-loss", title: "Signal Loss", category: "motion", kind: "video",
      src: "assets/media/signal-loss.mp4", poster: "assets/media/signal-loss-poster.jpg",
      ratio: "9:16", featured: true,
      meta: "Motion design · instrument study · 0:20 · vertical",
      blurb: "A sonar study. Concentric range rings and a sweep, with the readouts a machine would show while it loses a lock: frame, depth, loss, all ticking under the type. Single words land on the beat until the end card.",
      note: "Original build, not client work: the corridor, the ring tunnel, the grid floor, the fog, the dust, the type stack and the signal equaliser were all generated in code, one frame at a time, and the 128 bpm score was synthesised from oscillators and noise rather than sampled. The only third-party elements are two open-licence typefaces, Anton and JetBrains Mono. No stock footage, no third-party models, no downloaded textures, no HDRI.",
      cardPoster: "assets/media/signal-loss-card.jpg"
    },
    {
      id: "one-job", title: "One Job", category: "motion", kind: "video",
      src: "assets/media/one-job.mp4", poster: "assets/media/one-job-poster.jpg",
      ratio: "9:16", featured: true,
      meta: "Motion · paper collage · 0:24 · vertical · sound",
      blurb: "A clockmaker's cicada gets the one gear it was missing, and its wings open on the new tick. Paper cut-outs, brass and bench dust, built frame by frame.",
      note: "Original build, not client work: the paper cut-outs, the bench, the lamp, the cicada, the gears and the wings were all generated in code, with synthesised sound. No stock footage, no third-party assets, no scanned textures.",
      cardPoster: "assets/media/one-job-card.jpg"
    },
    {
      id: "cut-clean", title: "Cut Clean", category: "motion", kind: "video",
      src: "assets/media/cut-clean.mp4", poster: "assets/media/cut-clean-poster.jpg",
      ratio: "9:16",
      meta: "Motion · paper collage · 0:22 · vertical · sound",
      blurb: "A bar of lavender soap loses its plain face to a knife, and the shavings fall as a carved scallop opens. Paper cut-outs on a work bench, built frame by frame.",
      note: "Original build, not client work: every element, the slab, the bar, the knife, the hand, the shavings and the carved scallop, was generated in code, and the sound is synthesised rather than recorded. The reference was one of his own Drive clips, used as a design reference only, and nothing from it appears. No stock footage, no third-party assets.",
      cardPoster: "assets/media/cut-clean-card.jpg"
    },
    {
      id: "kadak-bottle", title: "Kadak Bottle", category: "3d", kind: "image",
      src: "assets/media/kadak-bottle.jpg", ratio: "4:5", featured: true,
      tools: ["Blender", "Cycles", "Python"],
      meta: "Product visualisation · Blender · still",
      blurb: "The Kadak cold brew bottle as a product hero: glass and liquid with real wall thickness, a printed label built as a curved mesh with true UVs, wet asphalt with puddles, scattered beans, one warm back light and a cool edge.",
      note: "Everything in the shot was modelled, textured and lit here. It also replaces the stock insert in the Kadak ad."
    },
    /* ── featured ─────────────────────────────────────────── */
    {
      id: "roblox", title: "Cursed Voyage", category: "edit", kind: "video",
      src: "assets/media/roblox.mp4", poster: "assets/media/roblox-poster.jpg",
      ratio: "9:16", featured: true, tools: ["Premiere Pro", "After Effects"],
      meta: "Roblox campaign footage · captions & type · 0:09 · vertical · not a commissioned job",
      blurb: "A nine-second vertical cut built on supplied Roblox campaign footage: the hook lands in the first frame, captions punch with the action, and the payoff is held for exactly as long as it needs.",
      note: "Cut from supplied campaign footage for a per-view clipping programme. Not a commissioned job. The footage was supplied by the campaign; the edit, captions, sound and motion are mine.",
      breakdown: {
        type: "strip", src: "assets/media/strip-roblox.jpg",
        caption: "Six frames from the cut: hook, caption hit, punch-in, payoff."
      },
      cardPoster: "assets/media/roblox-card.jpg"
    },
    {
      id: "windmill", title: "Windmill River", category: "3d", kind: "image",
      src: "assets/media/windmill.jpg", ratio: "3:2", tools: ["Blender"],
      meta: "His render · Blender, AI-assisted build · low-poly diorama",
      blurb: "A low-poly island with a windmill and a river running through it: 157 mesh objects, 2,840 triangles, flat-colour materials, lit and rendered in Blender.",
      note: "His render, made in an AI-assisted Blender build; original geometry, flat-colour materials, no downloaded models or textures; a study, not a built client project. From his Blender portfolio folder of 14 Dec. A low-poly diorama: 157 mesh objects, 2,840 triangles, flat-colour materials. His own README calls it environment art, not a playable game, and notes there is no UV or texture baking, rigging or engine setup. No third-party assets are used, so none are credited."
    },
    {
      id: "speaker", title: "Retro Speaker", category: "3d", kind: "image",
      src: "assets/media/speaker.jpg", ratio: "3:2", tools: ["Blender"],
      meta: "His render · Blender 4.05 · product render",
      blurb: "A catalogue-style product render of a retro speaker, rendered in Blender 4.05 from his own scene file.",
      note: "His render, made in an AI-assisted Blender build; original geometry, flat-colour materials, no downloaded models or textures; a study, not a built client project. From the same folder, with front and rear renders and the source scene in Blender 4.05. Original scene, and no third-party assets are recorded anywhere in the file."
    },
    {
      id: "bust", title: "Character Bust", category: "3d", kind: "image",
      src: "assets/media/bust.jpg", ratio: "16:9", tools: ["Blender"],
      meta: "His render · Blender 4.3.2 · stylized character study",
      blurb: "A stylised low-poly bust, surfaces authored from scratch with scripted mesh building. Unrigged and not animation-ready; the portable file carries flat-colour textures rather than painted skin.",
      note: "His render, made in an AI-assisted Blender build; original geometry, flat-colour materials, no downloaded models or textures; a study, not a built client project. From a documented delivery titled as an original stylised bust, native Blender 4.3.2. The character surfaces were authored from scratch with scripted mesh building, no premade or scanned head. Unrigged and not animation-ready, and the portable file carries flat-colour textures rather than painted skin."
    },
    {
      id: "props", title: "Game Props", category: "3d", kind: "image",
      src: "assets/media/props.jpg", ratio: "3:2", tools: ["Blender"],
      meta: "His render · Blender, AI-assisted build · prop sample",
      blurb: "A cedar supply crate, a twelve-stave barrel and a teal camp lantern: 2,180 triangles, flat-colour materials with no UV texture maps. An original prop sample, not client work.",
      note: "His render, made in an AI-assisted Blender build; original geometry, flat-colour materials, no downloaded models or textures; a study, not a built client project. From the same folder. An original campsite prop sample, not client work: a cedar supply crate, a twelve-stave barrel and a teal camp lantern, 2,180 triangles, flat-colour materials with no UV texture maps, source and GLB included."
    },
    {
      id: "interior-living", title: "Living & Dining", category: "3d", kind: "image",
      src: "assets/media/interior-000.jpg", ratio: "3:2", tools: ["Blender"],
      meta: "His render · Blender, assistant-led workflow · stock furniture, CC credits",
      blurb: "Room composition, material selection, lighting and render for a living and dining space. Concept visualisation, not a photograph.",
      note: "His own render, from his interior concept portfolio. A study of room composition, material selection, lighting and render in an assistant-led Blender workflow. The sofa is GlamVelvetSofa (Wayfair LLC, Eric Chadwick, CC BY 4.0, with scale, placement and material variants changed), the seating includes SheenChair (same authors, CC0), and the plants, vases and scanned surface textures are Poly Haven CC0."
    },
    {
      id: "interior-bedroom", title: "Bedroom Concept", category: "3d", kind: "image",
      src: "assets/media/interior-001.jpg", ratio: "3:2", tools: ["Blender"],
      meta: "His render · Blender, assistant-led workflow · stock furniture, CC credits",
      blurb: "A bedroom concept built around one palette: warm timber, soft textiles, low contrast light.",
      note: "His own render, from the same portfolio. Same assistant-led Blender workflow and the same collective credit block. The portfolio does not say which specific stock model appears in this room."
    },
    {
      id: "interior-kitchen", title: "Kitchen Concept", category: "3d", kind: "image",
      src: "assets/media/interior-002.jpg", ratio: "3:2", tools: ["Blender"],
      meta: "His render · Blender, assistant-led workflow · stock furniture, CC credits",
      blurb: "A galley kitchen concept: green cabinetry, warm worktop, daylight through the far window.",
      note: "His own render, from the same portfolio. Same workflow and credits. Note that this one is upscaled about 1.25x from the resolution his portfolio carries, so it may look softer than the others at full size."
    },
    {
      id: "interior-lounge", title: "Lounge Concept", category: "3d", kind: "image",
      src: "assets/media/interior-003.jpg", ratio: "3:2", tools: ["Blender"],
      meta: "His render · Blender, assistant-led workflow · stock furniture, CC credits",
      blurb: "A lounge concept with a curved sofa and a lit cove ceiling, set up to test how the room reads at eye level.",
      note: "His own render, from the same portfolio. Same workflow, and this page carries the credits: GlamVelvetSofa (Wayfair LLC, Eric Chadwick, CC BY 4.0), SheenChair (CC0), and Poly Haven CC0 for armchairs, plants, vases and scanned surface textures. The furniture is not all modelled from scratch."
    },
    {
      id: "armillary", title: "Armillary", category: "3d", kind: "image",
      src: "assets/media/armillary.jpg", ratio: "4:5",
      tools: ["Blender", "Cycles", "Python"],
      meta: "3D render · procedural brass · still",
      blurb: "A brass armillary cut out of a dark room by one hard light, a warm core glowing at its centre. Four nested rings with riveted bands and tick marks, anisotropic metal with noise-driven roughness, three-light rig, shallow depth of field.",
      note: "Original build, not client work: the room, the rings, the riveted bands, the horizon ring with its sixty ticks, the stand and the dust were modelled, lit and rendered from code in Blender with Cycles, and nothing was imported. The brass is a procedural anisotropic metal with noise-driven roughness, and the room and floor are procedural too, so no scanned textures, no HDRI, no purchased model. The live version is a still render and carries no sound."
    },
    {
      id: "armillary-teaser", title: "Armillary (teaser)", category: "3d", kind: "video",
      src: "assets/media/armillary-teaser.mp4", poster: "assets/media/armillary-teaser-poster.jpg",
      ratio: "4:5",
      meta: "3D · teaser · 0:06 · 4:5 · sound",
      blurb: "A six-second teaser, not the finished film: four shots of a brass armillary in a dark room, one hard light behind an aperture, the beam landing on the wall while the rings turn. Cut to a synthesised score.",
      note: "Original build, not client work: a brass armillary sphere modelled, lit and rendered from code in Blender (headless, Cycles CPU), with procedural rings, riveted bands and anisotropic brass. No stock footage, no third-party assets, no scanned textures, no HDRI: the room, the light and the dust are all built in the scene. The light is one hard source behind an aperture in the wall; the shaft is implied by the beam's landing on the wall rather than drawn in the air, which is the honest description of how these frames are lit. The score is synthesised here in NumPy, not sourced. Type is JetBrains Mono, Instrument Serif and SpaceGrotesk, all open-licence. Nothing is reused from an earlier piece."
    },
    {
      id: "web-lohavira", title: "Lohavira", category: "web", kind: "site",
      href: "web/lohavira/", poster: "assets/media/web-lohavira.jpg", ratio: "16:9",
      tools: ["HTML", "CSS", "JavaScript"],
      meta: "Demo website · strength studio · Kanpur",
      blurb: "A strength and conditioning studio site: programmes, timetable, coaches and a free-trial sign-up flow, with a motion layer that reacts to scroll.",
      note: "Demo site, not client work. Lohavira is an invented brand; the forms are mock-ups and do not send or book anything."
    },
    {
      id: "web-bhunno", title: "Bhunno", category: "web", kind: "site",
      href: "web/bhunno/", poster: "assets/media/web-bhunno.jpg", ratio: "16:9",
      tools: ["HTML", "CSS", "JavaScript"],
      meta: "Demo website · restaurant & terrace · Kanpur",
      blurb: "A restaurant and terrace site built around the menu, private dining and table requests, with a warm room-at-night palette.",
      note: "Demo site, not client work. Bhunno is an invented brand; the forms are mock-ups and do not send or book anything."
    },
    {
      id: "web-aalind", title: "Aalind Studio", category: "web", kind: "site",
      href: "web/aalind-studio/", poster: "assets/media/web-aalind.jpg", ratio: "16:9",
      tools: ["HTML", "CSS", "JavaScript"],
      meta: "Demo website · architecture & interiors · Kanpur",
      blurb: "An architecture and interiors site built around a project gallery and a four-stage process, with a bone and cobalt palette.",
      note: "Demo site, not client work. Aalind Studio is an invented brand; the forms are mock-ups and do not send or book anything."
    },
    {
      id: "web-chhaon", title: "Chhaon", category: "web", kind: "site",
      href: "web/chhaon/", poster: "assets/media/web-chhaon.jpg", ratio: "16:9",
      tools: ["HTML", "CSS", "JavaScript"],
      meta: "Demo website · car & two-wheeler detailing · Kanpur",
      blurb: "A detailing site with an interactive paint comparison, priced packages and a vehicle enquiry form, built to sell a premium service in one scroll.",
      note: "Demo site, not client work. Chhaon is an invented brand; the forms are mock-ups and do not send or book anything."
    },
    {
      id: "web-shwetdant", title: "Shwetdant", category: "web", kind: "site",
      href: "web/shwetdant/", poster: "assets/media/web-shwetdant.jpg", ratio: "16:9",
      meta: "Web · dental studio · single file, no framework",
      blurb: "A dental studio site built around the two things patients actually want answered: will it hurt, and what will it cost. Prices on the page, four steps of a visit, and a list of what the practice does not do.",
      note: "Original build: designed and coded by Raaghav Arora for this portfolio. Invented brand for a demo; no client, no brief, no campaign. Stock photographs from Pexels, licensed for reuse, inlined as base64 and labelled as stock on the page.",
      tools: ["HTML", "CSS", "Python", "Pillow"]
    },
    {
      id: "web-shikshavira", title: "Shikshavira", category: "web", kind: "site",
      href: "web/shikshavira/", poster: "assets/media/web-shikshavira.jpg", ratio: "16:9",
      tools: ["HTML", "CSS", "JavaScript"],
      meta: "Demo website · JEE and NEET coaching · Kanpur",
      blurb: "A coaching institute site that sells the test series rather than a topper: batch sizes, the week hour by hour, how the Sunday paper is set and marked, and a diagnostic-test booking flow.",
      note: "Demo site, not client work. Shikshavira is an invented brand; the forms are mock-ups and do not send or book anything."
    }
  ]
};

// card-sized posters for the grid: 600 px wide, generated from the full poster,
// so the grid stops pulling a 200 KB image into a 463 px card.
(function () {
  var THUMBS = {
    "whole-symphony": "/assets/media/whole-symphony-card-600.jpg",
    "perfect-ten": "/assets/media/perfect-ten-card-600.jpg",
    "high-volume": "/assets/media/high-volume-card-600.jpg",
    "apex": "/assets/media/apex-poster-600.jpg",
    "one-more-hour": "/assets/media/one-more-hour-card-600.jpg",
    "air-support": "/assets/media/air-support-card-600.jpg",
    "kadak": "/assets/media/kadak-card-600.jpg",
    "signal-loss": "/assets/media/signal-loss-card-600.jpg",
    "one-job": "/assets/media/one-job-card-600.jpg",
    "cut-clean": "/assets/media/cut-clean-card-600.jpg",
    "roblox": "/assets/media/roblox-card-600.jpg",
    "armillary-teaser": "/assets/media/armillary-teaser-poster-600.jpg",
    "web-lohavira": "/assets/media/web-lohavira-600.jpg",
    "web-bhunno": "/assets/media/web-bhunno-600.jpg",
    "web-aalind": "/assets/media/web-aalind-600.jpg",
    "web-chhaon": "/assets/media/web-chhaon-600.jpg",
    "web-shwetdant": "/assets/media/web-shwetdant-600.jpg",
    "web-shikshavira": "/assets/media/web-shikshavira-600.jpg",
    "kadak-bottle": "/assets/media/kadak-bottle-600.jpg",
    "windmill": "/assets/media/windmill-600.jpg",
    "speaker": "/assets/media/speaker-600.jpg",
    "bust": "/assets/media/bust-600.jpg",
    "props": "/assets/media/props-600.jpg",
    "interior-living": "/assets/media/interior-000-600.jpg",
    "interior-bedroom": "/assets/media/interior-001-600.jpg",
    "interior-kitchen": "/assets/media/interior-002-600.jpg",
    "interior-lounge": "/assets/media/interior-003-600.jpg",
    "armillary": "/assets/media/armillary-600.jpg",
  };
  (window.WORKS.pieces || []).forEach(function (p) { if (THUMBS[p.id]) p.thumb = THUMBS[p.id]; });

// poster-sized versions for the blocks that draw a piece large: same crop, 600 px wide
(function () {
  var P600 = {
    "whole-symphony": "/assets/media/whole-symphony-poster-600.jpg",
    "perfect-ten": "/assets/media/perfect-ten-poster-600.jpg",
    "high-volume": "/assets/media/high-volume-poster-600.jpg",
    "apex": "/assets/media/apex-poster-600.jpg",
    "one-more-hour": "/assets/media/one-more-hour-poster-600.jpg",
    "air-support": "/assets/media/air-support-poster-600.jpg",
    "kadak": "/assets/media/kadak-poster-600.jpg",
    "signal-loss": "/assets/media/signal-loss-poster-600.jpg",
    "one-job": "/assets/media/one-job-poster-600.jpg",
    "cut-clean": "/assets/media/cut-clean-poster-600.jpg",
    "roblox": "/assets/media/roblox-poster-600.jpg",
    "armillary-teaser": "/assets/media/armillary-teaser-poster-600.jpg",
    "web-lohavira": "/assets/media/web-lohavira-600.jpg",
    "web-bhunno": "/assets/media/web-bhunno-600.jpg",
    "web-aalind": "/assets/media/web-aalind-600.jpg",
    "web-chhaon": "/assets/media/web-chhaon-600.jpg",
    "web-shwetdant": "/assets/media/web-shwetdant-600.jpg",
    "web-shikshavira": "/assets/media/web-shikshavira-600.jpg",
  };
  (window.WORKS.pieces || []).forEach(function (p) { if (P600[p.id]) p.poster600 = P600[p.id]; });
})();
})();


// previews and large stills: the card and the cover draw these, the lightbox keeps the full file
(function () {
  var PREVIEW = {
    "whole-symphony": "/assets/media/whole-symphony-720.mp4",
    "perfect-ten": "/assets/media/perfect-ten-720.mp4",
    "high-volume": "/assets/media/high-volume-720.mp4",
    "apex": "/assets/media/apex-720.mp4",
    "one-more-hour": "/assets/media/one-more-hour-720.mp4",
    "air-support": "/assets/media/air-support-720.mp4",
    "kadak": "/assets/media/kadak-720.mp4",
    "signal-loss": "/assets/media/signal-loss-720.mp4",
    "one-job": "/assets/media/one-job-720.mp4",
    "cut-clean": "/assets/media/cut-clean-720.mp4",
    "roblox": "/assets/media/roblox-720.mp4",
    "armillary-teaser": "/assets/media/armillary-teaser-720.mp4",
  };
  var T1000 = {
    "apex": "/assets/media/apex-poster-1000.jpg",
    "armillary-teaser": "/assets/media/armillary-teaser-poster-1000.jpg",
    "web-lohavira": "/assets/media/web-lohavira-1000.jpg",
    "web-bhunno": "/assets/media/web-bhunno-1000.jpg",
    "web-aalind": "/assets/media/web-aalind-1000.jpg",
    "web-chhaon": "/assets/media/web-chhaon-1000.jpg",
    "web-shwetdant": "/assets/media/web-shwetdant-1000.jpg",
    "web-shikshavira": "/assets/media/web-shikshavira-1000.jpg",
  };
  var P1000 = {
    "whole-symphony": "/assets/media/whole-symphony-poster-1000.jpg",
    "perfect-ten": "/assets/media/perfect-ten-poster-1000.jpg",
    "high-volume": "/assets/media/high-volume-poster-1000.jpg",
    "apex": "/assets/media/apex-poster-1000.jpg",
    "one-more-hour": "/assets/media/one-more-hour-poster-1000.jpg",
    "air-support": "/assets/media/air-support-poster-1000.jpg",
    "kadak": "/assets/media/kadak-poster-1000.jpg",
    "signal-loss": "/assets/media/signal-loss-poster-1000.jpg",
    "one-job": "/assets/media/one-job-poster-1000.jpg",
    "cut-clean": "/assets/media/cut-clean-poster-1000.jpg",
    "roblox": "/assets/media/roblox-poster-1000.jpg",
    "armillary-teaser": "/assets/media/armillary-teaser-poster-1000.jpg",
    "web-lohavira": "/assets/media/web-lohavira-1000.jpg",
    "web-bhunno": "/assets/media/web-bhunno-1000.jpg",
    "web-aalind": "/assets/media/web-aalind-1000.jpg",
    "web-chhaon": "/assets/media/web-chhaon-1000.jpg",
    "web-shwetdant": "/assets/media/web-shwetdant-1000.jpg",
    "web-shikshavira": "/assets/media/web-shikshavira-1000.jpg",
  };
  (window.WORKS.pieces || []).forEach(function (p) {
    if (PREVIEW[p.id]) p.preview = PREVIEW[p.id];
    if (T1000[p.id]) p.thumb1000 = T1000[p.id];
    if (P1000[p.id]) p.poster1000 = P1000[p.id];
  });
})();
