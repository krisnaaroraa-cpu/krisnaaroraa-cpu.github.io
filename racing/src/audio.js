// Fully synthesised car audio: engine, exhaust rasp, tyres, wind, road,
// gear shifts, collisions, rain and UI cues. No sample files.
import { clamp, lerp } from './util.js';

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.volume = 0.85;
    this.started = false;
  }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 24; comp.ratio.value = 6;
    comp.attack.value = 0.004; comp.release.value = 0.18;
    this.master.connect(comp).connect(ctx.destination);

    // ---- noise buffer
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = white * 0.7 + last * 2.2;
    }
    this.noiseBuf = buf;
    const noise = (loop = true) => {
      const s = ctx.createBufferSource();
      s.buffer = buf; s.loop = loop; s.start();
      return s;
    };

    // ---- engine
    const eng = ctx.createGain(); eng.gain.value = 0.0;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 2.4) * 0.8;
    }
    shaper.curve = curve;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.9;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 40;
    const peak = ctx.createBiquadFilter(); peak.type = 'peaking'; peak.frequency.value = 220; peak.Q.value = 1.2; peak.gain.value = 5;

    this.osc = [];
    const ratios = [0.5, 1, 2, 3, 4.02];
    const gains = [0.32, 0.55, 0.30, 0.16, 0.07];
    const types = ['sawtooth', 'sawtooth', 'square', 'sawtooth', 'triangle'];
    for (let i = 0; i < ratios.length; i++) {
      const o = ctx.createOscillator();
      o.type = types[i];
      o.frequency.value = 60 * ratios[i];
      const g = ctx.createGain(); g.gain.value = gains[i];
      o.connect(g).connect(shaper);
      o.start();
      this.osc.push({ o, ratio: ratios[i], g });
    }
    shaper.connect(lp).connect(hp).connect(peak).connect(eng).connect(this.master);
    this.engineGain = eng;
    this.engineLP = lp;
    this.enginePeak = peak;

    // exhaust rasp: filtered noise gated by the firing frequency
    const exNoise = noise();
    const exBP = ctx.createBiquadFilter(); exBP.type = 'bandpass'; exBP.frequency.value = 400; exBP.Q.value = 2.2;
    const exGain = ctx.createGain(); exGain.gain.value = 0;
    exNoise.connect(exBP).connect(exGain).connect(this.master);
    this.exGain = exGain; this.exBP = exBP;

    // ---- tyre squeal
    const tyNoise = noise();
    const tyBP = ctx.createBiquadFilter(); tyBP.type = 'bandpass'; tyBP.frequency.value = 1400; tyBP.Q.value = 6;
    const tyBP2 = ctx.createBiquadFilter(); tyBP2.type = 'peaking'; tyBP2.frequency.value = 2600; tyBP2.Q.value = 3; tyBP2.gain.value = 6;
    const tyGain = ctx.createGain(); tyGain.gain.value = 0;
    tyNoise.connect(tyBP).connect(tyBP2).connect(tyGain).connect(this.master);
    this.tyGain = tyGain; this.tyBP = tyBP;

    // ---- wind
    const wNoise = noise();
    const wLP = ctx.createBiquadFilter(); wLP.type = 'lowpass'; wLP.frequency.value = 900; wLP.Q.value = 0.4;
    const wHP = ctx.createBiquadFilter(); wHP.type = 'highpass'; wHP.frequency.value = 180;
    const wGain = ctx.createGain(); wGain.gain.value = 0;
    wNoise.connect(wHP).connect(wLP).connect(wGain).connect(this.master);
    this.wGain = wGain; this.wLP = wLP;

    // ---- road / gravel rumble
    const rNoise = noise();
    const rLP = ctx.createBiquadFilter(); rLP.type = 'lowpass'; rLP.frequency.value = 220; rLP.Q.value = 1.2;
    const rGain = ctx.createGain(); rGain.gain.value = 0;
    rNoise.connect(rLP).connect(rGain).connect(this.master);
    this.rGain = rGain; this.rLP = rLP;

    // ---- rain bed
    const rainNoise = noise();
    const rainHP = ctx.createBiquadFilter(); rainHP.type = 'highpass'; rainHP.frequency.value = 1200;
    const rainGain = ctx.createGain(); rainGain.gain.value = 0;
    rainNoise.connect(rainHP).connect(rainGain).connect(this.master);
    this.rainGain = rainGain;

    this.ready = true;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.05);
  }

  setRain(on) {
    if (!this.ready) return;
    this.rainGain.gain.setTargetAtTime(on ? 0.06 : 0, this.ctx.currentTime, 0.6);
  }

  update(s) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const rpm = clamp(s.rpm, 700, 8600);
    const f = rpm / 60 * 4;
    for (const o of this.osc) {
      o.o.frequency.setTargetAtTime(f * o.ratio, t, 0.035);
    }
    const load = clamp(s.throttle, 0, 1);
    const speedN = clamp(s.speed / 70, 0, 1);
    const target = 0.030 + load * 0.085 + speedN * 0.035;
    this.engineGain.gain.setTargetAtTime(target, t, 0.08);
    this.engineLP.frequency.setTargetAtTime(500 + rpm * 0.28 + load * 900, t, 0.08);
    this.enginePeak.frequency.setTargetAtTime(f * 2, t, 0.1);

    this.exGain.gain.setTargetAtTime(0.012 + load * 0.05 * (0.4 + speedN), t, 0.07);
    this.exBP.frequency.setTargetAtTime(180 + rpm * 0.35, t, 0.07);

    const slip = clamp(s.slip, 0, 1);
    const squeal = clamp((slip - 0.10) * 2.6, 0, 1) * clamp(s.speed / 6, 0, 1);
    this.tyGain.gain.setTargetAtTime(squeal * 0.085, t, 0.05);
    this.tyBP.frequency.setTargetAtTime(900 + slip * 900 + s.speed * 6, t, 0.08);

    this.wGain.gain.setTargetAtTime(Math.pow(speedN, 1.7) * 0.16, t, 0.15);
    this.wLP.frequency.setTargetAtTime(500 + speedN * 2200, t, 0.15);

    const rough = s.offRoad ? 1 : (s.onKerb ? 0.6 : 0.18);
    this.rGain.gain.setTargetAtTime(rough * (0.02 + speedN * 0.11), t, 0.1);
    this.rLP.frequency.setTargetAtTime(rough > 0.5 ? 420 : 180, t, 0.1);
  }

  // ---- one-shots
  _blip(freq, dur, type = 'square', gain = 0.15, slideTo = null) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  beep(high = false) { this._blip(high ? 880 : 520, 0.16, 'square', 0.10); }
  go() { this._blip(1180, 0.45, 'sawtooth', 0.13, 1500); }

  chime() {
    this._blip(660, 0.3, 'sine', 0.12);
    setTimeout(() => this._blip(990, 0.45, 'sine', 0.11), 90);
  }

  shift() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf; s.loop = true;
    const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
    bp.frequency.setValueAtTime(2400, t);
    bp.frequency.exponentialRampToValueAtTime(700, t + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.10, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    s.connect(bp).connect(g).connect(this.master);
    s.start(t); s.stop(t + 0.2);
  }

  thud(strength = 1) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.35);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22 * strength, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.45);
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf; s.loop = true;
    const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1200; bp.Q.value = 1;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.18 * strength, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    s.connect(bp).connect(ng).connect(this.master);
    s.start(t); s.stop(t + 0.3);
  }

  click() { this._blip(1500, 0.05, 'square', 0.05); }
}
