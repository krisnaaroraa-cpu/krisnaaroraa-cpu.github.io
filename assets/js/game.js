/* ══════════════════════════════════════════════════════════════
   THE DARK ROOM — intro game
   You are the enlarger. Hold the light on a print until it sets,
   then get off it before it burns. Eight sheets, each a new twist.
   Everything you hear is synthesised here. No samples, no licences.
   ══════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  var WORKS = window.WORKS || { pieces: [] };
  var PIECES = (WORKS.pieces || []).slice();

  // the eight prints the game hands back: picked for variety, not just the newest eight
  var REVEAL_IDS = ["armillary", "kadak", "roblox", "windmill", "speaker", "bust", "props", "interior-living"];
  var REVEAL = REVEAL_IDS.map(function (id) {
    for (var i = 0; i < PIECES.length; i++) if (PIECES[i].id === id) return PIECES[i];
    return null;
  }).filter(Boolean);
  if (REVEAL.length < 8) {
    PIECES.forEach(function (p) { if (REVEAL.indexOf(p) < 0 && REVEAL.length < 8) REVEAL.push(p); });
  }

  /* ── the eight sheets ─────────────────────────────────────── */
  var SHEETS = [
    { prints: 3, dev: 0.66, drain: 0.10, burn: 0,     light: 122, time: 40,
      name: "THREE PRINTS", tip: "HOLD THE LIGHT ON A PRINT UNTIL IT SETS" },
    { prints: 3, dev: 0.70, drain: 0.12, burn: 0.60,  light: 114, time: 32,
      name: "DON'T OVEREXPOSE", tip: "SET IT, THEN GET OFF IT BEFORE IT BURNS" },
    { prints: 4, dev: 0.74, drain: 0.55, burn: 0.60,  light: 108, time: 28,
      name: "FAST HANDS", tip: "AN UNLIT PRINT LOSES ITS IMAGE FAST" },
    { prints: 4, dev: 0.74, drain: 0.34, burn: 0.55,  light: 104, time: 28,
      drift: 26, name: "DRIFT", tip: "THE PRINTS ARE MOVING" },
    { prints: 4, dev: 0.76, drain: 0.34, burn: 0.52,  light: 98,  time: 26,
      flare: true, name: "FLARE", tip: "KEEP THE LIGHT OFF THE FLARE" },
    { prints: 5, dev: 0.80, drain: 0.44, burn: 0.48,  light: 92,  time: 28,
      flare: true, drift: 18, name: "NIGHT SHIFT", tip: "FLARE AND DRIFT TOGETHER" },
    { prints: 5, dev: 0.84, drain: 0.40, burn: 0.48,  light: 60,  time: 28,
      name: "SMALL LIGHT", tip: "A MUCH SMALLER LIGHT. AIM CAREFULLY" },
    { prints: 6, dev: 0.90, drain: 0.50, burn: 0.45,  light: 76,  time: 30,
      flare: true, drift: 20, name: "THE FINAL SHEET", tip: "EVERYTHING AT ONCE. GOOD LUCK" }
  ];

  var stage = document.getElementById("stage");
  var ctx = stage.getContext("2d", { alpha: false });
  var $ = function (id) { return document.getElementById(id); };

  var hudSheet = $("hudSheet"), hudSheets = $("hudSheets");
  var hudDone = $("hudDone"), hudTotal = $("hudTotal");
  var hudScore = $("hudScore"), hudStreak = $("hudStreak"), streakWrap = $("streakWrap");
  var bar = $("bar"), ticks = $("ticks"), hint = $("hint");
  var cardStart = $("card-start"), cardReveal = $("card-reveal");
  var cardFail = $("card-fail"), cardEnd = $("card-end");
  var revealKicker = $("revealKicker"), revealImg = $("revealImg");
  var revealTitle = $("revealTitle"), revealMeta = $("revealMeta"), revealBlurb = $("revealBlurb");
  var revealMedia = document.querySelector(".reveal-media");
  var btnNext = $("btn-next");

  var W = 0, H = 0, DPR = 1;
  var IMG = {}, READY = 0;

  var S = {
    mode: "intro",         // intro | play | reveal | fail | end | done
    sheet: 0,
    prints: [],
    score: 0,
    streak: 0,
    ruined: 0,
    sets: 0,
    time: 0,
    timeMax: 1,
    banner: 0,
    flash: 0,
    shake: 0,
    flare: null,
    light: { x: 0, y: 0, tx: 0, ty: 0, r: 110, touch: false },
    parts: [],
    pops: [],
    rings: [],
    last: 0,
    t: 0,
    reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches
  };

  /* ── assets ───────────────────────────────────────────────── */
  REVEAL.forEach(function (p) {
    var im = new Image();
    im.onload = function () { READY++; };
    im.onerror = function () { READY++; };
    im.src = p.poster || p.src;
    IMG[p.id] = im;
  });

  /* ── audio: everything synthesised ────────────────────────── */
  var A = { ctx: null, master: null, music: null, hum: null, humGain: null, on: true, step: 0, next: 0, chord: 0 };

  var CHORDS = [
    [0, 3, 7, 10], [0, 3, 7, 14], [-2, 3, 7, 10], [-4, 0, 5, 9],
    [-5, 0, 3, 10], [-2, 2, 7, 11], [-4, 0, 4, 7], [-7, 0, 3, 7]
  ];

  function audioInit() {
    if (A.ctx) { if (A.ctx.state === "suspended") A.ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { A.ctx = new AC(); } catch (e) { return; }
    if (A.ctx.state === "suspended") { try { A.ctx.resume(); } catch (e) {} }
    A.master = A.ctx.createGain();
    A.master.gain.value = 0.85;
    A.master.connect(A.ctx.destination);

    // developing hum: pitch rises with the print you are working on
    A.hum = A.ctx.createOscillator();
    A.hum.type = "sine";
    A.hum.frequency.value = 130;
    A.humGain = A.ctx.createGain();
    A.humGain.gain.value = 0;
    A.hum.connect(A.humGain);
    A.humGain.connect(A.master);
    A.hum.start();

    A.next = A.ctx.currentTime + 0.1;
  }

  function tone(freq, dur, type, gain, when, glide) {
    if (!A.ctx || !A.on) return;
    var t = (when || A.ctx.currentTime);
    var o = A.ctx.createOscillator();
    var g = A.ctx.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(20, glide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain || 0.12, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(A.master);
    o.start(t); o.stop(t + dur + 0.03);
  }

  function noise(dur, gain, when, hp) {
    if (!A.ctx || !A.on) return;
    var t = (when || A.ctx.currentTime);
    var len = Math.max(1, Math.floor(A.ctx.sampleRate * dur));
    var buf = A.ctx.createBuffer(1, len, A.ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = A.ctx.createBufferSource();
    src.buffer = buf;
    var f = A.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = hp || 600;
    var g = A.ctx.createGain();
    g.gain.setValueAtTime(gain || 0.08, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(A.master);
    src.start(t);
  }

  var sfx = {
    set: function () {
      tone(720, 0.16, "sine", 0.16);
      tone(1080, 0.22, "sine", 0.09, A.ctx && A.ctx.currentTime + 0.03);
      noise(0.10, 0.05, null, 2400);
    },
    burn: function () {
      tone(96, 0.34, "sawtooth", 0.16, null, 54);
      noise(0.30, 0.14, null, 300);
    },
    ruin: function () {
      tone(220, 0.28, "square", 0.09, null, 80);
      noise(0.22, 0.10, null, 900);
    },
    clear: function () {
      var t = A.ctx ? A.ctx.currentTime : 0;
      [0, 4, 7, 12].forEach(function (n, i) {
        tone(330 * Math.pow(2, n / 12), 0.42, "triangle", 0.10, t + i * 0.07);
      });
    },
    fail: function () {
      var t = A.ctx ? A.ctx.currentTime : 0;
      tone(220, 0.5, "sine", 0.10, t, 110);
      tone(165, 0.6, "sine", 0.08, t + 0.1, 82);
    },
    ui: function () { tone(560, 0.06, "sine", 0.07); },
    end: function () {
      var t = A.ctx ? A.ctx.currentTime : 0;
      [0, 4, 7, 12, 16, 19].forEach(function (n, i) {
        tone(262 * Math.pow(2, n / 12), 0.7, "triangle", 0.09, t + i * 0.1);
      });
    }
  };

  function musicTick() {
    if (!A.ctx || !A.on) return;
    var now = A.ctx.currentTime;
    var stepDur = 0.30;
    while (A.next < now + 0.4) {
      var st = A.step % 16;
      var ch = CHORDS[(S.mode === "play" ? S.sheet : 0) % CHORDS.length];
      var root = 110;
      // arpeggio
      var n = ch[st % ch.length] + (st >= 8 ? 12 : 0);
      var f = root * Math.pow(2, n / 12) * 2;
      var g = 0.030 + (st % 4 === 0 ? 0.016 : 0);
      tone(f, 0.34, "triangle", g, A.next);
      // bass on the bar
      if (st % 8 === 0) tone(root * Math.pow(2, ch[0] / 12) / 2, 0.7, "sine", 0.055, A.next);
      A.next += stepDur;
      A.step++;
    }
  }

  // browsers only start audio on a real gesture: unlock on the first one, whatever it is
  function unlock() {
    if (A.ctx && A.ctx.state === "suspended") { try { A.ctx.resume(); } catch (e) {} }
    else if (!A.ctx) { /* created later on first real click */ }
  }
  document.addEventListener("pointerdown", unlock, true);
  document.addEventListener("pointermove", unlock, { passive: true });
  document.addEventListener("keydown", unlock);
  document.addEventListener("touchstart", unlock, { passive: true });

  /* ── geometry ─────────────────────────────────────────────── */
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = stage.clientWidth || window.innerWidth;
    H = stage.clientHeight || window.innerHeight;
    stage.width = Math.floor(W * DPR);
    stage.height = Math.floor(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (S.mode === "play" || S.mode === "intro") layout();
    if (!S.light.x) { S.light.x = W / 2; S.light.y = H / 2; S.light.tx = W / 2; S.light.ty = H / 2; }
  }
  window.addEventListener("resize", resize);

  function aspectOf(p) {
    var r = p.ratio || "9:16";
    if (r === "9:16") return 9 / 16;
    if (r === "4:5") return 4 / 5;
    if (r === "16:10") return 16 / 10;
    if (r === "3:2") return 3 / 2;
    return 16 / 9;
  }

  function layout() {
    var cfg = SHEETS[S.sheet] || SHEETS[0];
    var n = cfg.prints;
    var narrow = W < 620;
    var cols = narrow ? (n <= 2 ? n : 2) : (n <= 3 ? n : (n === 4 ? 2 : 3));
    var rows = Math.ceil(n / cols);
    var top = H * 0.19, bottom = H * 0.86;
    var left = W * 0.09, right = W * 0.91;
    var cellW = (right - left) / cols;
    var cellH = (bottom - top) / rows;

    S.prints = [];
    for (var i = 0; i < n; i++) {
      var p = REVEAL[(S.sheet * 3 + i) % REVEAL.length];
      var asp = aspectOf(p);
      var maxW = Math.min(cellW * (narrow ? 0.86 : 0.70), narrow ? 210 : 300);
      var maxH = Math.min(cellH * 0.78, H * 0.34);
      var h = Math.min(maxH, maxW / asp);
      var w = h * asp;
      var col = i % cols, row = Math.floor(i / cols);
      var bx = left + cellW * (col + 0.5);
      var by = top + cellH * (row + 0.5);
      S.prints.push({
        piece: p, img: IMG[p.id],
        bx: bx, by: by, x: bx, y: by,
        w: w, h: h, asp: asp,
        dev: 0, set: false, ruined: false, burn: 0, lit: false, clean: true, touched: false, lock: 0,
        phase: Math.random() * Math.PI * 2, seed: Math.random()
      });
    }
    hudTotal.textContent = n;
  }

  /* ── state helpers ────────────────────────────────────────── */
  function setMode(m) { S.mode = m; }

  function startSheet(i) {
    S.sheet = Math.max(0, Math.min(SHEETS.length - 1, i));
    var cfg = SHEETS[S.sheet];
    layout();
    S.time = cfg.time; S.timeMax = cfg.time;
    S.banner = 2.6;
    S.flare = cfg.flare ? { x: W * 0.5, y: H * 0.45, r: Math.min(W, H) * 0.075, t: 0 } : null;
    S.light.r = cfg.light;
    hudSheet.textContent = ("0" + (S.sheet + 1)).slice(-2);
    hudSheets.textContent = ("0" + SHEETS.length).slice(-2);
    hudDone.textContent = "0";
    hint.textContent = cfg.tip;
    setMode("play");
    updateTicks();
  }

  function updateTicks() {
    ticks.innerHTML = "";
    for (var i = 0; i < SHEETS.length; i++) {
      var s = document.createElement("span");
      if (i < S.sheet) s.className = "on";
      ticks.appendChild(s);
    }
  }

  function multiplier() { return Math.min(3, 1 + 0.15 * S.streak); }

  function hudUpdate() {
    hudScore.textContent = S.score;
    hudStreak.innerHTML = "&times;" + multiplier().toFixed(1);
    streakWrap.classList.toggle("hot", S.streak >= 3);
  }

  function setPrintCount() {
    var done = S.prints.filter(function (p) { return p.set; }).length;
    hudDone.textContent = done;
    return done;
  }

  /* ── input ────────────────────────────────────────────────── */
  function pointTo(e) {
    var r = stage.getBoundingClientRect();
    S.light.tx = e.clientX - r.left;
    S.light.ty = e.clientY - r.top - (S.light.touch ? 62 : 0);
  }
  stage.addEventListener("pointermove", function (e) {
    if (e.pointerType === "touch") S.light.touch = true;
    pointTo(e);
    if (S.mode === "play" && hint.style.opacity !== "0") hint.style.opacity = "0";
  });
  stage.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "touch") S.light.touch = true;
    pointTo(e);
    audioInit();
    if (S.mode === "play" && hint.style.opacity !== "0") hint.style.opacity = "0";
  });
  stage.addEventListener("touchmove", function (e) {
    if (e.touches && e.touches[0]) {
      S.light.touch = true;
      pointTo(e.touches[0]);
    }
  }, { passive: true });

  /* ── particles ────────────────────────────────────────────── */
  function burst(x, y, n, hue, power) {
    if (S.reduced) n = Math.ceil(n / 3);
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = (0.4 + Math.random() * 1.2) * (power || 1) * 90;
      S.parts.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20,
        life: 0, max: 0.5 + Math.random() * 0.7,
        size: 1 + Math.random() * 2.4, hue: hue
      });
    }
  }
  function ring(x, y, r0, color) {
    S.rings.push({ x: x, y: y, r: r0, max: Math.min(r0 * 5, Math.min(W, H) * 0.62), life: 0, dur: 0.55, color: color });
  }
  function pop(x, y, text, color) {
    S.pops.push({ x: x, y: y, text: text, color: color || "#ffb347", life: 0, dur: 1.1 });
  }

  /* ── update ───────────────────────────────────────────────── */
  function update(dt) {
    S.t += dt;
    if (S.banner > 0) S.banner -= dt;
    if (S.flash > 0) S.flash = Math.max(0, S.flash - dt * 2.2);
    if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 26);

    // light easing: weight in the movement
    var k = 1 - Math.pow(0.0016, dt);
    S.light.x += (S.light.tx - S.light.x) * k;
    S.light.y += (S.light.ty - S.light.y) * k;

    if (S.mode === "intro" || S.mode === "done") {
      // ambient drift so the tray is never dead
      var cx = W / 2, cy = H / 2;
      S.light.tx = cx + Math.sin(S.t * 0.42) * W * 0.22 + Math.sin(S.t * 0.17) * W * 0.07;
      S.light.ty = cy + Math.cos(S.t * 0.33) * H * 0.16;
      S.light.x += (S.light.tx - S.light.x) * Math.min(1, dt * 2);
      S.light.y += (S.light.ty - S.light.y) * Math.min(1, dt * 2);
    }

    // flare path
    if (S.flare) {
      S.flare.t += dt;
      S.flare.x = W * 0.5 + Math.sin(S.flare.t * 0.55) * W * 0.33;
      S.flare.y = H * 0.5 + Math.sin(S.flare.t * 0.83 + 1.1) * H * 0.26;
    }

    var developing = 0, developingDev = 0;

    if (S.mode === "play") {
      var cfg = SHEETS[S.sheet];
      S.time -= dt;
      bar.style.transform = "scaleX(" + Math.max(0, S.time / S.timeMax) + ")";
      if (S.time <= 0) { failSheet(); return; }

      for (var i = 0; i < S.prints.length; i++) {
        var p = S.prints[i];
        // drift
        if (cfg.drift) {
          p.x = p.bx + Math.sin(S.t * 0.5 + p.phase) * cfg.drift;
          p.y = p.by + Math.cos(S.t * 0.42 + p.phase * 1.7) * cfg.drift * 0.6;
        } else {
          p.x = p.bx; p.y = p.by;
        }

        var hw = p.w / 2, hh = p.h / 2;
        var dx = Math.max(Math.abs(S.light.x - p.x) - hw, 0);
        var dy = Math.max(Math.abs(S.light.y - p.y) - hh, 0);
        var near = Math.sqrt(dx * dx + dy * dy);
        p.lit = near < S.light.r * 0.85;

        // flare damage
        if (S.flare) {
          var fdx = S.light.x - S.flare.x, fdy = S.light.y - S.flare.y;
          if (Math.sqrt(fdx * fdx + fdy * fdy) < S.flare.r + S.light.r * 0.5) {
            S.flash = Math.max(S.flash, 0.55);
            S.shake = Math.max(S.shake, 6);
            if (p.dev > 0 && !p.set) { p.dev = Math.max(0, p.dev - dt * 0.55); p.clean = false; }
          }
        }

        if (p.lock > 0) p.lock = Math.max(0, p.lock - dt);

        if (!p.set && !p.ruined && !(p.lock > 0)) {
          if (p.lit) {
            if (!p.touched) { p.touched = true; }
            p.dev += dt * cfg.dev;
            developing = 1; developingDev = p.dev;
            if (Math.random() < dt * 22) {
              burst(S.light.x + (Math.random() - 0.5) * 30, S.light.y + (Math.random() - 0.5) * 30, 1, 40, 0.3);
            }
            if (p.dev >= 1) {
              p.dev = 1; p.set = true;
              S.sets++;
              S.streak++;
              var pts = Math.round((100 + (p.clean ? 40 : 0)) * multiplier());
              S.score += pts;
              pop(p.x, p.y - p.h / 2 - 6, "+" + pts + (S.streak > 2 ? "  x" + multiplier().toFixed(1) : ""), "#ffd08a");
              burst(p.x, p.y, 22, 42, 1.3);
              ring(p.x, p.y, Math.max(p.w, p.h) * 0.45, "rgba(255,208,138,");
              S.flash = Math.max(S.flash, 0.5);
              S.shake = Math.max(S.shake, 7);
              sfx.set();
              hudUpdate();
              setPrintCount();
              if (setPrintCount() === S.prints.length) { clearSheet(); return; }
            }
          } else if (p.dev > 0) {
            p.dev = Math.max(0, p.dev - dt * cfg.drain);
            if (p.dev < 0.98 && p.touched) p.clean = false;
          }
        } else if (p.set && cfg.burn > 0) {
          // overexposure: lingering on a set print burns it
          if (p.lit) {
            p.burn += dt;
            if (Math.random() < dt * 18) burst(S.light.x, S.light.y, 1, 12, 0.5);
            if (p.burn > cfg.burn) ruinPrint(p, pts0(p));
          } else {
            p.burn = Math.max(0, p.burn - dt * 0.7);
          }
        }
      }
    }

    // hum follows the print you are working on
    if (A.hum && A.ctx) {
      var target = developing ? 0.055 : 0;
      A.humGain.gain.value += (target - A.humGain.gain.value) * Math.min(1, dt * 12);
      A.hum.frequency.value = 130 + developingDev * 300;
    }

    // particles
    for (var j = S.parts.length - 1; j >= 0; j--) {
      var q = S.parts[j];
      q.life += dt;
      q.x += q.vx * dt; q.y += q.vy * dt;
      q.vy += 40 * dt; q.vx *= 0.985;
      if (q.life > q.max) S.parts.splice(j, 1);
    }
    for (var r = S.rings.length - 1; r >= 0; r--) {
      var g = S.rings[r];
      g.life += dt;
      g.r += (g.max - g.r) * Math.min(1, dt * 6);
      if (g.life > g.dur) S.rings.splice(r, 1);
    }
    for (var k2 = S.pops.length - 1; k2 >= 0; k2--) {
      var pp = S.pops[k2];
      pp.life += dt; pp.y -= dt * 26;
      if (pp.life > pp.dur) S.pops.splice(k2, 1);
    }
  }

  function pts0(p) { return p; }

  function ruinPrint(p) {
    p.set = false; p.ruined = false;
    p.dev = 0.35; p.burn = 0; p.clean = false; p.touched = true; p.lock = 0.85;
    S.streak = 0; S.ruined++;
    S.score = Math.max(0, S.score - 60);
    burst(p.x, p.y, 26, 10, 1.1);
    pop(p.x, p.y - p.h / 2 - 6, "BURNT", "#ff6b5a");
    S.shake = Math.max(S.shake, 12);
    S.flash = Math.max(S.flash, 0.7);
    sfx.burn();
    hudUpdate();
    setPrintCount();
  }

  /* ── sheet outcomes ───────────────────────────────────────── */
  function clearSheet() {
    var cfg = SHEETS[S.sheet];
    var bonus = Math.round(Math.max(0, S.time) * 9 + S.streak * 22);
    S.score += bonus;
    hudUpdate();
    S.shake = Math.max(S.shake, 10);
    S.flash = Math.max(S.flash, 0.8);
    sfx.clear();
    for (var i = 0; i < 3; i++) ring(W * (0.3 + i * 0.2), H * 0.5, 40, "rgba(255,179,71,");
    setMode("reveal");
    showReveal(S.sheet, bonus);
  }

  function failSheet() {
    setMode("fail");
    S.streak = 0;
    hudUpdate();
    sfx.fail();
    cardFail.hidden = false;
  }

  function showReveal(index, bonus) {
    var p = REVEAL[index % REVEAL.length];
    revealKicker.textContent = "SHEET " + ("0" + (index + 1)).slice(-2) + " CLEARED" +
      (bonus ? " · +" + bonus : "");
    revealImg.src = p.poster || p.src;
    revealImg.alt = p.title;
    revealTitle.textContent = p.title;
    revealMeta.textContent = p.meta || "";
    revealBlurb.textContent = p.blurb || "";
    if (revealMedia) revealMedia.className = "reveal-media" + (aspectOf(p) < 1 ? " portrait" : "");
    btnNext.textContent = index >= SHEETS.length - 1 ? "FINISH" : "NEXT SHEET";
    cardReveal.hidden = false;
  }

  function nextSheet() {
    cardReveal.hidden = true;
    sfx.ui();
    if (S.sheet >= SHEETS.length - 1) { endGame(); return; }
    startSheet(S.sheet + 1);
  }

  function endGame() {
    setMode("end");
    var best = 0;
    try { best = parseInt(localStorage.getItem("dr_best") || "0", 10) || 0; } catch (e) {}
    if (S.score > best) { best = S.score; try { localStorage.setItem("dr_best", String(best)); } catch (e) {} }
    var rank = "APPRENTICE";
    if (S.score >= 4000) rank = "PRINTER";
    if (S.score >= 8000) rank = "MASTER PRINTER";
    if (S.score >= 12000) rank = "DARKROOM LEGEND";
    $("endScore").textContent = S.score;
    $("endRank").textContent = rank;
    $("endLine").textContent = "Eight sheets, developed by hand. " +
      (S.ruined ? S.ruined + " print" + (S.ruined === 1 ? "" : "s") + " burnt along the way." : "Not one print burnt.");
    $("endBest").textContent = "BEST " + best;
    cardEnd.hidden = false;
    sfx.end();
    for (var i = 0; i < 5; i++) ring(W * (0.2 + i * 0.15), H * (0.4 + Math.random() * 0.2), 30, "rgba(255,179,71,");
  }

  /* ── render ───────────────────────────────────────────────── */
  function render() {
    var cfg = SHEETS[S.sheet] || SHEETS[0];
    ctx.save();
    if (S.shake > 0.2 && !S.reduced) {
      ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
    }

    // room
    var bg = ctx.createRadialGradient(W * 0.5, H * 0.42, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.8);
    bg.addColorStop(0, "#0d0d12");
    bg.addColorStop(1, "#050507");
    ctx.fillStyle = bg;
    ctx.fillRect(-40, -40, W + 80, H + 80);

    // tray
    ctx.strokeStyle = "rgba(244,240,232,.05)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(W * 0.06, H * 0.9); ctx.lineTo(W * 0.94, H * 0.9);
    ctx.stroke();

    // prints
    for (var i = 0; i < S.prints.length; i++) {
      var p = S.prints[i];
      var x = p.x - p.w / 2, y = p.y - p.h / 2;
      ctx.save();
      // paper
      ctx.fillStyle = "#111116";
      ctx.fillRect(x, y, p.w, p.h);
      if (p.img && p.img.complete && p.img.naturalWidth) {
        var a = 0.13 + 0.87 * p.dev;
        ctx.globalAlpha = a;
        drawCover(p.img, x, y, p.w, p.h);
        ctx.globalAlpha = 1;
      }
      // wet wash while developing
      if (!p.set && p.dev > 0.02) {
        ctx.globalAlpha = (1 - p.dev) * 0.5;
        ctx.fillStyle = "#2a1c10";
        ctx.fillRect(x, y, p.w, p.h);
        ctx.globalAlpha = 1;
      }
      // border
      var lit = p.lit && S.mode === "play";
      ctx.lineWidth = p.set ? 1.5 : 1;
      ctx.strokeStyle = p.set ? "rgba(255,179,71,.85)"
        : lit ? "rgba(255,208,138,.75)"
        : "rgba(244,240,232,.16)";
      ctx.strokeRect(x + 0.5, y + 0.5, p.w - 1, p.h - 1);

      // set tick
      if (p.set) {
        ctx.fillStyle = "rgba(255,179,71,.9)";
        ctx.fillRect(x + 6, y + 6, 10, 1.5);
        ctx.fillRect(x + 6, y + 6, 1.5, 10);
      }
      // burn warning ring on a set print
      if (p.set && cfg.burn > 0 && p.burn > 0.02) {
        var f = Math.min(1, p.burn / cfg.burn);
        ctx.strokeStyle = "rgba(255,90,70," + (0.35 + 0.6 * f) + ")";
        ctx.lineWidth = 2;
        ctx.strokeRect(x - 3, y - 3, p.w + 6, p.h + 6);
      }
      // freshly burnt: smudged, cannot be worked for a moment
      if (p.lock > 0) {
        ctx.globalAlpha = Math.min(0.6, p.lock * 0.8);
        ctx.fillStyle = "#2a0f0c";
        ctx.fillRect(x, y, p.w, p.h);
        ctx.globalAlpha = 1;
        ctx.fillStyle = "rgba(255,110,90,.85)";
        ctx.font = "500 9px ui-monospace,SFMono-Regular,Menlo,monospace";
        ctx.textAlign = "center";
        ctx.fillText("BURNT", p.x, p.y + 3);
      }
      // progress bar
      if (!p.set) {
        var bw = p.w, bh = 3;
        ctx.fillStyle = "rgba(244,240,232,.12)";
        ctx.fillRect(x, y + p.h + 8, bw, bh);
        ctx.fillStyle = p.dev > 0.9 ? "#ffe0b0" : "#ffb347";
        ctx.fillRect(x, y + p.h + 8, bw * p.dev, bh);
      }
      ctx.restore();
    }

    // flare
    if (S.flare) {
      var fg = ctx.createRadialGradient(S.flare.x, S.flare.y, 0, S.flare.x, S.flare.y, S.flare.r * 2.6);
      fg.addColorStop(0, "rgba(255,120,90,.42)");
      fg.addColorStop(0.45, "rgba(255,80,60,.11)");
      fg.addColorStop(1, "rgba(255,80,60,0)");
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.arc(S.flare.x, S.flare.y, S.flare.r * 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255,120,90,.35)";
      ctx.beginPath(); ctx.arc(S.flare.x, S.flare.y, S.flare.r, 0, Math.PI * 2); ctx.stroke();
    }

    // light
    var lr = S.light.r;
    var lg = ctx.createRadialGradient(S.light.x, S.light.y, 0, S.light.x, S.light.y, lr);
    lg.addColorStop(0, "rgba(255,246,230,.95)");
    lg.addColorStop(0.16, "rgba(255,228,190,.55)");
    lg.addColorStop(0.55, "rgba(255,190,120,.16)");
    lg.addColorStop(1, "rgba(255,170,90,0)");
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.arc(S.light.x, S.light.y, lr, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = "source-over";

    // enlarger head / cursor
    ctx.strokeStyle = "rgba(255,240,220,.5)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(S.light.x, S.light.y, lr * 0.28, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(S.light.x - 9, S.light.y); ctx.lineTo(S.light.x + 9, S.light.y);
    ctx.moveTo(S.light.x, S.light.y - 9); ctx.lineTo(S.light.x, S.light.y + 9);
    ctx.stroke();

    // particles
    for (var j = 0; j < S.parts.length; j++) {
      var q = S.parts[j];
      var life = 1 - q.life / q.max;
      ctx.globalAlpha = Math.max(0, life) * 0.9;
      ctx.fillStyle = q.hue > 20 ? "rgba(255,208,138,1)" : "rgba(255,110,80,1)";
      ctx.beginPath(); ctx.arc(q.x, q.y, q.size * life, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // rings
    for (var r = 0; r < S.rings.length; r++) {
      var g = S.rings[r];
      var t = g.life / g.dur;
      ctx.strokeStyle = g.color + (0.55 * (1 - t)) + ")";
      ctx.lineWidth = 2 * (1 - t) + 0.5;
      ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2); ctx.stroke();
    }

    // score pops
    ctx.textAlign = "center";
    for (var k = 0; k < S.pops.length; k++) {
      var pp = S.pops[k];
      var tt = pp.life / pp.dur;
      ctx.globalAlpha = 1 - tt * tt;
      ctx.fillStyle = pp.color;
      ctx.font = "500 13px ui-monospace,SFMono-Regular,Menlo,monospace";
      ctx.fillText(pp.text, pp.x, pp.y);
    }
    ctx.globalAlpha = 1;

    // sheet banner
    if (S.banner > 0 && (S.mode === "play")) {
      var al = Math.min(1, S.banner / 0.6);
      ctx.globalAlpha = al;
      ctx.fillStyle = "rgba(6,6,8,.6)";
      ctx.fillRect(0, H * 0.5 - 58, W, 116);
      ctx.fillStyle = "rgba(255,179,71,.9)";
      ctx.font = "500 10px ui-monospace,SFMono-Regular,Menlo,monospace";
      ctx.fillText("SHEET " + ("0" + (S.sheet + 1)).slice(-2) + " · " + SHEETS[S.sheet].name, W / 2, H * 0.5 - 12);
      ctx.fillStyle = "rgba(244,240,232,.9)";
      ctx.font = "400 15px ui-monospace,SFMono-Regular,Menlo,monospace";
      ctx.fillText(SHEETS[S.sheet].tip, W / 2, H * 0.5 + 18);
      ctx.globalAlpha = 1;
    }

    // flash
    if (S.flash > 0) {
      ctx.fillStyle = "rgba(255,235,200," + (S.flash * 0.22) + ")";
      ctx.fillRect(0, 0, W, H);
    }

    // vignette
    var vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.78);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,.72)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    ctx.restore();
  }

  function drawCover(img, x, y, w, h) {
    var iw = img.naturalWidth, ih = img.naturalHeight;
    var s = Math.max(w / iw, h / ih);
    var dw = iw * s, dh = ih * s;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }

  /* ── loop ─────────────────────────────────────────────────── */
  function frame(t) {
    var dt = Math.min(0.05, (t - (S.last || t)) / 1000);
    S.last = t;
    update(dt);
    render();
    musicTick();
    requestAnimationFrame(frame);
  }

  /* ── flow ─────────────────────────────────────────────────── */
  function begin() {
    audioInit();
    sfx.ui();
    cardStart.hidden = true;
    document.body.classList.add("locked");
    S.score = 0; S.streak = 0; S.ruined = 0; S.sets = 0;
    hudUpdate();
    startSheet(0);
  }

  function finish() {
    var host = document.getElementById("game");
    var back = host && host.getAttribute("data-back");
    if (back) { location.href = back; return; }
    cardStart.hidden = true; cardReveal.hidden = true; cardFail.hidden = true; cardEnd.hidden = true;
    setMode("done");
    document.getElementById("game").classList.add("done");
    document.body.classList.remove("locked");
    if (A.humGain) A.humGain.gain.value = 0;
    window.scrollTo({ top: 0, behavior: "auto" });
    setTimeout(function () { document.getElementById("game").classList.add("gone"); }, 800);
  }

  function replay() {
    document.getElementById("game").classList.remove("done", "gone");
    document.body.classList.add("locked");
    cardStart.hidden = false;
    cardReveal.hidden = true; cardFail.hidden = true; cardEnd.hidden = true;
    setMode("intro");
    S.sheet = 0;
    S.score = 0; S.streak = 0; S.ruined = 0;
    hudUpdate();
    layout();
    window.scrollTo(0, 0);
  }

  $("btn-start").addEventListener("click", begin);
  $("btn-skip").addEventListener("click", function () { audioInit(); finish(); });
  $("skip").addEventListener("click", function (e) { e.preventDefault(); audioInit(); finish(); });
  $("btn-retry").addEventListener("click", function () {
    cardFail.hidden = true;
    sfx.ui();
    startSheet(S.sheet);
  });
  btnNext.addEventListener("click", nextSheet);
  $("btn-work").addEventListener("click", finish);
  $("btn-replay").addEventListener("click", function () { cardEnd.hidden = true; replay(); });
  $("btn-mute").addEventListener("click", function () {
    A.on = !A.on;
    this.textContent = A.on ? "SOUND ON" : "SOUND OFF";
    if (A.master) A.master.gain.value = A.on ? 0.85 : 0;
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && S.mode !== "done") finish();
  });

  /* ── boot ─────────────────────────────────────────────────── */
  resize();
  layout();
  hudUpdate();
  requestAnimationFrame(frame);

  var q = new URLSearchParams(location.search);
  if (q.has("site")) { cardStart.hidden = true; finish(); }
  else if (q.has("play")) { cardStart.hidden = true; begin(); }
  else if (q.has("sheet")) {
    cardStart.hidden = true;
    document.body.classList.add("locked");
    S.score = 0; S.streak = 0;
    startSheet(Math.max(0, parseInt(q.get("sheet"), 10) || 0));
  } else {
    document.body.classList.add("locked");
  }

  window.DarkRoom = {
    state: S,
    replay: replay,
    finish: finish,
    next: nextSheet,
    begin: begin,
    startSheet: startSheet,
    sheets: SHEETS
  };
})();
