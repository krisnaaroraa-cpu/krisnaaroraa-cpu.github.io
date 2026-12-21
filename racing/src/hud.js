// HUD, minimap and screens.
import { clamp, formatTime, formatDelta } from './util.js';

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor(track) {
    this.track = track;
    this.el = {
      hud: $('hud'), lapNum: $('lapNum'), lapTotal: $('lapTotal'), posNum: $('posNum'),
      tCur: $('tCur'), tBest: $('tBest'), tLast: $('tLast'),
      spd: $('spd'), gear: $('gear'), rev: $('revFill'),
      thr: $('thrBar'), brk: $('brkBar'),
      driftBox: $('driftBox'), driftVal: $('driftVal'), driftCombo: $('driftCombo'),
      center: $('centerMsg'), sector: $('sectorPop'), wrong: $('wrongWay'),
      lights: $('shiftLights'), map: $('minimap'), mapName: $('mapName'), mapLen: $('mapLen'),
    };
    this.el.rev.setAttribute('pathLength', '100');
    this.el.rev.parentElement.querySelector('.rev-bg').setAttribute('pathLength', '100');
    this.el.rev.style.strokeDasharray = '0 100';
    this.lights = [...this.el.lights.querySelectorAll('i')];
    this.msgTimer = 0;
    this._buildMinimap();
    this.lastText = 0;
    this.mapCtx = this.el.map.getContext('2d');
  }

  _buildMinimap() {
    const t = this.track;
    const c = document.createElement('canvas');
    c.width = 260; c.height = 200;
    const ctx = c.getContext('2d');
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let i = 0; i < t.count; i++) {
      minX = Math.min(minX, t.px[i]); maxX = Math.max(maxX, t.px[i]);
      minZ = Math.min(minZ, t.pz[i]); maxZ = Math.max(maxZ, t.pz[i]);
    }
    const pad = 18;
    const s = Math.min((260 - pad * 2) / (maxX - minX), (200 - pad * 2) / (maxZ - minZ));
    const ox = (260 - (maxX - minX) * s) / 2, oz = (200 - (maxZ - minZ) * s) / 2;
    this.mapProj = (x, z) => [ox + (x - minX) * s, oz + (z - minZ) * s];
    ctx.clearRect(0, 0, 260, 200);
    // track ribbon
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= t.count; i++) {
      const k = i % t.count;
      const [x, y] = this.mapProj(t.px[k], t.pz[k]);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    // The map was two thin white strokes at 0.18 and 0.62 alpha on a near-black panel, which at 1280
    // read as an empty box: a minimap that shows nothing is worse than none. A dark casing for the road
    // bed, then a bright road band wide enough to read at a glance, then a faint centre line.
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 13;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(236,240,246,0.95)';
    ctx.lineWidth = 6.5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(90,98,110,0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // start line
    const k = t.startIndex;
    const [sx, sy] = this.mapProj(t.px[k], t.pz[k]);
    ctx.fillStyle = '#ff8a3d';
    ctx.fillRect(sx - 3, sy - 3, 6, 6);
    // sector ticks
    for (const f of [0.33, 0.66]) {
      const i = Math.round(f * t.count) % t.count;
      const [x, y] = this.mapProj(t.px[i], t.pz[i]);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
    this.mapBase = c;
  }

  setVisible(v) {
    this.el.hud.classList.toggle('hidden', !v);
  }

  update(dt, s) {
    const el = this.el;
    el.spd.textContent = Math.round(Math.abs(s.speed) * 3.6);
    el.gear.textContent = s.gearLabel;
    const rpmFrac = clamp((s.rpm - 1200) / (7800 - 1200), 0, 1);
    el.rev.style.strokeDasharray = `${(rpmFrac * 100).toFixed(1)} 100`;
    el.rev.style.stroke = rpmFrac > 0.92 ? '#ff3b30' : 'url(#revGrad)';
    for (let i = 0; i < this.lights.length; i++) {
      const on = rpmFrac > 0.62 + i * 0.062;
      this.lights[i].className = on ? (i >= 4 ? 'on red' : i >= 2 ? 'on warn' : 'on') : '';
    }
    el.thr.style.width = `${clamp(s.throttle, 0, 1) * 100}%`;
    el.brk.style.width = `${clamp(s.brake, 0, 1) * 100}%`;

    this.lastText -= dt;
    if (this.lastText <= 0) {
      this.lastText = 0.06;
      el.tCur.textContent = formatTime(s.lapTime);
      el.tBest.textContent = formatTime(s.bestLap);
      el.tLast.textContent = formatTime(s.lastLap);
      el.lapNum.textContent = s.lap;
      el.lapTotal.textContent = s.laps;
      if (el.posNum && s.position) {
        el.posNum.innerHTML = `${s.position}<i>/</i><em>${s.field || 1}</em>`;
      }
    }

    // drift box
    if (s.driftActive) {
      el.driftBox.classList.add('on');
      el.driftVal.textContent = Math.round(s.driftScore);
      el.driftCombo.textContent = `x${s.driftMult.toFixed(1)}`;
    } else {
      el.driftBox.classList.remove('on');
    }

    // minimap
    const ctx = this.mapCtx;
    ctx.clearRect(0, 0, 260, 200);
    ctx.drawImage(this.mapBase, 0, 0);
    if (s.ghostPos) {
      const [gx, gy] = this.mapProj(s.ghostPos.x, s.ghostPos.z);
      ctx.fillStyle = 'rgba(110,231,168,0.75)';
      ctx.beginPath(); ctx.arc(gx, gy, 3, 0, Math.PI * 2); ctx.fill();
    }
    const [cx, cy] = this.mapProj(s.pos.x, s.pos.z);
    // A dot tells you where the car is but not which way it points, which is the thing you need on a
    // circuit with a hairpin. A triangle in the car's own heading, plus the dot for the position.
    if (typeof s.yaw === 'number') {
      const hx = Math.sin(s.yaw), hy = Math.cos(s.yaw);   // world heading on the map plane
      const L = 9.5, Wd = 5.2;
      ctx.beginPath();
      ctx.moveTo(cx + hx * L, cy + hy * L);
      ctx.lineTo(cx - hx * 5.5 + hy * Wd, cy - hy * 5.5 - hx * Wd);
      ctx.lineTo(cx - hx * 5.5 - hy * Wd, cy - hy * 5.5 + hx * Wd);
      ctx.closePath();
      ctx.fillStyle = '#ff8a3d';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = 1.4; ctx.stroke();
    } else {
      ctx.fillStyle = '#ff8a3d';
      ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
    }

    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      if (this.msgTimer <= 0) el.center.classList.remove('show');
    }
    el.wrong.classList.toggle('show', !!s.wrongWay);
  }

  message(text, sub = '', hold = 1.4, small = false) {
    const el = this.el.center;
    el.innerHTML = `${text}${sub ? `<span class="sub">${sub}</span>` : ''}`;
    el.classList.toggle('small', small);
    el.classList.add('show');
    this.msgTimer = hold;
  }

  hideMessage() { this.msgTimer = 0; this.el.center.classList.remove('show'); }

  sector(text, best = false) {
    const el = this.el.sector;
    el.textContent = text;
    el.classList.toggle('best', best);
    el.classList.add('show');
    clearTimeout(this._sectorT);
    this._sectorT = setTimeout(() => el.classList.remove('show'), 2200);
  }

  showResults(data) {
    const r = $('results');
    r.classList.remove('hidden');
    // The in-race HUD sat behind the translucent panel and its lap and sector text showed through the
    // results grid as ghost numbers. Hide it while the panel is up; startRace turns it back on.
    const h = $('hud');
    if (h) h.classList.add('hidden');
    $('resTitle').textContent = data.title;
    $('resGrid').innerHTML = data.rows.map(([k, v, cls]) =>
      `<div><span class="k">${k}</span><span class="v ${cls || ''}">${v}</span></div>`).join('');
    $('resMedal').textContent = data.note || '';
  }

  hideResults() { $('results').classList.add('hidden'); }
}
