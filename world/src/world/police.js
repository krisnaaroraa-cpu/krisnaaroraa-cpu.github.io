import * as THREE from 'three';
import { Car } from '../actors/car.js';
import { GRID, HALF } from './city.js';
import { PITCH } from './textures.js';

// Heat, pursuit and arrest. Cops follow the street grid to reach the player
// instead of driving straight at them through buildings.
const MAX_HEAT = 5;
const COP_COLORS = [0xe8ecef, 0xdfe4e8, 0xd8dde1];

function snapGrid(x){ return Math.round((x + HALF) / PITCH); }
function gridToWorld(g){ return g * PITCH - HALF; }

export class Police {
  constructor(scene, city, opts = {}) {
    this.scene = scene;
    this.city = city;
    this.cops = [];
    this.heat = 0;
    this.escapeTimer = 0;
    this.bustTimer = 0;
    this.bustCool = 0;
    this._lastCrime = {};
    this.onBust = null;
    this.onLost = null;
    this.busted = 0;
    this.engaged = false;
  }

  get stars(){ return Math.min(MAX_HEAT, Math.ceil(this.heat - 0.001)); }

  crime(amount, label = 'general') {
    const now = performance.now();
    if (this._lastCrime[label] && now - this._lastCrime[label] < 500) return;
    this._lastCrime[label] = now;
    if (this.heat <= 0) { this.escapeTimer = 0; this.engaged = false; }
    this.heat = Math.min(MAX_HEAT, this.heat + amount);
  }

  makeCop() {
    const car = new Car(this.scene, this.city, 'sedan', COP_COLORS[this.cops.length % COP_COLORS.length]);
    car.spec.maxSpeed = 46;
    car.spec.accel = 20;
    // light bar: two low boxes on the roof, red and blue
    const barY = car.spec.height * 0.9 + 0.09;
    const red = new THREE.MeshStandardMaterial({ color: 0x6b0d10, emissive: 0xff2020, emissiveIntensity: 0 });
    const blue = new THREE.MeshStandardMaterial({ color: 0x0b1440, emissive: 0x3050ff, emissiveIntensity: 0 });
    const geo = new THREE.BoxGeometry(0.34, 0.13, 0.26);
    for (const [mat, x] of [[red, -0.19], [blue, 0.19]]) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, barY, 0);
      car.mesh.add(m);
    }
    car.lightBar = { red, blue };
    // dark door band so it reads as a patrol car in daylight too
    const band = new THREE.MeshStandardMaterial({ color: 0x1b2026, roughness: 0.5, metalness: 0.3 });
    const bgeo = new THREE.BoxGeometry(2.1, 0.42, car.spec.width + 0.02);
    const bm = new THREE.Mesh(bgeo, band);
    bm.position.set(-0.1, car.spec.height * 0.46, 0);
    car.mesh.add(bm);
    return car;
  }

  spawnCop(px, pz) {
    const car = this.makeCop();
    // pick a road intersection 130-230 m away from the player
    let best = null, bestScore = -1e9;
    for (let i = 0; i <= GRID; i++) for (let j = 0; j <= GRID; j++) {
      const x = gridToWorld(i), z = gridToWorld(j);
      const d = Math.hypot(x - px, z - pz);
      if (d < 110 || d > 260) continue;
      // bias toward the road the player is heading into, so a pursuit closes in front
      let ahead = 0;
      if (this._pdir) ahead = ((x - px) * this._pdir.x + (z - pz) * this._pdir.z) / Math.max(1, d) * 40;
      let score = -Math.abs(d - 170) + ahead + Math.random() * 30;
      // two units used to spawn on the same intersection and drive out as one car: an
      // intersection already taken is worth much less than an empty one.
      for (const c of this.cops) if (Math.hypot(c.pos.x - x, c.pos.z - z) < 40) score -= 400;
      if (score > bestScore) { bestScore = score; best = { x, z }; }
    }
    if (!best) best = { x: gridToWorld(0), z: gridToWorld(0) };
    // sit in the right-hand lane heading toward the player
    const toward = Math.atan2(px - best.x, pz - best.z);
    const off = 3.4;
    const sx = best.x + Math.cos(toward) * off, sz = best.z - Math.sin(toward) * off;
    car.setPose(sx, sz, toward);
    car.cop = { stuck: 0, reversing: 0, wp: null };
    this.cops.push(car);
    return car;
  }

  nextWaypoint(car, px, pz, tx, tz) {
    const gi = snapGrid(car.pos.x), gj = snapGrid(car.pos.z);
    const cx = gridToWorld(gi), cz = gridToWorld(gj);
    const ax = Math.abs(car.pos.x - cx), az = Math.abs(car.pos.z - cz);
    const ti = snapGrid(tx), tj = snapGrid(tz);
    if (ax < 7 && az > 7) {
      const step = Math.sign(tz - car.pos.z) || 1;
      const far = Math.abs(tz - car.pos.z) > PITCH * 0.5;
      return { x: cx, z: far ? car.pos.z + step * PITCH * 0.9 : tz };
    }
    if (az < 7 && ax > 7) {
      const step = Math.sign(tx - car.pos.x) || 1;
      const far = Math.abs(tx - car.pos.x) > PITCH * 0.5;
      return { x: far ? car.pos.x + step * PITCH * 0.9 : tx, z: cz };
    }
    if (gi === ti && gj === tj) return { x: tx, z: tz };
    let ni = gi, nj = gj;
    if (Math.abs(ti - gi) >= Math.abs(tj - gj)) ni += Math.sign(ti - gi);
    else nj += Math.sign(tj - gj);
    return { x: gridToWorld(ni), z: gridToWorld(nj) };
  }

  driveTo(car, tx, tz, dt, speedCap) {
    const dx = tx - car.pos.x, dz = tz - car.pos.z;
    const dist = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz);
    let dy = want - car.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const fwd = car.vel.dot(car.forward());
    let throttle = 1, brake = 0;
    if (Math.abs(dy) > 1.15 && fwd > 11) { throttle = 0; brake = 1; }
    // close the gap, then hold a standoff instead of driving through the player
    if (dist < 16 && fwd > 10) { throttle = 0; brake = 1; }
    if (dist < 5.5) { throttle = 0; brake = fwd > 1.0 ? 1 : 0; }
    // Slow for the corner it is coming to, not at the corner. Units were arriving at a junction at
    // 30 m/s, missing the turn, hitting the building and reversing out: every pursuit in the
    // play-through showed cop damage climbing to sixty while the distance to the player grew.
    if (dist < 30 && fwd > speedCap) { throttle = 0; brake = 1; }
    if (car.cop.reversing > 0) {
      car.cop.reversing -= dt;
      throttle = 0; brake = 1;
      car.update(dt, { throttle, brake, steer: -Math.sign(dy) * 0.7, handbrake: false });
      if (car.cop.reversing <= 0) car.cop.stuck = 0;
      return;
    }
    const steer = THREE.MathUtils.clamp(dy * 2.4, -1, 1);
    car.update(dt, { throttle, brake, steer, handbrake: false });
    if (car.speed() < 1.6 && throttle > 0) {
      car.cop.stuck += dt;
      if (car.cop.stuck > 1.5) { car.cop.reversing = 1.1; car.cop.stuck = 0; }
    } else car.cop.stuck = Math.max(0, car.cop.stuck - dt * 0.5);
  }

  update(dt, ctx) {
    const { pos, mode, speed, night } = ctx;
    const px = pos.x, pz = pos.z;

    // keep one unit per star
    const want = this.stars;
    if (mode === 'drive' && ctx.vel) this._pdir = { x: ctx.vel.x, z: ctx.vel.z };
    while (this.cops.length < want) this.spawnCop(px, pz);
    while (this.cops.length > want) {
      const c = this.cops.pop();
      this.scene.remove(c.mesh);
      c.mesh.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    }

    let nearest = 1e9;
    for (const car of this.cops) {
      let wp = this.nextWaypoint(car, px, pz, px, pz);
      // Stall watchdog. A unit that gets wedged on a corner can sit at a constant distance for
      // ever: the grid waypoint keeps pointing into the wall it is already against. If a unit
      // has not closed any real distance in 3.5 s, send it sideways for a couple of seconds.
      const dNow = Math.hypot(car.pos.x - px, car.pos.z - pz);
      if (car.cop.lastD === undefined) { car.cop.lastD = dNow; car.cop.lastT = 0; car.cop.detour = 0; }
      car.cop.lastT += dt;
      if (car.cop.lastT > 3.5) {
        if (dNow > car.cop.lastD - 6 && dNow > 22) {
          car.cop.detour = 2.6;
          car.cop.detourSign = -(car.cop.detourSign || 1);
        }
        car.cop.lastD = dNow; car.cop.lastT = 0;
      }
      if (car.cop.detour > 0) {
        car.cop.detour -= dt;
        const ang = Math.atan2(px - car.pos.x, pz - car.pos.z) + car.cop.detourSign * 1.15;
        wp = { x: car.pos.x + Math.sin(ang) * 20, z: car.pos.z + Math.cos(ang) * 20 };
      }
      // 26 + heat*4 put them at 122 km/h down a 14 m street, which is why they spent the pursuit
      // in the wall. A patrol car that keeps up is worth more than one that is fast on paper.
      let cap = 15 + this.heat * 2.4;   // heat 1: 17 m/s (62 km/h), heat 5: 27 m/s (97 km/h)
      // if the next leg turns, the waypoint is a corner: arrive at it slowly enough to take it
      const wp2 = this.nextWaypoint({ pos: { x: wp.x, z: wp.z } }, px, pz, px, pz);
      let turn = Math.atan2(wp2.x - wp.x, wp2.z - wp.z) - Math.atan2(wp.x - car.pos.x, wp.z - car.pos.z);
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      if (Math.abs(turn) > 0.5) cap = Math.min(cap, 9.5);
      this.driveTo(car, wp.x, wp.z, dt, cap);
      car.setLights(night > 0.35);
      const d = Math.hypot(car.pos.x - px, car.pos.z - pz);
      nearest = Math.min(nearest, d);
      // flashing bar
      const ph = performance.now() / 190;
      const on = Math.sin(ph) > 0;
      car.lightBar.red.emissiveIntensity = on ? 2.6 : 0.05;
      car.lightBar.blue.emissiveIntensity = on ? 0.05 : 2.6;
    }

    // arrest
    this.bustCool = Math.max(0, this.bustCool - dt);
    if (this.heat > 0 && nearest < 10.5 && speed < 4.0 && this.bustCool <= 0) {
      this.bustTimer += dt;
      if (this.bustTimer > 1.1) {
        this.busted++;
        this.heat = 0; this.bustTimer = 0; this.bustCool = 6;
        this.escapeTimer = 0; this.engaged = false;
        this.onBust && this.onBust();
      }
    } else this.bustTimer = Math.max(0, this.bustTimer - dt * 1.6);

    // escape
    if (this.heat > 0) {
      if (nearest < 45) this.engaged = true;
      if (this.engaged && nearest > 90) {
        this.escapeTimer += dt;
        if (this.escapeTimer > 7) {
          this.heat = Math.max(0, this.heat - dt * 0.35);
          if (this.heat <= 0) { this.heat = 0; this.escapeTimer = 0; this.onLost && this.onLost(); }
        }
      } else this.escapeTimer = Math.max(0, this.escapeTimer - dt * 2);
    } else this.escapeTimer = 0;

    return { nearest, stars: this.stars, siren: this.heat > 0 ? THREE.MathUtils.clamp(1 - nearest / 190, 0, 1) : 0 };
  }
}
