/* PAPERWORK — the series page.
   One rule for every tile: the poster loads first, the 720 loop plays only
   while the tile is on screen, and the full-size file opens on click. */
(function () {
  "use strict";
  var D = window.PAPERWORK || { series: [], archive: [] };
  var REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // the copy and the count come from the data, so they cannot go stale
  var stand = document.querySelector(".pw-stand");
  if (stand && D.standfirst) stand.textContent = D.standfirst;
  var facts = document.querySelectorAll(".pw-facts span");
  if (facts.length && D.series) facts[0].textContent = D.series.length + " pieces";
  var seriesEl = document.getElementById("series");
  if (seriesEl && D.series) seriesEl.setAttribute("aria-label", "The " + D.series.length + " pieces, in order");

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var lb = document.getElementById("lightbox");
  var lbMedia = document.getElementById("lbMedia");
  var lbMeta = document.getElementById("lbMeta");
  var lbTitle = document.getElementById("lbTitle");
  var lbBlurb = document.getElementById("lbBlurb");
  var lbNote = document.getElementById("lbNote");
  var lbOpen = document.getElementById("lbOpen");
  var lbClose = document.getElementById("lbClose");
  var lbLastFocus = null;
  var previews = [];

  function pauseAll() {
    previews.forEach(function (v) { try { v.pause(); } catch (e) {} });
  }

  function openPiece(p) {
    pauseAll();
    lbMedia.innerHTML = "";
    var v = document.createElement("video");
    v.src = p.full;
    v.poster = p.poster;
    v.controls = true;
    v.autoplay = true;
    v.playsInline = true;
    v.setAttribute("playsinline", "");
    v.setAttribute("preload", "metadata");
    lbMedia.appendChild(v);
    var pr = v.play(); if (pr && pr.catch) pr.catch(function () {});
    lbMeta.textContent = "Paperwork " + String(p.slot).padStart(2, "0") + " · " + p.dateLabel + " · " + p.dur + " s";
    lbTitle.textContent = p.title;
    lbBlurb.textContent = p.blurb;
    lbNote.textContent = p.note;
    lbOpen.href = p.full;
    lb.hidden = false;
    document.body.classList.add("lb-open");
    lbLastFocus = document.activeElement;
    setTimeout(function () { if (lbClose) lbClose.focus(); }, 40);
  }

  function closePiece() {
    if (lb.hidden) return;
    lb.hidden = true;
    document.body.classList.remove("lb-open");
    lbMedia.innerHTML = "";
    if (lbLastFocus && lbLastFocus.focus) lbLastFocus.focus();
  }

  if (lb) {
    lbClose.addEventListener("click", closePiece);
    lb.addEventListener("click", function (e) { if (e.target === lb) closePiece(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !lb.hidden) closePiece();
    });
  }

  // ── the fifteen, in order ────────────────────────────────
  var series = document.getElementById("series");
  D.series.forEach(function (p, i) {
    var item = el("article", "pw-item");
    item.id = "piece-" + p.slug;

    var fig = el("figure", "pw-media");
    var v = document.createElement("video");
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    v.setAttribute("preload", "none");
    v.setAttribute("aria-hidden", "true");
    v.tabIndex = -1;
    // the tile is drawn small: use the 296 px thumb, fall back to the full poster
    v.poster = p.thumb || p.poster;
    v.dataset.src = p.preview;
    fig.appendChild(v);
    previews.push(v);

    var play = el("button", "pw-play");
    play.type = "button";
    play.setAttribute("aria-label", "Play " + p.title + " full size");
    play.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
    play.addEventListener("click", function () { openPiece(p); });
    fig.appendChild(play);

    var open = el("button", "pw-open", "Open full file");
    open.type = "button";
    open.addEventListener("click", function () { openPiece(p); });
    fig.appendChild(open);

    var body = el("div", "pw-body");
    body.appendChild(el("p", "pw-num", String(i + 1).padStart(2, "0")));
    body.appendChild(el("h2", "pw-title", p.title));
    body.appendChild(el("p", "pw-meta", p.dateLabel + " · " + p.dur + " s · 1080 × 1920"));
    body.appendChild(el("p", "pw-blurb", p.blurb));
    var note = el("p", "pw-note");
    note.appendChild(el("span", "pw-note-h", "How it was made"));
    note.appendChild(document.createTextNode(p.note));
    body.appendChild(note);

    item.appendChild(fig);
    item.appendChild(body);
    series.appendChild(item);

    if (!REDUCED && "IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting && e.intersectionRatio > 0.35) {
            if (!v.src) v.src = v.dataset.src;
            play.hidden = true;
            var pr = v.play(); if (pr && pr.catch) pr.catch(function () { play.hidden = false; });
          } else {
            v.pause();
            play.hidden = false;
          }
        });
      }, { threshold: [0, 0.35, 0.6] });
      io.observe(item);
    }
  });

  // ── the archive ──────────────────────────────────────────
  var arch = document.getElementById("archive");
  if (arch && D.archive.length) {
    var head = el("div", "pw-archive-head");
    var left = el("div");
    left.appendChild(el("p", "slate", "Archive"));
    left.appendChild(el("h2", null, "The rest of the pile."));
    var right = el("p", null, D.archive.length + " pieces held back from the series. Same build, same paper, different draw.");
    head.appendChild(left); head.appendChild(right);
    arch.appendChild(head);

    var grid = el("div", "pw-cards");
    D.archive.forEach(function (c) {
      var fig2 = el("figure", "pw-card");
      var img = document.createElement("img");
      img.src = c.thumb;
      img.alt = c.title + ", " + c.caption;
      img.loading = "lazy";
      img.decoding = "async";
      img.width = 296; img.height = 526;
      fig2.appendChild(img);
      var cap = el("figcaption");
      cap.appendChild(el("p", "pw-card-t", c.title));
      cap.appendChild(el("p", "pw-card-d", c.dateLabel));
      cap.appendChild(el("p", "pw-card-c", c.caption));
      fig2.appendChild(cap);
      grid.appendChild(fig2);
    });
    arch.appendChild(grid);

    var link = el("a", "pw-archive-link", "Back to the portfolio ↑");
    link.href = "../#selected";
    arch.appendChild(link);
    arch.hidden = false;
  }

  var year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());

  // deep link: /paperwork/#piece-<slug>
  if (location.hash.indexOf("#piece-") === 0) {
    var slug = location.hash.replace("#piece-", "");
    var hit = D.series.filter(function (p) { return p.slug === slug; })[0];
    if (hit) setTimeout(function () { openPiece(hit); }, 120);
  }
})();
