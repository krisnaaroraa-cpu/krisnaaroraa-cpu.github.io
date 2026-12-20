/* THE OPENING — a three-level cut game that gates the portfolio.
   Stop the playhead inside the lit range. Three clears and the site opens.
   A returning visitor is not asked twice; the Lab can replay it. */
(function () {
  "use strict";
  var KEY = "raaghav.gate.v1";
  var gate = document.getElementById("gate");
  if (!gate) return;

  var body = document.body;
  var track = document.getElementById("gateTrack");
  var rangeEl = document.getElementById("gateRange");
  var headEl = document.getElementById("gateHead");
  var btn = document.getElementById("gateBtn");
  var meta = document.getElementById("gateMeta");
  var line = document.getElementById("gateP");
  var skip = document.getElementById("gateSkip");
  var live = document.getElementById("gateLive");
  var flash = document.getElementById("gateFlash");

  var REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var LEVELS = [
    { speed: 0.52, width: 0.30, word: "Wide cut. Stop the playhead in the light." },
    { speed: 0.86, width: 0.20, word: "Tighter. Same rule." },
    { speed: 1.18, width: 0.13, word: "Last one. Frame it." }
  ];

  var level = 0, cleared = 0, pos = 0, dir = 1, running = false, last = 0, lock = false;
  var r0 = 0.1, rw = 0.3;

  function clearedBefore() {
    try { return localStorage.getItem(KEY) === "cleared"; } catch (e) { return false; }
  }
  function remember() {
    try { localStorage.setItem(KEY, "cleared"); } catch (e) {}
  }

  function setRange() {
    var cfg = LEVELS[level] || LEVELS[LEVELS.length - 1];
    rw = cfg.width;
    // never hug the ends: the first clear should be a fair one
    r0 = 0.10 + Math.random() * (0.80 - rw);
    rangeEl.style.left = (r0 * 100) + "%";
    rangeEl.style.width = (rw * 100) + "%";
  }

  function paint() {
    headEl.style.left = (pos * 100) + "%";
    headEl.setAttribute("aria-valuenow", Math.round(pos * 100));
  }

  function tick(ts) {
    if (!running) return;
    if (!last) last = ts;
    var dt = Math.min(0.05, (ts - last) / 1000);
    last = ts;
    var speed = (LEVELS[level] ? LEVELS[level].speed : 1.18) * (REDUCED ? 0.62 : 1);
    pos += dir * speed * dt;
    if (pos >= 1) { pos = 1; dir = -1; }
    if (pos <= 0) { pos = 0; dir = 1; }
    paint();
    requestAnimationFrame(tick);
  }

  function start() {
    if (running) return;
    running = true; last = 0;
    requestAnimationFrame(tick);
  }
  function stop() { running = false; }

  function unlock(group) {
    var nodes = document.querySelectorAll('[data-gate="' + group + '"]');
    for (var i = 0; i < nodes.length; i++) nodes[i].removeAttribute("data-gate");
  }

  function openAll() {
    var nodes = document.querySelectorAll("[data-gate]");
    for (var i = 0; i < nodes.length; i++) nodes[i].removeAttribute("data-gate");
    body.classList.remove("is-gated");
    gate.classList.add("gate-done");
    stop();
    remember();
    setTimeout(function () {
      gate.setAttribute("hidden", "");
      gate.style.display = "none";
      var target = document.getElementById("top");
      if (target) target.focus && target.focus();
    }, 620);
  }

  function hit() {
    cleared++;
    if (live) live.textContent = "Level " + cleared + " clear.";
    if (flash) { flash.classList.add("on"); setTimeout(function () { flash.classList.remove("on"); }, 420); }
    stop();
    if (cleared >= LEVELS.length) {
      if (line) line.textContent = "That is the cut. The site is open.";
      if (btn) btn.textContent = "OPEN";
      if (btn) btn.classList.add("open");
      unlock(1); unlock(2); unlock(3);
      // show what just opened, then step aside
      gate.classList.add("gate-lifting");
      setTimeout(openAll, 900);
      return;
    }
    // reveal the group this clear unlocked, in place, then go on
    unlock(cleared);
    gate.classList.add("gate-peek");
    setTimeout(function () {
      gate.classList.remove("gate-peek");
      level = cleared;
      setRange();
      if (line) line.textContent = LEVELS[level].word;
      if (meta) meta.textContent = "LEVEL " + (level + 1) + " OF " + LEVELS.length + " · " + cleared + " CLEARED";
      lock = false;
      start();
    }, 780);
  }

  function press() {
    if (lock) return;
    if (cleared >= LEVELS.length) { openAll(); return; }
    lock = true;
    var inside = pos >= r0 && pos <= r0 + rw;
    if (inside) { hit(); return; }
    // a miss: say so, do not punish, let them go again
    gate.classList.add("gate-miss");
    if (live) live.textContent = "Missed. Try again.";
    if (meta) meta.textContent = "MISSED · LEVEL " + (level + 1) + " OF " + LEVELS.length;
    setTimeout(function () {
      gate.classList.remove("gate-miss");
      if (meta) meta.textContent = "LEVEL " + (level + 1) + " OF " + LEVELS.length + " · " + cleared + " CLEARED";
      lock = false;
    }, 520);
  }

  function begin() {
    body.classList.add("is-gated");
    gate.removeAttribute("hidden");
    level = 0; cleared = 0; pos = 0; dir = 1;
    setRange(); paint();
    if (meta) meta.textContent = "LEVEL 1 OF " + LEVELS.length + " · 0 CLEARED";
    if (line) line.textContent = LEVELS[0].word;
    start();
  }

  // a small hook so the harness can play it honestly rather than guessing
  window.__gate = {
    state: function () { return { pos: pos, r0: r0, rw: rw, level: level, cleared: cleared, done: gate.hasAttribute("hidden") }; },
    press: press
  };

  if (clearedBefore()) {
    // returning visitor: no gate, the site is simply open
    gate.setAttribute("hidden", "");
    gate.style.display = "none";
    return;
  }

  begin();

  btn.addEventListener("click", function (e) { e.preventDefault(); press(); });
  track.addEventListener("pointerdown", function (e) { e.preventDefault(); press(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === " " || e.key === "Spacebar" || e.key === "Enter") {
      if (gate.hasAttribute("hidden")) return;
      e.preventDefault(); press();
    }
  });
  if (skip) skip.addEventListener("click", function () { openAll(); });

})();
