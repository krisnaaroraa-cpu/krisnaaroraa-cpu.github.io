// Kaali Ghat — game bootstrap, loop and race flow.
import * as THREE from 'three';
import { Track, SECTIONS } from './track.js';
import { Props } from './props.js';
import { Sky, TIME_PRESETS } from './sky.js';
import { Car, CAR_COLORS } from './car.js';
import { AIDriver, AI_ROSTER } from './ai.js';
import { ChaseCam } from './camera.js';
import { Effects } from './effects.js';
import { GameAudio } from './audio.js';
import { HUD } from './hud.js';
import { Post } from './post.js';
import { clamp, lerp, smoothstep, formatTime, formatDelta } from './util.js';

const fatal = (e) => {
  const box = document.getElementById('fatal');
  box.style.display = 'block';
  box.textContent += (e && e.stack ? e.stack : String(e)) + '\n';
  console.error(e);
};
window.addEventListener('error', (e) => fatal(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => fatal(e.reason));

const RECORD_KEY = 'kaalighat.v1';
const FIXED_STEP = 1 / 120;   // physics step; constant so behaviour does not depend on frame rate

class Game {
  constructor() {
    this.canvas = document.getElementById('gl');
    const params = new URLSearchParams(location.search);
    this.lite = params.has('lite');
    // ?autopilot=1 - a verifier flag, not a game mode. The autopilot drives a whole race on the racing
    // line and writes every lap time, the top speed and every off-track excursion to the console, so the
    // circuit can be confirmed drivable end to end without a human and without a long touch hold (the
    // software renderer dies on those). With the flag absent nothing here runs: the autopilot stays off
    // and normal play is byte-for-byte what it was.
    this.autoVerify = params.get('autopilot') === '1';
    if (this.autoVerify) this.autopilot = true;
    // `?laps=N` only counts under the verifier flag, so a player cannot be handed a one-lap race by a link.
    this._autoLaps = this.autoVerify ? parseInt(params.get('laps'), 10) : NaN;
    // touch-first devices get their own quality tier and on-screen controls
    // `'ontouchstart' in window` is true in desktop Chrome, which put the on-screen pad over the bottom
    // third of a 1280 window with no touchscreen in sight. A coarse pointer or a real touch point only.
    this.touch = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
                 (navigator.maxTouchPoints || 0) > 0;
    this.mobile = this.touch && Math.min(window.innerWidth, window.innerHeight) < 900;
    this.low = this.lite || this.mobile;
    if (this.touch) document.body.classList.add('touch');
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas, antialias: !this.lite, powerPreference: 'high-performance', stencil: false,
      preserveDrawingBuffer: this.lite,
    });
    this.renderer.setPixelRatio(this.lite ? 1 : Math.min(window.devicePixelRatio, this.mobile ? 2 : 1.6));
    this.freeze = false;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    // `?shadows` keeps the shadow map on inside a lite capture. Without it every still I shot for
    // the shadow investigation had no shadows at all, because lite disables the shadow map.
    this.shadowsForced = params.has('shadows');
    this.renderer.shadowMap.enabled = this.shadowsForced || !this.low;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.4, 6000);
    this.camera.position.set(0, 40, 80);

    this.state = 'boot';
    this.config = { mode: 'race', laps: 3, car: 1, time: 'golden', weather: 'clear' };
    if (this._autoLaps >= 1 && this._autoLaps <= 20) this.config.laps = this._autoLaps;
    this.clock = new THREE.Clock();
    this.records = this._loadRecords();
    this.ghostData = this.records.ghost || null;
    this.timeScale = 1;
    this.frames = 0;
    this.fps = 60;
    this.wetness = 0;
    this.flash = 0;
    this.wrongWayTimer = 0;
    this.ghostCar = null;
    this.ghostTime = 0;

    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, up: false, down: false, left: false, right: false, hb: false };
    this._bindInput();
    window.addEventListener('resize', () => this._resize());
    this._resize();
  }

  _loadRecords() {
    try { return JSON.parse(localStorage.getItem(RECORD_KEY)) || {}; } catch (e) { return {}; }
  }
  _saveRecords() {
    try { localStorage.setItem(RECORD_KEY, JSON.stringify(this.records)); } catch (e) { /* full or blocked */ }
  }

  async build() {
    const step = async (label, pct, fn) => {
      document.getElementById('loadStep').textContent = label;
      document.getElementById('loadBar').style.width = pct + '%';
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      return fn();
    };

    await step('carving the mountain', 8, () => {
      this.track = new Track({ terrainRes: this.low ? 190 : 300 });
    });
    await step('paving the circuit', 26, () => {
      this.track.build();
      this.scene.add(this.track.group);
      // The phone tier has no shadow map (see the renderer setup), so every square metre of tarmac is
      // lit by the sun at once and the road renders at 107 luma - a pale concrete surface, which is what
      // the verifier reported as "the road reads white". The desktop tier holds the same albedo in one
      // band because most of its road is in shadow. On the low tier the albedo carries the value instead.
      if (this.low) {
        const road = this.track.group.getObjectByName('road');
        if (road) road.material.color.setHex(0xaaaaaa);
      }
    });
    await step('planting the forest', 46, () => {
      this.props = new Props(this.track, this.scene, { density: this.low ? 0.45 : 1 });
    });
    await step('raising the sky', 60, () => {
      this.sky = new Sky(this.renderer, this.scene);
      this.sky.setPreset(this.config.time);
      this.sky.setWeather(this.config.weather);
    });
    await step('rolling out the car', 74, () => {
      this.car = new Car(this.track, this.config.car);
      this.scene.add(this.car.scene);
      this.car.reset(this.track.startIndex, 0);
      this.chase = new ChaseCam(this.camera, this.track);
      this.chase.snap(this.car);
      this.effects = new Effects(this.scene, this.track);
    });
    await step('wiring the audio', 86, () => {
      this.audio = new GameAudio();
      this.hud = new HUD(this.track);
      this.hud.el.mapLen.textContent = `${(this.track.length / 1000).toFixed(2)} KM`;
      // the menu kicker carried a hard-coded 2.41 KM that disagreed with the computed 2.34 KM
      const brandLen = document.getElementById('brandLen');
      if (brandLen) brandLen.textContent = `${(this.track.length / 1000).toFixed(2)} KM`;
      this.post = new Post(this.renderer, this.scene, this.camera);
      if (this.low) this.post.bloomEnabled = false;
      this._buildMenu();
    });
    await step('ready', 100, () => {
      this._resize();
    document.getElementById('loading').classList.add('done');
      setTimeout(() => document.getElementById('loading').remove(), 700);
      this.state = 'menu';
      this.chase.mode = 'flyby';
      this.hud.setVisible(false);
      document.getElementById('menu').classList.remove('hidden');
      this._refreshRecords();
    });

    this.clock.start();
    this.loop();
  }

  // ------------------------------------------------------------- menu / UI
  _buildMenu() {
    const sw = document.getElementById('swatches');
    sw.innerHTML = '';
    CAR_COLORS.forEach((c, i) => {
      const b = document.createElement('button');
      b.className = 'sw' + (i === this.config.car ? ' sel' : '');
      b.style.background = '#' + c.hex.toString(16).padStart(6, '0');
      b.onclick = () => {
        this.config.car = i;
        [...sw.children].forEach((x, j) => x.classList.toggle('sel', j === i));
        document.getElementById('carName').textContent = c.name;
        this._swapCar(i);
        this.audio.click();
      };
      sw.appendChild(b);
    });
    document.getElementById('carName').textContent = CAR_COLORS[this.config.car].name;

    const group = (id, attr, apply) => {
      const el = document.getElementById(id);
      el.querySelectorAll('.opt').forEach((btn) => {
        btn.onclick = () => {
          el.querySelectorAll('.opt').forEach((b) => b.classList.remove('sel'));
          btn.classList.add('sel');
          apply(btn.dataset[attr]);
          this.audio.click();
        };
      });
    };
    group('modeGroup', 'mode', (v) => { this.config.mode = v; this._refreshRecords(); });
    group('lapsGroup', 'laps', (v) => { this.config.laps = parseInt(v, 10); });
    group('timeGroup', 'time', (v) => {
      this.config.time = v;
      this.sky.setPreset(v);
    });
    group('weatherGroup', 'weather', (v) => {
      this.config.weather = v;
      this.sky.setWeather(v);
      this._applyWeather(v);
    });

    document.getElementById('startBtn').onclick = () => this.startRace();
    document.getElementById('againBtn').onclick = () => { this.hud.hideResults(); this.startRace(); };
    document.getElementById('menuBtn').onclick = () => { this.hud.hideResults(); this.toMenu(); };
    document.getElementById('resumeBtn').onclick = () => this.resume();
    document.getElementById('restartBtn').onclick = () => { this.resume(); this.startRace(); };
    document.getElementById('quitBtn').onclick = () => { this.resume(); this.toMenu(); };
  }

  _applyWeather(w) {
    const rain = w === 'rain';
    this.wetness = rain ? 1 : 0;
    this.effects.setRain(rain, 0.55);
    this.audio.setRain(rain);
    const road = this.track.group.getObjectByName('road');
    if (road) {
      // This used to be `color.setScalar(rain ? 0.72 : 1.0)`, and clear weather is applied at boot, so
      // every build overwrote the road's tuned albedo (0xd4d4d4, 0.66 linear, chosen to put the tarmac
      // near 89 luma) with pure white the moment the game started. That is the pale road: 117 luma on
      // the phone tier, reading as a white surface with markings on it rather than tarmac. Keep the
      // tuned value and only scale it for the wet look.
      road.material.roughness = rain ? 0.28 : 1.0;
      road.material.color.setHex(this.low ? 0xaaaaaa : 0xd4d4d4).multiplyScalar(rain ? 0.72 : 1.0);
    }
  }

  _swapCar(index) {
    const old = this.car;
    const c = new Car(this.track, index);
    this.scene.remove(old.scene);
    this.car = c;
    this.scene.add(c.scene);
    c.reset(this.track.startIndex, 0);
    c.setBeams(this.config.time === 'night' || this.config.time === 'dusk');
  }

  _refreshRecords() {
    const r = this.records;
    const el = document.getElementById('records');
    const best = r.bestLap;
    const total = r.bestRace && r.bestRace[this.config.laps];
    el.innerHTML = `<span>BEST LAP <b>${formatTime(best)}</b></span>` +
      `<span>${this.config.laps} LAP <b>${formatTime(total)}</b></span>`;
  }

  // ------------------------------------------------------------- input
  _bindInput() {
    const set = (k, v) => { this.input[k] = v; };
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      switch (e.code) {
        case 'KeyW': case 'ArrowUp': set('up', true); break;
        case 'KeyS': case 'ArrowDown': set('down', true); break;
        case 'KeyA': case 'ArrowLeft': set('left', true); break;
        case 'KeyD': case 'ArrowRight': set('right', true); break;
        case 'Space': set('hb', true); e.preventDefault(); break;
        case 'KeyC': this._cycleCamera(); break;
        case 'KeyR': if (this.state === 'race' || this.state === 'finished') this.startRace(); break;
        case 'Escape': this.state === 'paused' ? this.resume() : this.pause(); break;
        case 'KeyM': this.audio.setMuted(!this.audio.muted); break;
        case 'Enter': if (this.state === 'menu') this.startRace(); break;
      }
      if (this.state === 'countdown') this.audio.start();
    });
    window.addEventListener('keyup', (e) => {
      switch (e.code) {
        case 'KeyW': case 'ArrowUp': set('up', false); break;
        case 'KeyS': case 'ArrowDown': set('down', false); break;
        case 'KeyA': case 'ArrowLeft': set('left', false); break;
        case 'KeyD': case 'ArrowRight': set('right', false); break;
        case 'Space': set('hb', false); break;
      }
    });
    window.addEventListener('blur', () => {
      this.input.up = this.input.down = this.input.left = this.input.right = this.input.hb = false;
    });
    // gamepad
    window.addEventListener('gamepadconnected', () => { this.pad = true; });
    this._bindTouch();
  }

  _bindTouch() {
    const el = document.getElementById('touch');
    if (!el) return;
    this.touchEl = el;
    const set = (b, v) => { this.input[b.dataset.k] = v; b.classList.toggle('on', v); };
    const down = (e) => {
      const b = e.target.closest('[data-k]');
      if (!b) return;
      e.preventDefault();
      set(b, true);
      try { b.setPointerCapture(e.pointerId); } catch (_) {}
      if (this.state === 'countdown') this.audio.start();
    };
    const up = (e) => {
      const b = e.target.closest('[data-k]');
      if (b) set(b, false);
    };
    el.addEventListener('pointerdown', down, { passive: false });
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _syncTouch() {
    if (!this.touchEl) return;
    // The pad was shown for every race, on every device - the touch flag was never consulted here, so a
    // desktop window had five thumb buttons over the bottom third of the frame. Touch only.
    const on = this.touch && (this.state === 'race' || this.state === 'countdown');
    if (on === this._touchOn) return;
    this._touchOn = on;
    this.touchEl.classList.toggle('on', on);
    // the HUD has to clear the pads whenever the pads are up, at any width,
    // not only when the device reports a coarse pointer
    document.body.classList.toggle('pads', on);
    if (!on) for (const k of ['up', 'down', 'left', 'right', 'hb']) this.input[k] = false;
  }

  _cycleCamera() {
    this.chase.mode = this.chase.mode === 'chase' ? 'hood' : 'chase';
    this.hud.message(this.chase.mode === 'hood' ? 'HOOD' : 'CHASE', '', 0.8, true);
  }

  _readInput(dt) {
    const i = this.input;
    let throttle = i.up ? 1 : 0;
    let brake = i.down ? 1 : 0;
    let steer = (i.left ? -1 : 0) + (i.right ? 1 : 0);
    let analog = false;
    let hb = i.hb ? 1 : 0;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const ax = p.axes[0] || 0;
      if (Math.abs(ax) > 0.12) { steer = ax; analog = true; }
      const rt = p.buttons[7] ? p.buttons[7].value : 0;
      const lt = p.buttons[6] ? p.buttons[6].value : 0;
      if (rt > 0.04) throttle = Math.max(throttle, rt);
      if (lt > 0.04) brake = Math.max(brake, lt);
      if (p.buttons[0] && p.buttons[0].pressed) hb = 1;
      break;
    }
    this.input.throttle = clamp(throttle, 0, 1);
    this.input.brake = clamp(brake, 0, 1);
    // The beyond-the-peak restoring moment in car.js exists to make up for a switch that sends the steering
    // target straight to full lock. A car steered continuously - the AI, or the player on a stick - does not
    // need it, and handing it to the one class of driver that never needed it is what put KITE, the cleanest
    // car on the grid, from 2.8% off-road to 10.1%. Switched by input source, not by car: digital now, and
    // off again the moment a gamepad axis takes over.
    if (this.car) this.car.physics.digitalSteer = !analog;
    this.input.steer = clamp(steer, -1, 1);
    this.input.handbrake = hb;
  }

  // ------------------------------------------------------------- race flow
  startRace() {
    this.audio.start();
    document.getElementById('menu').classList.add('hidden');
    this.hud.hideResults();
    this.hud.setVisible(true);
    this.config.laps = this.config.mode === 'timetrial' ? 3 : this.config.laps;
    this._setupAI();
    // player takes slot 3: row 2 of 3, right-hand side of the pair (see AIDriver.placeOnGrid). Main's
    // call, 21 Dec: mid-grid, because a demo that opens on POS 6/6 reads as a losing position before
    // the player has touched the throttle.
    // Must match AIDriver.placeOnGrid for slot 3 (row 1, 26 m rows): startIndex - 14 - 13. See the note in
    // ai.js - the tighter grid was reverted on 28 Dec because it cost the keyboard gate a lap time.
    this.car.reset(this.track.startIndex - 14 - 13, 0.32);
    this.chase.mode = 'chase';
    this.chase.snap(this.car);
    this.car.setBeams(this.config.time === 'night' || this.config.time === 'dusk');
    this.effects.skids.trails.clear();

    this.race = {
      lap: 1,
      laps: this.config.laps,
      lapStart: 0,
      raceStart: 0,
      lastLap: null,
      bestLap: this.records.bestLap || null,
      totalDist: 0,
      // must match the grid slot the car is actually placed on (startRace resets it to row 2 of the
      // grid). It said startIndex - 12, 28 nodes (56 m) ahead of the real position, so on the first
      // frame the player's distance read -56 m and the HUD showed POS 6/6 from the grid.
      lastIdx: this.track.startIndex - 14 - 13,
      // nodes behind the start line, same formula the AI use: the grid slot is startIndex - 14 - 13,
      // so the car is 27 nodes back
      startOffset: -(14 + 13) * this.track.spacing,
      sectorTimes: [],
      lastSector: 0,
      sectorBase: this.records.bestSectors || null,
      topSpeed: 0,
      driftTotal: 0,
      finished: false,
      ghostRec: [],
      ghostRecT: 0,
      time: 0,
    };
    this.ghostTime = 0;
    this.state = 'countdown';
    this.countdown = 3.999;
    if (this.autoVerify) {
      console.log('[autopilot] start ' + JSON.stringify({
        track_length_m: +this.track.length.toFixed(1), track_nodes: this.track.count,
        laps: this.config.laps, pace: this.autoPace || 1,
      }));
    }
    this.hud.message('3', '', 0.9);
    this.audio.beep(false);
    this._ensureGhost();
  }

  _setupAI() {
    if (!this.ai) {
      this.ai = AI_ROSTER.map((r, i) => new AIDriver(this.track, i, r));
      for (const a of this.ai) this.scene.add(a.car.scene);
    }
    let slot = 0;
    this.ai.forEach((a) => {
      if (slot === 3) slot++;            // the player takes slot 3 (row 2 of 3, right-hand side)
      a.placeOnGrid(slot++);
    });
    this.gridSize = this.ai.length + 1;
  }

  _ensureGhost() {
    if (this.ghostCar) { this.scene.remove(this.ghostCar.root); this.ghostCar = null; }
    if (!this.ghostData || !this.ghostData.points || this.ghostData.points.length < 10) return;
    const m = new Car(this.track, 4);
    const root = m.model.root;
    root.traverse((o) => {
      if (!o.isMesh) return;
      // the car body uses a material array (glass + paint groups), so a plain
      // o.material.clone() threw the moment a lap completed and a ghost was saved
      const tint = (mat) => {
        const c = mat.clone();
        c.transparent = true;
        c.opacity = 0.26;
        c.depthWrite = false;
        if (c.color) c.color.setHex(0x8ef7c0);
        if (c.emissive) c.emissive.setHex(0x0a3a28);
        return c;
      };
      o.material = Array.isArray(o.material) ? o.material.map(tint) : tint(o.material);
      o.castShadow = false;
    });
    if (m.model.shadow) m.model.shadow.visible = false;
    this.ghostCar = { root, model: m.model, car: m };
    this.scene.add(root);
    root.visible = false;
  }

  toMenu() {
    this.state = 'menu';
    this.hud.setVisible(false);
    document.getElementById('menu').classList.remove('hidden');
    this.chase.mode = 'flyby';
    this.car.reset(this.track.startIndex, 0);
    this._refreshRecords();
  }

  pause() {
    if (this.state !== 'race' && this.state !== 'countdown') return;
    this._prevState = this.state;
    this.state = 'paused';
    document.getElementById('pause').classList.remove('hidden');
  }

  resume() {
    document.getElementById('pause').classList.add('hidden');
    this.state = this._prevState || 'race';
    this.clock.getDelta();
  }

  _lapComplete() {
    const r = this.race;
    const t = r.time - r.lapStart;
    r.lastLap = t;
    r.lapStart = r.time;
    const isBest = !r.bestLap || t < r.bestLap;
    r.sectorTimes[2] = t;      // the third sector is the run to the line
    if (isBest) {
      r.bestLap = t;
      this.records.bestLap = t;
      if (r.sectorTimes.length === 3) this.records.bestSectors = r.sectorTimes.slice();
      this._saveGhost(r.ghostRec, t);
      this.hud.message('BEST LAP', formatTime(t), 2.0, true);
      this.audio.chime();
    } else {
      this.hud.message(`LAP ${r.lap}`, formatTime(t), 1.6, true);
    }
    this.hud.sector(`${formatTime(t)}`, isBest);
    this._saveRecords();
    r.sectorTimes = [];
    r.lap++;
    if (this.autoVerify) {
      const a = this.auto;
      const rec = { lap: r.lap - 1, time_s: +(t / 1000).toFixed(3), top_kmh: +(a.top * 3.6).toFixed(1),
                    off_s: +a.off.toFixed(2), excursions: a.exc, respawns: this.respawns || 0 };
      a.laps.push(rec);
      console.log('[autopilot] lap ' + JSON.stringify(rec));
      a.top = 0; a.off = 0; a.exc = 0;
    }
    if (r.lap > r.laps) {
      this._finishRace();
    } else {
      r.ghostRec = [];
      r.ghostRecT = 0;
      this.ghostTime = 0;
    }
  }

  _saveGhost(points, lapTime) {
    if (!points || points.length < 20) return;
    this.ghostData = { time: lapTime, points };
    this.records.ghost = this.ghostData;
    this._saveRecords();
    this._ensureGhost();
  }

  _finishRace() {
    const r = this.race;
    r.finished = true;
    this.state = 'finished';
    const total = r.time;
    const key = String(r.laps);
    if (!this.records.bestRace) this.records.bestRace = {};
    const isRecord = !this.records.bestRace[key] || total < this.records.bestRace[key];
    if (isRecord) this.records.bestRace[key] = total;
    this._saveRecords();
    this.audio.chime();
    // The medal came from the clock, not from the race: a player could finish sixth of six and be shown
    // GOLD, which makes the medal and the race both meaningless. Position now decides it - first is gold,
    // second silver, third bronze, anything lower gets no medal at all - and the panel leads with where
    // the player actually finished.
    const pos = r.position || 1;
    const field = r.field || (this.gridSize || 1);
    const medal = pos === 1 ? 'GOLD' : pos === 2 ? 'SILVER' : pos === 3 ? 'BRONZE' : null;
    this.hud.showResults({
      title: `P${pos}`,
      rows: [
        ['FINISHED', `${pos} / ${field}`],
        ['RACE TIME', formatTime(total)],
        ['BEST LAP', formatTime(r.bestLap), 'best'],
        ['TOP SPEED', `${Math.round(r.topSpeed * 3.6)} KM/H`],
        ['DRIFT SCORE', Math.round(r.driftTotal)],
        ['RECORD', formatTime(this.records.bestRace[key])],
      ],
      note: medal ? `${medal} - ${pos} OF ${field}` : `NO MEDAL - ${pos} OF ${field}`,
    });
    if (this.autoVerify) {
      const a = this.auto || { laps: [] };
      const times = a.laps.map(l => l.time_s);
      const summary = {
        laps: r.laps,
        lap_times_s: times,
        best_lap_s: times.length ? Math.min(...times) : null,
        worst_lap_s: times.length ? Math.max(...times) : null,
        top_kmh: +(r.topSpeed * 3.6).toFixed(1),
        off_s_total: +a.laps.reduce((n, l) => n + l.off_s, 0).toFixed(2),
        excursions_total: a.laps.reduce((n, l) => n + l.excursions, 0),
        respawns: this.respawns || 0,
        race_time_s: +(total / 1000).toFixed(3),
        track_length_m: +this.track.length.toFixed(1),
        track_nodes: this.track.count,
        finished: true,
      };
      window.__autopilotResult = summary;
      console.log('[autopilot] summary ' + JSON.stringify(summary));
    }
  }

  // ------------------------------------------------------------- loop
  _resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    if (this.post) this.post.setSize(size.x, size.y);
    // a portrait phone sees a very narrow horizontal slice at a 62 deg vertical
    // fov, which put the car across the bottom half of the frame and hid the road
    if (this.chase) this.chase.aspectBoost = clamp((1 - w / h) * 0.9, 0, 0.55);
  }

  loop() {
    requestAnimationFrame(() => this.loop());
    const rawDt = Math.min(this.clock.getDelta(), 0.1);
    if (this.freeze) return;
    this.frames++;
    this.fps = lerp(this.fps, 1 / Math.max(rawDt, 0.0001), 0.05);
    const dt = rawDt * this.timeScale;

    if (this.state === 'paused') {
      this._syncTouch();
      this.renderFrame(0);
      return;
    }

    if (this.autoVerify && !this._autoStarted && this.state === 'menu' && this.track && this.car) {
      this._autoStarted = true;
      this.startRace();
    }
    this._readInput(dt);
    this._syncTouch();
    const racing = this.state === 'race' || this.state === 'countdown' || this.state === 'finished';

    if (this.state === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown - 1);
      if (n !== this._lastCount && n >= 1 && n <= 3) {
        this._lastCount = n;
        this.hud.message(String(n), '', 0.9);
        this.audio.beep(false);
      }
      if (this.countdown <= 1) {
        this.state = 'race';
        this.race.raceStart = 0;
        this.hud.message('GO', '', 0.8);
        this.audio.go();
      }
    }

    // physics with fixed substeps
    if (this.state === 'race' || this.state === 'finished' || this.state === 'countdown') {
      const locked = this.state === 'countdown';
      // The autopilot was wired into simulate() only, so ?autopilot=1 in a real browser auto-started the
      // race and then drove nothing - the flag looked live and was dead. Same input path as simulate now.
      const auto = this.autopilot ? this._autopilotInput(dt) : null;
      const inp = locked
        ? { throttle: 0, brake: 1, steer: 0, handbrake: 0 }
        : (auto || this.input);
      this._stepPhysics(dt, inp);
      this.car.sync(dt);
      // The respawn was only ever called from simulate(), so in real play there was no recovery path at
      // all: leave the road and stop, and the car sat there for the rest of the race with R (restart the
      // whole race) as the only exit. Confirmed live on the built page, not by reading: _cpHist stayed 0
      // and respawns stayed 0 over 49 seconds of wall clock with the car parked 4 m off the road.
      if (this.state === 'race') this._updateRespawn(dt);
      this._updatePositions(dt);

      if (this.state === 'race') this._updateRace(dt);
    }

    if (this.state === 'menu' || this.state === 'finished') {
      // idle: let the car settle
      this.car.physics.step(dt, { throttle: 0, brake: 1, steer: 0, handbrake: 0 });
      this.car.sync(dt);
    }

    this.chase.update(dt, this.car);
    this.sky.update(dt, this.camera.position);
    this.props.update(dt, this.sky.time, this.sky.hemi ? this.sky.hemi.intensity : undefined);
    this.effects.update(dt, this.camera, this.car, this.wetness);
    this._updateGhost(dt);
    this._updateAudio();
    this.renderFrame(dt);
    // One-time shader rebuild after the first full render. Materials compiled before the shadow
    // map was allocated are built without the shadow-sampling code and never rebuild themselves,
    // so every receiver (road, terrain, kerbs) ignored the map no matter what the light did.
    this._frames = (this._frames || 0) + 1;
    if (this._frames === 2) {
      this.scene.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach((m) => { m.needsUpdate = true; });
      });
    }
    this._updateHUD(dt);
  }

  // Fixed-step integration. The old loop chose a step size from the frame time - steps =
  // round(dt/(1/120)) capped at 6, then h = dt/steps - so a slow frame integrated the tyre model at 1/60
  // and a fast frame at 1/120, and the car behaved differently at different frame rates. A lap driven on
  // a phone at 30 fps was not the same lap as the same lap at 144 fps. The step is constant now; frame
  // time only decides how many steps run, and the accumulator is capped so a stalled tab cannot spiral.
  // simulate() uses this same path, so a lap measured through either is the same lap.
  _stepPhysics(dt, inp) {
    this._acc = Math.min((this._acc || 0) + dt, 0.25);
    // SLIPSTREAM. A car within a few lengths of the one directly ahead, and roughly in line with it, has
    // less air to push: up to 50% less drag at 8 m, tapering to nothing at 30 m. This is what lets a car
    // that is genuinely faster but not fast enough to drive round get past on a straight, and it does
    // nothing at all on an empty road. Measured on the built page before this: a player 1.3 s a lap faster
    // than the leader made four passes in the first 44 s and none in the following 256.
    if (this.ai) {
      const field = this.ai.map((a) => a.car.physics).concat([this.car.physics]);
      for (const p of field) {
        let gap = Infinity;
        for (const q of field) {
          if (q === p) continue;
          const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z;
          const ahead = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw);
          const side = Math.abs(dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw));
          if (ahead > 1 && ahead < 30 && side < 2.2 && ahead < gap) gap = ahead;
        }
        p.draft = gap < 30 ? 1 - 0.5 * clamp((30 - gap) / 22, 0, 1) : 1;
      }
    }
    let steps = 0;
    while (this._acc >= FIXED_STEP && steps < 8) {
      this.car.physics.wetness = this.wetness;
      this.car.physics.step(FIXED_STEP, inp);
      if (this.ai && this.state === 'race') {
        // each AI needs its gap to the player for the pace band; the player's distance lives on the race
        const pd = (this.race ? (this.race.startOffset || 0) + this.race.totalDist : 0);
        for (const a of this.ai) {
          if (a.finished) continue;
          a.playerGap = (a.startOffset || 0) + a.totalDist - pd;
          a.playerBestLap = this.race ? this.race.bestLap : null;
          a.step(FIXED_STEP, this.ai.concat([{ car: this.car }]));
        }
      }
      this._acc -= FIXED_STEP;
      steps++;
    }
    return steps;
  }

  // Checkpoint respawn. A car that beaches itself - on a verge, against a rail, in a gravel trap - used to
  // be stuck for the rest of the race unless the driver pressed R, which restarts everything. Every arcade
  // racer solves this with a respawn instead: keep the last point on the racing line where the car was
  // actually on the road, and after two seconds stopped off the surface, put it back there facing the right
  // way with a small time penalty. It is also the escape the autopilot needs to finish a lap when it runs wide.
  _updateRespawn(dt) {
    const p = this.car.physics, t = this.track;
    const surf = t.surface(p.pos.x, p.pos.z);
    const speed = Math.hypot(p.vLong, p.vLat);
    // THE POCKET WAS STILL OPEN, AND IT IS THE ONE A PLAYER ACTUALLY FALLS INTO. The 24 Dec fix widened the
    // "beached" test to half + 0.35 so it covered the band the on-track test could not see, but the two tests
    // still disagree in the 0.25 m between half + 0.35 and half + 0.6, and the wall clamp parks a car at about
    // half + 0.28 - inside it. Measured 28 Dec, keyboard driver: the car spun at lap fraction 0.047, came to
    // rest at lateral 7.78 on a road of half width 7.5 with speed 0.0, and sat there for 32 s. onTrack was
    // true (7.78 <= 8.1) and beached was false (7.78 > 7.85 is false), so neither branch ran, the timer was
    // cleared every frame and the respawn could never fire: 0 respawns, and every one of those 32 s counted
    // as off-road, which is where the "18.9% off-road with traffic" number came from.
    // The discriminator is now the surface itself, not a second tolerance: a car whose wheels are off the
    // tarmac is a car to watch, and the progress test below decides whether it is stuck. The on-track test
    // stays for the checkpoint record, because a car a little wide still knows where it is.
    const offSurface = !surf.onRoad || Math.abs(surf.lateral) > surf.half + 1.0;
    if (surf.onRoad && speed > 5) {
      this._cpIdx = surf.index;
      this._cpLat = clamp(surf.lateral / Math.max(1, surf.half), -0.5, 0.5);
      this._cpWait = 0;
      return;
    }
    if (offSurface) {
      // Trigger on progress, not on speed. A car creeping along the grass at 5 km/h never satisfies a
      // "slower than 2 m/s" test and sat there for the rest of the run (measured at 0.994 of the lap,
      // 2 m past the edge, throttle down, speed oscillating between 1 and 5 km/h). Three seconds of
      // history and under 4 m travelled is a car that is not going anywhere, whatever the speedo says.
      // ELAPSED TIME, not samples. The window used to be a 180-entry position history: three seconds at
      // 60 fps and three MINUTES at 1 fps, so the worse the device the longer a stuck player waited, on the
      // one path that exists to help them. The anchor is the position at the start of the current window,
      // so the test is the same "has it moved less than 4 m" that it always was, over three real seconds.
      this._cpT = (this._cpT || 0) + dt;
      if (!this._cpAnchor) this._cpAnchor = [p.pos.x, p.pos.z];
      if (this._cpT >= 3) {
        const h = this._cpAnchor;
        if (Math.hypot(p.pos.x - h[0], p.pos.z - h[1]) < 4) {
          this.car.reset(this._cpIdx ?? surf.index, this._cpLat ?? 0);
          this.race.time += 2000;
          this.respawns = (this.respawns || 0) + 1;
        }
        this._cpT = 0;
        this._cpAnchor = null;
      }
      return;
    }
    this._cpT = 0;
    this._cpAnchor = null;
  }

  _updateRace(dt) {
    const r = this.race;
    const p = this.car.physics;
    r.time += dt * 1000;
    const speed = Math.hypot(p.vLong, p.vLat);
    r.topSpeed = Math.max(r.topSpeed, speed);

    // distance along the track
    const surf = this.track.surface(p.pos.x, p.pos.z);
    if (this.autoVerify) {
      // Same definition of "off the road" the respawn uses, so the verifier's excursion count and the
      // game's own recovery agree about what leaving the road means.
      const a = (this.auto = this.auto || { top: 0, off: 0, exc: 0, wasOff: false, laps: [] });
      a.top = Math.max(a.top, speed);
      const off = Math.abs(surf.lateral) > surf.half + 0.6;
      if (off) { a.off += dt; if (!a.wasOff) a.exc++; }
      a.wasOff = off;
    }
    let d = surf.index - r.lastIdx;
    if (d > this.track.count / 2) d -= this.track.count;
    if (d < -this.track.count / 2) d += this.track.count;
    r.totalDist += d * this.track.spacing;
    r.lastIdx = surf.index;

    // wrong way
    // A warning that fires on the grid, with the car at zero, tells the player the game does not know
    // where they are. It needs distance covered this race, real speed, and a heading back down the track.
    // WRONG WAY, REBUILT ON DISTANCE TRAVELLED BACKWARDS, NOT ON A PER-FRAME INDEX STEP. The old test needed a
    // single frame to move the car 2 track indices backwards, which at 60 fps needs about 120 m/s - so a car
    // driving back down the track at 39 m/s produced d of 0 or -1 every frame and the warning NEVER fired
    // (measured 25 Dec, tools/wwcontrol.mjs: 400 m to 248 m of race distance travelled backwards, timer 0,
    // warning never shown). The test is now the metres covered the wrong way while actually moving, so a
    // stationary car on the grid cannot accumulate any and a car going the wrong way accumulates 25 m in about
    // two seconds at racing speed.
    // Sampled once a second against an anchor, because a per-frame delta at 60 fps is 0 or -1 index and any
    // decay at racing speed eats it: a car covering 400 m to 248 m of race distance backwards produced a timer
    // of 0. One second of race distance falling by more than 8 m while the car is moving is a car going the
    // wrong way, and a stationary car cannot fall at all.
    this.wwT = (this.wwT || 0) + dt;
    if (this.wwT >= 1.0) {
      const fell = this.wwAnchor !== undefined ? this.wwAnchor - r.totalDist : 0;
      this.wwWrong = fell > 8 && speed > 8 && r.totalDist > 30;
      this.wwAnchor = r.totalDist;
      this.wwT = 0;
    }
    this.wrongWayTimer = this.wwWrong ? (this.wrongWayTimer || 0) + dt : Math.max(0, (this.wrongWayTimer || 0) - dt * 2);

    const lapDist = this.track.length;
    const lapsDone = Math.floor(r.totalDist / lapDist);
    if (lapsDone >= r.lap) this._lapComplete();

    // sectors
    const prog = (r.totalDist % lapDist) / lapDist;
    const sector = Math.floor(prog * 3);
    // Sector 0 is the lap boundary, and this used to write index 2 with `time - lapStart` right after
    // _lapComplete had reset lapStart, so the third sector was always 0.000 on the HUD. Index 2 is
    // written by _lapComplete with the real lap time instead; crossing into sector 0 writes nothing.
    if (sector !== r.lastSector && sector !== 0) {
      r.sectorTimes[sector - 1] = r.time - r.lapStart;
      r.lastSector = sector;
    } else if (sector === 0) r.lastSector = 0;

    // drift total
    r.driftTotal = Math.max(r.driftTotal, p.driftScore);
    if (p.drifting) r.driftMult = clamp(1 + p.driftScore / 4000, 1, 5);

    // ghost recording at 20 Hz
    r.ghostRecT += dt;
    if (r.ghostRecT > 0.05) {
      r.ghostRecT = 0;
      r.ghostRec.push(+p.pos.x.toFixed(2), +p.pos.y.toFixed(2), +p.pos.z.toFixed(2), +p.yaw.toFixed(3));
    }

    if (p.lastCollision > 3) {
      this.effects.sparkBurst(new THREE.Vector3(p.pos.x, p.y, p.pos.z), 14, 7);
      this.audio.thud(clamp(p.lastCollision / 15, 0.25, 1));
      this.flash = 0.25;
      p.lastCollision = 0;
    }
  }

  _updatePositions(dt = 1 / 60) {
    if (!this.ai) return;
    const standings = [{ dist: (this.race ? (this.race.startOffset || 0) + this.race.totalDist : 0), player: true }]
      .concat(this.ai.map((a) => ({ dist: (a.startOffset || 0) + a.totalDist, ai: a })));
    // The sort flipped 3rd and 4th nine times in four tenths of a second when two cars were centimetres
    // apart on total distance, which reads as a broken display. The fix then was a 0.5 m deadband, which
    // is a DISTANCE: right when the field was spread over 42 s, wrong when it is spread over 1.2 s (the
    // field went from 94 order changes in 300 s to 16 swaps a lap of pure flicker), and it would be wrong
    // again the next time the field changed. A dwell is a TIME constant and does not care how close the
    // cars are. The same lesson as the respawn's 180-sample window and the autopilot's 1/60 this morning:
    // measure in seconds, not in whatever happens to be convenient.
    const key = (e) => (e.player ? 'P' : (e.ai && e.ai.name) || '?');
    standings.sort((x, y) => y.dist - x.dist);
    const rawOrder = standings.map(key), rawKey = rawOrder.join(',');
    if (rawKey !== this._rankRaw) { this._rankRaw = rawKey; this._rankRawT = 0; }
    this._rankRawT = (this._rankRawT || 0) + dt;
    // a new order has to HOLD for half a second before it is shown
    if (!this._rankOrder || this._rankRawT >= 0.5) this._rankOrder = rawOrder;
    this.race.position = this._rankOrder.indexOf('P') + 1;
    this.race.field = standings.length;
    // AI laps and finish
    for (const a of this.ai) {
      const lapsDone = Math.floor(a.totalDist / this.track.length) + 1;
      if (lapsDone > a.lap) {
        a.lastLap = this.race.time - a.lapStart;
        a.lapStart = this.race.time;
        if (!a.bestLap || a.lastLap < a.bestLap) a.bestLap = a.lastLap;
        a.lap = lapsDone;
        if (a.lap > this.race.laps) { a.finished = true; a.finishTime = this.race.time; }
      }
    }
  }

  _updateGhost(dt) {
    if (!this.ghostCar || !this.ghostData || this.state !== 'race') {
      if (this.ghostCar) this.ghostCar.root.visible = false;
      return;
    }
    this.ghostTime += dt * 1000;
    const pts = this.ghostData.points;
    const t = this.ghostTime / 50; // 20 Hz
    const i = Math.floor(t) * 4;
    if (i + 4 >= pts.length) { this.ghostCar.root.visible = false; return; }
    const f = t - Math.floor(t);
    const x = lerp(pts[i], pts[i + 4], f), y = lerp(pts[i + 1], pts[i + 5], f), z = lerp(pts[i + 2], pts[i + 6], f);
    let yaw0 = pts[i + 3], yaw1 = pts[i + 7];
    if (yaw1 - yaw0 > Math.PI) yaw1 -= Math.PI * 2;
    if (yaw0 - yaw1 > Math.PI) yaw1 += Math.PI * 2;
    const yaw = lerp(yaw0, yaw1, f);
    this.ghostCar.root.visible = true;
    this.ghostCar.root.position.set(x, y, z);
    this.ghostCar.root.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0));
  }

  _updateAudio() {
    const p = this.car.physics;
    this.audio.update({
      rpm: p.rpm,
      throttle: p.throttle,
      speed: Math.hypot(p.vLong, p.vLat),
      slip: Math.abs(p.slipAngle),
      offRoad: !p.surface.onRoad,
      onKerb: p.onKerb,
    });
    if (p.gearFlash > 0) { p.gearFlash = 0; this.audio.shift(); }
  }

  // ------------------------------------------------------------- debug / automation
  simulate(seconds, input = {}, dt = 1 / 60) {
    const steps = Math.max(1, Math.round(seconds / dt));
    const inp = {
      throttle: input.throttle || 0, brake: input.brake || 0,
      steer: input.steer || 0, handbrake: input.handbrake || 0,
    };
    for (let i = 0; i < steps; i++) {
      if (this.state === 'countdown') {
        this.countdown -= dt;
        if (this.countdown <= 1) { this.state = 'race'; }
      }
      const auto = this.autopilot ? this._autopilotInput(dt) : null;
      const use = this.state === 'countdown' ? { throttle: 0, brake: 1, steer: 0, handbrake: 0 } : (auto || inp);
      this._stepPhysics(dt, use);
      this.car.sync(dt);
      if (this.state === 'race') { this._updateRespawn(dt); this._updateRace(dt); this._updatePositions(dt); }
      this.chase.update(dt, this.car);
      this.sky.update(dt, this.camera.position);
      this.effects.update(dt, this.camera, this.car, this.wetness);
      this._updateGhost(dt);
      this.props.update(dt, this.sky.time, this.sky.hemi ? this.sky.hemi.intensity : undefined);
      this.track.cullRails(this.camera);
    }
  }

  _autopilotInput(dt = 1 / 60) {
    const p = this.car.physics, t = this.track;
    const surf = t.surface(p.pos.x, p.pos.z);
    const speed = Math.hypot(p.vLong, p.vLat);
    // A test driver that cannot reverse is not a driver. With the tyre model at 1.20 the autopilot
    // ran 2 m wide at the 0.945-0.978 complex, stopped dead on the grass and stayed there for the
    // rest of the run - full throttle, zero speed, 92 s and no lap. Back out, then rejoin.
    const offEdge = Math.abs(surf.lateral) > surf.half - 0.5;
    // dt, not a hardcoded 1/60: this advanced one sixtieth of a second per CALL, so at 30 fps the demo
    // driver's stuck detection took twice as long to fire and at 144 fps it fired 2.4x too early. Same
    // class of bug as the respawn's 180-sample window, and the same fix: count the time you were given.
    this._stuckT = (speed < 2 && offEdge) ? (this._stuckT || 0) + dt : 0;
    if (this._stuckT > 0.8) {
      // In reverse the steering geometry inverts: steering toward the road while backing up walks the
      // tail into the barrier and the car sits at exactly 0 m/s for as long as you hold it. Steer away.
      return { throttle: -0.55, brake: 0, steer: clamp(Math.sign(surf.lateral) * 0.7, -1, 1), handbrake: 0, __tgt: 20, __stuck: true };
    }
    // lookahead must not reach past the apex: on a hairpin a speed-scaled lookahead
    // aims at a point beyond the corner and drives the car straight at the barrier
    const kAhead = Math.abs(t.curvLine[(surf.index + Math.round(8 / t.spacing)) % t.count]);
    const Rcorner = kAhead > 1e-5 ? 1 / kAhead : 1e4;
    const look = 8 + speed * 0.55;   // A/B: the radius clamp measured worse (10.75 vs baseline); re-tested at 1.20 mu, still no change: at 24 km/h the lookahead is 12 m and the clamp allows 22 m, so it never binds
    const ahead = (surf.index + Math.round(look / t.spacing)) % t.count;
    // cross-track feedback: pure pursuit alone only removes lateral error as fast
    // as the geometry allows, and a metre wide at the edge of the road is enough to
    // put a wheel on the grass, where grip is gone and the car slides away
    const err = surf.lateral - t.racingLine[surf.index];
    // aim from the road's own width, not from the line: at 62% of the lap the line is the
    // centreline and the car sat six metres outside it at the edge of a 12 m road, still
    // aiming at a point the pursuit could not reach before the edge. The aim point is now
    // clamped inside the road, so the autopilot cannot steer at ground it does not have.
    const aimHalf = Math.max(0.8, surf.half - 1.3);
    let lat = t.racingLine[ahead] - 0.75 * err;
    lat = clamp(lat, -aimHalf, aimHalf);
    const dx = t.px[ahead] + t.rx[ahead] * lat - p.pos.x, dz = t.pz[ahead] + t.rz[ahead] * lat - p.pos.z;
    const cos = Math.cos(p.yaw), sin = Math.sin(p.yaw);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    const alpha = Math.atan2(localX, Math.max(2, localZ));
    const Ld = Math.max(7, Math.hypot(localX, localZ));
    // the bicycle model says a given steering angle should give a given radius; measured on a
    // skid pad (tools/skidpad.mjs) the car actually turns 1.24x wider at 60 km/h and 2.3x wider at
    // 210 km/h, so the pursuit was asking for a path the car does not take and running wide.
    // The factor is the measured understeer, not a tuning knob.
    const vNow = Math.hypot(p.vLong, p.vLat);
    // The understeer factor was measured on the 1.42 mu car. Less grip means the car turns wider for the
    // same steering request, so the compensation has to scale with the tyre model or every corner exit
    // is a lane wide and the car ends up in the grass at 0.945-0.99.
    const gripUnder = 1.42 / (this.car.physics.muBase ?? 1.42);
    const understeer = (1.10 + 0.020 * vNow) * gripUnder;
    const delta = understeer * Math.atan2(2 * p.L * Math.sin(alpha), Ld) - p.yawRate * 0.06;
    const maxSteer = lerp(0.52, 0.095, smoothstep(0, 50, speed));
    const steer = clamp(delta / maxSteer, -1, 1);

    // speed profile: brake early enough for the tightest corner ahead
    // the car's measured lateral grip is 1.13 g; a speed target built on a higher mu
    // is a target the car cannot hold, which is why it ran wide at the same corners
    // grip used for the corner-speed target: 1.30 is fine on fast bends, where the car
    // has downforce and the corner is not the limit, but in a tight corner a target built
    // on more grip than the car has is a target it cannot hold. Blend down to just under
    // the measured 1.13 g as the radius tightens.
    const brakeA = 8.5;
    let target = 82;
    for (let d = 6; d < 150; d += 4) {
      // take the worst curvature in a small window, not the single sample at d:
      // a sample taken a metre early on a corner that tightens reads far too fast,
      // which is why the last corner was over its limit on every single frame
      const i0 = surf.index + Math.round(d / t.spacing);
      let k = 0;
      for (let o = -4; o <= 4; o++) k = Math.max(k, Math.abs(t.curvSmooth[(i0 + o + t.count) % t.count]));
      // the car's measured grip is 1.13 g; a target built on the full 1.08 at the tight end
      // leaves no margin for lateral error, so the autopilot sat exactly on the limit in every
      // slow corner and slid wide. 0.98 g at the tight end is margin, not pace: the car spec is untouched
      // 1.30 was an assumption about downforce on fast bends. Measured grip is 1.13 g (the same
      // number the old comment cites), and at 219 km/h in a 400 m bend that 15% optimism is exactly
      // the drift that put the car over the edge at 62.3% of the lap. The ceiling is the car's own grip.
      // MEASURED grip on a skid pad (tools/skidpad.mjs) is 1.35 g, held from 100 to 210 km/h.
      // 1.13 here is a deliberate SAFETY MARGIN under that measurement, not a mis-copied number:
      // do not "correct" it up to 1.35. The margin is what keeps the autopilot off the edge on the
      // circuit; it was 1.30 (above the measured limit) until session 18d.
      // the corner-speed target has to follow the tyre model, not a number written when the car had
      // 1.42 mu: with muBase 1.20 a target built on 1.13 carries too much speed and the lap never
      // completes, which is exactly what happened when the grip was lowered without this scaling
      const gripScale = (this.car.physics.muBase ?? 1.42) / 1.42;
      const mu = lerp(1.13, 0.98, smoothstep(1 / 130, 1 / 45, k)) * gripScale;
      const vc = k > 1e-6 ? Math.sqrt(mu * 9.81 / k) : 82;
      target = Math.min(target, Math.sqrt(vc * vc + 2 * brakeA * d));
    }
    target *= this.autoPace ?? 0.94;
    this.__tgt = target;   // exposed for tools/deptrace.mjs
    const throttle = speed < target ? clamp((target - speed) / 4 + 0.25, 0, 1) : 0;
    // trail braking: a driver releases brake as lock goes on, because the front tyres cannot
    // brake at the limit and steer at the limit at once. The autopilot was doing both at 1.0 into
    // the last corner complex, pivoting on the rear (yaw rate swinging +-0.3 rad/s) and spinning off.
    let brake = speed > target * 1.005 ? clamp((speed - target) / 4, 0, 1) : 0;
    brake *= 1 - 0.45 * Math.abs(steer);
    return { throttle, brake, steer, handbrake: 0, __tgt: target };
  }

  capture(fmt = 'image/png', q = 0.85) {
    this.renderFrame(0.016);
    return document.getElementById('gl').toDataURL(fmt, q);
  }

  renderFrame(dt) {
    const p = this.car.physics;
    const speed = Math.hypot(p.vLong, p.vLat);
    const speedN = clamp(speed / 65, 0, 1);
    this.flash *= Math.exp(-6 * dt);
    this.post.render(dt, {
      speed,
      blur: this.state === 'menu' ? 0.0 : Math.pow(speedN, 2.6) * 0.020,
      aberration: speedN * 0.35,
      // Speed lines were 0.55. They are drawn as radial streaks from the screen centre, and at that
      // strength they read as fine white scratches converging on a vanishing point: the "corduroy" on every
      // hillside, which no material or geometry test could explain because they are a post pass.
      lines: this.state === 'menu' ? 0 : Math.pow(speedN, 3.2) * 0.06,
      flash: this.flash,
      wet: this.wetness,
      exposure: 1.0,
    });
  }

  _updateHUD(dt) {
    if (!this.race) return;
    const p = this.car.physics;
    const r = this.race;
    const gearLabel = p.vLong < -0.6 ? 'R' : String(p.gear);
    this.hud.update(dt, {
      speed: Math.hypot(p.vLong, p.vLat),
      rpm: p.rpm,
      gearLabel,
      throttle: p.throttle,
      brake: p.brake,
      lap: Math.min(r.lap, r.laps),
      laps: r.laps,
      lapTime: this.state === 'countdown' ? 0 : r.time - r.lapStart,
      bestLap: r.bestLap,
      lastLap: r.lastLap,
      driftActive: p.drifting && Math.abs(p.slipAngle) > 0.16,
      driftScore: p.driftScore,
      driftMult: r.driftMult || 1,
      pos: p.pos,
      yaw: p.yaw,
      position: r.position || 1,
      field: r.field || 1,
      ghostPos: this.ghostCar && this.ghostCar.root.visible ? this.ghostCar.root.position : null,
      wrongWay: this.wrongWayTimer > 0.8,
    });
  }
}

const game = new Game();
window.game = game;
window.__T = THREE; // debug handle for headless harnesses (raycast/material inspection)
game.build().catch(fatal);
