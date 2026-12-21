// AI drivers: pure pursuit along the circuit with a per-car pace, a line
// offset, and simple traffic awareness.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';
import { Car, CAR_COLORS } from './car.js';

export class AIDriver {
  constructor(track, index, opts = {}) {
    this.track = track;
    this.car = new Car(track, opts.colorIndex ?? index);
    this.pace = opts.pace ?? 0.92;
    this.line = opts.line ?? 0;
    this.skill = opts.skill ?? 0.9;
    this.name = opts.name || `CAR ${index + 1}`;
    this.lap = 1;
    this.totalDist = 0;
    this.lastIdx = 0;
    this.lapStart = 0;
    this.bestLap = null;
    this.lastLap = null;
    this.finished = false;
    this.finishTime = null;
    this.avoid = 0;
    this.blend = 0;
    this.pos = new THREE.Vector3();
  }

  placeOnGrid(slot) {
    const t = this.track;
    const idx = (t.startIndex - 14 - slot * 9 + t.count) % t.count;
    const lateral = (slot % 2 === 0 ? -1 : 1) * (t.width[idx] * 0.22);
    this.car.reset(idx, lateral / (t.width[idx] * 0.5));
    this.lastIdx = idx;
    this.totalDist = 0;
    this.lap = 1;
    this.bestLap = null;
    this.lastLap = null;
    this.finished = false;
    this.finishTime = null;
  }

  // returns the input the physics step should use
  control(dt, others) {
    const p = this.car.physics, t = this.track;
    const surf = t.surface(p.pos.x, p.pos.z);
    const speed = Math.hypot(p.vLong, p.vLat);

    // ---- where to aim: a point on the line ahead, shifted by this car's offset
    const kAhead = Math.abs(t.curvLine[(surf.index + Math.round(9 / t.spacing)) % t.count]);
    const Rcorner = kAhead > 1e-5 ? 1 / kAhead : 1e4;
    const look = clamp(9 + speed * 0.6, 9, Math.min(44, Rcorner * 1.15));
    const aheadIdx = (surf.index + Math.round(look / t.spacing)) % t.count;
    // aim on the racing line, with a small personal bias so the field is not
    // all driving the identical path
    let offset = t.racingLine[aheadIdx] + this.line * 1.3;
    // traffic: steer around a car that is close ahead
    let blocked = false;
    for (const o of others) {
      if (o === this) continue;
      const dx = o.car.physics.pos.x - p.pos.x, dz = o.car.physics.pos.z - p.pos.z;
      const fwdDot = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw);
      const rightDot = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
      if (fwdDot > 0 && fwdDot < 13 && Math.abs(rightDot) < 2.6) {
        offset -= Math.sign(rightDot || 1) * 2.4;
        blocked = true;
      }
    }
    offset = clamp(offset, -(t.width[aheadIdx] * 0.5 - 1.8), t.width[aheadIdx] * 0.5 - 1.8);
    const tx = t.px[aheadIdx] + t.rx[aheadIdx] * offset;
    const tz = t.pz[aheadIdx] + t.rz[aheadIdx] * offset;

    const dx = tx - p.pos.x, dz = tz - p.pos.z;
    const cos = Math.cos(p.yaw), sin = Math.sin(p.yaw);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    const alpha = Math.atan2(localX, Math.max(2, localZ));
    const Ld = Math.max(7, Math.hypot(localX, localZ));
    const delta = Math.atan2(2 * p.L * Math.sin(alpha), Ld) - p.yawRate * 0.07;
    const maxSteer = lerp(0.52, 0.095, smoothstep(0, 50, speed));
    const steer = clamp(delta / maxSteer, -1, 1);

    // ---- speed: brake for the tightest corner in the window ahead
    const brakeA = 8.0 * this.skill;
    let target = 84;
    const horizon = Math.round((22 + speed * 1.7) / t.spacing);
    for (let i = 2; i < horizon; i++) {
      let k = 0;
      for (let o = -4; o <= 4; o++) k = Math.max(k, Math.abs(t.curvSmooth[(surf.index + i + o + t.count) % t.count]));
      const gripScale = (this.car.physics.muBase ?? 1.42) / 1.42;
      const mu = lerp(1.34, 1.08, smoothstep(1 / 130, 1 / 45, k)) * this.skill * gripScale;
      const vc = k > 1e-6 ? Math.sqrt(mu * 9.81 / k) : 84;
      const d = i * t.spacing;
      target = Math.min(target, Math.sqrt(vc * vc + 2 * brakeA * d));
    }
    target *= this.pace;
    if (blocked) target *= 0.86;

    const throttle = speed < target ? clamp((target - speed) / 4 + 0.3, 0, 1) : 0;
    const brake = speed > target * 1.02 ? clamp((speed - target) / 4, 0, 1) : 0;

    // ---- badly off the road: drive back, do not stop
    // This rule used to be throttle 0.25 with brake 0.4. Off the road at low speed the brake beat the
    // throttle, the car stopped dead on the verge, and it never recovered: the recovery log shows the
    // stuck cars at 0.0 m/s with lateral 1.5-2.0 m past the road edge. Drive back instead, and only
    // brake if it is still carrying real speed.
    if (Math.abs(surf.lateral) > surf.half + 1.5) {
      const back = -Math.sign(surf.lateral) * 0.85;
      if (speed < 6) return { throttle: 0.55, brake: 0, steer: back, handbrake: 0 };
      return { throttle: 0.10, brake: clamp((speed - 10) / 12, 0, 0.35), steer: back, handbrake: 0 };
    }
    return { throttle, brake, steer, handbrake: 0 };
  }

  step(dt, others) {
    let inp = this.control(dt, others);
    // unstick: judge by progress, not by throttle
    this.progT = (this.progT || 0) + dt;
    if (this.progT > 2.5) {
      if (this.lastCheck !== undefined && Math.abs(this.totalDist - this.lastCheck) < 4) this.recoverNow = true;
      this.lastCheck = this.totalDist;
      this.progT = 0;
    }
    if (this.recoverNow) {
      this.recoverNow = false;
      const k = this.lastIdx;
      const p2 = this.car.physics;
      // where and how it got stuck, so the cause can be found instead of the symptom retried
      this.recoverLog = this.recoverLog || [];
      const sp0 = Math.hypot(p2.vLong, p2.vLat);
      const sf0 = this.track.surface(p2.pos.x, p2.pos.z);
      this.recoverLog.push({
        f: +(k / this.track.count).toFixed(3), idx: k, lat: +sf0.lateral.toFixed(2),
        half: +sf0.half.toFixed(2), v: +sp0.toFixed(1), vLong: +p2.vLong.toFixed(1),
        thr: +inp.throttle.toFixed(2), brk: +inp.brake.toFixed(2), steer: +inp.steer.toFixed(2),
      });
      p2.pos.set(this.track.px[k], 0, this.track.pz[k]);
      p2.pos.y = this.track.py[k] + 0.34;
      p2.y = this.track.py[k] + 0.34;
      p2.yaw = Math.atan2(this.track.tx[k], this.track.tz[k]);
      p2.vLong = 10; p2.vLat = 0; p2.yawRate = 0;
      p2.gear = 2;
      this.recoveries = (this.recoveries || 0) + 1;
    }
    this.car.physics.wetness = 0;
    this.car.physics.step(dt, inp);
    this.car.sync(dt);

    // progress along the lap
    const surf = this.track.surface(this.car.physics.pos.x, this.car.physics.pos.z);
    let d = surf.index - this.lastIdx;
    if (d > this.track.count / 2) d -= this.track.count;
    if (d < -this.track.count / 2) d += this.track.count;
    this.totalDist += d * this.track.spacing;
    this.lastIdx = surf.index;
    // last resort: put it back on the road
    if (Math.abs(surf.lateral) > surf.half + 6 || this.pinned > 2.5) {
      this.pinned = (this.pinned || 0) + dt;
      if (this.pinned > 2.5) {
        const k = surf.index;
        this.car.physics.pos.set(this.track.px[k], 0, this.track.pz[k]);
        this.car.physics.pos.y = this.track.py[k] + 0.34;
        this.car.physics.y = this.track.py[k] + 0.34;
        this.car.physics.yaw = Math.atan2(this.track.tx[k], this.track.tz[k]);
        this.car.physics.vLong = 8; this.car.physics.vLat = 0; this.car.physics.yawRate = 0;
        this.pinned = 0;
      }
    } else this.pinned = 0;
    return inp;
  }
}

export const AI_ROSTER = [
  { name: 'MIRA', colorIndex: 0, pace: 0.995, line: -0.55, skill: 0.99 },
  { name: 'VOSS', colorIndex: 3, pace: 0.975, line: 0.5, skill: 0.96 },
  { name: 'SEN', colorIndex: 5, pace: 0.955, line: -0.2, skill: 0.94 },
  { name: 'KITE', colorIndex: 2, pace: 0.935, line: 0.35, skill: 0.92 },
  { name: 'RHEA', colorIndex: 4, pace: 0.915, line: -0.4, skill: 0.9 },
];
