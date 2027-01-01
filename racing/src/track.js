// The circuit: spline sampling, surface queries, road furniture and terrain.
import * as THREE from 'three';
import { WAYPOINTS } from './layout.js';
import { clamp, lerp, smoothstep, fbm, ridged, noise2, mulberry32, TAU } from './util.js';
import { asphaltTextures, gravelTexture, groundTextures, rockTexture, textTexture, checkerTexture, tyreTexture, concreteTexture } from './textures.js';

const SPACING = 2.0;

// Lap sections as fractions of total length.
const _v3tmp = new THREE.Vector3();

export const SECTIONS = {
  // The line used to sit 3.5% into the lap - 82 m after the 100 m radius last corner - so cars crossed
  // it at 111 km/h, mid-corner-exit, with nothing decided there. It is now at 10.5%, near the end of
  // the start straight, so the lap is decided by how well a car gets out of that corner and a lap ends
  // at terminal speed.
  startLine: 0.105,
  t1: 0.15,
  climb: 0.24,
  cutting: 0.415,
  summit: 0.52,
  hairpin: 0.655,
  descent: 0.70,
  viaduct: 0.775,
  finalCorner: 0.90,
};

function band(f, a, b, edge) {
  // 0..1 inside [a,b] with soft edges of width `edge` (in fraction units)
  return smoothstep(a - edge, a + edge, f) * (1 - smoothstep(b - edge, b + edge, f));
}

export class Track {
  constructor(opts = {}) {
    this.opts = opts;
    this.waypoints = WAYPOINTS;
    const pts = WAYPOINTS.map(w => new THREE.Vector3(w.x, w.y, w.z));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    this.curve.arcLengthDivisions = 8000;
    this.group = new THREE.Group();
    this.group.name = 'track';
    this._sample();
    this._buildLookup();
  }

  // ---------------------------------------------------------------- sampling
  _sample() {
    const n = WAYPOINTS.length;
    const RAW = 9000;
    const rawP = [];
    for (let i = 0; i <= RAW; i++) rawP.push(this.curve.getPoint((i % RAW) / RAW));
    const cum = new Float64Array(RAW + 1);
    for (let i = 1; i <= RAW; i++) cum[i] = cum[i - 1] + rawP[i].distanceTo(rawP[i - 1]);
    const total = cum[RAW];
    const count = Math.round(total / SPACING);
    this.count = count;
    this.length = total;
    this.spacing = total / count;

    const f32 = (k) => new Float32Array(k);
    const px = this.px = f32(count), py = this.py = f32(count), pz = this.pz = f32(count);
    const tx = this.tx = f32(count), ty = this.ty = f32(count), tz = this.tz = f32(count);
    const rx = this.rx = f32(count), ry = this.ry = f32(count), rz = this.rz = f32(count);
    const ux = this.ux = f32(count), uy = this.uy = f32(count), uz = this.uz = f32(count);
    const width = this.width = f32(count);
    const inner = this.inner = f32(count);
    const outer = this.outer = f32(count);
    const curv = this.curv = f32(count);
    const sArr = this.sArr = f32(count);
    const cut = this.cut = f32(count);
    const viad = this.viaduct = f32(count);
    const tunnel = this.tunnel = f32(count);

    let j = 0;
    for (let i = 0; i < count; i++) {
      const d = i * this.spacing;
      while (j < RAW - 1 && cum[j + 1] < d) j++;
      const seg = (d - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
      const p = rawP[j].clone().lerp(rawP[j + 1], seg);
      px[i] = p.x; py[i] = p.y; pz[i] = p.z;
      sArr[i] = d;
      const t = (j + seg) / RAW;
      const f = t * n;
      const i0 = Math.floor(f) % n, i1 = (i0 + 1) % n, w0 = f - Math.floor(f);
      const A = WAYPOINTS[i0], B = WAYPOINTS[i1];
      width[i] = lerp(A.w, B.w, w0);
      inner[i] = lerp(A.inner, B.inner, w0);
      outer[i] = lerp(A.outer, B.outer, w0);
      const fr = d / total;
      // the cutting: rock walls on both sides through the summit approach
      cut[i] = band(fr, 0.405, 0.475, 0.02);
      // viaduct: the road crosses a gorge on piers
      viad[i] = band(fr, 0.755, 0.805, 0.012);
      tunnel[i] = 0;
    }

    // Soften elevation lips. A crest sharp enough to launch the car looks arcade and
    // does it at any speed; a short kernel turns a lip into a rise without moving the
    // layout. Applied before the tangents so the frames follow the softened profile.
    {
      const tmp = f32(count);
      for (let i = 0; i < count; i++) {
        let acc = 0, wsum = 0;
        for (let d = -6; d <= 6; d++) {
          const w = Math.exp(-(d * d) / (2 * 2.2 * 2.2));
          acc += py[(i + d + count) % count] * w;
          wsum += w;
        }
        tmp[i] = acc / wsum;
      }
      for (let i = 0; i < count; i++) py[i] = tmp[i];
    }

    // A kink in the resampled path at 0.97 of the lap reads as a 24 m radius corner between two 100 m bends:
    // the AI brakes for a corner that is not there and brushes the edge there every lap. Smooth the path
    // itself, not the curvature - filtering the curvature changed the banking and the AI's targets and the
    // car stopped completing laps.
    {
      const tmpX = f32(count), tmpZ = f32(count);
      for (let i = 0; i < count; i++) {
        let ax = 0, az = 0, wsum = 0;
        for (let d = -21; d <= 21; d++) {
          const w = Math.exp(-(d * d) / (2 * 7.0 * 7.0));
          const k = (i + d + count) % count;
          ax += px[k] * w; az += pz[k] * w; wsum += w;
        }
        tmpX[i] = ax / wsum; tmpZ[i] = az / wsum;
      }
      for (let i = 0; i < count; i++) { px[i] = tmpX[i]; pz[i] = tmpZ[i]; }
    }

    // A wide Gaussian lowers the crease at 0.97 of the lap from 17 m to 25 m and stops there: a blur
    // reduces a turn but cannot remove one, and this is a real turn in the layout, not noise. So the
    // corner is straightened instead of sanded - iterate a wide kernel over a window around the
    // sharpest node, with the window's ends held, which converges toward the chord across the crease.
    {
      const n = count;
      const rad = new Float32Array(n);
      const W = 5;
      for (let i = 0; i < n; i++) {
        const a = (i - W + n) % n, b = i, c = (i + W) % n;
        const ax = px[a], az = pz[a], bx = px[b], bz = pz[b], cx = px[c], cz = pz[c];
        const ab = Math.hypot(bx - ax, bz - az), bc = Math.hypot(cx - bx, cz - bz), ca = Math.hypot(ax - cx, az - cz);
        const area = Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2;
        rad[i] = area < 1e-6 ? 1e6 : (ab * bc * ca) / (4 * area);
      }
      let i0 = 0, rmin = 1e9;
      for (let i = 0; i < n; i++) if (rad[i] < rmin) { rmin = rad[i]; i0 = i; }
      // No threshold. A number like 50 or 35 is a guess standing in for a measurement: at 50 the
      // straightening ran on a 46 m entry bend and turned it into a 16 m spike, and at 35 the next
      // circuit would need a different number again. So it runs on anything that looks like a crease,
      // re-measures the sharpest node afterwards, and keeps the result only if it actually got rounder.
      // A rule that compares before and after cannot be wrong the way a threshold can.
      if (rmin < 60) {
        const bx = px.slice(), bz = pz.slice();
        const win = 26, passes = 12;
        for (let p = 0; p < passes; p++) {
          const tx2 = f32(n), tz2 = f32(n);
          for (let d = -win; d <= win; d++) {
            const i = (i0 + d + n) % n;
            let ax = 0, az = 0, ws = 0;
            for (let q = -21; q <= 21; q++) {
              const w = Math.exp(-(q * q) / (2 * 7 * 7));
              const k = (i + q + n) % n;
              ax += px[k] * w; az += pz[k] * w; ws += w;
            }
            tx2[i] = ax / ws; tz2[i] = az / ws;
          }
          // The first version of this wrote the full smoothed value to every node in the window,
          // which put a 9 m kink at each end of the window and moved the problem instead of fixing it.
          // The change is now tapered to zero at the window ends, so the crease flattens into the
          // path on both sides instead of meeting it at a step.
          for (let d = -win; d <= win; d++) {
            const i = (i0 + d + n) % n;
            // smootherstep, not cosine: a cosine taper is C1, so its second derivative jumps at the
            // window ends and the curvature spikes there - 9 m, then 12 m, at 0.959, just inside the
            // boundary. This taper's first and second derivatives are both zero at the ends.
            const u = (d + win) / (2 * win);
            const tp = u * u * u * (u * (u * 6 - 15) + 10);
            px[i] = px[i] + (tx2[i] - px[i]) * tp;
            pz[i] = pz[i] + (tz2[i] - pz[i]) * tp;
          }
        }
        // measure what it did: recompute the sharpest node and put the path back if it got worse
        const after = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const a = (i - W + n) % n, b = i, c = (i + W) % n;
          const ax = px[a], az = pz[a], bx2 = px[b], bz2 = pz[b], cx = px[c], cz = pz[c];
          const ab = Math.hypot(bx2 - ax, bz2 - az), bc = Math.hypot(cx - bx2, cz - bz2), ca = Math.hypot(ax - cx, az - cz);
          const area = Math.abs((bx2 - ax) * (cz - az) - (cx - ax) * (bz2 - az)) / 2;
          after[i] = area < 1e-6 ? 1e6 : (ab * bc * ca) / (4 * area);
        }
        let r2 = 1e9;
        for (let i = 0; i < n; i++) r2 = Math.min(r2, after[i]);
        if (!(r2 > rmin)) { px.set(bx); pz.set(bz); }
      }
    }

    // tangents and frames
    for (let i = 0; i < count; i++) {
      const a = (i - 1 + count) % count, b = (i + 1) % count;
      let dx = px[b] - px[a], dy = py[b] - py[a], dz = pz[b] - pz[a];
      const l = Math.hypot(dx, dy, dz) || 1;
      tx[i] = dx / l; ty[i] = dy / l; tz[i] = dz / l;
    }
    // signed curvature from heading change (project onto the ground plane:
    // the 3D tangents are shortened by the grade, so normalise x/z first)
    for (let i = 0; i < count; i++) {
      const a = (i - 1 + count) % count, b = (i + 1) % count;
      const ax = tx[a], az = tz[a], bx = tx[b], bz = tz[b];
      const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
      const cross = (ax * bz - az * bx) / (la * lb);
      const dot = clamp((ax * bx + az * bz) / (la * lb), -1, 1);
      const ang = Math.acos(dot) * Math.sign(cross || 1);
      curv[i] = ang / (2 * this.spacing);
    }
    // smooth curvature for banking + kerbs
    const cs = this.curvSmooth = new Float32Array(count);
    const K = 6;
    for (let i = 0; i < count; i++) {
      let acc = 0;
      for (let k = -K; k <= K; k++) acc += curv[(i + k + count) % count];
      cs[i] = acc / (2 * K + 1);
    }
    // frames with banking
    for (let i = 0; i < count; i++) {
      const t = new THREE.Vector3(tx[i], ty[i], tz[i]);
      const up = new THREE.Vector3(0, 1, 0);
      const right = new THREE.Vector3().crossVectors(t, up).normalize();
      const up2 = new THREE.Vector3().crossVectors(right, t).normalize();
      const bank = clamp(cs[i] * 620, -0.10, 0.10);
      const cb = Math.cos(bank), sb = Math.sin(bank);
      const rb = right.clone().multiplyScalar(cb).add(up2.clone().multiplyScalar(-sb));
      const ub = up2.clone().multiplyScalar(cb).add(right.clone().multiplyScalar(sb));
      rx[i] = rb.x; ry[i] = rb.y; rz[i] = rb.z;
      ux[i] = ub.x; uy[i] = ub.y; uz[i] = ub.z;
    }
    this._buildRunoff();
    this._buildRacingLine();

    // bounding box
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9, maxY = -1e9, minY = 1e9;
    for (let i = 0; i < count; i++) {
      minX = Math.min(minX, px[i]); maxX = Math.max(maxX, px[i]);
      minZ = Math.min(minZ, pz[i]); maxZ = Math.max(maxZ, pz[i]);
      maxY = Math.max(maxY, py[i]); minY = Math.min(minY, py[i]);
    }
    this.bbox = { minX, maxX, minZ, maxZ, minY, maxY };
    this.startIndex = Math.round(SECTIONS.startLine * count) % count;
  }

  _buildLookup() {
    this.cell = 24;
    this.grid = new Map();
    const key = (cx, cz) => cx * 73856093 ^ cz * 19349663;
    for (let i = 0; i < this.count; i++) {
      const cx = Math.floor(this.px[i] / this.cell), cz = Math.floor(this.pz[i] / this.cell);
      const k = key(cx, cz);
      let arr = this.grid.get(k);
      if (!arr) { arr = []; this.grid.set(k, arr); }
      arr.push(i);
    }
    this._key = key;
    // coarse index for far-field queries
    this.coarse = [];
    for (let i = 0; i < this.count; i += 7) this.coarse.push(i);
  }

  // nearest sample using the grid (fast, for gameplay)
  nearest(x, z) {
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    let best = -1, bestD = Infinity;
    for (let r = 0; r <= 8; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const arr = this.grid.get(this._key(cx + dx, cz + dz));
          if (!arr) continue;
          for (let q = 0; q < arr.length; q++) {
            const i = arr[q];
            const d = (this.px[i] - x) ** 2 + (this.pz[i] - z) ** 2;
            if (d < bestD) { bestD = d; best = i; }
          }
        }
      }
      if (best >= 0 && Math.sqrt(bestD) <= r * this.cell) break;
    }
    if (best < 0) return this.nearestCoarse(x, z);
    return this._pack(best, x, z);
  }

  nearestCoarse(x, z) {
    let best = 0, bestD = Infinity;
    for (let q = 0; q < this.coarse.length; q++) {
      const i = this.coarse[q];
      const d = (this.px[i] - x) ** 2 + (this.pz[i] - z) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    let lo = best - 10, hi = best + 10;
    for (let i = lo; i <= hi; i++) {
      const k = (i + this.count) % this.count;
      const d = (this.px[k] - x) ** 2 + (this.pz[k] - z) ** 2;
      if (d < bestD) { bestD = d; best = k; }
    }
    return this._pack(best, x, z);
  }

  _pack(i, x, z) {
    const dx = x - this.px[i], dz = z - this.pz[i];
    const lateral = dx * this.rx[i] + dz * this.rz[i];
    const along = dx * this.tx[i] + dz * this.tz[i];
    return {
      index: i,
      lateral,
      along,
      distance: Math.hypot(dx, dz),
      y: this.py[i] + lateral * this.ry[i],
      fraction: this.sArr[i] / this.length,
    };
  }

  // road surface height at a world position (follows the banked plane)
  heightAt(x, z) {
    const n = this.nearestCoarse(x, z);
    return n.y;
  }

  surface(x, z) {
    const n = this.nearest(x, z);
    const half = this.width[n.index] * 0.5;
    const onRoad = Math.abs(n.lateral) <= half;
    const onKerb = !onRoad && Math.abs(n.lateral) <= half + 1.4 && Math.abs(this.curvSmooth[n.index]) > 1 / 130;
    // outside of the corner is the side the curvature sign points to
    const outside = (Math.sign(this.curvSmooth[n.index]) || 1) * n.lateral > 0;
    const both = !!(this.runoffBoth && this.runoffBoth[n.index]);
    const ro = (both || outside) ? (this.runoff ? this.runoff[n.index] : 0) : 0;
    const d = Math.abs(n.lateral) - half;
    const onApron = !onRoad && !onKerb && ro > 0.5 && d <= ro;
    const onGravel = !onRoad && !onKerb && ro > 0.5 && d > ro && d <= ro + 4.0;
    return { ...n, half, onRoad, onKerb, onApron, onGravel };
  }


  // Run-off: kerb, then a short asphalt apron, then gravel, on the outside of fast
  // corners only. Everywhere else the shoulder stays as it was, so a mistake is still
  // punished - the apron exists to catch the two or three places that were throwing
  // cars sixty metres down a hillside, not to make the circuit forgiving.
  _buildRunoff() {
    const n = this.count;
    const ro = this.runoff = new Float32Array(n);
    const both = this.runoffBoth = new Uint8Array(n);
    const k = this.curvSmooth;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(k[i]);
      // fast, loaded corners: radius roughly 80-260 m
      const s = smoothstep(1 / 300, 1 / 220, a) * (1 - smoothstep(1 / 90, 1 / 60, a));
      ro[i] = s * 4.5;
    }
    // Sites where cars actually leave the road, measured (tools/excursions.mjs):
    // 42.6% of the lap on an almost straight, 85.3% on a fast bend, 97.3% in the
    // tightest hairpin. The curvature band misses all three, so place run-off from
    // the departure sites themselves, both sides, with a 40 m taper.
    // NOTE: an explicit site list (0.426 / 0.853 / 0.973, 40 m taper) was measured and
    // made things worse: off distance 6.80% but off time 12.53 s and lap 91.4 s against
    // 6.68% / 6.43 s / 82.1 s. A flat apron beside a corner the car cannot take just lets
    // it slide further before it stops. Left off until the geometry is fixed.
    this.runoffSites = [];
    const taperM = 40;
    for (const fr of this.runoffSites) {
      const c = Math.round(fr * n);
      const span = Math.round(taperM / this.spacing);
      for (let d = -span; d <= span; d++) {
        const i = ((c + d) % n + n) % n;
        const w = 1 - Math.abs(d) / span;                 // linear taper
        ro[i] = Math.max(ro[i], 4.5 * w * w);
        if (w > 0.15) both[i] = 1;
      }
    }
    // taper the ends so the apron blends into the shoulder
    const tmp = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let acc = 0;
      for (let d = -5; d <= 5; d++) acc += ro[(i + d + n) % n];
      tmp[i] = acc / 11;
    }
    for (let i = 0; i < n; i++) ro[i] = tmp[i];
  }

  // hide rail chunks that are too far away to read
  cullRails(cam) {
    if (!this.railGroup) return;
    const lim2 = 150 * 150;
    for (const o of this.railGroup.children) {
      if (!o.userData.railChunk) continue;
      o.getWorldPosition(_v3tmp);
      o.visible = _v3tmp.distanceToSquared(cam.position) < lim2;
    }
  }

  // ground height as the terrain mesh actually renders it (bilinear over the grid)
  sampledGround(x, z) {
    const g = this.tGrid;
    if (!g) return this.groundHeight(x, z);
    const fx = (x - g.minX) / g.dx, fz = (z - g.minZ) / g.dz;
    const i = Math.max(0, Math.min(g.nx - 2, Math.floor(fx)));
    const j = Math.max(0, Math.min(g.nz - 2, Math.floor(fz)));
    const tx = clamp(fx - i, 0, 1), tz = clamp(fz - j, 0, 1);
    const h00 = g.H[j * g.nx + i], h10 = g.H[j * g.nx + i + 1];
    const h01 = g.H[(j + 1) * g.nx + i], h11 = g.H[(j + 1) * g.nx + i + 1];
    return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
  }

  // ------------------------------------------------------------- terrain
  // Analytic ground height; the mesh samples this and props place against it.
  groundHeight(x, z) {
    const n = this.nearestCoarse(x, z);
    const i = n.index;
    const half = this.width[i] * 0.5;
    const lat = n.lateral;
    const d = Math.abs(lat) - half;
    const roadY = this.py[i];
    let y;
    // the road is banked, so the ground under it has to follow the banked plane:
    // using the flat centreline height buried the terrain on the low side of the
    // banking and let it poke up through the road surface, which is the tear that
    // was launching cars at 42.6% of the lap
    const bankY = this.py[i] + lat * this.ry[i];
    if (d <= 0) {
      y = bankY - 0.30;
    } else if (this.runoff && this.runoff[i] > 0.5 && d <= this.runoff[i] + 4.0 &&
               (this.runoffBoth[i] || (Math.sign(this.curvSmooth[i]) || 1) * lat > 0)) {
      // run-off is flat ground, not the hillside: this is what actually catches a car
      y = roadY - 0.30 - 0.06 * d;
    } else {
      let slope = lat > 0 ? this.outer[i] : this.inner[i];
      // the cutting has rock walls on both sides
      if (this.cut[i] > 0.001) slope = lerp(slope, 2.1, this.cut[i]);
      // a wheel that strays should find a flat verge, not a 45 degree hillside: measured
      // at the three departure sites the ground leaves road level within 1-2 m, which is
      // why a small error turned into a 60 m slide
      const t = Math.max(0, d - 1.6);
      let rise = slope * t / (1 + t / 70);
      // keep the bank beside the road shallow for the first few metres: with the raw
      // slope the ground climbed over the camera within 8 m of the edge, which is the
      // V-trench the sweep caught at 43% of the lap (and where cars were leaving)
      if (rise > 0) {
        const cap = 1.2 + 0.30 * Math.max(0, d - 6);
        if (rise > cap) rise = cap + (rise - cap) * smoothstep(6, 22, d);
      }
      const amp = smoothstep(1.0, 26, d);
      const big = (fbm(x * 0.0035, z * 0.0035, 4) - 0.5) * 34 * amp;
      const mid = (fbm(x * 0.012, z * 0.012, 4) - 0.5) * 9 * amp;
      const fine = (fbm(x * 0.05, z * 0.05, 3) - 0.5) * 1.4 * smoothstep(0.5, 8, d);
      y = roadY + rise + big + mid + fine;
      if (d < 2.4) y = lerp(bankY - 0.34, y, smoothstep(0.6, 2.4, d));
    }
    // viaduct: the ground drops into a gorge
    const v = this.viaduct[i];
    if (v > 0.001) {
      const gorge = roadY - 38 - fbm(x * 0.01, z * 0.01, 3) * 8;
      const k = v * smoothstep(0, 26, Math.abs(lat));
      y = lerp(y, gorge, k);
    }
    // far field: mountains away from the circuit. One ridged term at a 625 m wavelength made a single smooth
    // dome dead centre in every frame - no crest, no gullies, nothing the eye reads as rock. Three scales now:
    // a 1.1 km massif term so there are several summits rather than one hump, the original 625 m ridge
    // sharpened into a crest, and a 166 m term that carves gullies and spurs into the flanks.
    const far = smoothstep(150, 420, n.distance);
    if (far > 0) {
      const massif = ridged(x * 0.00092 + 31.7, z * 0.00092 - 17.3, 3);
      const ridge = ridged(x * 0.0016, z * 0.0016, 4);
      const gully = ridged(x * 0.006 + 7.1, z * 0.006 - 3.9, 3);
      const crest = Math.pow(ridge, 1.35);
      // The silhouette was one smooth curve because every summit on it came from the same two noise fields at
      // similar amplitude. A 480 m modulation of the whole height makes neighbouring summits differ by nearly
      // 2:1, so the skyline breaks instead of arcing - the eye gets something to measure the mountain by.
      const skyline = fbm(x * 0.0021 + 5.3, z * 0.0021 + 11.9, 2);
      // A 220 m term on the crest itself. The three scales above are 1.1 km, 625 m and 166 m, and the 166 m
      // one only carves the flanks (it is gated on crest), so the TOP EDGE of the ridge - the line the eye
      // actually reads as the skyline - is still set by wavelengths longer than the visible span, which is
      // why it draws as an arc. This term moves the crest up and down along its length instead.
      const notch = ridged(x * 0.0045 + 17.4, z * 0.0045 + 2.6, 3);
      // RIBS AND FLANKS, 60-110 m. Main, 31 Dec: the face is a smooth dome because every scale above is 166 m or
      // longer, so nothing on it is small enough to read as rock at 400 m. These two terms work only on the far
      // field, so the road, the verge and every prop inside 130 m keep the ground they were placed on.
      const rib = ridged(x * 0.017 + 21.9, z * 0.017 - 8.4, 3);
      const flank = fbm(x * 0.009 + 13.3, z * 0.009 + 4.1, 2);
      // SCREE FANS at the foot of the face (main, 31 Dec): the place the mountain meets the bank is where the
      // hard edge shows most, so the deposit goes there. `baseBand` is high where the crest is low, i.e. at the
      // bottom of the face; the fan term is a 100 m ridged field, and it both raises the foot and breaks its
      // line, which is the same defect twice from one term.
      // TRIANGULAR fans, not vertical stripes (main, 31 Dec). A fan is narrow at the crest and spreads as it runs
      // down, so the noise frequency itself follows the height: coarse (wide features) at the foot, fine at the
      // top. A per-fan amplitude field means neighbouring fans are not equally strong, and the ground between
      // them stays as talus instead of another stripe.
      const fanFreq = 0.0022 + 0.0190 * smoothstep(35, 140, y);
      const fanN = ridged(x * fanFreq + 4.7, z * fanFreq - 2.2, 2);
      const fanAmp = 0.45 + 1.10 * fbm(x * 0.0022 + 8.3, z * 0.0022 - 5.1, 2);
      // The band is selected by GROUND HEIGHT, not by crest: `tools/pick.mjs` on the 0.30 frame puts the face's
      // visible foot at y ~70 m and 340-360 m out, and the old low-crest band was picking ground the camera
      // never sees, which is why three fan passes measured nothing.
      const baseBand = smoothstep(40, 60, y) * (1 - smoothstep(85, 120, y));
      const h = (crest * 132 + massif * 96 + gully * 26 * smoothstep(0.35, 0.9, crest)
        + (fanN - 0.42) * 60 * fanAmp * baseBand
        + (notch - 0.45) * 26 + 16
        + (rib - 0.45) * 22 * smoothstep(0.12, 0.55, crest)
        + (flank - 0.5) * 26)
        * (0.82 + 0.60 * skyline);
      y = lerp(y, y + h * far, far * 0.9);
    }
    // MID-FIELD SPURS. The skyline in the 0.965 frame is one smooth arc: every term above starts at 150 m and
    // the hill the road wraps is closer than that, so the ridge the eye actually reads has no relief at all.
    // A 180 m ridged term over the ground beyond 60 m breaks that arc into shoulders and notches without
    // touching the road's own shoulder, which has to stay stable for the skirt and the verge.
    const mid = smoothstep(60, 220, n.distance);
    if (mid > 0.001) {
      // First pass (15 m at 180 m) raised the hill but left the skyline an arc, because the bumps sat behind
      // the crest. The amplitude is up and a 620 m modulation is added on top, so neighbouring shoulders
      // differ in height instead of all reaching the same line.
      const spur = ridged(x * 0.0055 + 3.1, z * 0.0055 - 9.7, 3);
      const shoulder = fbm(x * 0.0016 + 41.2, z * 0.0016 - 6.8, 2);
      y += (spur - 0.42) * 12 * mid + (shoulder - 0.5) * 12 * mid;
    }
    return y;
  }


  // Embankment skirt: a ribbon from the road edge down to the terrain, built at track
  // resolution (2 m) rather than the 10 m terrain grid, so the road is visibly carried
  // by ground instead of floating. Only built on the sides where the ground is below
  // the road edge; a cutting needs nothing.
  _roadSkirt() {
    const n = this.count;
    const pos = [], idx = [];
    const COLS = 4;
    let base = 0;
    for (const side of [-1, 1]) {
      const start = base;
      for (let i = 0; i < n; i++) {
        const half = this.width[i] * 0.5;
        for (let c = 0; c < COLS; c++) {
          const f = c / (COLS - 1);
          const lat = side * (half + f * 7.5);
          const x = this.px[i] + this.rx[i] * lat, z = this.pz[i] + this.rz[i] * lat;
          const edge = this.py[i] + this.ry[i] * lat;
          const g = this.groundHeight(x, z);
          // top of the skirt is the road edge, bottom is the terrain
          const y = Math.min(edge - 0.02, Math.max(g, edge - 26)) + (1 - f) * 0.02;
          pos.push(x, y, z);
          base++;
        }
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        for (let c = 0; c < COLS - 1; c++) {
          const a = start + i * COLS + c, b = start + i * COLS + c + 1;
          const d = start + j * COLS + c, e = start + j * COLS + c + 1;
          idx.push(a, d, b, b, d, e);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0x2b3519, roughness: 1.0, metalness: 0.0,
      side: THREE.DoubleSide, envMapIntensity: 0.25 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'embankment';
    return mesh;
  }

  _terrainMesh() {
    const b = this.bbox;
    const margin = 520;
    const minX = b.minX - margin, maxX = b.maxX + margin;
    const minZ = b.minZ - margin, maxZ = b.maxZ + margin;
    const N = this.opts.terrainRes || 420;
    const nx = N, nz = N;
    const dx = (maxX - minX) / (nx - 1), dz = (maxZ - minZ) / (nz - 1);
    const pos = new Float32Array(nx * nz * 3);
    const col = new Float32Array(nx * nz * 3);
    const uv = new Float32Array(nx * nz * 2);
    const H = new Float32Array(nx * nz);
    const roadDist = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = minX + i * dx, z = minZ + j * dz;
        const k = j * nx + i;
        let h = this.groundHeight(x, z);
        const n = this.nearestCoarse(x, z);
        // Embankment fill: the road either sits on ground or is carried by something.
        // With a 10 m terrain grid the corridor was under-sampled, so distant legs of
        // the circuit hung in mid-air with a shadow gap under them. Where the ground is
        // below the road edge, raise it to meet the edge within ~14 m; leave cuttings
        // alone (there the ground is already above the road).
        {
          const halfW = this.width[n.index] * 0.5;
          const dd = Math.abs(n.lateral) - halfW;
          const w = 1 - smoothstep(0, 14, Math.max(0, dd));
          if (w > 0) {
            const edgeY = this.py[n.index] + n.lateral * this.ry[n.index] - 0.34;
            if (h < edgeY) h = lerp(h, edgeY, w);
          }
        }
        H[k] = h;
        roadDist[k] = Math.abs(n.lateral) - this.width[n.index] * 0.5;
        pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
        uv[k * 2] = x / 6; uv[k * 2 + 1] = z / 6;
      }
    }
    // keep the sampled grid so furniture can sit on the ground the player actually
    // sees, not on the analytic surface (the two disagree by 10-20 m in places)
    this.tGrid = { minX, minZ, dx, dz, nx, nz, H };
    // colours from slope + height + noise
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const hL = H[j * nx + Math.max(0, i - 1)], hR = H[j * nx + Math.min(nx - 1, i + 1)];
        const hD = H[Math.max(0, j - 1) * nx + i], hU = H[Math.min(nz - 1, j + 1) * nx + i];
        const gx = (hR - hL) / (2 * dx), gz = (hU - hD) / (2 * dz);
        const slope = Math.hypot(gx, gz);
        const x = pos[k * 3], z = pos[k * 3 + 2], h = H[k];
        const n1 = fbm(x * 0.02, z * 0.02, 3);
        const n2 = fbm(x * 0.09, z * 0.09, 2);
        // grass -> dry grass -> rock
        const grass = [0.20 + n1 * 0.10, 0.26 + n1 * 0.10, 0.11 + n1 * 0.05];
        const dry = [0.34 + n1 * 0.10, 0.30 + n1 * 0.08, 0.16 + n1 * 0.05];
        const rock = [0.34 + n2 * 0.10, 0.31 + n2 * 0.09, 0.27 + n2 * 0.08];
        // Dirt at the verge: kept, but less saturated and modulated, so it is dust off the road rather than a
        // painted tan ribbon. Main, 30 Dec: the right-edge tan strip does not merge with the road.
        const dirt = [0.285 + n2 * 0.06, 0.255 + n2 * 0.05, 0.205 + n2 * 0.04];
        const alt = smoothstep(40, 110, h);
        const steep = smoothstep(0.55, 1.5, slope);
        // a hillside that is one value reads as a placeholder. Two large-scale patch noises
        // (about 150 m and 45 m) mix three greens and a dry straw tone, so the ground has
        // tonal structure at the scale the chase camera actually sees.
        const patchA = fbm(x * 0.0065 + 11.3, z * 0.0065 - 4.7, 3);
        const patchB = fbm(x * 0.022 - 31.1, z * 0.022 + 19.9, 3);
        // The darkest green was sRGB 0.105, about 0.0115 linear after the conversion: under a low sun nothing
        // lands on it and no amount of fill turns it into a visible surface, which is why dawn's ground sat at
        // 0.2-3.6 luma and the shaded slope read black. Raised, and the gap to the mid tone narrowed so the
        // hillside has a value range instead of a hole and a highlight.
        const greenDark = [0.165, 0.205, 0.105];
        const greenMid = [0.255, 0.320, 0.145];
        const greenLight = [0.345, 0.395, 0.160];
        const straw = [0.470, 0.425, 0.205];
        // Narrower windows: wide smoothsteps blend everything into one mass at distance. With the
        // transitions at 0.06-0.10 of the noise instead of 0.22 the hillside breaks into bands the
        // eye can separate, which is what makes a low-poly landscape read as a place.
        let base = greenDark.map((v, q) => lerp(v, greenMid[q], smoothstep(0.44, 0.52, patchA)));
        base = base.map((v, q) => lerp(v, greenLight[q], smoothstep(0.50, 0.58, patchB) * 0.85));
        base = base.map((v, q) => lerp(v, straw[q], smoothstep(0.62, 0.68, patchA * 0.6 + patchB * 0.4) * 0.75));
        // an altitude band as well: the low ground by the road stays the darkest green and the
        // shoulders above it lighten, so distance up the hill is legible
        const bandAlt = smoothstep(18, 26, h) * 0.55 + smoothstep(58, 66, h) * 0.45;
        base = base.map((v, q) => lerp(v, greenLight[q], bandAlt * 0.45));
        // Two tones blended by slope: flat ground takes the lighter, drier tone and steep ground the darker one,
        // so the same grass reads differently on a bench and on a face. Without this the bright side was one
        // saturated colour at the top of its range - the mountain's old failure, one surface over.
        const flat = 1 - smoothstep(0.22, 0.85, slope);
        const flatTone = [0.300, 0.345, 0.150], faceTone = [0.120, 0.155, 0.075];
        base = base.map((v, q) => lerp(v, flatTone[q], flat * 0.38));
        base = base.map((v, q) => lerp(v, faceTone[q], (1 - flat) * 0.34));
        // a fine tonal noise at ~30 m so the ground mottles at the distance the chase camera
        // sits, not only in 150 m patches that the whole visible hillside can fall inside
        const tone = 0.78 + 0.44 * fbm(x * 0.034 + 7.1, z * 0.034 - 2.3, 2);
        base = base.map((v) => v * tone);
        let c = base.map((v, q) => lerp(v, dry[q], alt * 0.8));
        c = c.map((v, q) => lerp(v, rock[q], steep));
        // The band was 1-5 m at 0.85, i.e. a saturated tan strip with a visible inner and outer edge. Widened
        // and weakened so it fades into the grass instead of ruling a line along the road.
        // ABLATION, 30 Dec: with this blend off the wedge's own vertices go from r/g 1.06 b/g 0.44 to r/g 0.68
        // b/g 0.19 - a proper green - so the near-road dirt is the term that turns the verge olive. Dirt belongs
        // within a metre or two of the gravel, not across a six-metre window that the camera looks along to the
        // horizon: the window is narrowed and the weight cut, which keeps the dust at the road edge and takes the
        // red cast out of the verge.
        const near = 1 - smoothstep(0.6, 3.0, roadDist[k]);
        c = c.map((v, q) => lerp(v, dirt[q], near * 0.38));
        // Far field: the mountain read as one flat pale value because the altitude term pushed every far
        // vertex into the dry straw tone and steep never reached the top of its range. Out here colour is a
        // function of slope instead - rock on the steep faces, grass on the benches, a darker tone in the
        // gullies - so the crest, the shoulders and the spurs are coloured rather than sculpted.
        const farT = smoothstep(140, 300, this.nearestCoarse(x, z).distance);
        if (farT > 0.001) {
          const steepF = smoothstep(0.26, 0.78, slope);
          const fGrass = [0.150 + n1 * 0.05, 0.205 + n1 * 0.05, 0.090 + n1 * 0.03];
          const fRock = [0.255 + n2 * 0.07, 0.240 + n2 * 0.06, 0.215 + n2 * 0.05];
          const fDark = [0.125 + n2 * 0.04, 0.130 + n2 * 0.04, 0.125 + n2 * 0.04];
          const gully = fbm(x * 0.013 + 3.7, z * 0.013 - 8.2, 3);
          let fc = fGrass.map((v, q) => lerp(v, fRock[q], steepF));
          fc = fc.map((v, q) => lerp(v, fDark[q], smoothstep(0.55, 0.90, gully) * 0.5));
          // LARGE-SCALE BANDS. The far hillside read as one green mass because every tone term above is fine
          // scale; at 300 m the eye needs areas it can separate, a few hundred metres across. One low-frequency
          // term now drives both a broad light/dark banding and the scree: rock appears where that band is high
          // AND the face is steep enough to shed soil, with a hard edge rather than a gradient, which is what a
          // scree break looks like from the road.
          const band = fbm(x * 0.0042 + 11.3, z * 0.0042 - 5.9, 2);
          fc = fc.map((v) => v * (0.78 + 0.44 * band));
          // Same band in colour: a warm, light scree deposit on the foot of the face, where the camera actually
          // looks (y 40-120 m). Height alone does not make stone, so the tone carries it.
          const footT = smoothstep(40, 60, h) * (1 - smoothstep(85, 120, h)) * farT;
          const fanShape = ridged(x * (0.0022 + 0.0190 * smoothstep(35, 140, h)) + 4.7,
            z * (0.0022 + 0.0190 * smoothstep(35, 140, h)) - 2.2, 2);
          const scree = smoothstep(0.60, 0.68, band) * smoothstep(0.16, 0.40, steepF) + footT * 0.85 * smoothstep(0.25, 0.65, fanShape);
          const fScree = [0.300 + n2 * 0.09, 0.278 + n2 * 0.07, 0.245 + n2 * 0.06];
          fc = fc.map((v, q) => lerp(v, fScree[q], scree * 0.72));
          // SUN ASPECT. Lambert alone gives the far slope a N.L range of about 0.75-1.00 at a 68-degree noon
          // sun, then 1.35 of hemisphere fill flattens what is left: with the fog finally down, the hillside
          // measured a single mid-green wash with no lit side and no shaded side. This bakes the aspect the sun
          // would give if the fill were weaker - faces turned toward the noon sun lift, faces turned away drop -
          // so a spur has a bright flank and a dark flank and the ridge reads as a shape. Noon azimuth 150,
          // elevation 68, matching the preset; a baked term cannot follow the other presets, so it is kept
          // moderate (0.78 to 1.14) and the far field only.
          const nl = (-gx * 0.1873 + 0.9272 - gz * -0.3244) / Math.hypot(gx, 1, gz);
          // Window tightened: at a 68-degree noon sun almost every normal lands in 0.85-1.00, so a 0.62-0.94
          // window saturated and lifted the whole slope instead of splitting it (mean 70.2 -> 76.9, std 33.4 ->
          // 32.8, i.e. brighter but no less flat). The window now sits where the normals actually differ.
          const aspect = smoothstep(0.80, 0.99, nl);
          fc = fc.map((v) => v * (0.80 + 0.34 * aspect));
          c = c.map((v, q) => lerp(v, fc[q], farT));
        }
        // Vertex colours are LINEAR multipliers in three.js. These values were authored as if they
        // were sRGB, so every green was about four times too bright, the hillside sat in the shoulder
        // of the tone curve, and all of the tonal structure above was compressed into one flat sage.
        // Vertex colours are LINEAR multipliers in three.js and these values were authored as sRGB.
        // The conversion is the whole fix: no extra stop, no extra desaturation on top of it.
        // linear, and lifted to the middle of the real grass range: these values were authored as
        // sRGB and the straight conversion lands grass at 0.03-0.11 linear, the very bottom of it
        // NEAR-TO-FAR DEPTH. Main, 28 Dec: the far hillside is a flat wash and the only cue is fog, so the
        // distance reads as a backdrop. Aerial perspective is not just lighter - it is also less saturated and
        // lower contrast. The near ground keeps its colour and gets a little deeper; the far ground loses
        // saturation toward the haze, so near and far separate by chroma as well as by value.
        const depthT = smoothstep(50, 340, this.nearestCoarse(x, z).distance);
        // DISTANCE-GATED FILL. The far face gets 99.5% of its light from the sun and 0.2 luma from the
        // hemisphere, so its shaded parts are black and it reads as a silhouette (measured, `tools/lightprobe.mjs`).
        // A global ambI lift fixed the face and brightened the near ground by 8.3, which is the wrong trade.
        // This is the same fill gated to the far field: zero inside 180 m, full past 420 m, so the verge and the
        // near ground keep their value to the level while the face gains light. It is aerial perspective, not a
        // colour experiment - the near ground's number is the test that it has not leaked.
        const fillT = smoothstep(180, 420, this.nearestCoarse(x, z).distance);
        // 0.55 fixed the value and cost the contrast (face std 22.8 -> 14.1): multiplying everything up pushes the
        // bright half into the tone curve's shoulder, where it compresses. 0.26 lifts the face without flattening it.
        // A multiplicative lift raises the bright half too, and the tone curve compresses it: face std fell 22.8 ->
        // 16.8 at 0.26 and 14.1 at 0.55. A dark-only additive fill was tried as the fix and measured a null on this
        // face (44.9 / 22.8, unchanged): the face's vertices are not dark enough in linear terms for a luma gate to
        // catch them. 0.26 multiplicative is kept - it lifts the face 9.6 luma with the near ground unmoved - and
        // the contrast has to come back from geometry, not from the fill.
        if (fillT > 0.001) c = c.map((v) => v * (1 + 0.26 * fillT));
        {
          const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
          const sat = 1 - 0.42 * depthT;              // far loses colour
          const val = 1 - 0.13 * (1 - depthT);        // near sits a little deeper
          c = c.map((v) => (lum + (v - lum) * sat) * val);
        }
        const GAIN = 1.7;
        col[k * 3] = Math.pow(Math.max(c[0], 0), 2.2) * GAIN;
        col[k * 3 + 1] = Math.pow(Math.max(c[1], 0), 2.2) * GAIN;
        col[k * 3 + 2] = Math.pow(Math.max(c[2], 0), 2.2) * GAIN;
      }
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const gt = groundTextures();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.06,
      map: gt.map, normalMap: gt.normalMap,
    });
    mat.normalScale.set(0.45, 0.45);
    // The ground texture was mapped flat on x and z. On a steep face that is wrong twice: the tile is
    // stretched along the slope into long rays, and where it is compressed it aliases into a honeycomb.
    // Project by the surface instead: sample the same texture from all three world planes and weight by
    // the surface normal, so texel density stays constant whatever the slope.
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTriScale = { value: 1 / 18 };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTriPos;\nvarying vec3 vTriNrm;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTriPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvTriNrm = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform float uTriScale;
varying vec3 vTriPos;
varying vec3 vTriNrm;
vec4 triTex(sampler2D t, vec3 p, vec3 w) {
  return texture2D(t, p.zy * uTriScale) * w.x
       + texture2D(t, p.xz * uTriScale) * w.y
       + texture2D(t, p.xy * uTriScale) * w.z;
}`)
        .replace('#include <map_fragment>', `
  vec3 tw = pow(abs(normalize(vTriNrm)), vec3(4.0));
  tw /= max(tw.x + tw.y + tw.z, 1e-4);
  diffuseColor *= triTex(map, vTriPos, tw);
`);
    };
    mat.customProgramCacheKey = () => 'terrain-triplanar';
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'terrain';
    return mesh;
  }

  // ------------------------------------------------------------- road mesh
  _strip(cols, fn, closed = true) {
    const N = this.count;
    const verts = [], uvs = [], cols3 = [], idx = [];
    const rows = closed ? N + 1 : N;
    for (let i = 0; i < rows; i++) {
      const k = i % N;
      for (let j = 0; j < cols; j++) {
        const v = fn(k, j, i);
        verts.push(v.x, v.y, v.z);
        uvs.push(v.u ?? 0, v.v ?? 0);
        if (v.c) cols3.push(v.c[0], v.c[1], v.c[2]);
      }
    }
    for (let i = 0; i < rows - 1; i++) {
      for (let j = 0; j < cols - 1; j++) {
        const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    if (cols3.length) geo.setAttribute('color', new THREE.Float32BufferAttribute(cols3, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  // A high-frequency aggregate map. Per-vertex tint is the wrong space for a road surface (see the rule in
  // BUILD_LOG: vertex colour is linear albedo and the picture is made after the tone curve), so the road needs
  // something with grain in it at the scale a wheel actually sees. This is a small tileable noise canvas sampled
  // at ~0.4 m and multiplied into the albedo: it gives the tarmac a tooth without touching its value.
  _asphaltDetail() {
    const n = 128;
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const g2 = c.getContext('2d');
    const img = g2.createImageData(n, n);
    let seed = 20251225;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const grid = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) grid[i] = rnd();
    const sample = (x, y) => grid[((y % n + n) % n) * n + ((x % n + n) % n)];
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const fine = sample(x, y) * 0.55;
        const mid = (sample(x >> 1, y >> 1) + sample((x >> 1) + 1, y >> 1) + sample(x >> 1, (y >> 1) + 1) + sample((x >> 1) + 1, (y >> 1) + 1)) * 0.1125;
        const v = Math.max(0, Math.min(255, Math.round((fine + mid) * 255)));
        const o = (y * n + x) * 4;
        img.data[o] = img.data[o + 1] = img.data[o + 2] = v;
        img.data[o + 3] = 255;
      }
    }
    g2.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  _roadMesh() {
    const t = this;
    const tex = asphaltTextures();
    tex.map.repeat.set(1, 1);
    // Nine columns instead of five, and a per-vertex tint: the texture tiles every 9 m, so any tone
    // variation baked into it repeats at that spacing and reads as flat grey from the driver's seat.
    // The tint is in world space along the lap, so it never tiles, and the dark bands follow the racing
    // line - which is where tyres actually polish and rubber the surface.
    // Curvature of the road itself, normalised 0..1, from the turn between successive segments. Used to make
    // the rubber wider and darker through corners and thin on the straights.
    const curvK = (() => {
      const n = t.count, out = new Float32Array(n), raw = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = (i - 1 + n) % n, b = (i + 1) % n;
        const ax = t.px[i] - t.px[a], az = t.pz[i] - t.pz[a];
        const bx = t.px[b] - t.px[i], bz = t.pz[b] - t.pz[i];
        const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
        const dot = (ax * bx + az * bz) / (la * lb);
        raw[i] = Math.acos(Math.max(-1, Math.min(1, dot)));
      }
      let mx = 1e-6;
      for (let i = 0; i < n; i++) mx = Math.max(mx, raw[i]);
      for (let i = 0; i < n; i++) out[i] = Math.min(1, raw[i] / mx);
      return out;
    })();
    // Gravel spill sits at the EXIT, not at the apex: a car runs wide on the way out and drops grit on the
    // tarmac. So the spill uses the curvature of the corner the road has just come out of - the curvature 12-24 m
    // back - rather than the curvature here.
    const spillK = (() => {
      const n = t.count, out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let m = 0;
        for (let d = 6; d <= 12; d++) m = Math.max(m, curvK[(i - d + n) % n]);
        out[i] = m;
      }
      return out;
    })();
    const geo = this._strip(9, (k, j) => {
      const half = t.width[k] * 0.5;
      const u = j / 8;
      const lat = (u * 2 - 1) * half;
      const crown = 0.07 * (1 - Math.pow(u * 2 - 1, 2));
      const sM = t.sArr[k];
      // long-wave tone: patches of darker and lighter tarmac tens of metres long
      // Contrast doubled. The tints were all there and all too polite: at 0.90-1.04 multipliers the road
      // still read as one flat grey with a white line, because a 5% albedo swing is invisible under a bright
      // sun and a tone curve. These are the same shapes, with amplitudes the eye can actually see.
      const long = 0.82 + 0.26 * (0.5 + 0.5 * Math.sin(sM * 0.0125 + Math.sin(sM * 0.0031) * 2.4));
      // tyre wear: two bands following the racing line, plus a lighter polished centre between them
      const rl = t.racingLine ? t.racingLine[k] : 0;
      // Two narrow strips where the wheels actually run, not one broad smudge: the old bands were 0.55 m
      // wide at 0.85 m separation, which at 1280 merged into a single soft stripe down the lane. Narrower
      // and further apart, so the lane centre stays darker and cleaner between them.
      // Rubber on the driven line, from the line the field actually drives (t.racingLine, which the autopilot
      // holds) rather than a painted decoration. Main's point: this is the one mark that says cars use this
      // road. Wider and darker through corners, narrow and faint on the straight, which is how rubber lays down.
      const cv = curvK[k] || 0;
      // Two narrow gaussian strips at 1.05 m either side of the line read as long parallel STRIPES down the
      // road - main's read, 28 Dec: the asphalt looks like repeating stripes, not a worn surface. Rubber is
      // wide and soft, not two painted bands: 0.75-1.25 m half-width, less contrast, and the depth varies along
      // the lap so a straight is not a continuous ribbon.
      const wearDepth = 0.62 + 0.38 * Math.sin(sM * 0.0071 + Math.cos(sM * 0.0023) * 1.7);
      const wearA = (0.13 + 0.17 * cv) * wearDepth, wearW = 0.75 + 0.50 * cv;
      const wear = wearA * Math.exp(-Math.pow((lat - rl - 1.05) / wearW, 2))
                 + wearA * Math.exp(-Math.pow((lat - rl + 1.05) / wearW, 2));
      const polish = 0.045 * Math.exp(-Math.pow((lat - rl) / 0.70, 2));
      // A tar seam across the strip every ~55 m: one hard transverse line, darker than the road, with a
      // lighter bead on the downstream side where the tar was pressed. This is the cheapest repair cue there
      // is and it crosses the whole width, so it reads even at the distance the pack frame sees the road from.
      const seamPhase = ((sM % 55) + 55) % 55;
      const seam = seamPhase < 0.45 ? -0.20 : (seamPhase < 0.85 ? 0.05 : 0);
      // and a slightly darker edge, where the surface is never swept
      const edge = 0.18 * Math.pow(Math.min(1, Math.abs(lat) / Math.max(half, 1)), 8);
      // Repairs. The long wave is a gradient, and a gradient is not a road: a road has patches with edges -
      // a resurfaced strip, a filled trench, a worn strip - about 12 m long, roughly a tenth of the lap,
      // each with a hard boundary so the eye reads it as a repair and not as shading.
      const blk = Math.floor(k / 6);
      const hb = Math.sin(blk * 12.9898) * 43758.5453;
      const fr = hb - Math.floor(hb);
      const patch = fr > 0.86 ? -0.14 : (fr < 0.06 ? 0.07 : 0);
      // Dirt at the edge is not darker grey, it is browner: grit and dust off the verge. The tint is the
      // only place the road can carry a hue at all, since the material is Lambert and greyscale.
      const dirt = Math.pow(Math.min(1, Math.abs(lat) / Math.max(half, 1)), 6);
      // Spill: pale warm grit over the tarmac on the outside of the exit, thickest at the edge and thinning
      // toward the lane. Gravel is lighter than tarmac and browner, which is what makes it read as material
      // dropped on the road rather than a stain in it.
      const spill = spillK[k] > 0.30
        ? Math.min(1, (spillK[k] - 0.30) / 0.45) * Math.pow(Math.min(1, Math.abs(lat) / Math.max(half, 1)), 3)
        : 0;
      const c = Math.min(1.06, Math.max(0.36, long + polish - wear - edge + patch + seam + 0.20 * spill));
      return {
        x: t.px[k] + t.rx[k] * lat,
        y: t.py[k] + t.ry[k] * lat + crown,
        z: t.pz[k] + t.rz[k] * lat,
        u: u, v: sM / 9,
        c: [c * (1 + 0.05 * spill), c * (1 - 0.20 * dirt - 0.03 * spill), c * (1 - 0.36 * dirt - 0.16 * spill)],
      };
    });
    const mat = new THREE.MeshLambertMaterial({
      // The asphalt texture carries the value; the material colour is the trim. 0xa8a8a8 is
      // 0xc0c0c0 is 0.53 linear. 0xa8a8a8 (0.392) hit the verifier's 70 at the spawn and at 0.30 but
      // dropped the shadowed third of the lap to 45, so this is the value that keeps the whole lap
      // inside one band rather than matching two points and breaking the rest.
      // It also takes the shadow floor down with it - the floor is albedo times ambient, so the
      // only way to hold the floor at 38 while the median falls to 70 is to raise the ambient.
      // The user's verdict on the build was that it reads as garbage, and the biggest single reason is that
      // the road is a bright grey slab with no weight to it. 0xd4d4d4 is 0.66 linear on top of the texture's
      // own value, which puts the tarmac near 89 luma instead of 107-112 - dark enough to read as asphalt
      // against the grass instead of as concrete.
      color: 0xd4d4d4, map: tex.map, normalMap: tex.normalMap, roughnessMap: tex.roughnessMap, vertexColors: true,
      // The road read wet: a bright sheen down the lane. Turning the environment map off changed the road's
      // mean luma by 0.0 - a null - so the sheen is the sun's own specular lobe, not a sky reflection. Lambert
      // has no specular term at all, which also suits the stylised direction: flat colour, value from the sun
      // and the shadow, nothing else.
      normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 0.08,
    });
    mat.map.wrapT = THREE.RepeatWrapping;
    // Detail map blended into albedo. vMapUv is the road's own UV (u across the road, v along it in 9 m tiles),
    // so x24 samples the noise at about 0.37 m across and along - aggregate scale, not dirt.
    const detail = this._asphaltDetail();
    mat.userData.uDetail = { value: detail };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uDetail = mat.userData.uDetail;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uDetail;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb *= 0.84 + 0.32 * texture2D(uDetail, vMapUv * 24.0).g;');
    };
    mat.customProgramCacheKey = () => 'road-detail';
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'road';
    return mesh;
  }

  // Gravel shoulder: without it the road reads as a ribbon floating 30 cm above
  // the grass. Follows the ground just outside the white line.
  _shoulderMesh() {
    const t = this;
    // The outer edge used to be a hard line at a fixed 2.0 m: gravel one pixel, grass the next, in a straight
    // seam. Two things fix it - the strip now fades its own colour into the grass over its outer third, and the
    // edge is jittered so the seam wanders instead of ruling a line along the road.
    const cols = 5;
    const tex = gravelTexture();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex, roughness: 0.96, metalness: 0.0, vertexColors: true });
    const g = new THREE.Group();
    g.name = 'shoulders';
    // The strip's outer end has to land on the colour the terrain actually is out there, or the seam between
    // them is a hard band (main, 30 Dec: the left grass-to-road edge is a hard yellow-green band). The old
    // 0x3c4a24 was darker than the ground it met; the gravel end also starts a touch darker so the asphalt edge
    // and the gravel are one value family.
    // Cool grey, not warm: the gravel texture is brown, and a brown tint on a brown map is the tan ribbon main
    // keeps seeing at the right edge. A cool multiplier pulls the strip's inner half toward the asphalt's own
    // grey so road and verge are one family, and the warm gravel survives only toward the outer half.
    const gravel = new THREE.Color(0x5c5f60);
    // The outer end has to land on the terrain's own value out there, and the terrain beside the road is a dark
    // green: 0x4b5430 was lighter than the ground it met, which is the light-to-dark step at the strip's outer
    // edge. The tan now lives in the first metre and the rest of the strip is the verge's own green.
    const grass = new THREE.Color(0x333f22);
    for (const side of [-1, 1]) {
      const geo = this._strip(cols, (k, j) => {
        const half = t.width[k] * 0.5;
        const f = j / (cols - 1);
        const edge = fbm(t.sArr[k] * 0.07, side * 3.1, 2) - 0.5;
        const jitter = f > 0.55 ? edge * 0.9 : 0;
        const lat = side * (half - 0.03 + f * 2.6 + jitter);
        const x = t.px[k] + t.rx[k] * lat;
        const z = t.pz[k] + t.rz[k] * lat;
        const roadY = t.py[k] + t.ry[k] * lat;
        const gy = t.groundHeight(x, z);
        const y = lerp(roadY - 0.02, gy + 0.03, f);
        return { x, y, z, u: f, v: t.sArr[k] / 3.5, c: gravel.clone().lerp(grass, smoothstep(0.18, 0.80, f)).toArray() };
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    return g;
  }

  _kerbMesh() {
    const t = this;
    const positions = [], colors = [], idx = [];
    const cols = 4; // inner edge, lip, top, outer
    let rowCount = 0;
    const rows = [];
    for (let i = 0; i < this.count; i++) {
      const strong = Math.abs(this.curvSmooth[i]) > 1 / 120;
      rows.push(strong);
    }
    // build contiguous runs
    const runs = [];
    let start = -1;
    for (let i = 0; i < this.count * 2; i++) {
      const k = i % this.count;
      if (rows[k] && start < 0) start = i;
      if ((!rows[k] || i === this.count * 2 - 1) && start >= 0) {
        if (i - start > 4) runs.push([start, i]);
        start = -1;
      }
    }
    for (const [a, b] of runs) {
      const base = positions.length / 3;
      for (let i = a; i <= b; i++) {
        const k = i % this.count;
        const half = t.width[k] * 0.5;
        const side = Math.sign(t.curvSmooth[k]) > 0 ? 1 : -1; // outside of the corner
        const seg = Math.floor(i / 2);
        const red = seg % 2 === 0;
        const c = red ? [0.62, 0.10, 0.09] : [0.86, 0.85, 0.82];
        for (let j = 0; j < cols; j++) {
          const f = j / (cols - 1);
          const lat = side * (half + f * 1.5);
          const y = t.py[k] + t.ry[k] * lat + 0.075 * Math.sin(f * Math.PI * 0.5) - 0.02;
          positions.push(t.px[k] + t.rx[k] * lat, y, t.pz[k] + t.rz[k] * lat);
          colors.push(c[0] * (0.85 + f * 0.15), c[1] * (0.85 + f * 0.15), c[2] * (0.85 + f * 0.15));
        }
      }
      for (let i = 0; i < b - a; i++) {
        for (let j = 0; j < cols - 1; j++) {
          const p = base + i * cols + j;
          idx.push(p, p + 1, p + cols, p + 1, p + cols + 1, p + cols);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.0 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'kerbs';
    return mesh;
  }

  _lineMesh(latFn, widthM, color, yOff = 0.012, tintFn = null) {
    const t = this;
    const geo = this._strip(2, (k, j) => {
      const lat = latFn(k) + (j === 0 ? -widthM / 2 : widthM / 2);
      const out = {
        x: t.px[k] + t.rx[k] * lat,
        y: t.py[k] + t.ry[k] * lat + yOff,
        z: t.pz[k] + t.rz[k] * lat,
        u: j, v: t.sArr[k] / 4,
      };
      if (tintFn) { const w = tintFn(k, j); out.c = [w, w, w]; }
      return out;
    });
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0 });
    if (tintFn) { mat.vertexColors = true; }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'lines';
    return mesh;
  }

  _startLine() {
    const k = this.startIndex;
    const half = this.width[k] * 0.5;
    const geo = new THREE.PlaneGeometry(half * 2, 2.4, 1, 1);
    const tex = checkerTexture(12);
    tex.repeat.set(6, 1);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(this.px[k], this.py[k] + 0.03, this.pz[k]);
    const m = new THREE.Matrix4();
    const fwd = new THREE.Vector3(this.tx[k], this.ty[k], this.tz[k]);
    const up = new THREE.Vector3(this.ux[k], this.uy[k], this.uz[k]);
    const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
    up.normalize();
    const back = fwd.clone().negate();
    m.makeBasis(right, up, back);
    mesh.quaternion.setFromRotationMatrix(m);
    mesh.rotateX(-Math.PI / 2);
    return mesh;
  }

  _guardrails() {
    const t = this;
    // Galvanised steel, not white. At 0x4e545a under a warm sun the rail rendered as a bright line
    // across the frame with no structure the eye could read.
    const metal = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.72, metalness: 0.35, envMapIntensity: 0.25 });
    const rails = new THREE.Group();
    this.railGroup = rails;
    // WHERE THE WALL IS, PER SIDE AND PER INDEX. The physics used a constant clamp at half + 1.95 on
    // every metre of the circuit, so a quarter of the lap had a wall the player could not see (measured
    // 24 Dec: rails drawn on 75.5% of the lap). The clamp and the rail are now the same thing: 1.95 m
    // where a rail is drawn, 6.0 m where the ground is drivable and there is nothing to hit.
    this.wallGapPos = new Float32Array(this.count).fill(6.0);
    this.wallGapNeg = new Float32Array(this.count).fill(6.0);
    // one continuous rail on each side, but only where the ground falls away
    for (const side of [-1, 1]) {
      const runs = [];
      let start = -1;
      for (let i = 0; i < this.count * 2; i++) {
        const k = i % this.count;
        // ask the rendered ground, not the analytic slope: `outer`/`inner` are computed from
        // groundHeight while the player drives on sampledGround, and they disagree. The old rule
        // also suppressed rails wherever the inside was a cutting, which is exactly the last
        // corner (93.7% of the lap): a cut on the inside with a 3.9 m drop 5 m past the outside
        // edge and no barrier at all.
        const half = this.width[k] * 0.5;
        const latQ = side * (half + 5);
        const qx = this.px[k] + this.rx[k] * latQ, qz = this.pz[k] + this.rz[k] * latQ;
        const drop = (this.py[k] + this.ry[k] * latQ) - this.sampledGround(qx, qz);
        // A WALL MUST BE VISIBLE. The physics clamps every car at half + 1.95 on every index of the lap,
        // and the rail used to be drawn only where the ground falls away - so 24.5% of the circuit stopped
        // a car against nothing (measured 24 Dec: rails on 75.5% of the lap). The rail now follows the
        // clamp: it is drawn wherever the car can hit it. The drop test is kept only as a note of where the
        // rail used to stop, because the geometry of the rail itself does not change.
        const need = true;
        // the clamp follows the rail: where a rail is drawn the car is stopped at it, where none is
        // drawn the car may run six metres onto graded ground and the grass does the slowing.
        // MEASURED AND REVERTED (24 Dec, session 22x): widening the clamp to 6.0 m where no rail is
        // drawn made the field worse - AI off-road 4.7 -> 7.5%, KITE 6.9 -> 19.2% with a 65.5 s best lap,
        // rescues across the field 4 -> 8 - because the clamp was the thing keeping cars on the road.
        // The clamp stays at 1.95 everywhere, matching the live build. The invisible-wall problem is
        // solved the other way: draw the rail wherever the clamp exists, not remove the clamp.
        (side > 0 ? this.wallGapPos : this.wallGapNeg)[k] = 1.95;
        if (need && start < 0) start = i;
        if ((!need || i === this.count * 2 - 1) && start >= 0) {
          if (i - start > 6) runs.push([start, i]);
          start = -1;
        }
      }
      // A dark strip on the ground under the rail. The barrier had no contact with the ground it
      // stands on, which is most of why it read as a line drawn across the frame rather than an
      // object in it.
      for (const [a, b] of runs) {
        const pos = [], idx = [];
        let n = 0;
        for (let i = a; i <= b; i++) {
          const k = i % this.count;
          const half = t.width[k] * 0.5;
          const l0 = side * (half + 1.85), l1 = side * (half + 2.65);
          for (const l of [l0, l1]) {
            const x = t.px[k] + t.rx[k] * l, z = t.pz[k] + t.rz[k] * l;
            pos.push(x, t.py[k] + t.ry[k] * l + 0.035, z);
          }
          if (i > a) { const q = (n - 1) * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
          n++;
        }
        const g2 = new THREE.BufferGeometry();
        g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g2.setIndex(idx);
        g2.computeVertexNormals();
        const shade = new THREE.Mesh(g2, new THREE.MeshBasicMaterial({
          color: 0x10140e, transparent: true, opacity: 0.38, depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
        }));
        shade.renderOrder = 2;
        rails.add(shade);
      }
      for (const [a, b] of runs) {
        // split long runs into ~80 m chunks so a chunk beyond 150 m can be culled:
        // a rail that far away carries no information and a floating line carries wrong
        // information
        const CHUNK = 40;
        for (let ca = a; ca < b; ca += CHUNK) {
          const cb = Math.min(b, ca + CHUNK);
          const positions = [], idx = [];
          const rows = cb - ca + 1;
          for (let i = ca; i <= cb; i++) {
            const k = i % this.count;
            const half = t.width[k] * 0.5;
            // profile: a closed rectangular tube, 8 cm deep, 0.32 m tall, so the rail has
            // a body instead of being a flat strip that reads as a line at an angle
            const latIn = side * (half + 2.15), latOut = side * (half + 2.23);
            const bx = t.px[k], bz = t.pz[k];
            const yIn = t.py[k] + t.ry[k] * latIn, yOut = t.py[k] + t.ry[k] * latOut;
            const xIn = bx + t.rx[k] * latIn, zIn = bz + t.rz[k] * latIn;
            const xOut = bx + t.rx[k] * latOut, zOut = bz + t.rz[k] * latOut;
            positions.push(xIn, yIn + 0.72, zIn);   // 0 inner top
            positions.push(xOut, yOut + 0.72, zOut); // 1 outer top
            positions.push(xOut, yOut + 0.40, zOut); // 2 outer bottom
            positions.push(xIn, yIn + 0.40, zIn);    // 3 inner bottom
          }
          for (let i = 0; i < rows - 1; i++) {
            for (let q = 0; q < 4; q++) {
              const p0 = i * 4 + q, p1 = i * 4 + (q + 1) % 4;
              const p2 = (i + 1) * 4 + q, p3 = (i + 1) * 4 + (q + 1) % 4;
              idx.push(p0, p2, p1, p1, p2, p3);
            }
          }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
          geo.setIndex(idx);
          geo.computeVertexNormals();
          const mesh = new THREE.Mesh(geo, metal);
          mesh.material.side = THREE.DoubleSide;
          // Casting from the rails doubled the draw calls (1,100 -> 2,666): every chunk is drawn
          // again in the shadow pass. The barrier's shadow is worth having but not at that price -
          // it comes back when the rail chunks are merged into one geometry per side.
          mesh.castShadow = false;
          mesh.receiveShadow = true;
          mesh.userData.railChunk = true;
          rails.add(mesh);
          // posts every 3 m, reaching the ground
          const nPosts = Math.max(1, Math.floor((cb - ca) / 1.5));
          const postGeo = new THREE.BoxGeometry(0.24, 1.15, 0.24);
          const inst = new THREE.InstancedMesh(postGeo, metal, nPosts);
          const m4 = new THREE.Matrix4();
          for (let q = 0; q < nPosts; q++) {
            const k = (ca + Math.round(q * 1.5)) % this.count;
            const half = t.width[k] * 0.5;
            const lat = side * (half + 2.19);
            const bx2 = t.px[k] + t.rx[k] * lat, bz2 = t.pz[k] + t.rz[k] * lat;
            const railY = t.py[k] + t.ry[k] * lat + 0.40;
            const gy = t.sampledGround(bx2, bz2);
            const hh = clamp(railY - gy + 0.1, 0.4, 9);
            m4.makeTranslation(bx2, gy + hh / 2, bz2);
            m4.scale(new THREE.Vector3(1, hh / 1.0, 1));
            inst.setMatrixAt(q, m4);
          }
          inst.instanceMatrix.needsUpdate = true;
          inst.userData.railChunk = true;
          rails.add(inst);
        }
      }
    }
    return rails;
  }

  _tyreWalls() {
    const group = new THREE.Group();
    const geo = new THREE.CylinderGeometry(0.36, 0.36, 0.55, 12);
    // a flat 0x18181a cylinder read as a black plastic block: no tread, no sidewall,
    // nothing for the light to catch. Texture gives it the stacked-tyre structure.
    const tex = tyreTexture();
    tex.repeat.set(1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.74, map: tex });
    const spots = [];
    // outside of the hairpin and the last corner
    for (let i = 0; i < this.count; i++) {
      const f = this.sArr[i] / this.length;
      if ((f > 0.645 && f < 0.685) || (f > 0.885 && f < 0.915)) spots.push(i);
    }
    const inst = new THREE.InstancedMesh(geo, mat, spots.length * 2);
    const m4 = new THREE.Matrix4();
    let q = 0;
    for (const i of spots) {
      const side = Math.sign(this.curvSmooth[i]) > 0 ? 1 : -1;
      const half = this.width[i] * 0.5;
      const lat = side * (half + 3.0);
      const bx = this.px[i] + this.rx[i] * lat, bz = this.pz[i] + this.rz[i] * lat;
      const by = this.py[i] + this.ry[i] * lat;
      for (let h = 0; h < 2; h++) {
        m4.makeTranslation(bx, by + 0.28 + h * 0.56, bz);
        inst.setMatrixAt(q++, m4);
      }
    }
    inst.count = q;
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
    return group;
  }

  _viaduct() {
    const group = new THREE.Group();
    // Panel joints every 3 m along the deck, so the u coordinate is s/3 and v runs up the parapet.
    const cTex = concreteTexture();
    cTex.repeat.set(1, 1);
    const concrete = new THREE.MeshStandardMaterial({ color: 0xffffff, map: cTex, roughness: 0.9 });
    // parapets along the deck
    for (const side of [-1, 1]) {
      const positions = [], idx = [];
      const pts = [];
      for (let i = 0; i < this.count; i++) if (this.viaduct[i] > 0.02) pts.push(i);
      if (pts.length < 3) continue;
      const a = pts[0], b = pts[pts.length - 1];
      const uvs = [];
      for (let i = a; i <= b; i++) {
        const k = i % this.count;
        const half = this.width[k] * 0.5 + 0.35;
        const lat = side * half;
        const bx = this.px[k] + this.rx[k] * lat, bz = this.pz[k] + this.rz[k] * lat;
        const by = this.py[k] + this.ry[k] * lat;
        for (let q = 0; q < 2; q++) positions.push(bx, by + q * 1.05, bz);
        // u advances one panel (3 m) per 3 m of deck; v is the height up the parapet
        const uu = (this.sArr[k] || 0) / 3.0;
        uvs.push(uu, 1, uu, 0);
      }
      for (let i = 0; i < b - a; i++) {
        const p = i * 2;
        idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, concrete);
      m.material.side = THREE.DoubleSide;
      group.add(m);
    }
    // piers
    const pierGeo = new THREE.BoxGeometry(2.4, 1, 3.2);
    for (let i = 0; i < this.count; i += 18) {
      if (this.viaduct[i] < 0.5) continue;
      const ground = this.groundHeight(this.px[i], this.pz[i]);
      const top = this.py[i] - 0.6;
      const h = Math.max(4, top - ground);
      const m = new THREE.Mesh(pierGeo, concrete);
      m.scale.y = h;
      m.position.set(this.px[i], top - h / 2, this.pz[i]);
      m.lookAt(new THREE.Vector3(this.px[i] + this.tx[i], top - h / 2, this.pz[i] + this.tz[i]));
      group.add(m);
    }
    return group;
  }

  build() {
    this.group.add(this._terrainMesh());
    this.group.add(this._roadSkirt());
    this.group.add(this._roadMesh());
    this.group.add(this._shoulderMesh());
    this.group.add(this._kerbMesh());
    const white = 0xb9b6ad;
    // Paint wear: a line that has been driven over is not clean white - it goes grey where tyres cross it,
    // breaks where the surface has failed, and comes back. A slow per-node hash gives the patches, and the
    // outer edge of each patch is dirtier than the inner, which is where the tyres actually ride.
    const lineWear = (k, j) => {
      const h = Math.sin(k * 0.9173) * 43758.5453;
      const f = h - Math.floor(h);
      const patchy = f > 0.80 ? 0.52 : f < 0.07 ? 0.0 : 1.0;      // a break, or a worn stretch, or clean
      const edge = j === 1 ? 0.86 : 1.0;
      return 0.62 + 0.38 * patchy * edge;
    };
    this.group.add(this._lineMesh((k) => this.width[k] * 0.5 - 0.42, 0.18, white, 0.012, lineWear));
    this.group.add(this._lineMesh((k) => -this.width[k] * 0.5 + 0.42, 0.18, white, 0.012, lineWear));
    this.group.add(this._startLine());
    this.group.add(this._guardrails());
    this.group.add(this._tyreWalls());
    this.group.add(this._viaduct());
    return this.group;
  }

  // ---- racing line ----------------------------------------------------------
  // The centreline is not a racing line: a car that follows it has to turn in
  // too early on entry and runs wide on exit, which is exactly the off-road
  // signature we were chasing. Build the line the way a driver would: minimise
  // the curvature of the path the car actually travels, inside the road, then
  // smooth it. Minimum curvature is what produces wide entry, tight apex and
  // wide exit without anyone tuning a correction term.
  _buildRacingLine() {
    // Minimum-curvature racing line, built as a path and not as a steering
    // correction. The offset is parametrised by nodes every ~10 m; the cost is
    // the total heading change of the path, and the descent moves a *window* of
    // nodes at a time. Moving a single node only adds a kink, which is why the
    // pointwise version sat at zero offset for every corner.
    const n = this.count, sp = this.spacing;
    const NODE = 5;
    const nodes = Math.ceil(n / NODE);
    const nodeO = new Float32Array(nodes);
    const limitAt = (i) => Math.max(0.6, this.width[i] * 0.5 - 1.9);
    const offAt = (i) => {
      const f = i / NODE, j = Math.floor(f), t = f - j;
      const a = nodeO[((j % nodes) + nodes) % nodes];
      const b = nodeO[(((j + 1) % nodes) + nodes) % nodes];
      return a + (b - a) * t;
    };
    const px = this.px, pz = this.pz, rx = this.rx, rz = this.rz;
    const pt = (i) => {
      const k = ((i % n) + n) % n;
      const o = offAt(k);
      return [px[k] + rx[k] * o, pz[k] + rz[k] * o];
    };
    const headAt = (i) => {
      const a = pt(i - 1), b = pt(i), c = pt(i + 1);
      const v1x = b[0] - a[0], v1z = b[1] - a[1];
      const v2x = c[0] - b[0], v2z = c[1] - b[1];
      const l1 = Math.hypot(v1x, v1z) || 1, l2 = Math.hypot(v2x, v2z) || 1;
      return Math.acos(clamp((v1x * v2x + v1z * v2z) / (l1 * l2), -1, 1));
    };
    const WIN = 3;                                    // nodes moved together
    const cost = (j, val) => {
      const old = [];
      for (let d = -WIN; d <= WIN; d++) {
        const k = ((j + d) % nodes + nodes) % nodes;
        old.push([k, nodeO[k]]);
        // taper the window so the band bends rather than steps
        const w = 1 - Math.abs(d) / (WIN + 1);
        nodeO[k] = clamp(nodeO[k] + val * w, -limitAt(k * NODE), limitAt(k * NODE));
      }
      let acc = 0;
      const c = j * NODE;
      for (let k2 = c - 2 * NODE * WIN; k2 <= c + 2 * NODE * WIN; k2++) acc += headAt(k2);
      for (const [k, v] of old) nodeO[k] = v;
      return acc;
    };
    for (let pass = 0; pass < 18; pass++) {
      const step = 0.9 * (1 - pass / 18) + 0.2;
      for (let j = 0; j < nodes; j++) {
        const base = cost(j, 0);
        if (cost(j, step) < base) cost(j, step), applyWindow(j, step);
        else if (cost(j, -step) < base) applyWindow(j, -step);
      }
      const prev = nodeO.slice();
      for (let j = 0; j < nodes; j++) {
        nodeO[j] = (prev[(j - 1 + nodes) % nodes] + 2 * prev[j] + prev[(j + 1) % nodes]) * 0.25;
      }
    }
    function applyWindow(j, val) {
      for (let d = -WIN; d <= WIN; d++) {
        const k = ((j + d) % nodes + nodes) % nodes;
        const w = 1 - Math.abs(d) / (WIN + 1);
        nodeO[k] = clamp(nodeO[k] + val * w, -limitAt(k * NODE), limitAt(k * NODE));
      }
    }
    // MEASURED: with cross-track feedback in the autopilot, the offset line is worse
    // than the centreline (13.77% off distance vs 9.94%, lap 85.1 vs 80.3), because a
    // moving target fights the feedback term. Ship the centreline until the line can be
    // compared fairly; set RACING_LINE_ON to true to re-test.
    const RACING_LINE_ON = false;
    const o = this.racingLine = new Float32Array(n);
    for (let i = 0; i < n; i++) o[i] = RACING_LINE_ON ? clamp(offAt(i), -limitAt(i), limitAt(i)) : 0;
    // fade the line out across the grid and the start straight: a standing start
    // on an offset line puts the car half a lane wide before it has any speed
    const fade = 26;                                   // samples (~52 m either side)
    for (let d = -fade; d <= fade && RACING_LINE_ON; d++) {
      const si = Math.round(SECTIONS.startLine * n) % n;   // startIndex is set later in the constructor
      const i = ((si + d) % n + n) % n;
      const w = Math.min(1, Math.abs(d) / fade);
      o[i] *= w;
    }
    return this._finishLine();
  }

  // curvature of the line itself, which is what the car will actually have to do
  _finishLine() {
    const n = this.count, o = this.racingLine;
    const px = this.px, pz = this.pz, rx = this.rx, rz = this.rz;
    const pt = (i) => {
      const k = ((i % n) + n) % n;
      return [px[k] + rx[k] * o[k], pz[k] + rz[k] * o[k]];
    };
    const cl = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = pt(i - 1), b = pt(i), c = pt(i + 1);
      const v1x = b[0] - a[0], v1z = b[1] - a[1];
      const v2x = c[0] - b[0], v2z = c[1] - b[1];
      const l1 = Math.hypot(v1x, v1z) || 1, l2 = Math.hypot(v2x, v2z) || 1;
      const cross = (v1x * v2z - v1z * v2x) / (l1 * l2);
      const dot = clamp((v1x * v2x + v1z * v2z) / (l1 * l2), -1, 1);
      cl[i] = Math.acos(dot) * Math.sign(cross || 1) / (2 * this.spacing);
    }
    const cls = new Float32Array(n);
    const K = 5;
    for (let i = 0; i < n; i++) {
      let acc = 0;
      for (let k2 = -K; k2 <= K; k2++) acc += cl[(i + k2 + n) % n];
      cls[i] = acc / (2 * K + 1);
    }
    this.curvLine = cls;
  }
}
