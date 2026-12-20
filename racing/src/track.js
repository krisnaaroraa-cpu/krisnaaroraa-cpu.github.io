// The circuit: spline sampling, surface queries, road furniture and terrain.
import * as THREE from 'three';
import { WAYPOINTS } from './layout.js';
import { clamp, lerp, smoothstep, fbm, ridged, noise2, mulberry32, TAU } from './util.js';
import { asphaltTextures, gravelTexture, groundTextures, rockTexture, textTexture, checkerTexture } from './textures.js';

const SPACING = 2.0;

// Lap sections as fractions of total length.
export const SECTIONS = {
  startLine: 0.035,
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
    return { ...n, half, onRoad, onKerb };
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
    if (d <= 0) {
      y = roadY - 0.30;
    } else {
      let slope = lat > 0 ? this.outer[i] : this.inner[i];
      // the cutting has rock walls on both sides
      if (this.cut[i] > 0.001) slope = lerp(slope, 2.1, this.cut[i]);
      const t = Math.max(0, d - 1.6);
      const rise = slope * t / (1 + t / 70);
      const amp = smoothstep(1.0, 26, d);
      const big = (fbm(x * 0.0035, z * 0.0035, 4) - 0.5) * 34 * amp;
      const mid = (fbm(x * 0.012, z * 0.012, 4) - 0.5) * 9 * amp;
      const fine = (fbm(x * 0.05, z * 0.05, 3) - 0.5) * 1.4 * smoothstep(0.5, 8, d);
      y = roadY + rise + big + mid + fine;
      if (d < 2.4) y = lerp(roadY - 0.30, y, smoothstep(0.6, 2.4, d));
    }
    // viaduct: the ground drops into a gorge
    const v = this.viaduct[i];
    if (v > 0.001) {
      const gorge = roadY - 38 - fbm(x * 0.01, z * 0.01, 3) * 8;
      const k = v * smoothstep(0, 26, Math.abs(lat));
      y = lerp(y, gorge, k);
    }
    // far field: rolling mountains away from the circuit
    const far = smoothstep(150, 420, n.distance);
    if (far > 0) {
      const ridge = ridged(x * 0.0016, z * 0.0016, 4);
      y = lerp(y, y + ridge * 150 * far + 20 * far, far * 0.9);
    }
    return y;
  }

  _terrainMesh() {
    const b = this.bbox;
    const margin = 520;
    const minX = b.minX - margin, maxX = b.maxX + margin;
    const minZ = b.minZ - margin, maxZ = b.maxZ + margin;
    const N = this.opts.terrainRes || 300;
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
        const h = this.groundHeight(x, z);
        const n = this.nearestCoarse(x, z);
        H[k] = h;
        roadDist[k] = Math.abs(n.lateral) - this.width[n.index] * 0.5;
        pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
        uv[k * 2] = x / 14; uv[k * 2 + 1] = z / 14;
      }
    }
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
        const dirt = [0.30 + n2 * 0.08, 0.25 + n2 * 0.07, 0.19 + n2 * 0.05];
        const alt = smoothstep(40, 110, h);
        const steep = smoothstep(0.55, 1.5, slope);
        let c = grass.map((v, q) => lerp(v, dry[q], alt * 0.8));
        c = c.map((v, q) => lerp(v, rock[q], steep));
        const near = 1 - smoothstep(1.0, 5.0, roadDist[k]);
        c = c.map((v, q) => lerp(v, dirt[q], near * 0.85));
        col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2];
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
      vertexColors: true, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.25,
      map: gt.map, normalMap: gt.normalMap,
    });
    mat.normalScale.set(0.45, 0.45);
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

  _roadMesh() {
    const t = this;
    const tex = asphaltTextures();
    tex.map.repeat.set(1, 1);
    const geo = this._strip(5, (k, j) => {
      const half = t.width[k] * 0.5;
      const u = j / 4;
      const lat = (u * 2 - 1) * half;
      const crown = 0.07 * (1 - Math.pow(u * 2 - 1, 2));
      return {
        x: t.px[k] + t.rx[k] * lat,
        y: t.py[k] + t.ry[k] * lat + crown,
        z: t.pz[k] + t.rz[k] * lat,
        u: u, v: t.sArr[k] / 9,
      };
    });
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: tex.map, normalMap: tex.normalMap, roughnessMap: tex.roughnessMap,
      roughness: 1.0, metalness: 0.0, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 0.30,
    });
    mat.map.wrapT = THREE.RepeatWrapping;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = 'road';
    return mesh;
  }

  // Gravel shoulder: without it the road reads as a ribbon floating 30 cm above
  // the grass. Follows the ground just outside the white line.
  _shoulderMesh() {
    const t = this;
    const cols = 4;
    const tex = gravelTexture();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const mat = new THREE.MeshStandardMaterial({ color: 0x8c8a86, map: tex, roughness: 0.96, metalness: 0.0 });
    const g = new THREE.Group();
    g.name = 'shoulders';
    for (const side of [-1, 1]) {
      const geo = this._strip(cols, (k, j) => {
        const half = t.width[k] * 0.5;
        const f = j / (cols - 1);
        const lat = side * (half - 0.03 + f * 2.0);
        const x = t.px[k] + t.rx[k] * lat;
        const z = t.pz[k] + t.rz[k] * lat;
        const roadY = t.py[k] + t.ry[k] * lat;
        const gy = t.groundHeight(x, z);
        const y = lerp(roadY - 0.02, gy + 0.03, f);
        return { x, y, z, u: f, v: t.sArr[k] / 3.5 };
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

  _lineMesh(latFn, widthM, color, yOff = 0.012) {
    const t = this;
    const geo = this._strip(2, (k, j) => {
      const lat = latFn(k) + (j === 0 ? -widthM / 2 : widthM / 2);
      return {
        x: t.px[k] + t.rx[k] * lat,
        y: t.py[k] + t.ry[k] * lat + yOff,
        z: t.pz[k] + t.rz[k] * lat,
        u: j, v: t.sArr[k] / 4,
      };
    });
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0 });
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
    const metal = new THREE.MeshStandardMaterial({ color: 0x4e545a, roughness: 0.9, metalness: 0.1, envMapIntensity: 0.18 });
    const rails = new THREE.Group();
    // one continuous rail on each side, but only where the ground falls away
    for (const side of [-1, 1]) {
      const runs = [];
      let start = -1;
      for (let i = 0; i < this.count * 2; i++) {
        const k = i % this.count;
        const slope = side > 0 ? this.outer[k] : this.inner[k];
        const need = (slope < -0.55) && this.cut[k] < 0.35 && this.viaduct[k] < 0.4;
        if (need && start < 0) start = i;
        if ((!need || i === this.count * 2 - 1) && start >= 0) {
          if (i - start > 6) runs.push([start, i]);
          start = -1;
        }
      }
      for (const [a, b] of runs) {
        const positions = [], idx = [];
        const rows = b - a + 1;
        for (let i = a; i <= b; i++) {
          const k = i % this.count;
          const half = t.width[k] * 0.5;
          const lat = side * (half + 2.3);
          const bx = t.px[k] + t.rx[k] * lat, bz = t.pz[k] + t.rz[k] * lat;
          const by = t.py[k] + t.ry[k] * lat;
          for (let q = 0; q < 3; q++) {
            const h = 0.45 + q * 0.28;
            positions.push(bx, by + h, bz);
          }
        }
        for (let i = 0; i < rows - 1; i++) {
          for (let q = 0; q < 2; q++) {
            const p = i * 3 + q;
            idx.push(p, p + 3, p + 1, p + 1, p + 3, p + 4);
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, metal);
        mesh.material.side = THREE.DoubleSide;
        mesh.castShadow = false;
        rails.add(mesh);
        // posts
        const nPosts = Math.floor((b - a) / 3);
        const postGeo = new THREE.BoxGeometry(0.10, 0.95, 0.10);
        const inst = new THREE.InstancedMesh(postGeo, metal, nPosts);
        const m4 = new THREE.Matrix4();
        for (let q = 0; q < nPosts; q++) {
          const k = (a + q * 3) % this.count;
          const half = t.width[k] * 0.5;
          const lat = side * (half + 2.3);
          m4.makeTranslation(t.px[k] + t.rx[k] * lat, t.py[k] + t.ry[k] * lat + 0.48, t.pz[k] + t.rz[k] * lat);
          inst.setMatrixAt(q, m4);
        }
        inst.instanceMatrix.needsUpdate = true;
        rails.add(inst);
      }
    }
    return rails;
  }

  _tyreWalls() {
    const group = new THREE.Group();
    const geo = new THREE.CylinderGeometry(0.36, 0.36, 0.55, 10);
    const mat = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.9 });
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
    const concrete = new THREE.MeshStandardMaterial({ color: 0x8a8781, roughness: 0.9 });
    // parapets along the deck
    for (const side of [-1, 1]) {
      const positions = [], idx = [];
      const pts = [];
      for (let i = 0; i < this.count; i++) if (this.viaduct[i] > 0.02) pts.push(i);
      if (pts.length < 3) continue;
      const a = pts[0], b = pts[pts.length - 1];
      for (let i = a; i <= b; i++) {
        const k = i % this.count;
        const half = this.width[k] * 0.5 + 0.35;
        const lat = side * half;
        const bx = this.px[k] + this.rx[k] * lat, bz = this.pz[k] + this.rz[k] * lat;
        const by = this.py[k] + this.ry[k] * lat;
        for (let q = 0; q < 2; q++) positions.push(bx, by + q * 1.05, bz);
      }
      for (let i = 0; i < b - a; i++) {
        const p = i * 2;
        idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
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
    this.group.add(this._roadMesh());
    this.group.add(this._shoulderMesh());
    this.group.add(this._kerbMesh());
    const white = 0xb9b6ad;
    this.group.add(this._lineMesh((k) => this.width[k] * 0.5 - 0.42, 0.18, white));
    this.group.add(this._lineMesh((k) => -this.width[k] * 0.5 + 0.42, 0.18, white));
    this.group.add(this._startLine());
    this.group.add(this._guardrails());
    this.group.add(this._tyreWalls());
    this.group.add(this._viaduct());
    return this.group;
  }
}
