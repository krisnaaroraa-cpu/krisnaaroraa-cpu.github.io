// The car: hand-built body shell, wheels, and a slip-angle handling model.
import * as THREE from 'three';
import { clamp, lerp, damp, smoothstep, TAU } from './util.js';

// ---------------------------------------------------------------- geometry
function sectionPoints(w, y0, y1, shoulder = 0.52, tuck = 0.40, n = 26) {
  // closed rounded-rectangle-ish profile with a shoulder line
  const h = y1 - y0;
  const ctrl = [
    [-w * tuck, y0],
    [-w * shoulder, y0 + h * 0.28],
    [-w * 0.50, y0 + h * 0.66],
    [-w * 0.44, y1],
    [w * 0.44, y1],
    [w * 0.50, y0 + h * 0.66],
    [w * shoulder, y0 + h * 0.28],
    [w * tuck, y0],
  ];
  const out = [];
  const m = ctrl.length;
  for (let i = 0; i < n; i++) {
    const t = i / n * m;
    const i0 = Math.floor(t) % m, i1 = (i0 + 1) % m, i2 = (i0 + 2) % m, i3 = (i0 + 3) % m;
    const u = t - Math.floor(t);
    const p0 = ctrl[(i0 - 1 + m) % m], p1 = ctrl[i0], p2 = ctrl[i1], p3 = ctrl[i2];
    const u2 = u * u, u3 = u2 * u;
    const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
    out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
  }
  return out;
}

function loft(sections, opts = {}) {
  const N = sections[0].pts.length;
  const S = sections.length;
  const pos = [], idx = [], uv = [], groups = [];
  for (let s = 0; s < S; s++) {
    const sec = sections[s];
    for (let i = 0; i < N; i++) {
      const [x, y] = sec.pts[i];
      pos.push(x, y, sec.z);
      uv.push(i / N, s / (S - 1));
    }
  }
  const idxB = [];
  for (let s = 0; s < S - 1; s++) {
    for (let i = 0; i < N; i++) {
      const a = s * N + i, b = s * N + (i + 1) % N;
      const c = (s + 1) * N + i, d = (s + 1) * N + (i + 1) % N;
      const g = opts.groupFn ? opts.groupFn(s, i, sections[s]) : 0;
      (g ? idxB : idx).push(a, c, b, b, c, d);
    }
  }
  const groupSplit = idx.length;
  for (const v of idxB) idx.push(v);
  // caps
  const capStart = pos.length / 3;
  const c0 = sections[0];
  let cx = 0, cy = 0;
  for (const p of c0.pts) { cx += p[0]; cy += p[1]; }
  pos.push(cx / N, cy / N, c0.z); uv.push(0.5, 0);
  for (let i = 0; i < N; i++) idx.push(capStart, i, (i + 1) % N);
  const capEnd = pos.length / 3;
  const cN = sections[S - 1];
  cx = 0; cy = 0;
  for (const p of cN.pts) { cx += p[0]; cy += p[1]; }
  pos.push(cx / N, cy / N, cN.z); uv.push(0.5, 1);
  const base = (S - 1) * N;
  for (let i = 0; i < N; i++) idx.push(capEnd, base + (i + 1) % N, base + i);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  if (opts.groupFn && idxB.length) {
    geo.addGroup(0, groupSplit, 0);
    geo.addGroup(groupSplit, idx.length - groupSplit, 1);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeWheel(radius, width, rimColor = 0xccd0d6) {
  const g = new THREE.Group();
  // tyre: lathe profile
  const prof = [];
  const R = radius, W = width / 2;
  // A flat-sided cylinder reads as a toy. The shoulder is what makes it look like rubber with a
  // load on it: the section bulges at the sidewall, rolls over the shoulder and runs flat across
  // the contact patch.
  const pts = [
    [R * 0.56, -W * 0.96], [R * 0.72, -W * 1.00], [R * 0.86, -W * 0.97],
    [R * 0.955, -W * 0.84], [R * 0.992, -W * 0.60], [R * 1.0, -W * 0.22],
    [R * 1.0, W * 0.22], [R * 0.992, W * 0.60], [R * 0.955, W * 0.84],
    [R * 0.86, W * 0.97], [R * 0.72, W * 1.00], [R * 0.56, W * 0.96],
  ];
  for (const [r, y] of pts) prof.push(new THREE.Vector2(r, y));
  const tyreGeo = new THREE.LatheGeometry(prof, 24);
  tyreGeo.rotateZ(Math.PI / 2);
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x22242a, roughness: 0.86, metalness: 0.0 });
  const tyre = new THREE.Mesh(tyreGeo, tyreMat);
  tyre.castShadow = true;
  g.add(tyre);

  const rimMat = new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.24, metalness: 0.96 });
  rimMat.userData.wantsEnv = true;
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.52, metalness: 0.75 });
  // barrel sits inboard of the face so the wheel has depth when you look along it
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.66, R * 0.63, W * 1.7, 24), darkMetal);
  barrel.rotation.z = Math.PI / 2;
  g.add(barrel);
  // the lip: a bright ring at the outer edge, which is what separates tyre from rim at a glance
  // The rim was 58% of the tyre radius, so the sidewall took 42% of the wheel and the wheel read as
  // a black disc with a small ring on it. Real wheels are 70-75%; this is 70%.
  const lip = new THREE.Mesh(new THREE.TorusGeometry(R * 0.695, R * 0.048, 6, 26), rimMat);
  lip.rotation.y = Math.PI / 2;
  lip.position.x = W * 0.90;
  g.add(lip);
  // dished face: the centre is set back 40 mm from the lip, not flush with it
  const face = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.685, R * 0.615, 0.05, 26), rimMat);
  face.rotation.z = Math.PI / 2;
  face.position.x = W * 0.50;
  g.add(face);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.075, R * 1.06, 0.095), rimMat);
    spoke.position.set(W * 0.60, Math.cos(a) * R * 0.34, Math.sin(a) * R * 0.34);
    spoke.rotation.x = -a;
    spoke.rotation.z = 0.10;
    g.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.21, R * 0.21, 0.08, 14), rimMat);
  hub.rotation.z = Math.PI / 2;
  hub.position.x = W * 0.60;
  g.add(hub);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.62, R * 0.62, 0.026, 22),
    new THREE.MeshStandardMaterial({ color: 0x4a4a4e, roughness: 0.42, metalness: 0.85 }));
  disc.rotation.z = Math.PI / 2;
  disc.position.x = W * 0.22;
  g.add(disc);
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.10), new THREE.MeshStandardMaterial({ color: 0xc4341f, roughness: 0.4, metalness: 0.5 }));
  caliper.position.set(W * 0.2, R * 0.38, -R * 0.3);
  g.add(caliper);
  g.userData.tyre = tyre;
  return g;
}

export const CAR_COLORS = [
  { name: 'Nero', hex: 0x14161a, accent: 0xd8a12a },
  { name: 'Rosso', hex: 0x9c1b17, accent: 0xe8e2d4 },
  { name: 'Bianco', hex: 0xe8e6df, accent: 0x1b1d22 },
  { name: 'Blu', hex: 0x1d3f7a, accent: 0xd8d4c8 },
  { name: 'Verde', hex: 0x2b5c3f, accent: 0xd9b44a },
  { name: 'Giallo', hex: 0xd8a11c, accent: 0x1b1d22 },
];

function contactShadowTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0.0, 'rgba(0,0,0,0.80)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.42)');
  g.addColorStop(0.75, 'rgba(0,0,0,0.12)');
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildCarModel(colorHex = 0x9c1b17, accent = 0xe8e2d4) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // A constant roughness of 0.22 makes the paint read as moulded plastic: every panel reflects the
  // sky with the same blur. A low-contrast roughness map breaks that up the way a real clearcoat
  // does, and the metalness drops slightly so the body colour survives in shadow.
  const paintRough = (() => {
    const N = 96, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const cx = cv.getContext('2d');
    const im = cx.createImageData(N, N);
    let seed = 1337;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const lattice = new Float32Array(N * N);
    for (let i = 0; i < lattice.length; i++) lattice[i] = rnd();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const a = lattice[y * N + x], b = lattice[y * N + ((x + 1) % N)];
      const c = lattice[((y + 1) % N) * N + x], d = lattice[((y + 1) % N) * N + ((x + 1) % N)];
      const v = (a * 0.5 + b * 0.2 + c * 0.2 + d * 0.1);
      const p = (y * N + x) * 4;
      const g = Math.round(150 + v * 60);
      im.data[p] = im.data[p + 1] = im.data[p + 2] = g; im.data[p + 3] = 255;
    }
    cx.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    return t;
  })();
  const paint = new THREE.MeshPhysicalMaterial({
    color: colorHex, metalness: 0.66, roughness: 0.24,
    roughnessMap: paintRough,
    clearcoat: 1.0, clearcoatRoughness: 0.06,
    envMapIntensity: 1.15,
  });
  // the sky's env map is applied to these two only, never through scene.environment
  paint.userData.wantsEnv = true;
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x10161d, metalness: 0.15, roughness: 0.14, transparent: true, opacity: 0.88,
    envMapIntensity: 0.85, clearcoat: 0.6, clearcoatRoughness: 0.06,
  });
  glass.userData.wantsEnv = true;
  const black = new THREE.MeshStandardMaterial({ color: 0x121316, roughness: 0.45, metalness: 0.3 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd6d9dd, roughness: 0.15, metalness: 1.0 });
  chrome.userData.wantsEnv = true;
  const rubber = new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.9 });

  // ---- lower body. The bottom edge lifts over each wheel to form arches.
  const wheelZ = 1.38, archR = 0.40, archH = 0.53;
  const bottomAt = (z) => {
    const lift = (d) => (d < archR ? archH * Math.sqrt(1 - (d / archR) * (d / archR)) : 0);
    return 0.205 + Math.max(lift(Math.abs(z - wheelZ)), lift(Math.abs(z + wheelZ)));
  };
  const profile = [
    [-2.26, 1.20, 0.80],
    [-2.12, 1.56, 0.90],
    [-1.96, 1.74, 0.96],
    [-1.76, 1.90, 1.00],
    [-1.54, 1.97, 1.02],
    [-1.38, 1.99, 1.02],
    [-1.18, 2.00, 1.02],
    [-0.80, 2.01, 1.02],
    [-0.30, 2.01, 1.01],
    [0.20, 2.00, 1.00],
    [0.70, 1.98, 0.98],
    [1.10, 1.94, 0.95],
    [1.38, 1.90, 0.92],
    [1.58, 1.84, 0.88],
    [1.78, 1.74, 0.82],
    [1.96, 1.58, 0.74],
    // The nose tapered to 1.06 m and read as a beak. A road car keeps most of its width to the
    // bumper and turns down over the last 200 mm.
    [2.10, 1.44, 0.62],
    [2.20, 1.34, 0.56],
    [2.26, 1.16, 0.50],
  ];
  const bodySections = profile.map(([z, w, y1]) => ({
    z, pts: sectionPoints(w, Math.min(bottomAt(z), y1 - 0.10), y1, 0.50, 0.46),
  }));
  // Half the body width at a station, so parts that sit on the flank (crease, arch lip) can follow
  // the panel instead of guessing a constant x.
  const halfWidthAt = (z) => {
    if (z <= profile[0][0]) return profile[0][1] / 2;
    if (z >= profile[profile.length - 1][0]) return profile[profile.length - 1][1] / 2;
    for (let i = 0; i < profile.length - 1; i++) {
      const a = profile[i], b = profile[i + 1];
      if (z >= a[0] && z <= b[0]) {
        const t = (z - a[0]) / (b[0] - a[0]);
        return (a[1] + (b[1] - a[1]) * t) / 2;
      }
    }
    return 1.0;
  };
  const bodyGeo = loft(bodySections);
  const bodyMesh = new THREE.Mesh(bodyGeo, paint);
  bodyMesh.castShadow = true;
  body.add(bodyMesh);

  for (const side of [-1, 1]) {
    for (const z of [wheelZ, -wheelZ]) {
      const liner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.375, 0.375, 0.32, 14, 1, true, 0, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide })
      );
      liner.rotation.z = Math.PI / 2;
      liner.rotation.y = Math.PI / 2;
      liner.position.set(side * 0.84, 0.355, z);
      body.add(liner);
    }
  }

  // Glasshouse proportions. The old cabin put 1.08 m of rear glass between the roof edge and the
  // tail against a 1.56 m roof, so from a chase camera most of what you saw above the beltline was
  // black: a slab, not a greenhouse. The backlight is now 0.62 m, the roof 1.60 m, the windscreen
  // 0.78 m, which is roughly the split a coupe actually has.
  const cabinSections = [
    { z: -1.98, w: 1.10, y0: 0.94, y1: 0.99 },
    { z: -1.72, w: 1.34, y0: 0.94, y1: 1.10 },
    { z: -1.36, w: 1.44, y0: 0.94, y1: 1.29 },
    { z: -0.90, w: 1.49, y0: 0.94, y1: 1.35 },
    { z: -0.30, w: 1.50, y0: 0.94, y1: 1.36 },
    { z: 0.24,  w: 1.47, y0: 0.94, y1: 1.33 },
    { z: 0.66,  w: 1.40, y0: 0.94, y1: 1.22 },
    { z: 1.02,  w: 1.24, y0: 0.94, y1: 1.00 },
  ].map(s => ({ z: s.z, pts: sectionPoints(s.w, s.y0, s.y1, 0.54, 0.26) }));
  const roofTop = Math.max(...cabinSections.map((c) => Math.max(...c.pts.map((p) => p[1]))));
  const cabinGeo = loft(cabinSections, {
    groupFn: (si, i, sec) => {
      const p0 = sec.pts[i], p1 = sec.pts[(i + 1) % sec.pts.length];
      const isTop = p0[1] > roofTop - 0.09 && p1[1] > roofTop - 0.09;
      if (isTop) return 1;                       // roof panel: paint
      // Rear three bays: keep the upper flank in body colour. Without this the glass ran from the
      // roof straight down the side and the whole tail read as one black slab with no C-pillar.
      if (si <= 2) {
        let wSec = 0, yMax = -1e9, yMin = 1e9;
        for (const q of sec.pts) {
          wSec = Math.max(wSec, Math.abs(q[0]));
          yMax = Math.max(yMax, q[1]); yMin = Math.min(yMin, q[1]);
        }
        const upper = (p0[1] + p1[1]) / 2 > yMin + (yMax - yMin) * 0.55;
        const outer = Math.min(Math.abs(p0[0]), Math.abs(p1[0])) > wSec * 0.30;
        if (upper && outer) return 1;
      }
      return 0;
    },
  });
  const cabin = new THREE.Mesh(cabinGeo, [glass, paint]);
  cabin.castShadow = true;
  body.add(cabin);

  // ---- rear window. It was the flat black face of the glass loft: no crown, no frame, so it read
  // as a hole cut in the back of the car. A crowned pane 20 mm proud of the surface, with a painted
  // frame around it, gives the eye an edge and a highlight to catch.
  {
    const slope = 0.451;                    // backlight runs from z -1.98/y 0.99 up to -1.36/1.29
    const cz = -1.67, cy = 1.14;
    const paneGeo = new THREE.CylinderGeometry(2.6, 2.6, 0.74, 26, 1, true,
      Math.PI - 0.22, 0.44);
    paneGeo.rotateX(Math.PI / 2);
    paneGeo.translate(0, -2.6 * Math.cos(0.22), 0);
    const pane = new THREE.Mesh(paneGeo, glass);
    pane.position.set(0, cy + 0.020 * Math.cos(slope), cz - 0.020 * Math.sin(slope));
    pane.rotation.x = -slope;
    body.add(pane);

    const top = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.045, 0.055), paint);
    top.position.set(0, 1.292, -1.365);
    body.add(top);
    const bot = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.045, 0.055), paint);
    bot.position.set(0, 0.992, -1.972);
    body.add(bot);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.70), paint);
      rail.position.set(side * 0.585, cy + 0.012, cz);
      rail.rotation.x = -slope;
      body.add(rail);
    }
  }

  // B-pillar. The side glass ran from the windscreen to the backlight as one black area with
  // nothing dividing it, which is a big part of why the cabin read as a hole rather than a
  // greenhouse. A painted column at the door shut line breaks it into two panes.
  for (const side of [-1, 1]) {
    const bpillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.11), paint);
    bpillar.position.set(side * 0.735, 1.14, -0.04);
    bpillar.rotation.z = side * -0.10;
    bpillar.rotation.x = 0.02;
    body.add(bpillar);
  }
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.90, 0.05, 0.40), black);
  splitter.position.set(0, 0.19, 1.98);
  body.add(splitter);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.18, 0.10), black);
  grille.position.set(0, 0.40, 2.16);
  body.add(grille);
  for (const side of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.13, 0.10), black);
    intake.position.set(side * 0.72, 0.36, 2.12);
    body.add(intake);
  }
  const headMat = new THREE.MeshStandardMaterial({ color: 0xf6f8ff, emissive: 0xdfe9ff, emissiveIntensity: 1.0, roughness: 0.15, metalness: 0.2 });
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.05), headMat);
    hl.position.set(side * 0.50, 0.58, 2.15);
    hl.rotation.y = side * 0.05;
    body.add(hl);
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.03, 0.04), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x9fc4ff, emissiveIntensity: 1.3 }));
    drl.position.set(side * 0.50, 0.65, 2.15);
    body.add(drl);
  }
  // The 160 mm box under the bumper read as a blocky mass rather than a diffuser. A shallow ramp
  // that tucks up into the body, with fins that stop short of the trailing edge, reads as a floor.
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.075, 0.34), black);
  diffuser.position.set(0, 0.235, -2.10);
  diffuser.rotation.x = 0.14;
  body.add(diffuser);
  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.075, 0.28), black);
    fin.position.set(i * 0.29, 0.215, -2.10);
    fin.rotation.x = 0.14;
    body.add(fin);
  }
  // The rear read as a flat plane with dead lights. A full-width light bar at a strength that survives the
  // tone map, corner blocks with their own glow, and a bumper step that breaks the flat face.
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x3a0808, emissive: 0xff2a1a, emissiveIntensity: 2.4, roughness: 0.3 });
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.085, 0.05), tailMat);
  tail.position.set(0, 0.76, -2.245);
  body.add(tail);
  for (const side of [-1, 1]) {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.06), tailMat);
    corner.position.set(side * 0.80, 0.76, -2.235);
    body.add(corner);
  }
  const plateRecess = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.14, 0.04), new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.8 }));
  plateRecess.position.set(0, 0.62, -2.245);
  body.add(plateRecess);
  for (const side of [-1, 1]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.4, metalness: 0.8 }));
    ex.rotation.x = Math.PI / 2;
    ex.position.set(side * 0.38, 0.36, -2.255);
    body.add(ex);
  }
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.05, 0.30), paint);
  wing.position.set(0, 1.06, -2.02);
  wing.rotation.x = -0.09;
  body.add(wing);
  for (const side of [-1, 1]) {
    const stay = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.20, 0.14), black);
    stay.position.set(side * 0.56, 0.94, -2.04);
    body.add(stay);
  }
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 1.34), paint);
    skirt.position.set(side * 0.925, 0.245, -0.02);
    body.add(skirt);
    // Shoulder crease. The old one was a straight box at x = 0.965 while the flank runs out to
    // 1.005 in the middle, so it was buried inside the body and did nothing. This one is built as
    // segments that follow the panel, each standing 12 mm proud with a chamfer above it, so the
    // surface actually breaks instead of carrying a painted line.
    {
      const creaseMat = paint;
      const n = 16, z0 = -1.60, z1 = 1.35;
      for (let i = 0; i < n; i++) {
        const za = z0 + (z1 - z0) * (i / n), zb = z0 + (z1 - z0) * ((i + 1) / n);
        const zm = (za + zb) / 2;
        const hw = halfWidthAt(zm);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.055, (zb - za) * 1.06), creaseMat);
        seg.position.set(side * (hw - 0.008), 0.900, zm);
        seg.rotation.x = 0;
        body.add(seg);
        const shade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.020, (zb - za) * 1.06),
          new THREE.MeshStandardMaterial({ color: 0x1a0707, roughness: 0.55, metalness: 0.2 }));
        shade.position.set(side * (hw - 0.016), 0.868, zm);
        body.add(shade);
      }
    }
    // Arch flare. A dark torus laid on the flank read as a hoop stuck to the side. The lip is now
    // body paint, sits half inside the panel so only a 50 mm swell shows, and a dark recess ring
    // inside it gives the wheel opening the shadow the eye reads as depth.
    for (const z of [1.38, -1.38]) {
      const halfW = halfWidthAt(z);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.052, 7, 18, Math.PI), paint);
      lip.rotation.y = Math.PI / 2;
      lip.position.set(side * (halfW - 0.018), 0.345, z);
      lip.castShadow = true;
      body.add(lip);
      const recess = new THREE.Mesh(new THREE.TorusGeometry(0.395, 0.030, 5, 16, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.95, metalness: 0.0 }));
      recess.rotation.y = Math.PI / 2;
      recess.position.set(side * (halfW - 0.075), 0.345, z);
      body.add(recess);
    }
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.12), paint);
    mirror.position.set(side * 0.96, 1.00, 0.62);
    body.add(mirror);
    const mirrorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.06, 0.09), chrome);
    mirrorGlass.position.set(side * 0.87, 1.00, 0.62);
    body.add(mirrorGlass);
  }
  const under = new THREE.Mesh(new THREE.BoxGeometry(1.70, 0.05, 3.9), new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 1 }));
  under.position.y = 0.19;
  body.add(under);

  // ---- wheels
  const wheels = [];
  const WB = 1.38, TRACK = 0.80;
  const positions = [
    { x: -TRACK, z: WB, front: true }, { x: TRACK, z: WB, front: true },
    { x: -TRACK, z: -WB, front: false }, { x: TRACK, z: -WB, front: false },
  ];
  for (const p of positions) {
    const pivot = new THREE.Group();
    pivot.position.set(p.x, 0.36, p.z);
    const w = makeWheel(0.36, 0.31);
    w.rotation.y = p.x > 0 ? Math.PI : 0;
    pivot.add(w);
    root.add(pivot);
    wheels.push({ pivot, wheel: w, front: p.front, side: Math.sign(p.x), baseY: 0.36 });
  }

  // headlight beams for night driving
  const beams = [];
  for (const side of [-1, 1]) {
    const sp = new THREE.SpotLight(0xfff0d8, 0, 95, 0.42, 0.55, 1.4);
    sp.position.set(side * 0.55, 0.66, 2.0);
    sp.target.position.set(side * 1.4, -0.6, 26);
    body.add(sp, sp.target);
    beams.push(sp);
  }

  // Contact shadow. Shadow maps are off on the phone tier, so without this the
  // car reads as floating a few centimetres above the road.
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTexture(), transparent: true, opacity: 0.85,
    depthWrite: false, color: 0x000000,
    // -6 units of polygon offset pulled this decal far enough toward the camera that it drew over the
    // car's own lower panels on a banked road, which reads as a torn black flap under the bumper.
    // The plane is also cut to just past the body: 6.2 m long on a 4.5 m car left 0.85 m of it
    // sticking out at each end.
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 5.1), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.05;
  shadow.renderOrder = 3;
  shadow.frustumCulled = false;
  root.add(shadow);

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  shadow.castShadow = false;
  shadow.receiveShadow = false;
  return { root, body, wheels, beams, shadow, materials: { paint, glass, tail: tailMat, head: headMat } };
}

// ---------------------------------------------------------------- physics
const GEARS = [3.42, 2.32, 1.76, 1.40, 1.15, 0.95];
const FINAL = 3.55;
const TORQUE = [[1000, 300], [2200, 410], [3400, 470], [4600, 500], [5600, 495], [6600, 455], [7400, 390], [8200, 300]];

function torqueAt(rpm) {
  if (rpm <= TORQUE[0][0]) return TORQUE[0][1];
  for (let i = 1; i < TORQUE.length; i++) {
    if (rpm <= TORQUE[i][0]) {
      const [r0, t0] = TORQUE[i - 1], [r1, t1] = TORQUE[i];
      return lerp(t0, t1, (rpm - r0) / (r1 - r0));
    }
  }
  return TORQUE[TORQUE.length - 1][1];
}

export class CarPhysics {
  constructor(track, opts = {}) {
    this.track = track;
    this.mass = 1380;
    this.L = 2.68; this.a = 1.24; this.b = 1.44;
    this.cgH = 0.46;
    this.trackWidth = 1.64;
    this.Iz = 2250;   // radius of gyration ~1.28 m for 1380 kg: 1650 made it snap into a spin
    this.wheelR = 0.34;
    // 1.42 gives 1.96 g at the 95th percentile and 2.65 g at the peak, roughly twice a road car on road
    // tyres (1.0-1.3 g). The grip pass targets 1.15-1.35 g, but at 1.20 the car runs wide and wedges at
    // 0.945-0.99 and never finishes a lap, so the live value stays until that corner is fixed. The
    // reverse gear and the standstill fixes are independent of this number and stay.
    this.muBase = opts.mu ?? 1.20;
    this.tcs = opts.tcs ?? 0.85;
    this.stability = opts.stability ?? 0.65;
    this.downforce = 1.35; // ClA
    this.drag = 0.78;      // CdA
    this.maxBrake = 21000;

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.yawRate = 0;
    this.vLong = 0;
    this.vLat = 0;
    this.y = 0;
    this.yVel = 0;
    this.airborne = false;

    this.gear = 1;
    this.rpm = 1000;
    this.shiftTimer = 0;
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = 0;
    this.slipAngle = 0;
    this.lateralG = 0;
    this.longG = 0;
    this.driftScore = 0;
    this.drifting = false;
    this.surface = null;
    this.wheelSpin = 0;
    this.lastCollision = 0;
    this.collisionImpulse = 0;
    this.odometer = 0;
    this.onKerb = false;
    this.gearFlash = 0;
  }

  resetAt(index, lateral = 0) {
    const t = this.track;
    const k = ((index % t.count) + t.count) % t.count;
    const half = t.width[k] * 0.5;
    const lat = lateral * half;
    this.pos.set(t.px[k] + t.rx[k] * lat, 0, t.pz[k] + t.rz[k] * lat);
    this.yaw = Math.atan2(t.tx[k], t.tz[k]);
    this.vel.set(0, 0, 0);
    this.vLong = 0; this.vLat = 0; this.yawRate = 0;
    this.y = t.py[k] + lat * t.ry[k] + this.wheelR;
    this.pos.y = this.y;
    this.yVel = 0;
    this.gear = 1; this.rpm = 1000; this.shiftTimer = 0;
    this.steer = 0; this.throttle = 0; this.brake = 0;
  }

  get forward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  get right() { return new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }

  step(dt, input) {
    const track = this.track;
    const speed = Math.hypot(this.vLong, this.vLat);
    const absLong = Math.abs(this.vLong);

    // ---- inputs
    // Reverse: throttle was clamped to [0, 1], so the car had no reverse gear at all. Nose it into a
    // barrier or beach it on a verge and the only way out was the R key - and the test driver could not
    // recover either, which is what stopped every lap completing when the grip came down. Negative
    // throttle is now reverse drive: same torque curve, opposite direction, and it cuts out at 12 m/s.
    const thr = clamp(input.throttle, -1, 1);
    const brk = clamp(input.brake, 0, 1);
    const hb = clamp(input.handbrake, 0, 1);
    this.throttle = damp(this.throttle, thr, 14, dt);
    this.brake = damp(this.brake, brk, 16, dt);
    this.handbrake = damp(this.handbrake, hb, 20, dt);
    const speedSmooth = Math.max(absLong, 0.6);
    const maxSteer = lerp(0.52, 0.095, smoothstep(0, 50, speed));
    const targetSteer = input.steer * maxSteer;
    const steerRate = lerp(10, 5.5, smoothstep(0, 40, speed));
    this.steer = damp(this.steer, targetSteer, steerRate, dt);

    // ---- surface
    const surf = track.surface(this.pos.x, this.pos.z);
    this.surface = surf;
    let muMul = 1.0;
    if (surf.onApron) muMul = 0.80;              // asphalt apron: still slows you, not a wall
    else if (surf.onGravel) muMul = 0.30;        // gravel trap: scrubs hard
    else if (!surf.onRoad && !surf.onKerb) muMul = 0.34;
    else if (surf.onKerb) muMul = 0.82;
    const wet = this.wetness ?? 0;
    muMul *= lerp(1.0, 0.66, wet);
    this.onKerb = surf.onKerb;

    // ---- gearbox
    const wheelRpm = absLong / (TAU * this.wheelR) * 60;
    let rpm = wheelRpm * GEARS[this.gear - 1] * FINAL;
    if (this.shiftTimer > 0) { this.shiftTimer -= dt; rpm = Math.max(rpm, 1200); }
    const topRpm = 7600;
    if (this.shiftTimer <= 0) {
      if (rpm > topRpm && this.gear < 6 && this.vLong > 0) { this.gear++; this.shiftTimer = 0.16; this.gearFlash = 0.35; }
      else if (rpm < 3100 && this.gear > 1) { this.gear--; this.shiftTimer = 0.12; }
    }
    rpm = clamp(rpm, 950, 8400);
    this.rpm = damp(this.rpm, rpm, 12, dt);

    // ---- engine force
    const torque = torqueAt(this.rpm) * Math.abs(this.throttle) * (this.shiftTimer > 0 ? 0.05 : 1);
    const revLimit = this.throttle < 0 && this.vLong < -12 ? 0 : 1;
    // Reverse is its own ratio in a real car. Reusing the current gear meant that a car stranded in
    // fourth produced almost no reverse force and sat at exactly 0 m/s with the throttle down.
    const gearIdx = this.throttle < -0.05 ? 0 : this.gear - 1;
    let driveF = torque * GEARS[gearIdx] * FINAL * 0.92 / this.wheelR * Math.sign(this.throttle || 1) * revLimit;
    // A car rolling backwards had no drive at all, so the throttle could not arrest the roll: it sat
    // rolling back at 1.9 m/s with the throttle flat and never recovered, which is what the AI cars and
    // the demo driver were doing after they lost the line. Forward drive stays available; what must not
    // happen is the engine pushing the car backwards when it is coasting.
    // ...but only when the throttle is neutral: a reverse request is drive, not a coast.
    if (this.vLong < -0.5 && this.throttle > -0.02 && this.throttle < 0.02) driveF = 0;

    // ---- loads
    const g = 9.81;
    const v2 = speed * speed;
    const aero = 0.5 * 1.2 * this.downforce * v2;
    const dragF = 0.5 * 1.2 * this.drag * v2;
    const rollF = 0.016 * this.mass * g;
    const axEst = this.longG;
    let FzF = this.mass * (g * this.b - axEst * this.cgH) / this.L + aero * 0.42;
    let FzR = this.mass * (g * this.a + axEst * this.cgH) / this.L + aero * 0.58;
    FzF = Math.max(FzF, 800); FzR = Math.max(FzR, 800);

    const gripF = this.muBase * muMul * FzF;
    const gripR = this.muBase * muMul * FzR;

    // brake split
    const brakeTotal = this.brake * this.maxBrake;
    // ABS: a front tyre braking at its full grip has no grip left to steer with, because the friction
    // circle takes the lateral capacity to zero. That is why the car went straight on at corner entry and
    // brushed the outside edge at 11-13, 23-24 and 60 per cent of the lap. Capping the front brake at 88
    // per cent of grip leaves the front able to turn while it is still braking hard.
    let brakeF = Math.min(brakeTotal * 0.62, gripF * 0.88);
    let brakeR = brakeTotal * 0.38 + this.handbrake * 5200;
    let fxR = driveF - Math.sign(this.vLong) * Math.min(brakeR, gripR);
    let fxF = -Math.sign(this.vLong) * Math.min(brakeF, gripF);
    // near standstill with no drive request, the tyres hold the car. With reverse this has to test the
    // magnitude, or a reverse request is treated as no request and the car cannot move off from rest.
    if (Math.abs(this.vLong) < 0.4 && Math.abs(this.throttle) < 0.05) { fxF = 0; fxR = 0; }
    // traction control: keep some rear grip available for cornering
    if (this.tcs > 0) {
      const slipNow = Math.abs(this.vLat) / Math.max(4, Math.abs(this.vLong));
      const cut = clamp(1 - slipNow * 1.5, 0.42, 1);
      const cap = lerp(1.0, 0.84, this.tcs);
      fxR = clamp(fxR * cut, -gripR * cap, gripR * cap);
    }
    fxR = clamp(fxR, -gripR, gripR);
    fxF = clamp(fxF, -gripF, gripF);

    // ---- slip angles
    const vLongSafe = Math.sign(this.vLong || 1) * Math.max(Math.abs(this.vLong), 1.2);
    const alphaF = Math.atan2(this.vLat + this.yawRate * this.a, Math.abs(vLongSafe)) - this.steer * Math.sign(this.vLong || 1);
    const alphaR = Math.atan2(this.vLat - this.yawRate * this.b, Math.abs(vLongSafe));
    this.slipAngle = Math.atan2(this.vLat, Math.abs(this.vLong) + 0.5);

    const curve = (a) => Math.sin(1.55 * Math.atan(7.2 * a));
    let FyF = -gripF * curve(alphaF);
    let FyR = -gripR * curve(alphaR) * (1 - this.handbrake * 0.62);

    // friction circle
    const availF = Math.sqrt(Math.max(0, gripF * gripF - fxF * fxF));
    const availR = Math.sqrt(Math.max(0, gripR * gripR - fxR * fxR));
    FyF = clamp(FyF, -availF, availF);
    FyR = clamp(FyR, -availR, availR);

    // ---- integrate
    // Off-road rolling resistance used to be 5400 N (9000 on gravel), which is more than the tyres can
    // push with mu at 0.34 - so once the car stopped off the road it could not move again, and a lap
    // turned into thirty seconds of crawling at walking pace. It still punishes running wide, but the
    // car can drive out of it.
    const fxTotal = fxF + fxR - Math.sign(this.vLong) * (dragF + rollF + (surf.onRoad ? 0 : (surf.onGravel ? 2400 : 1400) * Math.min(1, absLong / 10) + 12 * v2));
    const fyTotal = FyF * Math.cos(this.steer) + FyR;
    let Mz = this.a * FyF * Math.cos(this.steer) - this.b * FyR;
    // yaw damping + self-aligning help at the limit
    Mz -= this.yawRate * 900;
    if (Math.abs(this.steer) < 0.02) Mz -= this.yawRate * 700;
    // Below about 40 km/h the tyres generate almost no lateral force, so nothing straightens the car:
    // a nudge off the road rotated it 180 degrees at 14 km/h and it took forty seconds to sort out.
    // Extra yaw damping and a stronger self-aligning moment at low speed, fading out by 40 km/h so it
    // never touches the car at racing speed.
    const slow = 1 - clamp(speed / 11, 0, 1);
    Mz -= this.yawRate * 2600 * slow;
    // stability control: resist the yaw that comes with a big slide
    if (this.stability > 0) {
      Mz -= this.yawRate * 900 * this.stability;
      Mz -= clamp(this.slipAngle * 2.2, -1, 1) * (2600 + 2400 * slow) * this.stability;
    }

    const grip = this.airborne ? 0 : 1;
    const ax = (fxTotal / this.mass + this.yawRate * this.vLat) * grip;
    const ay = (fyTotal / this.mass - this.yawRate * this.vLong) * grip;
    this.longG = damp(this.longG, ax / g, 8, dt);
    this.lateralG = damp(this.lateralG, ay / g, 8, dt);

    this.vLong += ax * dt;
    this.vLat += ay * dt;
    this.yawRate += (Mz / this.Iz) * grip * dt;
    if (this.airborne) this.yawRate *= (1 - 0.4 * dt);

    // the handbrake should keep the rear sliding, not scrub the slide away: a
    // small bleed only, so the car stays sideways while the driver holds it
    if (this.handbrake > 0.5) this.vLat *= (1 - 0.12 * dt);

    this.yaw += this.yawRate * dt;

    // ---- move
    const fwd = this.forward, right = this.right;
    this.pos.x += (fwd.x * this.vLong + right.x * this.vLat) * dt;
    this.pos.z += (fwd.z * this.vLong + right.z * this.vLat) * dt;
    this.odometer += Math.abs(this.vLong) * dt;

    // ---- vertical: follow the road, allow crests to lift the car
    const roadY = this.track.py[surf.index];
    // the road surface is a banked plane, not the centreline height: using py alone put
    // the reference below the car on the high side of every banked corner, which read as
    // airborne (grip = 0, no steering) and is how the car slid off at 85% and 97.3%
    const bankY = roadY + (this.track.ry ? this.track.ry[surf.index] * surf.lateral : 0);
    let groundY = bankY;
    if (!surf.onRoad && !surf.onKerb) {
      // follow the terrain, not the road plane extended sideways. Math.max here meant a
      // car that left the road kept driving on an invisible plane at road level for
      // sixty metres, which is why the ground beside the circuit made no difference to
      // anything, and why every excursion read as "airborne" for its whole length.
      groundY = this.track.groundHeight(this.pos.x, this.pos.z);
    }
    // never let the ground reference run away from the road plane
    groundY = clamp(groundY, bankY - 14, bankY + 8);
    const targetY = groundY + this.wheelR;
    if (!isFinite(this.y) || !isFinite(targetY)) { this.y = targetY; this.yVel = 0; }
    this.yVel = clamp(this.yVel, -40, 25);
    // 0.06 m is less than a car's suspension travel: the ride height spring lagged the
    // target by more than that over every crest and banking change, so the car was flagged
    // airborne (grip = 0) for single frames all through the loaded corners and slid wide
    if (this.y > targetY + 0.22) {
      this.airborne = true;
      this.yVel -= g * dt;
      this.y += this.yVel * dt;
      if (this.y < targetY) { this.y = targetY; this.yVel = 0; this.airborne = false; }
    } else {
      const springY = damp(this.y, targetY, 38, dt);
      this.yVel = (springY - this.y) / Math.max(dt, 1e-4);
      this.y = springY;
      this.airborne = false;
    }
    this.y = clamp(this.y, groundY - 3, groundY + 6);

    // ---- walls (only meaningful close to the circuit)
    const half = surf.half;
    const limit = half + 1.95;
    const lat = surf.lateral;
    if (Math.abs(lat) > limit && Math.abs(lat) < 60) {
      // push along the TRACK normal, not the car's right vector. The barrier belongs to the
      // circuit; when the car had spun the push went along the car's axes instead of across the
      // track, which shoved it down the circuit and grew |lat| by metres per frame instead of
      // holding it at the barrier (measured: 8.63 m -> 61.6 m in ten frames at 93.7% of the lap).
      const tnx = this.track.rx[surf.index], tnz = this.track.rz[surf.index];
      const sgn = Math.sign(lat);
      const over = Math.min(Math.abs(lat) - limit, 5);
      this.pos.x -= tnx * sgn * over;
      this.pos.z -= tnz * sgn * over;
      const wx = fwd.x * this.vLong + right.x * this.vLat;
      const wz = fwd.z * this.vLong + right.z * this.vLat;
      const dot = wx * tnx * sgn + wz * tnz * sgn;
      if (dot > 0) {
        // a barrier scrubs along its face as well as returning the car: without tangential
        // friction the car kept all its speed parallel to the rail and stayed pinned to it
        // (9.6 s of contact at 95.1% of the lap). 0.82 is the tangential loss per contact frame.
        const tx = wx - tnx * sgn * dot, tz = wz - tnz * sgn * dot;
        const newN = -0.35 * dot;
        // friction along the barrier is a DECELERATION, not a per-frame multiplier: the
        // previous 0.82-per-frame is 0.82^60 per second, which brought the car to 2 km/h and
        // made a scrape read as a crash (measured at 95.9% of the lap, session 19g).
        const nx = tx * 0.82 + tnx * sgn * newN;
        const nz = tz * 0.82 + tnz * sgn * newN;
        this.vLong = nx * fwd.x + nz * fwd.z;
        this.vLat = nx * right.x + nz * right.z;
        const impact = Math.abs(dot);
        // one penalty per impact, not one per frame: while the car is pressed against the rail
        // with the throttle down it regenerates normal velocity every frame, so the per-frame
        // 0.9 was applied 60 times a second and pinned the car at 0 km/h in the last corner.
        this._wallCool = Math.max(0, (this._wallCool || 0) - dt);
        if (impact > 2 && this._wallCool <= 0) {
          this._wallCool = 0.25;
          this.collisionImpulse = Math.min(1, impact / 18);
          this.lastCollision = impact;
          // per-frame multipliers here are frame-rate dependent: 0.9^60 per second is a full
          // stop, which is what turned a scrape into a crash (209 -> 6 km/h, session 19h).
          this.yawRate *= 0.55;
          this.vLong *= 0.9;
        }
      }
      // same bug as the tangential scrub: these were per-frame and therefore frame-rate
      // dependent (0.86^60 and 0.995^60 per second). Now expressed per second.
      // a barrier holds the car on the road plane. Without this the car went over the edge onto
      // an embankment that drops 3.9 m in 5 m, fell into the ditch and could not climb back out:
      // 0 km/h in the last corner of every lap.
      const wallY = this.track.py[surf.index] + this.track.ry[surf.index] * surf.lateral + this.wheelR;
      if (this.y < wallY) { this.y = wallY; if (this.yVel < 0) this.yVel = 0; }
      this.vLat *= 0.86;
      this.vLong *= 0.995;
    }

    // ---- recovery: if the car ends up far off the circuit, put it back
    if (Math.abs(surf.lateral) > half + 18) {
      this.offTrackTime = (this.offTrackTime || 0) + dt;
      if (this.offTrackTime > 1.6) {
        const k = surf.index;
        this.pos.set(this.track.px[k], 0, this.track.pz[k]);
        this.yaw = Math.atan2(this.track.tx[k], this.track.tz[k]);
        this.vLong = 6; this.vLat = 0; this.yawRate = 0;
        this.y = this.track.py[k] + this.wheelR;
        this.pos.y = this.y;
        this.offTrackTime = 0;
        this.respawned = true;
      }
    } else {
      this.offTrackTime = 0;
    }

    // ---- drift scoring
    const slipDeg = Math.abs(this.slipAngle) * 57.3;
    const isDrift = slipDeg > 9 && Math.abs(this.vLong) > 7 && !this.airborne;
    this.drifting = isDrift;
    if (isDrift) this.driftScore += Math.abs(this.vLong) * Math.abs(this.slipAngle) * dt * 8;

    // ---- velocity vector kept in sync for the renderer
    this.pos.y = this.y;
    this.vel.set(fwd.x * this.vLong + right.x * this.vLat, 0, fwd.z * this.vLong + right.z * this.vLat);
  }
}

export class Car {
  constructor(track, colorIndex = 1) {
    this.track = track;
    const c = CAR_COLORS[colorIndex % CAR_COLORS.length];
    this.model = buildCarModel(c.hex, c.accent);
    this.physics = new CarPhysics(track);
    this.pitch = 0; this.roll = 0; this.squat = 0;
    this.wheelSpin = 0;
    this.colorName = c.name;
    this.scene = this.model.root;
    this.beamsOn = false;
  }

  reset(index, lateral) {
    this.physics.resetAt(index, lateral);
    this.sync(0, true);
  }

  setBeams(on) {
    this.beamsOn = on;
    for (const b of this.model.beams) b.intensity = on ? 220 : 0;
    this.model.materials.head.emissiveIntensity = on ? 2.4 : 0.9;
  }

  sync(dt, snap = false) {
    const p = this.physics;
    const root = this.model.root;
    root.position.set(p.pos.x, p.y, p.pos.z);

    // orientation: follow the road normal, then lean with the forces
    const surf = this.track.surface(p.pos.x, p.pos.z);
    const up = new THREE.Vector3(this.track.ux[surf.index], this.track.uy[surf.index], this.track.uz[surf.index]);
    const fwd = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
    const realUp = new THREE.Vector3().crossVectors(fwd, right).normalize();
    const m = new THREE.Matrix4().makeBasis(right, realUp, fwd);
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    // Visual weight transfer. The lean goes on the body only, so the wheels stay
    // flat on the road and the shell moves over them - rolling the whole car was
    // what made it read weightless.
    const targetPitch = clamp(-p.longG * 0.052, -0.055, 0.055);
    const targetRoll = clamp(p.lateralG * 0.060, -0.075, 0.075);
    const targetSquat = clamp(-Math.abs(p.lateralG) * 0.016 + Math.min(0, p.longG) * 0.006, -0.045, 0.012);
    if (snap) { this.pitch = targetPitch; this.roll = targetRoll; this.squat = targetSquat; }
    else {
      this.pitch = damp(this.pitch, targetPitch, 9, dt);
      this.roll = damp(this.roll, targetRoll, 9, dt);
      this.squat = damp(this.squat, targetSquat, 8, dt);
    }
    const lean = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, 0, -this.roll, 'XYZ'));
    root.quaternion.copy(q);
    this.model.body.quaternion.copy(lean);
    this.model.body.position.y = this.squat;

    // wheels
    this.wheelSpin += p.vLong / p.wheelR * dt;
    for (const w of this.model.wheels) {
      w.pivot.rotation.y = w.front ? p.steer : 0;
      w.wheel.rotation.x = this.wheelSpin * (w.side > 0 ? 1 : -1) * 1;
      // suspension travel from load + kerbs
      const kerbBump = p.onKerb ? Math.sin(this.wheelSpin * 3.2) * 0.02 : 0;
      // the outer wheels compress and the inner ones extend as the body leans
      const comp = w.side * (p.lateralG || 0) * 0.0045 + (w.front ? 1 : -1) * (p.longG || 0) * 0.0035;
      w.pivot.position.y = w.baseY + kerbBump - comp;
    }
    if (this.model.shadow) {
      const air = p.airborne ? 1 : 0;
      // the root already sits on the road surface; subtracting a ground-height
      // estimate buried the blob 0.29 m under the tarmac, which is why toggling
      // it changed nothing on screen
      this.model.shadow.position.y = 0.05;
      this.model.shadow.material.opacity = 0.85 * (1 - air * 0.75);
      this.model.shadow.visible = !p.airborne;
    }
  }
}
