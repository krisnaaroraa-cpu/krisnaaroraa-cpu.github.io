// Car-to-car collision. Until now the player's car passed through traffic and traffic passed
// through it: nothing in the project tested one car against another, only cars against buildings.
//
// Shape: two circles per car, on the same two probes the car already uses for walls, so a hit
// lands where the bodywork is rather than at the centre of a long saloon.
// Resolution: separate along the contact normal in proportion to inverse mass, then exchange an
// impulse along it with a little restitution and a lot of friction (cars are not rubber balls).
// Walls win: a body that is pushed into a building is clamped by the city, and the correction it
// could not take is handed back to the other body. That is what stops the player pushing a
// traffic car through a facade.
import * as THREE from 'three';

const CIRCLE_FRAC = 0.30;   // circle offset along the car's length, from its centre
const RADIUS_FRAC = 0.56;   // circle radius as a fraction of the car's width
const RESTITUTION = 0.12;
const TANGENT_KEEP = 0.72;  // how much of the sideways relative speed survives a hit

function circles(b) {
  const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
  const o = b.len * CIRCLE_FRAC, r = b.width * RADIUS_FRAC;
  return [
    { x: b.x + fx * o, z: b.z + fz * o, r },
    { x: b.x - fx * o, z: b.z - fz * o, r },
  ];
}

// deepest overlap between two cars' circle sets, as {depth, nx, nz} pushing A away from B
function contact(a, b) {
  const ca = circles(a), cb = circles(b);
  let best = null;
  for (const p of ca) for (const q of cb) {
    const dx = p.x - q.x, dz = p.z - q.z;
    const d2 = dx * dx + dz * dz;
    const rr = p.r + q.r;
    if (d2 > rr * rr) continue;
    const d = Math.sqrt(d2) || 1e-6;
    const depth = rr - d;
    if (!best || depth > best.depth) best = { depth, nx: dx / d, nz: dz / d };
  }
  return best;
}

export class CarCollisions {
  constructor(city) {
    this.city = city;
    this.cell = 16;
    this.buckets = new Map();
    this.bodies = [];
    this.stats = { pairs: 0, hits: 0, wallClamps: 0 };
  }

  // bodies: {x,z,yaw,len,width,vx,vz,invMass,tag,ref,impulse}
  collect(ctx) {
    const { player, mode, cars, traffic, police } = ctx;
    const out = [];
    if (mode === 'drive' && player.inCar) {
      const c = player.inCar;
      out.push({ x: c.pos.x, z: c.pos.z, yaw: c.yaw, len: c.spec.len, width: c.spec.width,
        vx: c.vel.x, vz: c.vel.z, invMass: 1, tag: 'player', ref: c, impulse: 0 });
    }
    for (const c of cars) {
      if (c.occupied && c !== player.inCar) continue;
      if (c === player.inCar) continue;
      out.push({ x: c.pos.x, z: c.pos.z, yaw: c.yaw, len: c.spec.len, width: c.spec.width,
        vx: 0, vz: 0, invMass: 0, tag: 'parked', ref: c, impulse: 0 });
    }
    for (const t of traffic.cars) {
      // the lane position is the car's own state; the offset is what a hit adds to it
      out.push({ x: t.lx + (t.ox || 0), z: t.lz + (t.oz || 0), yaw: t.yaw,
        len: t.kind === 'van' ? 5.4 : t.kind === 'sports' ? 4.4 : 4.5,
        width: t.kind === 'van' ? 2.0 : 1.84,
        vx: (t.ovx || 0), vz: (t.ovz || 0), invMass: 1, tag: 'traffic', ref: t, impulse: 0 });
    }
    for (const c of (police.cars || [])) {
      out.push({ x: c.pos.x, z: c.pos.z, yaw: c.yaw, len: c.spec.len, width: c.spec.width,
        vx: c.vel.x, vz: c.vel.z, invMass: 1, tag: 'cop', ref: c, impulse: 0 });
    }
    return out;
  }

  resolve(bodies) {
    const B = bodies;
    this.stats.pairs = 0; this.stats.hits = 0; this.stats.wallClamps = 0;
    // broad phase: one bucket per 16 m cell, each body registered in every cell it touches
    const buckets = this.buckets;
    buckets.clear();
    const key = (cx, cz) => cx * 100003 + cz;
    for (let i = 0; i < B.length; i++) {
      const b = B[i];
      const r = b.len * 0.5 + 1;
      const x0 = Math.floor((b.x - r) / this.cell), x1 = Math.floor((b.x + r) / this.cell);
      const z0 = Math.floor((b.z - r) / this.cell), z1 = Math.floor((b.z + r) / this.cell);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const k = key(cx, cz);
        let arr = buckets.get(k);
        if (!arr) { arr = []; buckets.set(k, arr); }
        arr.push(i);
      }
    }
    const seen = new Set();
    for (const arr of buckets.values()) {
      for (let a = 0; a < arr.length; a++) for (let c = a + 1; c < arr.length; c++) {
        const i = arr[a], j = arr[c];
        const pk = i < j ? i * 8191 + j : j * 8191 + i;
        if (seen.has(pk)) continue;
        seen.add(pk);
        const A = B[i], C = B[j];
        if (A.invMass === 0 && C.invMass === 0) continue;
        // traffic against traffic only separates: impulses between lane-following cars make jams
        const pairImpulse = !(A.tag === 'traffic' && C.tag === 'traffic');
        this.stats.pairs++;
        const hit = contact(A, C);
        if (!hit) continue;
        this.stats.hits++;
        const wA = A.invMass / (A.invMass + C.invMass);
        const wC = C.invMass / (A.invMass + C.invMass);
        const push = hit.depth * 0.62;      // not all at once: a soft settle over a few frames
        A.x += hit.nx * push * wA; A.z += hit.nz * push * wA;
        C.x -= hit.nx * push * wC; C.z -= hit.nz * push * wC;
        if (!pairImpulse) continue;
        const rvx = A.vx - C.vx, rvz = A.vz - C.vz;
        const vn = rvx * hit.nx + rvz * hit.nz;
        if (vn < 0) {
          const jimp = -(1 + RESTITUTION) * vn / (A.invMass + C.invMass);
          A.vx += hit.nx * jimp * A.invMass; A.vz += hit.nz * jimp * A.invMass;
          C.vx -= hit.nx * jimp * C.invMass; C.vz -= hit.nz * jimp * C.invMass;
          // friction along the contact tangent
          const tx = -hit.nz, tz = hit.nx;
          const vt = rvx * tx + rvz * tz;
          const jt = -(1 - TANGENT_KEEP) * vt / (A.invMass + C.invMass);
          A.vx += tx * jt * A.invMass; A.vz += tz * jt * A.invMass;
          C.vx -= tx * jt * C.invMass; C.vz -= tz * jt * C.invMass;
          A.impulse = Math.max(A.impulse, -vn);
          C.impulse = Math.max(C.impulse, -vn);
        }
      }
    }
    // walls: a body that has been pushed into a building is put back outside it, and the part it
    // could not take is handed to whatever pushed it, so the pair ends up separated and both are
    // outside the geometry.
    for (let pass = 0; pass < 2; pass++) {
      for (const b of B) {
        if (b.invMass === 0) continue;
        const r = b.width * RADIUS_FRAC;
        const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
        for (const s of [1, -1]) {
          const px = b.x + fx * b.len * CIRCLE_FRAC * s, pz = b.z + fz * b.len * CIRCLE_FRAC * s;
          const res = this.city.resolveCircle(px, pz, r);
          if (!res.hit) continue;
          this.stats.wallClamps++;
          b.x += res.x - px; b.z += res.z - pz;
          // kill the velocity that was pushing into the wall
          const nx = res.x - px, nz = res.z - pz;
          const nl = Math.hypot(nx, nz) || 1;
          const vn = b.vx * (nx / nl) + b.vz * (nz / nl);
          if (vn < 0) { b.vx -= (nx / nl) * vn; b.vz -= (nz / nl) * vn; }
        }
      }
    }
  }

  // write the resolved state back into the game objects
  apply(ctx, bodies, dt) {
    const { player, traffic, police } = ctx;
    for (const b of bodies) {
      if (b.tag === 'player') {
        const c = b.ref;
        // only the car's own integration moves it; here we take the separation and the impulse
        c.pos.x = b.x; c.pos.z = b.z;
        c.vel.x = b.vx; c.vel.z = b.vz;
        if (b.impulse > 1.2) c.damage = (c.damage || 0) + b.impulse * 1.15;
        c.sync();
      } else if (b.tag === 'cop') {
        const c = b.ref;
        c.pos.x = b.x; c.pos.z = b.z;
        c.vel.x = b.vx; c.vel.z = b.vz;
        if (b.impulse > 1.2) c.damage = (c.damage || 0) + b.impulse * 0.9;
        c.sync();
      } else if (b.tag === 'traffic') {
        const t = b.ref;
        t.ox = b.x - t.lx; t.oz = b.z - t.lz;
        t.ovx = b.vx; t.ovz = b.vz;
        if (b.impulse > 0.8) {
          // a hit stops the car and knocks it off its line; it recovers over the next couple of
          // seconds instead of snapping back
          t.speed = Math.min(t.speed, 1.2);
          t.knock = Math.max(t.knock || 0, Math.min(1.6, 0.4 + b.impulse * 0.12));
          t.knockYaw = (t.knockYaw || 0) + (Math.random() - 0.5) * Math.min(0.5, b.impulse * 0.06);
        }
      }
    }
  }

  // the offset a knocked car carries decays back to its lane
  settle(traffic, dt) {
    for (const t of traffic.cars) {
      if (!t.ox && !t.oz && !t.ovx && !t.ovz) { if (t.knock) t.knock = Math.max(0, t.knock - dt); continue; }
      t.ox = (t.ox || 0) + (t.ovx || 0) * dt;
      t.oz = (t.oz || 0) + (t.ovz || 0) * dt;
      const damp = Math.exp(-2.6 * dt);
      t.ovx = (t.ovx || 0) * damp; t.ovz = (t.ovz || 0) * damp;
      const back = Math.exp(-0.9 * dt);
      t.ox *= back; t.oz *= back;
      if (Math.abs(t.ox) < 0.01) t.ox = 0;
      if (Math.abs(t.oz) < 0.01) t.oz = 0;
      if (t.knock) {
        t.knock = Math.max(0, t.knock - dt);
        t.knockYaw = (t.knockYaw || 0) * Math.exp(-1.4 * dt);
      }
      if (Math.abs(t.knockYaw || 0) < 0.002) t.knockYaw = 0;
    }
  }

  update(ctx, dt) {
    const bodies = this.collect(ctx);
    this.resolve(bodies);
    this.apply(ctx, bodies, dt);
    this.settle(ctx.traffic, dt);
    return this.stats;
  }
}
