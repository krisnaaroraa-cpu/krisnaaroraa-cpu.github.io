/* ══════════════════════════════════════════════════════════
   RAAGHAV ARORA — site behaviour
   ══════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  var DATA = window.WORKS || { pieces: [] };
  var PIECES = (DATA.pieces || []).slice();
  // pieces held back from the SELECTED grid: not his bar yet, kept in the repo so
  // they can come back rebuilt. This filter is the only place the hold is enforced.
  // The day log is a different surface and does not consult it: days/index.json is
  // built from days/*.json by publish.py, so a held piece that was posted on a day
  // still appears in the log, which is the record of what was made. The web section
  // shows its own builds too - they are a different claim, made in a different place.
  // a piece dated after today in IST is in the catalogue but never on the page:
  // it goes live on its own day at 00:00 IST with no push and no promotion step.
  var SHOWN = PIECES.filter(function (p) { return !p.held && (!p.added || p.added <= istToday()); });
  var CAT = { edit: "Edit", motion: "Motion", "3d": "3D", web: "Web", logo: "Logo animation" };
  var SCENE_IDS = ["stack", "spill-thirty", "digital-arrest"];
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var touch = window.matchMedia("(hover:none)").matches;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function byId(id) { return document.getElementById(id); }
  function piece(id) {
    for (var i = 0; i < PIECES.length; i++) if (PIECES[i].id === id) return PIECES[i];
    return null;
  }
  function isWide(p) {
    var m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(p.ratio || "");
    return m ? parseFloat(m[1]) > parseFloat(m[2]) : false;
  }

  function mediaFor(p, opts) {
    opts = opts || {};
    var node;
    if (p.kind === "video") {
      node = document.createElement("video");
      node.muted = opts.muted !== false;
      node.loop = true;
      node.playsInline = true;
      node.setAttribute("playsinline", "");
      node.preload = opts.preload || "none";
      if (opts.poster || p.poster) node.poster = opts.poster || p.poster;
      // a video paints Chrome's torn-image placeholder before its poster or first
      // frame arrives, and a broken icon on a portfolio reads as a broken site.
      // Hold it invisible until it has something to show, then fade it in; the
      // timer is a floor so nothing can stay hidden if the event never fires.
      node.classList.add("media-pending");
      var reveal = function () { node.classList.remove("media-pending"); };
      ["loadeddata", "canplay", "error"].forEach(function (ev) {
        node.addEventListener(ev, reveal, { once: true });
      });
      setTimeout(reveal, 1500);
      if (opts.lazySrc) {
        // the grid shows the poster until someone actually wants it to move:
        // no source is attached, so no first frame can paint over the poster
        node.dataset.src = p.src;
      } else {
        var s = document.createElement("source");
        s.src = p.src; s.type = "video/mp4";
        node.appendChild(s);
      }
    } else {
      node = document.createElement("img");
      node.src = p.poster || p.src;
      node.alt = p.title;
      node.loading = "lazy";
    }
    return node;
  }

  /* ── scenes ───────────────────────────────────────────────── */
  var scenesWrap = byId("scenes");
  if (scenesWrap) {
    SCENE_IDS.forEach(function (id, i) {
      var p = piece(id);
      if (!p) return;
      var art = el("article", "scene reveal");
      var top = el("div", "scene-top");
      top.appendChild(el("span", "scene-num", ("0" + (i + 1)).slice(-2)));
      top.appendChild(el("span", "scene-kind", (CAT[p.category] || "Work") + " · " + (p.tools || []).join(" / ")));
      art.appendChild(top);

      var wide = isWide(p);
      var box = el("div", "scene-media" + (wide ? "" : " tall"));
      box.appendChild(mediaFor(p, { muted: true }));
      // the tag is an honesty label, so it must not fire on a negation:
      // "nothing stock" and "no stock footage" are the opposite of stock footage.
      var note = p.note || "";
      var deniesStock = /\b(no|nothing|not|without|never)\b[^.]{0,40}?\bstock\b/i.test(note);
      var tag = /spec ad/i.test(note) ? "SPEC AD"
              : (!deniesStock && /\bstock\b/i.test(note)) ? "STOCK FOOTAGE" : "";
      if (tag) box.appendChild(el("span", "tagline-tag", tag));

      var body = el("div", "scene-body");
      var left = el("div");
      left.appendChild(el("h3", "scene-title", p.title));
      if (p.blurb) left.appendChild(el("p", "scene-blurb", p.blurb));
      body.appendChild(left);

      var side = el("div", "scene-side");
      var role = p.category === "3d" ? "Model, light, render"
               : p.category === "motion" ? "Design, animate, sound"
               : "Edit, motion, sound";
      var rows = [
        ["ROLE", role],
        ["TOOLS", (p.tools || []).join(" · ")],
        ["FORMAT", (p.ratio || "9:16") + " · 2026"],
        ["STATUS", p.kind === "video" ? "Delivered" : "Still"]
      ];
      rows.forEach(function (r) {
        var row = el("div", "row");
        row.appendChild(el("b", null, r[0]));
        row.appendChild(el("span", null, r[1]));
        side.appendChild(row);
      });
      if (p.note) side.appendChild(el("p", "scene-note", p.note));
      body.appendChild(side);

      if (wide) {
        art.appendChild(box);
        art.appendChild(body);
      } else {
        // portrait pieces sit beside their notes, like a print on a wall
        var split = el("div", "scene-split");
        split.appendChild(box);
        split.appendChild(body);
        art.appendChild(split);
      }

      art.addEventListener("click", function () { openLightbox(p); });
      art.setAttribute("role", "button");
      art.setAttribute("tabindex", "0");
      art.setAttribute("aria-label", p.title + " — open the piece");
      art.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openLightbox(p); }
      });
      art.style.cursor = "pointer";
      scenesWrap.appendChild(art);
    });
    // a section with nothing in it is a hole: hide the band rather than show a
    // heading over nothing. This runs after the loop on purpose - inside it, the
    // "piece not found" early return skips it and the empty band stays visible.
    if (!scenesWrap.children.length) {
      var band = scenesWrap.closest ? scenesWrap.closest(".band") : null;
      if (band) band.hidden = true;
    }
  }

  /* ── range: web builds ────────────────────────────────────── */
  var strip = byId("webStrip");
  var webPieces = PIECES.filter(function (p) { return p.category === "web"; });
  if (strip) {
    webPieces.forEach(function (p) {
      var a = el("a", "webtile reveal");
      a.href = p.href || "#";
      a.target = "_blank";
      a.rel = "noopener";
      var chrome = el("div", "webchrome");
      chrome.appendChild(el("i")); chrome.appendChild(el("i")); chrome.appendChild(el("i"));
      chrome.appendChild(el("span", "url", (location.host || "krisnaaroraa-cpu.github.io") + "/" + (p.href || "")));
      a.appendChild(chrome);
      var im = document.createElement("img");
      im.src = p.poster; im.alt = p.title + " — demo website"; im.loading = "lazy";
      a.appendChild(im);
      var b = el("div", "webtile-body");
      var l = el("div");
      l.appendChild(el("h3", null, p.title));
      l.appendChild(el("p", null, p.meta || "Demo website"));
      b.appendChild(l);
      b.appendChild(el("span", "webtile-open", "OPEN ↗"));
      a.appendChild(b);
      strip.appendChild(a);
    });
  }

  /* ── index grid ───────────────────────────────────────────── */
  var grid = byId("grid");
  var filters = byId("filters");
  var active = "all";

  function cardFor(p) {
    var card = el("article", "card" + (isWide(p) ? " wide" : " tall"));
    card.id = "piece-" + p.id;
    card.setAttribute("role", "button");
    card.setAttribute("tabindex", "0");
    card.setAttribute("aria-label", p.title);

    var thumb = el("div", "thumb");
    // the card takes the piece's own ratio, so the grid never crops a piece.
    // a piece can ship a card image in a different shape from its video (SLATE:
    // 4:5 master, 1080x584 card), so the card follows cardRatio when it is set.
    var cardShape = p.cardRatio || p.ratio;
    if (cardShape) thumb.style.aspectRatio = cardShape.replace(":", " / ");
    var chip = el("span", "cat", CAT[p.category] || "Work");
    // a poster with its own headline in the top-left corner would have the
    // category chip sitting on the first letter, so those cards put it in
    // the bottom-right where the poster is empty.
    if (p.chipCorner === "br") chip.classList.add("br");
    thumb.appendChild(chip);
    var m = mediaFor(p, { muted: true, preload: "none", poster: p.cardPoster, lazySrc: true });
    // an image card is framed by the file itself, not by the declared ratio:
    // the declaration is metadata and it can be wrong, the pixels cannot
    if (p.kind !== "video") {
      m.addEventListener("load", function () {
        var w = m.naturalWidth, h = m.naturalHeight;
        if (!w || !h) return;
        thumb.style.aspectRatio = w + " / " + h;
        var d = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(p.ratio || "");
        if (!d) return;
        var declared = parseFloat(d[1]) / parseFloat(d[2]);
        if (Math.abs(w / h / declared - 1) > 0.02) {
          console.warn("[card ratio] " + p.id + " declares " + p.ratio +
            " but " + (p.poster || p.src) + " is " + w + "x" + h +
            " (" + (w / h).toFixed(3) + ")");
        }
      });
    }
    // a banded piece must be shown whole: cropping it would cut the bands
    if (p.fit === "contain") { m.style.objectFit = "contain"; thumb.classList.add("fit"); }
    // the 4:5 card crop is centred by default, which cuts subjects that sit off
    // centre in a 9:16 frame. focus is the vertical position of the crop.
    if (p.focus) { m.style.objectPosition = "50% " + p.focus; }

    thumb.appendChild(m);
    card.appendChild(thumb);

    var info = el("div", "info");
    info.appendChild(el("h3", "t", p.title));
    info.appendChild(el("p", "m", p.meta || ""));
    if (p.cardLabel) info.appendChild(el("p", "honest", p.cardLabel));
    card.appendChild(info);

    if (p.kind === "video") {
      card.addEventListener("mouseenter", function () {
        if (m.dataset && m.dataset.src && !m.src) m.src = m.dataset.src;
        var pr = m.play(); if (pr && pr.catch) pr.catch(function () {});
      });
      card.addEventListener("mouseleave", function () {
        m.pause();
        try { m.currentTime = 0; } catch (e) {}
      });
      // a touch device never hovers: keep the poster, never paint a first frame
      if (window.matchMedia && window.matchMedia("(hover:none)").matches) {
        card.addEventListener("click", function () { /* the lightbox plays it */ }, { passive: true });
      }
    }
    card.addEventListener("click", function () { openLightbox(p); });
    card.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") { e.preventDefault(); openLightbox(p); }
    });
    card.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openLightbox(p); }
    });
    return card;
  }

  function renderGrid() {
    grid.innerHTML = "";
    SHOWN.filter(function (p) { return active === "all" || p.category === active; })
      .forEach(function (p) { var c = cardFor(p); c.setAttribute("data-piece", p.id); grid.appendChild(c); });
  }

  var counts = { all: SHOWN.length };
  SHOWN.forEach(function (p) { counts[p.category] = (counts[p.category] || 0) + 1; });

  function buildFilters() {
    var list = [["all", "All"]];
    ["edit", "motion", "3d", "web"].forEach(function (k) {
      if (counts[k]) list.push([k, CAT[k]]);
    });
    list.forEach(function (f) {
      var b = el("button", "filter" + (f[0] === active ? " on" : ""), f[1]);
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", f[0] === active ? "true" : "false");
      b.tabIndex = f[0] === active ? 0 : -1;
      b.addEventListener("click", function () {
        active = f[0];
        [].forEach.call(filters.children, function (c) {
          c.classList.remove("on");
          c.setAttribute("aria-selected", "false");
          c.tabIndex = -1;
        });
        b.classList.add("on");
        b.setAttribute("aria-selected", "true");
        b.tabIndex = 0;
        renderGrid();
        observeReveals();
  // Safety net: whatever has not revealed itself by the time the page has
  // settled is shown anyway. Nothing on this site may depend on an observer.
  setTimeout(function () {
    [].forEach.call(document.querySelectorAll(".reveal:not(.in), .reveal-clip:not(.in)"), function (n) {
      var r = n.getBoundingClientRect();
      if (r.top < window.innerHeight * 1.2) n.classList.add("in");
    });
  }, 2500);
      });
      b.addEventListener("keydown", function (e) {
        var kids = [].slice.call(filters.children);
        var i = kids.indexOf(b), next = null;
        if (e.key === "ArrowRight" || e.key === "ArrowDown") next = kids[(i + 1) % kids.length];
        if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = kids[(i - 1 + kids.length) % kids.length];
        if (e.key === "Home") next = kids[0];
        if (e.key === "End") next = kids[kids.length - 1];
        if (next) { e.preventDefault(); next.focus(); next.click(); }
      });
      filters.appendChild(b);
    });
  }

  if (grid) { buildFilters(); renderGrid(); }

  /* ── lightbox ─────────────────────────────────────────────── */
  var lb = byId("lightbox");
  var lbMedia = byId("lbMedia");
  var lbKicker = byId("lbKicker");
  var lbTitle = byId("lbTitle");
  var lbMeta = byId("lbMeta");
  var lbBlurb = byId("lbBlurb");

  /* ── the cutting room: a piece hands you the next takes ────── */
  function chain() {
    var out = [];
    var idx = window.__log;
    if (idx && idx.days) {
      idx.days.slice().reverse().forEach(function (e) {
        if (!e.hasPiece) return;
        if (e.pieces && e.pieces.length > 1) {
          // a day that holds more than one piece: each piece is a take of its own
          e.pieces.slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); }).forEach(function (q) {
            out.push({
              date: e.date, day: e.day, title: q.title, poster: q.poster, meta: q.meta,
              piece: {
                id: "day-" + e.date + "-" + String(q.title || "").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
                title: q.title, category: q.category || e.category, kind: q.kind || "video",
                src: q.src, poster: q.poster, ratio: q.ratio || e.ratio, meta: q.meta,
                blurb: q.blurb, note: q.note, honesty: q.honesty, tools: q.tools
              }
            });
          });
        } else {
          out.push({ date: e.date, title: e.title, poster: e.poster, day: e.day, meta: e.meta });
        }
      });
    }
    var dated = {};
    out.forEach(function (e) { dated[e.title] = 1; });
    SHOWN.forEach(function (p) {
      // a piece that already has a day belongs to the log, not to both lists
      if (dated[p.title]) return;
      out.push({ id: p.id, title: p.title, poster: p.poster || p.src, meta: p.meta, piece: p });
    });
    return out;
  }
  function loadTake(entry) {
    if (entry.piece) { openLightbox(entry.piece); return; }
    fetch("days/" + entry.date + ".json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("gone"); return r.json(); })
      .then(function (d) { openLightbox(dayPiece(d)); })
      .catch(function () {});
  }
  function renderTakes(p) {
    var old = lb.querySelector(".takes"); if (old) old.remove();
    var next = [];
    // first the other pieces of this same day, then the days before it
    if (p._siblings && p._siblings.length > 1) {
      var at = p._index || 0, sibs = p._siblings;
      for (var k = 1; k < sibs.length && next.length < 3; k++) {
        var q = sibs[(at + k) % sibs.length];
        // the sibling needs its poster as well as its title: without it the take
        // renders as a bare word while every other take in the strip has a frame. (30 Dec)
        if (q && q !== p && q.title !== p.title) next.push({ piece: q, title: q.title, poster: q.poster });
      }
    }
    var list = chain();
    var here = -1;
    list.forEach(function (e, i) {
      if (p.day && e.date === p.day) here = i;
      else if (p.id && p.id.indexOf("day-") === 0) { if (e.date && "day-" + e.date === p.id) here = i; }
      else if (e.piece && e.piece.id === p.id) here = i;
    });
    if (here >= 0) for (var k2 = 1; k2 <= 3 && here + k2 < list.length && next.length < 3; k2++) next.push(list[here + k2]);
    if (!next.length) return;
    var wrap = el("div", "takes");
    wrap.appendChild(el("p", "takes-lab", "Next takes"));
    var row = el("div", "takes-row");
    next.forEach(function (e) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "take";
      b.setAttribute("aria-label", "Next take: " + e.title);
      if (e.poster) { var im = document.createElement("img"); im.src = e.poster; im.alt = ""; im.loading = "lazy"; b.appendChild(im); }
      b.appendChild(el("span", "take-t", e.title));
      b.addEventListener("click", function () { loadTake(e); });
      row.appendChild(b);
    });
    wrap.appendChild(row);
    var body = lb.querySelector(".lb-body") || lbBlurb.parentNode;
    body.appendChild(wrap);
  }

  function openLightbox(p) {
    // a portrait piece gets a portrait stage, so the frame never letterboxes
    lbMedia.className = "lb-media" + (p && p.ratio === "9:16" ? " tall" : "");
    lbMedia.innerHTML = "";
    if (p.kind === "video") {
      // BOARDED opens on a black first frame, and a browser that blocks autoplay freezes
      // it there: the poster attribute alone was not enough, so the poster is its own
      // layer on top of the player and only goes away once the picture is actually moving.
      var stage = document.createElement("div"); stage.className = "lb-stage";
      var v = document.createElement("video");
      v.poster = p.poster || ""; v.controls = true; v.autoplay = true;
      v.preload = "metadata"; v.src = p.src;
      v.playsInline = true; v.loop = true;
      stage.appendChild(v);
      if (p.poster) {
        var cover = document.createElement("img");
        cover.className = "lb-cover"; cover.src = p.poster; cover.alt = ""; cover.decoding = "async";
        stage.appendChild(cover);
        var drop = function () { if (cover.parentNode) cover.parentNode.removeChild(cover); };
        v.addEventListener("playing", drop);
        v.addEventListener("timeupdate", function () { if (v.currentTime > 0.15) drop(); });
      }
      lbMedia.appendChild(stage);
      var pr = v.play(); if (pr && pr.catch) pr.catch(function () {});
    } else {
      var im = document.createElement("img");
      im.src = p.poster || p.src; im.alt = p.title;
      lbMedia.appendChild(im);
    }
    var oldSet = lb.querySelector(".lb-set"); if (oldSet) oldSet.remove();
    if (p.set && p.set.length) {
      // one entry, three deliverables: the set is shown as its parts rather than
      // three separate cards, so the grid stays one idea per row.
      var row = el("div", "lb-set");
      var showItem = function (item, btn) {
        lbMedia.innerHTML = "";
        if (/\.mp4$/i.test(item.src || "")) {
          var sv = document.createElement("video");
          sv.src = item.src; sv.poster = item.poster || ""; sv.controls = true;
          sv.autoplay = true; sv.playsInline = true; sv.setAttribute("playsinline", "");
          sv.loop = true;
          lbMedia.appendChild(sv);
          var spr = sv.play(); if (spr && spr.catch) spr.catch(function () {});
        } else {
          var si = document.createElement("img");
          si.src = item.poster || item.src; si.alt = p.title;
          lbMedia.appendChild(si);
        }
        lbMeta.textContent = item.meta || p.meta || "";
        var bs = row.querySelectorAll("button");
        for (var bi = 0; bi < bs.length; bi++) bs[bi].classList.toggle("on", bs[bi] === btn);
      };
      p.set.forEach(function (item, i) {
        var b = el("button", "lb-set-btn", item.label);
        b.type = "button";
        b.addEventListener("click", function () { showItem(item, b); });
        if (i === 0) b.classList.add("on");
        row.appendChild(b);
      });
      lbMedia.parentNode.insertBefore(row, lbMedia.nextSibling);
    }
    var kick = (CAT[p.category] || "WORK").toUpperCase();
    var tk = (p.tools || []).join(" / ").toUpperCase();
    lbKicker.textContent = tk ? kick + " · " + tk : kick;
    lbTitle.textContent = p.title;
    lbMeta.textContent = p.meta || "";
    lbBlurb.textContent = p.blurb || "";

    var oldHonest = lb.querySelector(".lb-honest"); if (oldHonest) oldHonest.remove();
    if (p.honesty) {
      var hEl = el("p", "lb-honest", p.honesty);
      var hLab = document.createElement("b");
      hLab.textContent = "Honesty";
      hEl.insertBefore(hLab, hEl.firstChild);
      lbBlurb.parentNode.insertBefore(hEl, lbBlurb);
    }
    var old = lb.querySelector(".lb-note"); if (old) old.remove();
    if (p.note) {
      var nt = el("p", "lb-note", p.note);
      lbBlurb.parentNode.appendChild(nt);
    }
    var oldOpen = lb.querySelector(".lb-open"); if (oldOpen) oldOpen.remove();
    if (p.kind === "site" && p.href) {
      var a = el("a", "lb-open", "OPEN THE LIVE SITE ↗");
      a.href = p.href; a.target = "_blank"; a.rel = "noopener";
      lbBlurb.parentNode.appendChild(a);
    }
    // a piece with sound says so before anyone presses play: the visitor should not
    // have to discover it by unmuting. (28 Dec)
    var oldSnd = lb.querySelector(".lb-sound"); if (oldSnd) oldSnd.remove();
    if (p.sound) {
      var chip = el("p", "lb-sound");
      var eq = el("span", "lb-sound-eq");
      for (var i = 0; i < 3; i++) eq.appendChild(document.createElement("i"));
      chip.appendChild(eq);
      chip.appendChild(document.createTextNode("With sound"));
      var kick = lb.querySelector("#lbKicker") || lbBlurb.parentNode;
      kick.parentNode.insertBefore(chip, kick.nextSibling);
    }
    renderTakes(p);
    lb.hidden = false;
    document.body.classList.add("is-lb-open");
    var closer = byId("lbClose");
    if (closer) { lbLastFocus = document.activeElement; setTimeout(function () { closer.focus(); }, 40); }
    document.body.classList.add("locked");
  }

  var lbLastFocus = null;
  function closeLightbox() {
    lb.hidden = true;
    document.body.classList.remove("is-lb-open");
    if (lbLastFocus && lbLastFocus.focus) { try { lbLastFocus.focus(); } catch (e) {} }
    lbMedia.innerHTML = "";
    document.body.classList.remove("locked");
  }

  if (lb) {
    byId("lbClose").addEventListener("click", closeLightbox);
    lb.addEventListener("click", function (e) { if (e.target === lb) closeLightbox(); });
    document.addEventListener("keydown", function (e) {
      if (lb.hidden) return;
      if (e.key === "Escape") { closeLightbox(); return; }
      if (e.key === "ArrowRight") {
        var b = lb.querySelector(".take");
        if (b) { e.preventDefault(); b.click(); }
      }
    });
  }

  /* ── the front: today's piece ─────────────────────────────── */
  // the reel plays from this site's own file: the same 0:45 cut that sits on YouTube,
  // Behance and Vimeo, so the hero's "forty-five seconds" is true on the page itself and
  // no third party is contacted at all. The YouTube link stays as the way out. (31 Dec)
  var reelFrame = byId("reelFrame"), reelPoster = byId("reelPoster"), reelPlayBtn = byId("reelPlay");
  if (reelFrame && reelPlayBtn && !byId("reelVideo")) {
    var playReel = function () {
      var v = document.createElement("video");
      v.id = "reelVideo";
      v.src = "assets/media/reel.mp4";
      v.poster = (reelPoster && reelPoster.getAttribute("src")) || "assets/media/reel-poster.jpg";
      v.controls = true;
      v.playsInline = true;
      v.setAttribute("playsinline", "");
      v.setAttribute("preload", "metadata");
      v.setAttribute("aria-label", "Showreel — fifteen shots, forty-five seconds");
      reelFrame.appendChild(v);
      reelPlayBtn.classList.add("hide");
      reelFrame.classList.add("playing");
      if (reelPoster) reelPoster.style.visibility = "hidden";
      var pr = v.play();
      if (pr && pr.catch) pr.catch(function () {});
    };
    reelPlayBtn.addEventListener("click", playReel);
  }

  var reelVideo = byId("reelVideo");
  var soundBtn = byId("soundBtn");
  var soundTxt = byId("soundTxt");
  var reelPlay = byId("reelPlay");
  var reelProgress = byId("reelProgress");

  var frontMedia = byId("frontMedia"), frontDayEl = byId("frontDay"),
      frontTitleEl = byId("frontTitle"), frontLineEl = byId("frontLine"),
      frontPending = byId("frontPending"), frontOpen = byId("frontOpen"),
      frontWeek = byId("frontWeek");
  var frontVideo = null, frontPiece = null;

  // The front block reserves room for the pending line in its own bottom padding. On a day
  // whose piece is up there is no pending line, so the reservation is dead space under the
  // buttons: the class tells the stylesheet which case it is in. (1 Jan)
  function markPending(el) {
    var f = el && el.closest ? el.closest(".front") : null;
    if (f) f.classList.toggle("has-pending", !el.hidden);
  }

  function istToday() {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Calcutta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    } catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function prettyDate(iso) {
    var M = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    var p = iso.split("-");
    return p[2] + " " + M[parseInt(p[1], 10) - 1] + " " + p[0];
  }
  function dayPiece(d) {
    return {
      id: "day-" + d.date, title: d.title, category: d.category, kind: d.kind,
      src: d.src, poster: d.poster, ratio: d.ratio || "16:9", fit: d.fit,
      meta: d.meta, blurb: d.blurb, note: d.note, honesty: d.honesty, tools: d.tools || [], href: d.href,
      anchor: "days/" + d.date + ".json"
    };
  }
  /* a day can hold more than one piece. The lead's fields are the day's, and each
     piece in d.pieces carries its own src, poster, ratio and words. Every piece of
     the day has to be reachable, so the card, the dialog and the takes strip all
     build from this one function instead of the day's lead fields. (28 Dec) */
  function pieceSlug(t) { return String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-"); }
  function dayPieces(d) {
    var ps = (d && d.pieces && d.pieces.length) ? d.pieces.slice() : [];
    if (!ps.length) return [dayPiece(d)];
    ps.sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    return ps.map(function (q) {
      var base = dayPiece(d);
      if (!q || !q.title) return base;              // a bare shape entry: the lead
      return {
        id: "day-" + d.date + "-" + pieceSlug(q.title),
        title: q.title, category: q.category || base.category, kind: q.kind || base.kind,
        src: q.src || base.src, poster: q.poster || base.poster, ratio: q.ratio || base.ratio,
        fit: base.fit, meta: q.meta || base.meta, blurb: q.blurb || base.blurb,
        note: q.note || base.note, honesty: q.honesty || base.honesty,
        tools: q.tools || base.tools, href: q.href || null,
        sound: !!q.sound,
        anchor: "days/" + d.date + ".json", day: d.date
      };
    });
  }
  /* open one named piece of a day, in the same dialog the headline opens in */
  function openDayPiece(date, title) {
    fetch("days/" + date + ".json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("gone"); return r.json(); })
      .then(function (d) {
        var ps = dayPieces(d);
        var i = 0;
        ps.forEach(function (q, k) { if (q.title === title) i = k; });
        ps.forEach(function (q) { q._siblings = ps; q._index = i; });
        ps[i]._siblings = ps; ps[i]._index = i;
        openLightbox(ps[i]);
      })
      .catch(function () {});
  }
  /* the honesty label: on the front, in the first screen, for the piece on show.
     When every piece of the day carries the same claim it says so, because the
     front only ever shows one of them and the claim is the day's, not one take's. */
  function paintFrontHonesty(d) {
    if (!frontLineEl || !frontLineEl.parentNode) return;
    var host = frontLineEl.parentNode;
    var old = host.querySelector(".front-honest");
    var pieces = (d && d.pieces && d.pieces.length) ? d.pieces : (d ? [d] : []);
    var same = !!(d && d.honesty) && pieces.length > 0 && pieces.every(function (p) { return p.honesty === d.honesty; });
    if (!d || !d.honesty) { if (old) old.remove(); return; }
    if (!old) {
      old = document.createElement("p");
      old.className = "front-honest";
      frontLineEl.parentNode.insertBefore(old, frontLineEl.nextSibling);
    }
    old.innerHTML = "";
    var lab = document.createElement("b");
    var n = pieces.length;
    var words = n === 2 ? "both" : n === 3 ? "all three" : "all " + n;
    lab.textContent = same && n > 1 ? "Honesty \u00b7 " + words + " pieces from this day" : "Honesty";
    old.appendChild(lab);
    old.appendChild(document.createTextNode(d.honesty));
  }

  function paintFront(d, idx, todayIso) {
    frontPiece = d ? dayPiece(d) : null;
    // the cover mount rotates with the day, so the front is never the same two
    // days running. ?treat=1..3 is for testing a mount before its day.
    (function () {
      var front = byId("top"); if (!front) return;
      // the day number lives on the index entry, not in the day file, so look it
      // up by date: without this the mount never rotated off t1
      var n = 1;
      if (d && d.day) { n = Number(d.day); }
      else if (d && d.date && idx && idx.days) {
        for (var di = 0; di < idx.days.length; di++) {
          if (idx.days[di].date === d.date && idx.days[di].day) { n = Number(idx.days[di].day); break; }
        }
      }
      var forced = null;
      try { forced = new URLSearchParams(location.search).get("treat"); } catch (e) {}
      var t = forced && /^[123]$/.test(forced) ? Number(forced) : ((n - 1) % 3) + 1;
      var portrait = !!(d && d.ratio && (function (r) { var q = String(r).split(":"); return q.length === 2 && Number(q[1]) > Number(q[0]); })(d.ratio));
      front.className = "front t" + t + (portrait ? " portrait" : "");
    })();
    if (frontMedia) {
      frontMedia.innerHTML = "";
      frontVideo = null;
      if (frontMedia) frontMedia.className = "front-media" + (d && d.ratio === "9:16" ? " tall" : "");
      if (d && d.kind === "video" && d.src && !d.frontPoster && !d.frontAutoplay) {
        // poster first, play on press. a visitor's first sight of the newest work
        // is its own poster, not whatever frame the file happens to open on.
        var pim = document.createElement("img");
        pim.src = d.poster || ""; pim.alt = d.title || "";
        frontMedia.appendChild(pim);
        frontMedia.removeAttribute("aria-hidden");
        var pbtn = document.createElement("button");
        pbtn.type = "button"; pbtn.className = "front-play";
        pbtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>PLAY THE TAKE';
        pbtn.addEventListener("click", function () {
          if (pbtn.parentNode) pbtn.parentNode.removeChild(pbtn);
          var sv = document.createElement("video");
          var sat = Number(d.startAt) || 0;
          sv.src = sat ? d.src + "#t=" + sat : d.src;
          sv.poster = d.poster || ""; sv.muted = true; sv.loop = !sat;
          sv.playsInline = true; sv.autoplay = true; sv.preload = "auto";
          sv.setAttribute("muted", ""); sv.setAttribute("playsinline", "");
          frontMedia.innerHTML = "";
          frontMedia.appendChild(sv);
          frontVideo = sv;
          if (soundBtn) { soundBtn.hidden = false; soundBtn.style.display = ""; }
          var spr = sv.play(); if (spr && spr.catch) spr.catch(function () {});
        });
        // the button sits with the other controls, not over the artwork: the
        // poster's own spec strip lives at its foot and nothing covers it.
        var pslot = document.querySelector("#top .front-actions");
        if (pslot) { pbtn.className = "front-play in-row"; pslot.insertBefore(pbtn, pslot.firstChild); }
        else { frontMedia.appendChild(pbtn); }
        if (soundBtn) { soundBtn.hidden = true; soundBtn.style.display = "none"; }
      } else if (d && d.kind === "video" && d.src && !d.frontPoster) {
        var v = document.createElement("video");
        // a day can ask the front to open partway in. SLATE's first four seconds
        // are bare stone: the right opening for someone who chose to watch it,
        // the wrong first frame for a visitor who did not.
        var startAt = Number(d.startAt) || 0;
        v.src = startAt ? d.src + "#t=" + startAt : d.src;
        v.poster = d.poster || ""; v.muted = true; v.loop = !startAt;
        v.playsInline = true; v.autoplay = true; v.preload = "auto";
        v.setAttribute("muted", ""); v.setAttribute("playsinline", "");
        if (startAt) {
          // the native loop would jump back to the bare slab, so wrap to the offset
          var seekStart = function () { try { v.currentTime = startAt; } catch (e) {} };
          v.addEventListener("loadedmetadata", seekStart, { once: true });
          v.addEventListener("ended", function () {
            setTimeout(function () {
              seekStart();
              var pr2 = v.play(); if (pr2 && pr2.catch) pr2.catch(function () {});
            }, 1200);
          });
        }
        frontMedia.appendChild(v);
        frontVideo = v;
        if (reduced) { v.removeAttribute("autoplay"); v.pause(); }
        else { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); }
      } else if (d && (d.poster || d.src)) {   // includes video pieces flagged frontPoster
        var im = document.createElement("img");
        im.src = d.poster || d.src; im.alt = d.title;
        frontMedia.appendChild(im);
      }
      // a still front has nothing to unmute: keep the control off the page rather than
      // showing a sound toggle that does nothing
      if (soundBtn) { soundBtn.hidden = !frontVideo; soundBtn.style.display = frontVideo ? "" : "none"; }
    }
    var entry = null;
    (idx.days || []).forEach(function (e) { if (e.date === (d && d.date)) entry = e; });
    var gapToday = idx.days && idx.days.some(function (e) { return e.date === todayIso && !e.hasPiece; });
    if (d) {
      if (frontDayEl) frontDayEl.textContent = "DAY " + String(d.day || entry && entry.day || "").padStart(2, "0") + " · " + prettyDate(d.date);
      if (frontTitleEl) frontTitleEl.textContent = d.title;
      if (frontLineEl) frontLineEl.textContent = d.blurb || d.meta || "";
    paintFrontHonesty(d);
      if (frontOpen) frontOpen.hidden = false;
      if (frontPending) {
        if (d.date !== todayIso) {
          frontPending.hidden = false;
          frontPending.textContent = "A new piece, posted the day it is made.";
        } else { frontPending.hidden = true; frontPending.textContent = ""; }
        markPending(frontPending);
      }
    } else {
      if (frontDayEl) frontDayEl.textContent = "";
      if (frontLineEl) frontLineEl.textContent = "The log starts today.";
      if (frontOpen) frontOpen.hidden = true;
      if (frontPending) { frontPending.hidden = true; markPending(frontPending); }
    }
    if (frontWeek && idx.days) {
      frontWeek.innerHTML = "";
      var seen = idx.days.filter(function (e) { return !e.date || e.date <= todayIso; });
      var todayIdx = -1;
      seen.forEach(function (e, i) { if (e.date === todayIso) todayIdx = i; });
      var endI = todayIdx >= 0 ? todayIdx : seen.length - 1;
      var startI = Math.max(0, endI - 6);
      for (var i = startI; i <= endI; i++) {
        var e = seen[i];
        var b = document.createElement("button");
        b.type = "button";
        b.className = "wk" + (e.hasPiece ? "" : " empty") + (e.date === todayIso ? " now" : "");
        b.setAttribute("data-date", e.date);
        b.setAttribute("aria-label", e.hasPiece ? ("Day " + e.day + ", " + prettyDate(e.date) + ": " + e.title) : ("Day " + e.day + ", " + prettyDate(e.date) + ": nothing posted"));
        if (e.hasPiece && e.poster) {
          var im2 = document.createElement("img");
          im2.src = e.poster; im2.alt = ""; im2.loading = "lazy";
          b.appendChild(im2);
        }
        var lab = document.createElement("span");
        lab.className = "wk-n";
        lab.textContent = "D" + String(e.day).padStart(2, "0");
        b.appendChild(lab);
        if (!e.hasPiece) b.disabled = true;
        b.addEventListener("click", function (ev) {
          var date = ev.currentTarget.getAttribute("data-date");
          fetchDay(date, idx, todayIso);
        });
        frontWeek.appendChild(b);
      }
    }
  }
  function fetchDay(date, idx, todayIso) {
    fetch("days/" + date + ".json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("no day file"); return r.json(); })
      .then(function (d) { paintFront(d, idx, todayIso); })
      .catch(function () { /* a gap stays a gap */ });
  }
  if (frontWeek) {
    fetch("days/index.json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("no manifest"); return r.json(); })
      .then(function (idx) {
        var todayIso = istToday();
        var todays = (idx.days || []).filter(function (e) { return e.date === todayIso; })[0];
        var pick = null;
        for (var i = (idx.days || []).length - 1; i >= 0; i--) { if (idx.days[i].hasPiece) { pick = idx.days[i]; break; } }
        if (todays && todays.hasPiece) pick = todays;
        if (pick) fetchDay(pick.date, idx, todayIso); else paintFront(null, idx, todayIso);
        window.__log = idx;
        renderLog(idx);
      })
      .catch(function () {
        // no manifest yet: fall back to the newest archive piece that is NOT dated
        // in the future. A piece finished early lives in the archive straight away
        // but must never front the page before its day, so anything carrying a
        // future "queued" date is skipped here; with nothing safe to show, the
        // front stays empty rather than guessing.
        var t = istToday();
        var safe = null;
        for (var i = 0; i < (SHOWN || []).length; i++) {
          var q = SHOWN[i].queued;
          if (!q || q <= t) { safe = SHOWN[i]; break; }
        }
        if (safe) paintFront({ date: "", title: safe.title, category: safe.category, kind: safe.kind, src: safe.src, poster: safe.poster, meta: safe.meta, blurb: safe.blurb, tools: safe.tools }, { days: [] }, t);
        else paintFront(null, { days: [] }, t);
      });
  }
  /* ── the log, in the archive ──────────────────────────────── */
  function renderLog(idx) {
    var wrap = byId("logDays");
    if (!wrap) return;
    wrap.innerHTML = "";
    var todayLog = istToday();
    var days = (idx.days || []).filter(function (e) { return !e.date || e.date <= todayLog; }).slice().reverse();
    if (!days.length) return;
    days.forEach(function (e) {
      var card = document.createElement("article");
      card.className = "logcard" + (e.hasPiece ? "" : " gap");
      card.setAttribute("data-date", e.date);
      var n = document.createElement("p");
      n.className = "log-n";
      n.textContent = "DAY " + String(e.day).padStart(2, "0") + " · " + prettyDate(e.date) +
        (e.count > 1 ? " · " + e.count + " PIECES" : "");
      card.appendChild(n);
      if (e.hasPiece) {
        card.setAttribute("role", "button");
        card.setAttribute("tabindex", "0");
        card.setAttribute("aria-label", "Day " + e.day + ", " + prettyDate(e.date) + ": " + e.title);
        var thumb = document.createElement("div");
        thumb.className = "log-thumb";
        if (e.ratio && /^\d+:\d+$/.test(e.ratio)) {
          var rp = e.ratio.split(":");
          thumb.style.aspectRatio = rp[0] + " / " + rp[1];
        }
        if (e.poster) { var im = document.createElement("img"); im.src = e.poster; im.alt = ""; im.loading = "lazy"; thumb.appendChild(im); }
        card.appendChild(thumb);
        var t = document.createElement("h3");
        t.className = "log-t";
        t.textContent = e.title;
        card.appendChild(t);
        var m = document.createElement("p");
        m.className = "log-m";
        m.textContent = e.meta || "";
        card.appendChild(m);
        if (e.count > 1 && e.titles && e.titles.length) {
          var others = e.titles.filter(function (t) { return t !== e.title; });
          if (others.length) {
            var more = document.createElement("p");
            more.className = "log-more";
            more.appendChild(document.createTextNode("Also that day: "));
            others.forEach(function (name, oi) {
              if (oi) more.appendChild(document.createTextNode(" · "));
              // a named piece you cannot open is a dead end: every one is a control
              var mb = document.createElement("button");
              mb.type = "button"; mb.className = "log-more-b"; mb.textContent = name;
              mb.setAttribute("aria-label", "Open " + name + ", also posted on day " + e.day);
              mb.addEventListener("click", function (ev) {
                ev.stopPropagation(); ev.preventDefault(); openDayPiece(e.date, name);
              });
              more.appendChild(mb);
            });
            card.appendChild(more);
          }
        }
        var open = function () { openDayPiece(e.date, e.title); };
        card.addEventListener("click", open);
        card.addEventListener("keydown", function (ev) {
          if (ev.key === "Enter" || ev.key === " " || ev.key === "Spacebar") { ev.preventDefault(); open(); }
        });
      } else {
        card.setAttribute("aria-label", "Day " + e.day + ", " + prettyDate(e.date) + ": nothing posted");
        var g = document.createElement("div");
        g.className = "log-thumb gap-thumb";
        card.appendChild(g);
        var gm = document.createElement("p");
        gm.className = "log-m";
        gm.textContent = "Nothing posted";
        card.appendChild(gm);
      }
      wrap.appendChild(card);
    });
    var line = byId("logLine");
    if (line && idx.posted) {
      line.textContent = idx.posted + (idx.posted === 1 ? " piece" : " pieces") + " across " + idx.span +
        (idx.span === 1 ? " day" : " days") + ", from " + prettyDate(idx.start) + ". Newest first.";
    }
  }

  if (frontOpen) {
    frontOpen.addEventListener("click", function () {
      if (!frontPiece) return;
      openLightbox(frontPiece);
    });
  }
  if (soundBtn) {
    soundBtn.addEventListener("click", function () {
      var on = soundBtn.getAttribute("aria-pressed") === "true";
      on = !on;
      if (frontVideo) {
        frontVideo.muted = !on;
        if (on) { var p2 = frontVideo.play(); if (p2 && p2.catch) p2.catch(function () {}); }
      }
      soundBtn.setAttribute("aria-pressed", on ? "true" : "false");
      if (soundTxt) soundTxt.textContent = on ? "SOUND ON" : "SOUND OFF";
      if (on && reelVideo) reelVideo.muted = false;
    });
  }

  if (reelVideo) {
    if (reelPlay) {
      var askForSound = function () {
        reelVideo.muted = false;
        var p = reelVideo.play();
        if (p && p.catch) p.catch(function () { reelVideo.muted = true; reelVideo.play(); });
      };
      reelPlay.addEventListener("click", function () {
        reelVideo.muted = false;
        reelVideo.currentTime = 0;
        var pr = reelVideo.play();
        if (pr && pr.catch) pr.catch(function () {
          // the browser refused sound on this gesture: keep the picture running
          // and take the next deliberate touch as the permission.
          reelVideo.muted = true;
          reelVideo.play();
          var frame = reelVideo.parentNode;
          frame.classList.add("muted-now");
          frame.addEventListener("pointerdown", function once() {
            frame.removeEventListener("pointerdown", once);
            frame.classList.remove("muted-now");
            askForSound();
          }, { once: true });
        });
        reelPlay.classList.add("hide");
      });
    }
    reelVideo.addEventListener("click", function () {
      if (reelVideo.paused) { reelVideo.play(); reelPlay.classList.add("hide"); }
      else { reelVideo.pause(); reelPlay.classList.remove("hide"); }
    });
    reelVideo.addEventListener("timeupdate", function () {
      if (!reelProgress || !reelVideo.duration) return;
      reelProgress.style.width = (reelVideo.currentTime / reelVideo.duration * 100) + "%";
    });
    reelVideo.addEventListener("ended", function () {
      if (reelPlay) reelPlay.classList.remove("hide");
      if (reelProgress) reelProgress.style.width = "0%";
    });
  }

  /* ── lazy video play in view ──────────────────────────────── */
  var vids = document.querySelectorAll("video[data-autoplay], .scene-media video, .card .thumb video");
  if ("IntersectionObserver" in window) {
    var vio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var v = en.target;
        if (en.isIntersecting) {
          if (v.preload === "none") { try { v.load(); } catch (e) {} }
          var pr = v.play(); if (pr && pr.catch) pr.catch(function () {});
        } else {
          v.pause();
        }
      });
    }, { rootMargin: "150px 0px", threshold: 0.15 });
    [].forEach.call(vids, function (v) { vio.observe(v); });
  }

  /* ── reveals ──────────────────────────────────────────────── */
  var io = null;
  function observeReveals() {
    var targets = document.querySelectorAll(".reveal:not(.in), .reveal-clip:not(.in)");
    if (!("IntersectionObserver" in window)) {
      [].forEach.call(targets, function (t) { t.classList.add("in"); });
      return;
    }
    if (!io) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
        });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    }
    [].forEach.call(targets, function (t) { io.observe(t); });
  }

  // section heads wipe in. The clip lives on the child, so the element the
  // observer watches is never the clipped one (a clipped element reports no
  // intersection and would never fire).
  (function () {
    var clipped = [].slice.call(document.querySelectorAll(".band-head, .cinema, .gamecard"));
    clipped.forEach(function (n) { n.classList.add("reveal-clip"); });
    var parents = [];
    clipped.forEach(function (n) {
      var par = n.parentElement;
      if (par && parents.indexOf(par) === -1) parents.push(par);
    });
    if (!("IntersectionObserver" in window)) {
      clipped.forEach(function (n) { n.classList.add("in"); });
      return;
    }
    var wio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        [].forEach.call(en.target.querySelectorAll(".reveal-clip:not(.in)"), function (c) { c.classList.add("in"); });
        wio.unobserve(en.target);
      });
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.02 });
    parents.forEach(function (p) { wio.observe(p); });
  })();

  observeReveals();

  /* ── nav + progress ───────────────────────────────────────── */
  var nav = byId("nav");
  var lastY = -1;
  function onScroll() {
    var y = window.scrollY || window.pageYOffset;
    if (y !== lastY) {
      lastY = y;
      if (nav) nav.classList.toggle("solid", y > 60);
    }
  }
  window.addEventListener("scroll", function () {
    if (window.requestAnimationFrame) requestAnimationFrame(onScroll); else onScroll();
  }, { passive: true });
  onScroll();

  /* ── transport ────────────────────────────────────────────────
     The site runs on a clock and a playhead, the way an edit does.
     The timecode is real: it counts the time you have actually spent
     on the page, at the 25fps his footage is cut at. The playhead is
     your position in the page, and you can drag it. */
  (function () {
    var SECS = [["top", "OVERTURE"], ["reel", "REEL"], ["selected", "SELECTED"],
                ["range", "RANGE"], ["index", "INDEX"], ["about", "ABOUT"], ["contact", "CONTACT"]];
    var bar = el("div", "transport");
    bar.setAttribute("aria-hidden", "false");
    var tc = el("span", "tc", "TC 00:00:00:00");
    // the scene label is two spans so a phone can drop the scene NAME and keep the
    // number whole. Clipping it put "SC 01 · OVERT" at the frame edge, and a word that
    // stops mid-letter reads as broken rather than as small.
    var sec = el("span", "sec");
    var secNum = el("span", "sec-n", "SC 01");
    var secName = el("span", "sec-name", " · OVERTURE");
    sec.appendChild(secNum); sec.appendChild(secName);
    var track = document.createElement("input");
    track.type = "range"; track.min = "0"; track.max = "1000"; track.value = "0"; track.step = "1";
    track.className = "track";
    track.setAttribute("aria-label", "Position in the page");
    bar.appendChild(tc); bar.appendChild(track); bar.appendChild(sec);
    document.body.appendChild(bar);
    document.body.classList.add("has-transport");

    function maxScroll() { return Math.max(1, document.body.scrollHeight - window.innerHeight); }
    var dragging = false;
    function paint() {
      if (!dragging) track.value = String(Math.round((window.scrollY || 0) / maxScroll() * 1000));
      var y = (window.scrollY || 0) + window.innerHeight * 0.35, cur = SECS[0];
      for (var i = 0; i < SECS.length; i++) {
        var n = document.getElementById(SECS[i][0]);
        if (n && n.offsetTop <= y) cur = SECS[i];
      }
      var idx = SECS.indexOf(cur) + 1;
      secNum.textContent = "SC " + (idx < 10 ? "0" : "") + idx;
      secName.textContent = " · " + cur[1];
    }
    track.addEventListener("input", function () {
      dragging = true;
      window.scrollTo(0, Math.round(track.value / 1000 * maxScroll()));
    });
    ["change", "blur"].forEach(function (ev) { track.addEventListener(ev, function () { dragging = false; }); });

    var t0 = null;
    function frame() {
      if (t0 === null) t0 = performance.now();
      var ms = performance.now() - t0;
      var f = Math.floor(ms / 40) % 25, secs = Math.floor(ms / 1000);
      var hh = Math.floor(secs / 3600), mm = Math.floor(secs / 60) % 60, ss = secs % 60;
      var pad = function (n) { return (n < 10 ? "0" : "") + n; };
      tc.textContent = "TC " + pad(hh) + ":" + pad(mm) + ":" + pad(ss) + ":" + pad(f);
      requestAnimationFrame(frame);
    }
    window.addEventListener("scroll", function () { requestAnimationFrame(paint); }, { passive: true });
    window.addEventListener("resize", paint);
    paint();
    if (!reduced && window.requestAnimationFrame) requestAnimationFrame(frame);
  })();

  /* ── parallax ─────────────────────────────────────────────── */
  if (!reduced && !touch) {
    var pxItems = [].slice.call(document.querySelectorAll("[data-parallax]"));
    var ticking = false;
    function parallax() {
      ticking = false;
      var vh = window.innerHeight;
      pxItems.forEach(function (n) {
        var r = n.getBoundingClientRect();
        if (r.bottom < -200 || r.top > vh + 200) return;
        var f = parseFloat(n.getAttribute("data-parallax")) || 0.05;
        var off = (r.top + r.height / 2 - vh / 2) * f;
        n.style.transform = "translate3d(0," + off.toFixed(2) + "px,0)";
      });
      var hero = document.querySelector(".ov-media");
      if (hero) {
        var y = window.scrollY || 0;
        if (y < vh) hero.style.transform = "translate3d(0," + (y * 0.18).toFixed(1) + "px,0) scale(" + (1 + y / (vh * 8)).toFixed(3) + ")";
      }
    }
    window.addEventListener("scroll", function () {
      if (!ticking) { ticking = true; requestAnimationFrame(parallax); }
    }, { passive: true });
    parallax();
  }

  /* ── custom cursor ────────────────────────────────────────── */
  var cur = byId("cursor");
  if (cur && !touch) {
    var dot = cur.querySelector(".cur-dot");
    var ring = cur.querySelector(".cur-ring");
    var label = byId("curLabel");
    var mx = window.innerWidth / 2, my = window.innerHeight / 2;
    var rx = mx, ry = my;
    window.addEventListener("mousemove", function (e) {
      mx = e.clientX; my = e.clientY;
      cur.classList.add("on");
      dot.style.transform = "translate(" + mx + "px," + my + "px) translate(-50%,-50%)";
    }, { passive: true });
    (function loop() {
      rx += (mx - rx) * 0.16;
      ry += (my - ry) * 0.16;
      ring.style.transform = "translate(" + rx.toFixed(1) + "px," + ry.toFixed(1) + "px) translate(-50%,-50%)";
      label.style.transform = "translate(" + rx.toFixed(1) + "px," + (ry + 46).toFixed(1) + "px) translate(-50%,-50%)";
      requestAnimationFrame(loop);
    })();
    document.addEventListener("mouseover", function (e) {
      var t = e.target.closest ? e.target.closest("a,button,.card,.scene,.webtile") : null;
      var isPlay = e.target.closest ? e.target.closest("video,.cinema-frame,.scene-media") : null;
      cur.classList.toggle("hover", !!t && !isPlay);
      cur.classList.toggle("play", !!isPlay);
      if (label) label.textContent = isPlay ? "PLAY" : (t ? "OPEN" : "");
    });
    document.addEventListener("mouseleave", function () { cur.classList.remove("on"); });
  }

  /* ── deep link from the world: #piece-<id> ────────────────── */
  (function () {
    var h = location.hash || "";
    if (h.indexOf("#piece-") !== 0) return;
    var p = piece(h.slice(7));
    if (p) setTimeout(function () { openLightbox(p); }, 150);
  })();

  /* ── misc ─────────────────────────────────────────────────── */
  var y = byId("year");
  if (y) y.textContent = new Date().getFullYear();
})();

/* analytics: loaded late, counted once, never in the way of the page. */
(function(){try{var s=document.createElement('script');s.src='assets/js/analytics.js';s.defer=true;document.head.appendChild(s);}catch(e){}})();
