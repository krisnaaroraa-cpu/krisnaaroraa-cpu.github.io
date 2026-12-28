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
    // The roof and the deck crown were a 0.88-w flat top across a 2.0 m body: a plateau with a 90-degree
    // edge where it met the flank, which is what made the silhouette read as a box at chase distance.
    // Pulled in to 0.74-w so the top has a crown and the shoulder rolls instead of breaking.
    [-w * 0.37, y1],
    [w * 0.37, y1],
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

function makeWheel(radius, width, rimColor = 0xc8ccd2) {
  // PROPORTION, not material: the rim was 70% of the wheel diameter, so the grey disc filled the
  // wheel and the tyre became a rubber band round a hubcap. A 245/40R18 on a 0.40 m radius tyre has
  // a 0.229 m rim radius = 57% of the tyre radius. Every rim part below is scaled to 0.575 R.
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
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x2e3238, roughness: 0.95, metalness: 0.0 });
  const tyre = new THREE.Mesh(tyreGeo, tyreMat);
  tyre.castShadow = true;
  g.add(tyre);

    // 0.88 metal at 0.34 roughness mirrored the sky along every spoke edge, so the spokes drew as
  // thin white lines on a black disc. Brushed alloy: less mirror, more diffuse body.
  const rimMat = new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.45, metalness: 0.55 });
  rimMat.userData.wantsEnv = true;
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.52, metalness: 0.75 });
  // barrel sits inboard of the face so the wheel has depth when you look along it
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.55, R * 0.52, W * 1.7, 24), darkMetal);
  barrel.rotation.z = Math.PI / 2;
  g.add(barrel);
  // the lip: a bright ring at the outer edge, which is what separates tyre from rim at a glance
  // The rim was 58% of the tyre radius, so the sidewall took 42% of the wheel and the wheel read as
  // a black disc with a small ring on it. Real wheels are 70-75%; this is 70%.
  // sidewall ring: the dark band between tyre and rim, which is what makes a rim read as inset
  const sidewall = new THREE.Mesh(new THREE.TorusGeometry(R * 0.615, R * 0.045, 6, 26),
    new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.92, metalness: 0.0 }));
  sidewall.rotation.y = Math.PI / 2;
  sidewall.position.x = W * 0.86;
  g.add(sidewall);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(R * 0.575, R * 0.040, 6, 26), rimMat);
  lip.rotation.y = Math.PI / 2;
  lip.position.x = W * 0.90;
  g.add(lip);
  // dished face: the centre is set back 40 mm from the lip, not flush with it
  // The dish was the same bright alloy as the spokes, so face and spokes merged into one grey mass
  // and the wheel read as a "W". A dark dish behind bright spokes is what makes a five-spoke wheel
  // legible at three-quarter.
  const face = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.565, R * 0.505, 0.05, 26),
    new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.62, metalness: 0.45 }));
  face.rotation.z = Math.PI / 2;
  face.position.x = W * 0.50;
  g.add(face);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.032, R * 0.78, 4), rimMat);
    spoke.position.set(W * 0.74, Math.cos(a) * R * 0.26, Math.sin(a) * R * 0.26);
    spoke.rotation.x = -a;
    spoke.rotation.z = 0.10;
    g.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.165, R * 0.165, 0.08, 14), rimMat);
  hub.rotation.z = Math.PI / 2;
  hub.position.x = W * 0.58;
  g.add(hub);
  // The sidewall was one flat black value from bead to shoulder, so the tyre read as a disc.
  // A lighter shoulder ring gives it the centre-to-rim value change a tyre has.
  const shoulderRing = new THREE.Mesh(new THREE.TorusGeometry(R * 0.76, R * 0.026, 6, 26),
    new THREE.MeshStandardMaterial({ color: 0x3c4048, roughness: 0.88, metalness: 0.0 }));
  shoulderRing.rotation.y = Math.PI / 2;
  shoulderRing.position.x = W * 0.68;
  g.add(shoulderRing);
  // The arch is a 0.47 m cut with nothing inside it, so it read as a hole. This dark ring sits at
  // the arch mouth and is the shadow the cut was missing; it turns the hole into a well.
  // The ring ran to R*1.13 and read as a wide black annulus around the tyre, so the eye took that
  // annulus for the arch and the wheel looked undersized in its own opening. Measured: the paint lip
  // sits 5% (front) and 12% (rear) over the tyre radius, well inside the 15% that would be a real
  // mismatch - so the arch cut is not the bug, the drawn shadow is. 0.97..1.06 is a lip shadow now.
  const archShadow = new THREE.Mesh(new THREE.RingGeometry(R * 0.97, R * 1.06, 26, 1),
    new THREE.MeshBasicMaterial({ color: 0x0a0b0d, transparent: true, opacity: 0.50,
      side: THREE.DoubleSide, depthWrite: false }));
  archShadow.rotation.y = Math.PI / 2;
  archShadow.position.x = W * 0.95;
  archShadow.renderOrder = 2;
  g.add(archShadow);
  // The disc sat 75 mm inboard of the dish, so nothing behind the spokes was ever visible and the
  // wheel read as a solid disc. Out at the spoke plane it reads as a brake.
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.515, R * 0.515, 0.026, 22),
    new THREE.MeshStandardMaterial({ color: 0x6a6d72, roughness: 0.38, metalness: 0.72 }));
  disc.rotation.z = Math.PI / 2;
  disc.position.x = W * 0.50;
  g.add(disc);
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.15, 0.10), new THREE.MeshStandardMaterial({ color: 0xc4341f, roughness: 0.4, metalness: 0.5 }));
  caliper.position.set(W * 0.50, R * 0.31, -R * 0.24);
  g.add(caliper);
  g.userData.tyre = tyre;
  return g;
}

export const CAR_COLORS = [
  { name: 'Nero', hex: 0x14161a, accent: 0xd8a12a },
  // Rosso was 0x861428: green 20, blue 40. The blue was twice the green in the base colour, so no coat or
  // environment lever could stop the lit car reading pink - the paint itself had more blue than green in it.
  // 0x9c2a1a (156, 42, 26) put the deck at 178/15/18: blue below green, magenta gone, green still short of 20.
  // 0x9e3818 (158, 56, 24) overshot into orange: deck 179/52/15. The channel is a knife edge between the two
  // (the tone curve lifts green hard once it crosses), so 0x9c301a (156, 48, 26) is the middle step.
  { name: 'Rosso', hex: 0x9c301a, accent: 0xe8e2d4 },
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
  // A radial gradient on a plane cut to the body's own footprint fades to zero exactly at the
  // bodywork edge, so the decal never spilled past the car: the car sat on the road with no
  // darkening under it at all. The falloff is now steep enough that a plane larger than the body
  // puts a soft tail past the bumpers instead of the flat black plate the old wide gradient made.
  g.addColorStop(0.0, 'rgba(0,0,0,0.74)');
  g.addColorStop(0.42, 'rgba(0,0,0,0.40)');
  g.addColorStop(0.72, 'rgba(0,0,0,0.09)');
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
  // The body sat at the wheel-centre height, so the tyres read as if the car were resting on them
  // rather than carrying it. 30 mm down puts the arches over the tyres.
  body.position.y = -0.03;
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
    // clearcoat 1.0 at 0.06 roughness put a blown white patch on the nose crown - the brightest thing
    // on the car once the lamps came down, which is the same defect the old white lamp bar was. The
    // coat is softer and the base rougher, so the highlight is a sheen that keeps its shape instead of
    // clipping to white.
    // The nose crown blew to pure white. Measured on the car's own pixels (mask = car visible vs car
    // hidden, so background white is never counted): 16.4% blown at metalness 0.66 / roughness 0.24 /
    // clearcoat 1.0. Lever by lever: specularIntensity 0.1 -> 14.1%; specularIntensity 0.1 + metalness
    // 0.3 -> 11.1%; clearcoat 0 + specularIntensity 0 -> 14.7%; clearcoat 0 + specular 0 + metal 0.5 ->
    // 13.1%; and 0.0% only once the coat and the dielectric lobe are both gone AND the metal lobe is
    // spread: metalness 0.25, roughness 0.70, clearcoat 0, specularIntensity 0.
    // The clearcoat at roughness 0.06 was the worst single contributor - a mirror-sharp white lobe that
    // any small change to it barely moved.
    // Gloss is back, from the one lever that does not clip: clearcoat at HIGH roughness. Measured with
    // metalness 0.25 / roughness 0.70 / specularIntensity 0 held fixed:
    //   clearcoat 0.35 @ 0.55 -> 14.2% blown | 0.60 @ 0.60 -> 17.9% | 1.0 @ 0.70 -> 10.3%
    //   clearcoat 0.50 @ 0.85 -> 0.1%       | 0.25 @ 0.90 -> 0.0% | 0.80 @ 1.00 -> 0.0%
    // A sharp coat is a mirror lobe that clips; a rough coat is a broad sheen that does not.
    color: colorHex, metalness: 0.25, roughness: 0.70,
    roughnessMap: paintRough,
    // Main's note: a coat at roughness 1.0 is a broad sheen with no shape, so the car reads as coloured
    // plastic. Tightened to 0.82 so there is a defined highlight along the shoulder without going back to the
    // mirror lobe that blew 16% of the car white, and the environment reflection comes up a little.
    // Main, 27 Dec: the car is the subject and it is pink. Measured before this change: deck mean RGB
    // 158 / 4 / 61 - green crushed to 4, blue at 61, so the lit red was red plus sky. The sky arrives through
    // the coat at a grazing angle. Lever one, clearcoat 0.55 -> 0.40, envMapIntensity untouched.
    clearcoat: 0.40, clearcoatRoughness: 0.82,
    specularIntensity: 0.0,
    envMapIntensity: 1.35,
  });
  // the sky's env map is applied to these two only, never through scene.environment
  paint.userData.wantsEnv = true;
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x10161d, metalness: 0.15, roughness: 0.14, transparent: true, opacity: 0.88,
    envMapIntensity: 0.85, clearcoat: 0.6, clearcoatRoughness: 0.06,
  });
  glass.userData.wantsEnv = true;
  // Rear glass with a two-stop vertical gradient: a sky reflection, lighter at the top. A flat black
  // trapezoid is the single most unfinished-looking thing on the back of a car.
  // Main, 27 Dec: the windows read as flat dark panels with a purple cast. The cause is transparency - the
  // rear pane was 0.88 opaque, so the red deck behind it mixed with the blue glass and the sum is purple. A
  // window does not show the car's own paint through it; it shows the gradient (sky at the top, dark inside at
  // the bottom). Opaque, with the gradient carrying the whole read.
  const glassRear = glass.clone();
  glassRear.transparent = false;
  glassRear.opacity = 1.0;
  {
    const W = 8, H = 128, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const cx = cv.getContext('2d');
    const grd = cx.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0.0, 'rgba(196,210,224,0.97)');
    grd.addColorStop(0.30, 'rgba(120,138,158,0.95)');
    grd.addColorStop(1.0, 'rgba(26,34,44,0.94)');
    cx.fillStyle = grd; cx.fillRect(0, 0, W, H);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    glassRear.map = t;
    glassRear.transparent = true;
    glassRear.opacity = 0.94;
  }
  const black = new THREE.MeshStandardMaterial({ color: 0x121316, roughness: 0.45, metalness: 0.3 });
  // Charcoal, not black. Everything dark on this car was 0x121316, which against a lit panel reads as
  // a hole; 0x33363a still reads dark but keeps a value, so a rocker or a diffuser has a shape.
  const charcoal = new THREE.MeshStandardMaterial({ color: 0x33363a, roughness: 0.72, metalness: 0.25 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd6d9dd, roughness: 0.15, metalness: 1.0 });
  chrome.userData.wantsEnv = true;
  const rubber = new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.9 });

  // ---- lower body. The bottom edge lifts over each wheel to form arches.
  // Bigger wheels and a deeper arch cut. A car sitting on small wheels in shallow arches is the
  // loudest low-poly tell there is.
  // The arch opening was r 0.47 around a 0.40 m tyre, and after the body came down 30 mm the top of
  // the cut sat BELOW the top of the tyre. Tightened to r 0.44 with the lift raised to 0.645 so the
  // cut clears the tyre by 20 mm at the crown and the gap at the sides is 4% of the wheel diameter
  // instead of 17%.
  // The wheels sat in their arches like an afterthought: the cut cleared the tyre by 20 mm at the crown and the
  // body's lower edge covered most of the tyre from behind. Opened to 0.47 / 0.68 so the wheel shows its full
  // round and the arch has a lip the eye can read.
  const wheelZ = 1.38, archR = 0.47, archH = 0.685;
  const bottomAt = (z) => {
    const lift = (d) => (d < archR ? archH * Math.sqrt(1 - (d / archR) * (d / archR)) : 0);
    return 0.205 + Math.max(lift(Math.abs(z - wheelZ)), lift(Math.abs(z + wheelZ)));
  };
  const profile = [
    // Rear haunch: the widest point was mid-body and stayed there, so the side read as a slab from
    // door to tail. The body now swells over the rear wheel (2.08 m at z -1.38) and pulls back in
    // to 1.22 m at the tail, which is the shape a rear three-quarter needs.
    [-2.26, 1.77, 0.90],
    [-2.20, 1.80, 0.86],
    [-2.12, 1.88, 0.92],
    [-1.96, 1.96, 0.98],
    [-1.76, 2.02, 1.01],
    [-1.54, 2.06, 1.02],
    [-1.38, 2.08, 1.02],
    [-1.18, 2.06, 1.02],
    [-0.80, 2.02, 1.02],
    [-0.30, 1.99, 1.01],
    [0.20, 1.97, 1.00],
    [0.70, 1.95, 0.98],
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
  // Top of the body at a station. The shoulder ridge needs this: it was placed at a fixed y and at
  // the front, where the wing is much lower than the door, it stuck up out of the body as a fin.
  const heightAt = (z) => {
    if (z <= profile[0][0]) return profile[0][2];
    if (z >= profile[profile.length - 1][0]) return profile[profile.length - 1][2];
    for (let i = 0; i < profile.length - 1; i++) {
      const a = profile[i], b = profile[i + 1];
      if (z >= a[0] && z <= b[0]) {
        const t = (z - a[0]) / (b[0] - a[0]);
        return a[2] + (b[2] - a[2]) * t;
      }
    }
    return 1.0;
  };
  const bodyGeo = loft(bodySections);
  // A value break in the body. One red across the whole flank is what makes the side read as a slab;
  // a real car has a lit upper plane and a darker lower one, and the shoulder ridge is where they
  // meet. Baking it into the loft's vertex colours makes it follow the surface exactly, which a
  // separate panel cannot do on a body that tucks in below the shoulder.
  {
    const pos = bodyGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = Math.min(1, Math.max(0, (y - 0.56) / 0.36));      // sill dark, flank light
      const v = 0.30 + 0.70 * (t * t * (3 - 2 * t));
      cols[i * 3] = v; cols[i * 3 + 1] = v; cols[i * 3 + 2] = v;
    }
    bodyGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }
  const paintFlank = paint.clone();
  paintFlank.vertexColors = true;
  const bodyMesh = new THREE.Mesh(bodyGeo, paintFlank);
  bodyMesh.castShadow = true;
  body.add(bodyMesh);

  for (const side of [-1, 1]) {
    for (const z of [wheelZ, -wheelZ]) {
      const liner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.435, 0.435, 0.34, 14, 1, true, 0, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide })
      );
      liner.rotation.z = Math.PI / 2;
      liner.rotation.y = Math.PI / 2;
      // Second liner set, in the body block. At x 0.84 it sat inside the tyre once the track went to 0.88,
      // and its open half-cylinder showed past the tyre as a black blade on the flank. Inboard, like its twin.
      liner.position.set(side * 0.585, 0.395, z);
      body.add(liner);
    }
  }

  // Glasshouse proportions. The old cabin put 1.08 m of rear glass between the roof edge and the
  // tail against a 1.56 m roof, so from a chase camera most of what you saw above the beltline was
  // black: a slab, not a greenhouse. The backlight is now 0.62 m, the roof 1.60 m, the windscreen
  // 0.78 m, which is roughly the split a coupe actually has.
  // The backlight was a 0.62 m band rising 0.30 m - 26 degrees of rake over a panel that is nearly flat from
  // the chase camera, which is why no material could stop it reading as a sticker on the deck. The roof now
  // ends 0.10 m further forward and the glass starts at deck level: 0.36 m of rise over 0.52 m, 35 degrees,
  // which is what a coupe's backlight actually is.
  const cabinSections = [
    { z: -1.98, w: 1.10, y0: 0.94, y1: 0.94 },
    { z: -1.72, w: 1.30, y0: 0.94, y1: 1.14 },
    { z: -1.46, w: 1.42, y0: 0.94, y1: 1.30 },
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
      // The roof panel was only the top 90 mm, so everything below it - which is most of the
      // surface you see from a low three-quarter - was glass, and the roof read as a black plate
      // laid on the body. The painted roof now runs 0.30 m down from the crown.
      const isTop = p0[1] > roofTop - 0.30 && p1[1] > roofTop - 0.30;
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
  // THE WINDOWS, 28 Dec. Ablation proved the violet rectangle is this mesh's rear face (hide 'cabin', the
  // rectangle goes). It was the transparent glass at 0.88 over the red deck: red plus blue is purple. Main's
  // brief for the fix: it must catch the sky along its top edge and darken toward the bottom, or it reads as a
  // dark sticker on a red panel.
  // A gradient map would need UVs that run up the glass; the loft's UVs run along the section. So the gradient
  // is per-vertex brightness by HEIGHT, which follows the real surface: dark at the beltline, sky-bright at the
  // roof edge, and it tilts with the rake of the windscreen and the backlight for free.
  {
    const pos = cabinGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const yLo = 0.94, yHi = roofTop;
    for (let i = 0; i < pos.count; i++) {
      const t = Math.min(1, Math.max(0, (pos.getY(i) - yLo) / (yHi - yLo)));
      // 0.06 at the beltline, 0.62 at the roof edge: the sky is what a windscreen reflects at the top, and the
      // bottom of a window shows the dark of the cabin, not the paint behind it.
      const v = 0.09 + 0.74 * Math.pow(t, 1.15);
      cols[i * 3] = v; cols[i * 3 + 1] = v; cols[i * 3 + 2] = v;
    }
    cabinGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }
  const cabinGlass = glass.clone();
  cabinGlass.transparent = false;
  cabinGlass.opacity = 1.0;
  cabinGlass.vertexColors = true;
  // The base colour has to be LIGHT for the vertex gradient to have anything to darken: 0x10161d times a 0.5
  // vertex colour is black, which is why the first version of this fix was still a flat dark patch. The glass
  // is a mid blue-grey now and the height gradient does all the work - sky at the top edge, dark at the belt.
  // Mid blue-grey was a flat sticker: a uniform face with nothing to catch. Glass reads as glass from behind
  // because it is DARK with a bright band where the sky catches it, so the base is a deep blue-grey and the
  // height gradient runs 0.10 at the belt to 1.0 at the roof edge, with a tight clearcoat for the band.
  cabinGlass.color.setHex(0x4c5a6c);   // setHex, not assignment: assigning a number over .color gives the shader garbage and the frame goes black
  cabinGlass.roughness = 0.06;
  cabinGlass.metalness = 0.35;
  cabinGlass.clearcoat = 0.9;
  cabinGlass.clearcoatRoughness = 0.06;
  cabinGlass.envMapIntensity = 1.20;
  cabinGlass.userData.wantsEnv = true;
  const cabin = new THREE.Mesh(cabinGeo, [cabinGlass, paint]);
  cabin.name = 'cabin';   // named so tools/ablate.mjs can hide it and prove which surface the violet rectangle is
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
    // Inset, not proud: the glass now sits 30 mm down into the body so the pillars and the deck
    // stand out around it. A pane floating above the surface reads as a sticker, not a window.
    // The crowned pane used to sit here. Since the cabin's rear face is opaque glass now, this mesh is behind it
    // and invisible - kept in the file only as the geometry reference, not added to the car.
    // const pane = new THREE.Mesh(paneGeo, glassRear);

    // NOTE 21 Dec: a sky card was tried here (a 1.16 x 0.60 gradient plane 60 mm inboard of the
    // pane) to give the backlight something to hold. After the greenhouse was scaled down, the card
    // poked out above the roof as a pale blue slab floating over the rear deck, so it is removed.
    // The cavity needs a different answer: instrument the pane before touching it again.
    // The painted edges of the backlight, moved with the glass: the roof lip at its new trailing edge and the
    // deck lip where the glass meets the boot.
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.060, 0.070), paint);
    top.position.set(0, 1.300, -1.460);
    body.add(top);
    const bot = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.060, 0.070), paint);
    bot.position.set(0, 0.945, -1.985);
    body.add(bot);
    // C-pillars standing proud of the inset glass. This is the piece that makes a rear three-quarter
    // read as a car: the window has to sit between two body-coloured columns, not on a surface.
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.095, 0.76), paint);
      rail.position.set(side * 0.600, cy + 0.020, cz);
      rail.rotation.x = -slope;
      rail.rotation.z = side * -0.06;
      rail.castShadow = true;
      body.add(rail);
      // a darker inner face so the pillar has thickness against the glass
      const inner = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.080, 0.74),
        new THREE.MeshStandardMaterial({ color: 0x2a0808, roughness: 0.5, metalness: 0.2 }));
      inner.position.set(side * 0.532, cy + 0.014, cz);
      inner.rotation.x = -slope;
      body.add(inner);
    }
  }

  // B-pillar. The side glass ran from the windscreen to the backlight as one black area with
  // nothing dividing it, which is a big part of why the cabin read as a hole rather than a
  // greenhouse. A painted column at the door shut line breaks it into two panes.
  for (const side of [-1, 1]) {
    // 0.44 m tall at y 1.14 was right for a 1.58 m roof. After the greenhouse came down to 1.30 the
    // pillar stood out of the roof as a red box on the deck. Sized to the roof it actually has.
    const bpillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.11), paint);
    bpillar.position.set(side * 0.735, 1.02, -0.04);
    bpillar.userData.noGreenhouse = true;
    bpillar.rotation.z = side * -0.10;
    bpillar.rotation.x = 0.02;
    body.add(bpillar);
  }
  // The rocker was charcoal (0x33363a), which against the dark verge read as a black bar running
  // along the bottom of the car. It is a shadowed panel, not a hole: lighter and less saturated.
  const rockerMat = new THREE.MeshStandardMaterial({ color: 0x4c5058, roughness: 0.80, metalness: 0.18 });
  // Two-tone: a charcoal rocker under the doors and around the rear, body colour above. One
  // horizontal break and the slab disappears.
  for (const side of [-1, 1]) {
    // 2.45 m long at x 0.985 put the rocker proud of the wheel faces and across the arch openings,
    // so from a low side view it read as a black plank crossing both wheels. It stops at the arch
    // edges now (arch inner edges are at z +/-0.91).
    const rocker = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.175, 1.78), rockerMat);
    rocker.position.set(side * 0.972, 0.295, 0.02);
    body.add(rocker);
  }
  const rearBand = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.19, 0.09), charcoal);
  rearBand.position.set(0, 0.345, -2.205);
  body.add(rearBand);
  // 1.90 m wide against a body 1.56 m wide at this station: the splitter stood proud of the bodywork
  // at both front corners and read as a loose black plate. It must sit inside the plan silhouette.
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.042, 0.30), black);
  splitter.position.set(0, 0.205, 1.985);
  splitter.rotation.x = -0.10;
  body.add(splitter);
  // ---- front end, built to the nose as it is actually drawn. A ray grid through the body (z of the
  // first hit at each x, y) says: the front face is z 2.26 from x -0.55 to 0.55 at bumper height, 2.20
  // at 0.70, and pulls back to 1.96 at 0.80; at headlight height the face is 2.16-2.19. Everything
  // below is placed against those numbers rather than against the box it replaces.
  const recess = new THREE.MeshStandardMaterial({ color: 0x0d0e11, roughness: 0.85, metalness: 0.0 });
  // Cold blue at 1.5 emissive made the lamps the brightest thing in frame - two LED strips on a dark
  // warm red car. Warm, and dimmer than the paint's own highlight.
  const headMat = new THREE.MeshStandardMaterial({ color: 0xd8cfc2, emissive: 0xffcf9a, emissiveIntensity: 0.18, roughness: 0.14, metalness: 0.20 });
  const coreMat = new THREE.MeshStandardMaterial({ color: 0xf2e6d2, emissive: 0xffd9a8, emissiveIntensity: 0.55, roughness: 0.1, metalness: 0.0 });
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x121417, roughness: 0.5, metalness: 0.1 });

  // grille: an aperture sunk 10 mm behind the face, with a painted lip around it so the edge catches
  // light. The old grille was a black box at z 2.16 sitting inside the bodywork, which is why there
  // was no grille in the render at all.
  {
    const gw = 0.94, gh = 0.16, gy = 0.47, gz = 2.19;
    const ap = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, 0.10), recess);
    ap.position.set(0, gy, gz);
    body.add(ap);
    for (const [w, h, dx, dy] of [[gw + 0.05, 0.018, 0, gh / 2 + 0.009], [gw + 0.05, 0.018, 0, -gh / 2 - 0.009]]) {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.030), paint);
      lip.position.set(dx, gy + dy, 2.252);
      body.add(lip);
    }
    for (const side of [-1, 1]) {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(0.020, gh + 0.05, 0.030), paint);
      lip.position.set(side * (gw / 2 + 0.010), gy, 2.245);
      body.add(lip);
    }
  }
  // bumper break: a shallow groove across the face at bumper height, in segments because the face
  // curves back hard past x 0.6 and a single straight bar would float off the corners.
  {
    // The end segments ran to x 0.70 where the body is only 0.60 wide, so the groove poked out past the
    // bumper as a thin dark rod at lamp height - the "tow hook that was never placed". The break stops
    // at x 0.45 now, inside the face at every station.
    const zAt = (x) => (Math.abs(x) <= 0.35 ? 2.262 : Math.abs(x) <= 0.45 ? 2.248 : 2.230);
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.18;
      const g = new THREE.Mesh(new THREE.BoxGeometry(0.186, 0.014, 0.016), recess);
      g.position.set(x, 0.585, zAt(x));
      body.add(g);
    }
  }
  // lower intake, sunk into the bumper with a lip under it. The two black rectangles that used to sit
  // on the front corners are gone: they were the intakes, flush and edgeless, and read as stickers.
  {
    const ap = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.095, 0.09), recess);
    ap.position.set(0, 0.315, 2.215);
    body.add(ap);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.018, 0.030), paint);
    lip.position.set(0, 0.262, 2.250);
    body.add(lip);
  }
  // headlights: a dark housing set into the wing, a lens inside it and a hot core inside that. The lamp
  // stops 110 mm short of the corner - the old 0.42 m bar at x +/-0.50 ran to x 0.71, which is the
  // corner itself, and that is what read as a white bar wrapping the nose.
  for (const side of [-1, 1]) {
    const hx = side * 0.42;
    // 0.14 m of housing with a 0.085 m lens filling most of it read as a lit rectangle at 1:1, not a
    // lamp. The housing is shallower, the lens tapers at its inner end (two boxes, the inner one
    // narrower and set back) and the core is a thin bar inside that.
    // One housing, one lens, one core per side, all axis-aligned. The two-part tapered lens plus a
    // per-side rotation made the two lamps read as different parts at 4x; a mirrored pair of identical
    // boxes cannot do that.
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.105, 0.055), housingMat);
    housing.position.set(hx, 0.60, 2.150);
    body.add(housing);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.058, 0.028), headMat);
    lens.position.set(hx, 0.60, 2.176);
    body.add(lens);
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.020, 0.012), coreMat);
    core.position.set(hx, 0.60, 2.188);
    body.add(core);
    // painted corner block terminating the lamp, so the eye reads an edge rather than a light that
    // simply stops
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.125, 0.055), paint);
    corner.position.set(side * 0.655, 0.585, 2.135);
    corner.rotation.y = side * -0.12;
    body.add(corner);
  }
  // bonnet shut lines: two longitudinal grooves from the windscreen base to the front edge, following
  // the bonnet's own height, plus the trailing edge across the cowl.
  {
    const gapMat = new THREE.MeshStandardMaterial({ color: 0x1a0a0c, roughness: 0.9, metalness: 0.0 });
    for (const side of [-1, 1]) {
      // One continuous groove per side. Twelve segments read as a dotted line marching along the wing,
      // which is not what a shut line is. The bonnet falls about 30 mm over this run, so the single box
      // is set at the mid height and sunk 5 mm: it stays buried at the ends instead of floating.
      // stops at z 1.85: run to 2.02 and the front end of the groove left the wing as a black rod
      // poking past the nose, because the body is 0.29 m narrower at 2.02 than at 1.66
      const zA = 1.34, zB = 1.74;
      const len = zB - zA;
      // sunk 12 mm: the crown falls away toward the nose, so a single straight box set at the mid
      // height lifted its front end out of the wing as a small dark stub
      const yMid = heightAt((zA + zB) / 2) - 0.012;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.020, len), gapMat);
      m.position.set(side * 0.60, yMid, (zA + zB) / 2);
      body.add(m);
    }
    const hw = halfWidthAt(1.32) - 0.055;
    const m = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 0.020, 0.010), gapMat);
    m.position.set(0, heightAt(1.32) + 0.002, 1.32);
    body.add(m);
  }
  // The 160 mm box under the bumper read as a blocky mass rather than a diffuser. A shallow ramp
  // that tucks up into the body, with fins that stop short of the trailing edge, reads as a floor.
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.075, 0.34), charcoal);
  diffuser.position.set(0, 0.235, -2.10);
  diffuser.rotation.x = 0.14;
  body.add(diffuser);
  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.075, 0.28), charcoal);
    fin.position.set(i * 0.29, 0.215, -2.10);
    fin.rotation.x = 0.14;
    body.add(fin);
  }
  // The rear read as a flat plane with dead lights. A full-width light bar at a strength that survives the
  // tone map, corner blocks with their own glow, and a bumper step that breaks the flat face.
  // Light bar. A saturated red strip reads as plastic. What makes it a light: a dark housing that
  // extends past the bar at both ends, the bar inset into that housing, emissive falling off toward
  // the ends, and a low-opacity additive plane behind it for the glow.
  const tailFalloff = (() => {
    const W = 128, H = 8, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const cx = cv.getContext('2d');
    const grd = cx.createLinearGradient(0, 0, W, 0);
    grd.addColorStop(0.0, 'rgba(90,10,6,1)');
    grd.addColorStop(0.12, 'rgba(255,90,60,1)');
    grd.addColorStop(0.5, 'rgba(255,170,140,1)');
    grd.addColorStop(0.88, 'rgba(255,90,60,1)');
    grd.addColorStop(1.0, 'rgba(90,10,6,1)');
    cx.fillStyle = grd; cx.fillRect(0, 0, W, H);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x2a0606, emissive: 0xff3a22, emissiveIntensity: 1.45,
    emissiveMap: tailFalloff, roughness: 0.32, metalness: 0.1,
  });
  // The rear read as three values in a row: dark maroon boot, a charcoal band, a light grey bumper.
  // The tail housing now belongs to the boot's family so the bumper is the only contrast back there.
  // The tail is a tapered panel: the body is only 1.22 m wide at z -2.26, but the housing was 1.84 m
  // and the lenses 0.62 m at +/-0.56, so both ran 0.26 m past the body at each corner. Everything on
  // the rear face is sized to the panel it sits on now.
  const housing = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.125, 0.055),
    new THREE.MeshStandardMaterial({ color: 0x2b1416, roughness: 0.66, metalness: 0.28 }));
  housing.position.set(0, 0.762, -2.238);
  body.add(housing);
  // One bar the full width of the boot is a light sabre: it is the brightest thing in the frame and
  // the eye goes to the back of a stationary car. Two units set inboard of the corners, each with
  // its own falloff, is what a real tail light is at this scale.
  for (const sx of [-0.44, 0.44]) {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.066, 0.045), tailMat);
    tail.position.set(sx, 0.762, -2.252);
    body.add(tail);
    // A flat emissive bar reads as a glowing strip. A small hot core inside a dimmer lens is what
    // makes it read as a lamp: the lens edge stays dark because the falloff map is doing its job.
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.040, 0.020),
      new THREE.MeshStandardMaterial({ color: 0xff6a4a, emissive: 0xff8a63, emissiveIntensity: 2.6,
        roughness: 0.4, metalness: 0.0 }));
    core.position.set(sx, 0.762, -2.268);
    body.add(core);
  }
  const glowTex = (() => {
    const S = 64, cv = document.createElement('canvas');
    cv.width = S; cv.height = S;
    const cx = cv.getContext('2d');
    const grd = cx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,70,40,0.55)');
    grd.addColorStop(0.5, 'rgba(255,50,30,0.18)');
    grd.addColorStop(1, 'rgba(255,40,20,0)');
    cx.fillStyle = grd; cx.fillRect(0, 0, S, S);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  for (const sx of [-0.44, 0.44]) {
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.42),
      new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending,
        depthWrite: false, opacity: 0.55 }));
    glow.position.set(sx, 0.762, -2.268);
    glow.rotation.y = Math.PI;
    body.add(glow);
  }
  for (const side of [-1, 1]) {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, 0.05), tailMat);
    corner.position.set(side * 0.745, 0.762, -2.250);
    body.add(corner);
  }
  // the diffuser's top edge catching light separates it from the bumper instead of reading as a flap
  // Below the lamps the tail was one flat wall from the light bar to the diffuser, so the back of the
  // car had no bumper - it read as a slab with a rod under it. A bumper is a separate panel: proud of
  // the boot face by 12 mm, a shadow gap above it, a lit lip along that gap's top edge. The diffuser
  // lip below is then the bumper's own bottom edge instead of a rod floating under a wall.
  // Same paint as the body, not a second red: a bumper is the same panel finish, and its own darker
  // material read as a slab bolted on. Narrower and shallower than the first try, whose lower corners
  // ran past the taper of the tail.
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.180, 0.044), paint);
  bumper.position.set(0, 0.398, -2.266);
  body.add(bumper);
  const bumperGap = new THREE.Mesh(new THREE.BoxGeometry(1.560, 0.016, 0.026),
    new THREE.MeshStandardMaterial({ color: 0x180d0f, roughness: 0.9, metalness: 0.0 }));
  bumperGap.position.set(0, 0.495, -2.260);
  body.add(bumperGap);
  const bumperLip = new THREE.Mesh(new THREE.BoxGeometry(1.562, 0.012, 0.050), paint);
  bumperLip.position.set(0, 0.507, -2.264);
  body.add(bumperLip);
  // the plate now sits inside a frame that stands proud of the boot, so its edge casts a line
  for (const [w, h, dx, dy] of [[0.50, 0.020, 0, 0.098], [0.50, 0.020, 0, -0.098], [0.020, 0.216, 0.24, 0], [0.020, 0.216, -0.24, 0]]) {
    const fr = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.034), paint);
    fr.position.set(dx, 0.62 + dy, -2.266);
    body.add(fr);
  }
  const diffuserLip = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.014, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x6d7278, roughness: 0.5, metalness: 0.4 }));
  diffuserLip.position.set(0, 0.276, -2.26);
  body.add(diffuserLip);
  // The plate was a flat grey rectangle laid on the red, which read as a sticker. A recess with a
  // lip: a dark well, then the plate itself set 25 mm inside it, then a painted lip around the well
  // so the edge catches light.
  const plateWell = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.175, 0.035),
    new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.9 }));
  plateWell.position.set(0, 0.62, -2.248);
  body.add(plateWell);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.125, 0.020),
    new THREE.MeshStandardMaterial({ color: 0xd8d6cc, roughness: 0.65, metalness: 0.0 }));
  plate.position.set(0, 0.62, -2.256);
  body.add(plate);
  for (const [w, h, dy] of [[0.46, 0.016, 0.092], [0.46, 0.016, -0.092]]) {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.030), paint);
    lip.position.set(0, 0.62 + dy, -2.249);
    body.add(lip);
  }
  for (const side of [-1, 1]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.4, metalness: 0.8 }));
    ex.rotation.x = Math.PI / 2;
    ex.position.set(side * 0.40, 0.372, -2.300);
    body.add(ex);
  }
  // The spoiler was between two things: a wing on stays with no real gap under it, which reads as a
  // shape sitting on the tail. It is a ducktail now - part of the deck, angled up 12 degrees off the
  // trailing edge, with the kick-up in the body profile under it.
  const duck = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.045, 0.26), paint);
  duck.position.set(0, 0.930, -2.115);
  duck.rotation.x = -0.21;
  duck.castShadow = true;
  body.add(duck);
  const duckLip = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.018, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x2a0808, roughness: 0.45, metalness: 0.3 }));
  duckLip.position.set(0, 0.958, -2.235);
  duckLip.rotation.x = -0.21;
  body.add(duckLip);
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 1.34), paint);
    skirt.position.set(side * 0.925, 0.245, -0.02);
    body.add(skirt);
    // Shoulder crease. The old one was a straight box at x = 0.965 while the flank runs out to
    // 1.005 in the middle, so it was buried inside the body and did nothing. This one is built as
    // segments that follow the panel, each standing 12 mm proud with a chamfer above it, so the
    // surface actually breaks instead of carrying a painted line.
    {
      // Shoulder line. The last version stood 12 mm proud with a 20 mm dark strip under it and did
      // not read at all: a line that thin on a soft image is invisible. This is a real break in the
      // surface - a 26 mm ridge with a lit upper facet and a shadowed lower one, running from the
      // front wing over the rear wheel, which is the line the eye follows back from the light bar.
      const n = 22, z0 = -1.78, z1 = 1.86;
      for (let i = 0; i < n; i++) {
        const za = z0 + (z1 - z0) * (i / n), zb = z0 + (z1 - z0) * ((i + 1) / n);
        const zm = (za + zb) / 2;
        const hw = halfWidthAt(zm);
        const len = (zb - za) * 1.08;
        // ridge: sits just proud of the panel and catches the sky
        const top = heightAt(zm);
        if (top < 0.93) continue;                 // wing and tail are too low to carry a crease
        const y0 = Math.min(0.905, top - 0.055);
        const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.070, len), paint);
        ridge.position.set(side * (hw - 0.012), y0, zm);
        body.add(ridge);
        // upper facet: a small chamfer leaning into the light
        const upper = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.030, len), paint);
        upper.position.set(side * (hw + 0.004), y0 + 0.040, zm);
        upper.rotation.z = side * 0.55;
        body.add(upper);
        // lower shadow: what makes the ridge read as a break rather than a stripe
        const shade = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.034, len),
          new THREE.MeshStandardMaterial({ color: 0x240808, roughness: 0.6, metalness: 0.15 }));
        shade.position.set(side * (hw - 0.014), y0 - 0.047, zm);
        body.add(shade);
      }
    }
    // Arch flare. A dark torus laid on the flank read as a hoop stuck to the side. The lip is now
    // body paint, sits half inside the panel so only a 50 mm swell shows, and a dark recess ring
    // inside it gives the wheel opening the shadow the eye reads as depth.
    for (const z of [1.38, -1.38]) {
      const halfW = halfWidthAt(z);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.495, 0.058, 7, 18, Math.PI), paint);
      lip.rotation.y = Math.PI / 2;
      lip.position.set(side * (halfW + 0.010), 0.365, z);
      lip.castShadow = true;
      body.add(lip);
      const recess = new THREE.Mesh(new THREE.TorusGeometry(0.462, 0.034, 5, 16, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.95, metalness: 0.0 }));
      recess.rotation.y = Math.PI / 2;
      recess.position.set(side * (halfW - 0.070), 0.365, z);
      body.add(recess);
    }
    // The mirrors sit on the beltline, not the roof: they were being caught by the greenhouse scale
    // and squashed onto the shoulder as bare red boxes. They are excluded now, and they have an arm
    // so they read as mirrors rather than as a cuboid floating beside the car.
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.035, 0.035), charcoal);
    arm.position.set(side * 0.90, 0.965, 0.60);
    arm.userData.noGreenhouse = true;
    body.add(arm);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.085, 0.11), paint);
    mirror.position.set(side * 0.965, 0.985, 0.60);
    mirror.userData.noGreenhouse = true;
    body.add(mirror);
    const mirrorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.055, 0.085), chrome);
    mirrorGlass.position.set(side * 0.885, 0.985, 0.60);
    mirrorGlass.userData.noGreenhouse = true;
    body.add(mirrorGlass);
  }
  // The underbody slab was 1.70 m wide and 3.90 m long at y 0.19, which is level with the sill: from
  // the side it showed as a black plank running the length of the car and past both wheels. It only
  // has to close the gap between the sills, so it is narrower and tucked up inside them.
  const under = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.05, 3.3), new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 1 }));
  under.position.y = 0.225;
  body.add(under);

  // ---- wheels
  const wheels = [];
  // Track 0.80 with a 0.33 m tyre put the outer face at 0.965 against a flank that reaches 1.04 at the rear
  // wheel, so the body covered the tyre from every angle behind the axle - the car looked like it had no rear
  // wheels at all in a three-quarter. 0.88 puts the tyre flush with the widest point of the body.
  const WB = 1.38, TRACK = 0.88;
  const positions = [
    { x: -TRACK, z: WB, front: true }, { x: TRACK, z: WB, front: true },
    { x: -TRACK, z: -WB, front: false }, { x: TRACK, z: -WB, front: false },
  ];
  for (const p of positions) {
    const pivot = new THREE.Group();
    pivot.position.set(p.x, 0.40, p.z);
    const w = makeWheel(0.40, 0.33);
    // The rim face is built on +x in local space, so this rotation decides which way the wheel
    // looks. It was inverted: both rims faced into the car, which is why the wheels read as two
    // black blobs from the side and from the chase camera.
    w.rotation.y = p.x < 0 ? Math.PI : 0;
    pivot.add(w);
    root.add(pivot);
    wheels.push({ pivot, wheel: w, front: p.front, side: Math.sign(p.x), baseY: 0.40 });
    // Arch liner. Without an inner surface the wheel sat in a black hole: the cut had no wall for
    // the light to fall on. An open tube 40 mm outside the tyre gives the arch a surface.
    // A liner is never visible from outside the car. The first one was r 0.44 and 0.34 wide, which
    // stood proud of the bodywork and read as a fender flare from another kit. It now fits inside
    // the arch opening (r 0.425, 0.26 wide) and sits inboard, so only the sliver in the gap between
    // tyre and body shows, at a value closer to the arch shadow than to grey.
    const liner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.425, 0.425, 0.26, 18, 1, true),
      // 0x121417 was darker than the body's own shadow, so the well rendered as a void with no
      // surface in it. 0x2a2d33 plus a little emissive stands in for the ambient that does not
      // reach inside the arch, so the well reads as a surface in shadow with a gradient across it.
      new THREE.MeshStandardMaterial({ color: 0x2a2d33, emissive: 0x14161a, emissiveIntensity: 1.0,
        roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide }));
    liner.rotation.z = Math.PI / 2;
    // The liner used to sit 0.975 of the track out, which was just inside the tyre when the track was
    // 0.80. At 0.88 that put the tube inside the tyre itself, and its open end showed past the tyre face
    // as a black flap over the arch. It is the arch's inner wall now, just inboard of the tyre's inner face.
    liner.position.set(p.x - Math.sign(p.x) * 0.295, 0.40, p.z);
    body.add(liner);
  }

  // ---- shut lines. The body had no panel breaks at all: one surface from the tail light to the
  // nose, which is what makes it read as an inflated shape rather than bodywork. A shut line is a
  // thin recessed groove, so these are near-black strips sitting 4 mm proud of the panel, thin
  // enough to read as a gap and not as a stripe. Door outline now; boot lid next.
  {
    const gapMat = new THREE.MeshStandardMaterial({ color: 0x1a0a0c, roughness: 0.9, metalness: 0.0 });
    const strip = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), gapMat);
      m.position.set(x, y, z);
      body.add(m);
    };
    for (const side of [-1, 1]) {
      // door front and rear edges, full height of the door
      for (const z of [0.92, -0.92]) {
        const hw = halfWidthAt(z);
        strip(0.010, 0.62, 0.026, side * (hw - 0.004), 0.615, z);
      }
      // the top edge, following the shoulder in six segments
      const z0 = 0.92, z1 = -0.92, N = 6;
      for (let i = 0; i < N; i++) {
        const za = z0 + (z1 - z0) * (i / N), zb = z0 + (z1 - z0) * ((i + 1) / N);
        const zm = (za + zb) / 2, len = Math.abs(zb - za) + 0.012;
        const hw = halfWidthAt(zm);
        strip(0.010, 0.026, len, side * (hw - 0.004), 0.925, zm);
      }
    }
  }

  // ---- boot lid shut lines. Same groove treatment as the doors, following the deck: the sides run
  // from the backlight base (z -1.98) to the tail edge, at the deck's own width and height, so the
  // groove sits on the surface instead of floating above or sinking into it.
  {
    const gapMat = new THREE.MeshStandardMaterial({ color: 0x1a0a0c, roughness: 0.9, metalness: 0.0 });
    const zA = -1.99, zB = -2.31, N = 4;
    for (const side of [-1, 1]) {
      for (let i = 0; i < N; i++) {
        const za = zA + (zB - zA) * (i / N), zb = zA + (zB - zA) * ((i + 1) / N);
        const zm = (za + zb) / 2, len = Math.abs(zb - za) + 0.012;
        const hw = halfWidthAt(zm) - 0.075;
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.020, len), gapMat);
        m.position.set(side * hw, heightAt(zm) + 0.002, zm);
        body.add(m);
      }
    }
    // trailing edge, across the deck just in front of the tail panel
    const hwT = halfWidthAt(-2.30) - 0.075;
    const m = new THREE.Mesh(new THREE.BoxGeometry(hwT * 2, 0.020, 0.010), gapMat);
    m.position.set(0, heightAt(-2.30) + 0.002, -2.30);
    body.add(m);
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
    map: contactShadowTexture(), transparent: true, opacity: 0.88,
    depthWrite: false, color: 0x000000,
    // -6 units of polygon offset pulled this decal far enough toward the camera that it drew over the
    // car's own lower panels on a banked road, which reads as a torn black flap under the bumper.
    // The plane is also cut to just past the body: 6.2 m long on a 4.5 m car left 0.85 m of it
    // sticking out at each end.
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  // The road carries a 0.07 m crown (track.js), so a decal 0.05 m above the car origin sat BELOW the
  // tarmac and never drew at all: that is why the car had no contact shadow at 1280. Everything here
  // now clears the crown with margin.
  // 2.9 x 5.4 on a body 2.08 x 4.52 stood 0.41 m proud each side and 0.44 m at each end, and in a low
  // three-quarter it read as a flat black plate sticking out past the bodywork - the same defect class
  // as the splitter and the tyres outside the body. Cut to 2.20 x 4.70.
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.75, 5.75), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.088;
  shadow.renderOrder = 3;
  shadow.frustumCulled = false;
  root.add(shadow);

  // Contact patches under each tyre. The body decal alone left the wheels looking placed on the
  // road rather than pressing into it: at 1280 the car read as a model on a table.
  const patchTex = (() => {
    const S = 64, cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const cx = cv.getContext('2d');
    const g2 = cx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g2.addColorStop(0.0, 'rgba(0,0,0,0.72)');
    g2.addColorStop(0.55, 'rgba(0,0,0,0.30)');
    g2.addColorStop(1.0, 'rgba(0,0,0,0)');
    cx.fillStyle = g2; cx.fillRect(0, 0, S, S);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  for (const p of positions) {
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.15),
      new THREE.MeshBasicMaterial({ map: patchTex, transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(p.x, 0.082, p.z);
    patch.renderOrder = 4;
    patch.frustumCulled = false;
    root.add(patch);
  }
  // ---- greenhouse height. Measured against a 488-class reference: length 4.57 m, height 1.21 m,
  // length/height 3.78. This car is 4.82 m long with its roof at 1.58 m = 3.05, so the cabin is
  // roughly a quarter too tall, which is what reads as a black plate sitting on top of the body.
  // Every part that lives above the beltline is scaled about the beltline itself, so the waist
  // stays where the body loft puts it and only the glasshouse gets shorter. 0.41 was solved from
  // the measurement, not guessed: the tallest greenhouse part sat at 1.82 m, and the target roof is
  // 1.30 m, so K = (1.30 - 0.94) / (1.82 - 0.94) = 0.41. At 0.56 the roof measured 1.43 and
  // length/height came out 3.38 against the reference 3.78.
  body.updateMatrixWorld(true);
  const BELT = 0.94, GH_K = 0.41;
  const greenhouse = new THREE.Group();
  const _bb = new THREE.Box3();
  for (const o of [...body.children]) {
    if (o === greenhouse) continue;
    _bb.setFromObject(o);
    // Only parts that live ENTIRELY above the belt move. A part that crosses the beltline (rocker,
    // skirt, crease) would be lifted off the body by the scale, which put a floating black slab
    // along the flank on the first attempt.
    if (o.userData && o.userData.noGreenhouse) continue;   // beltline parts, see B-pillar and mirrors
    if (!isFinite(_bb.min.y) || _bb.min.y < 0.90 || _bb.max.y <= 1.02) continue;
    greenhouse.add(o);                       // keeps its local position
  }
  greenhouse.scale.y = GH_K;
  greenhouse.position.y = BELT * (1 - GH_K);
  body.add(greenhouse);

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  shadow.castShadow = false;
  shadow.receiveShadow = false;
  return { root, body, wheels, beams, shadow, greenhouse, materials: { paint, glass, tail: tailMat, head: headMat } };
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
    // Matches the model's wheel radius. The visual wheels went from 0.36 to 0.40, and the physics
    // radius is what sets ride height: leaving it at 0.34 would have sunk the car 60 mm into the road
    // and dropped every wheel centre below the arch.
    this.wheelR = 0.40;
    // 1.42 gives 1.96 g at the 95th percentile and 2.65 g at the peak, roughly twice a road car on road
    // tyres (1.0-1.3 g). The grip pass targets 1.15-1.35 g, but at 1.20 the car runs wide and wedges at
    // 0.945-0.99 and never finishes a lap, so the live value stays until that corner is fixed. The
    // reverse gear and the standstill fixes are independent of this number and stay.
    this.muBase = opts.mu ?? 1.20;
    this.tcs = opts.tcs ?? 0.85;
    this.stability = opts.stability ?? 0.65;
    this.downforce = 1.35; // ClA
    this.drag = 0.78;      // CdA
    this.draft = 1;        // slipstream factor, 1 in clear air; set each step by the field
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
    // A neutral surface from construction, not null. Every reader of p.surface - effects, the audio mix,
    // the HUD - assumed it was filled in by a physics step, and the first frame of the loop is drawn
    // before any step runs, so the game threw "Cannot read properties of null (reading 'onRoad')" at
    // boot and printed the fatal box over whatever was on screen. Guarding each reader was the wrong
    // fix; the object simply exists from the start and the first step overwrites it.
    this.surface = { index: 0, lateral: 0, half: 1, onRoad: true, onKerb: false, onApron: false, onGravel: false };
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
    // Slipstream: draft is set by the field each step (1 = clear air). A car tucked in behind another has
    // less air to push, which is the physical reason a genuinely faster car can close and pass on a
    // straight instead of stalling behind a wall.
    const dragF = 0.5 * 1.2 * this.drag * v2 * (this.draft ?? 1);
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
    // The off-road resistance term is NOT capped at mu*N, and a cap was tried and reverted on 23 Dec: with
    // it the wall rate went 4.8 -> 9.9%, because a car that runs wide keeps its speed, carries it to the
    // barrier and hits it instead of stopping in the grass. The 20-43 kN term is a real violation of the
    // friction circle and it is still here, deliberately, with the measurement in BUILD_LOG.
    const fxTotal = fxF + fxR - Math.sign(this.vLong) * (dragF + rollF + (surf.onRoad ? 0 : (surf.onGravel ? 2400 : 1400) * Math.min(1, absLong / 10) + 12 * v2));
    const fyTotal = FyF * Math.cos(this.steer) + FyR;
    // INSTRUMENT ONLY - no behaviour. The forces actually applied this step, so a harness can check
    // them against mu times the normal load instead of trusting the algebra. dbgF.wall is set by the
    // barrier block below; dbgF.res by the off-track recovery. Nothing in the physics reads these.
    this.dbgF = { fy: fyTotal, fx: fxTotal, gripTot: gripF + gripR, muMul, wall: 0, res: 0 };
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
      // BEYOND THE PEAK, and only there. The clamp above stops growing at 0.45 rad, so a deep slide has
      // nothing left pulling it back - 20% of lock at 90 km/h ended in 1.4 rad of slip. A raised ceiling
      // over the whole range was tried first (session 22g) and it loaded every car in every corner: KITE,
      // the cleanest car on the grid at 2.8% off-road, went to 14.4%. This term does not exist below 0.28
      // rad of body slip - the tyre peaks at 0.22, so below that the tyre is already generating more grip
      // the more it is asked for and assistance would be fighting a car that is doing fine - so a clean
      // corner is untouched by construction, not by tuning.
      const over = Math.max(0, Math.abs(this.slipAngle) - 0.28);
      if (this.digitalSteer && over > 0) Mz -= Math.sign(this.slipAngle) * 2.0 * Math.tanh(over * 1.1) * (2600 + 2400 * slow) * this.stability;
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
    // the clamp follows the drawn rail (track.wallGapPos/Neg): 1.95 m where there is a barrier to hit,
    // 6.0 m where the ground is drivable. A wall the player cannot see is a bug, not a mistake.
    const lat = surf.lateral;
    const wg = this.track.wallGapPos ? (lat > 0 ? this.track.wallGapPos[surf.index] : this.track.wallGapNeg[surf.index]) : 1.95;
    const limit = half + wg;
    if (Math.abs(lat) > limit && Math.abs(lat) < 60) {
      if (this.dbgF) this.dbgF.wall = 1;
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
        // The tangential scrub used to be `t * 0.82` PER FRAME: 0.82^60 per second, which is a total
        // stop. A car held against the rail with the throttle down could never build speed along it,
        // so it sat at 0 m/s regenerating a little velocity and losing 18% of it sixty times a
        // second - the stuck field. It is a deceleration now, in m/s^2, so it does not depend on
        // frame rate and a car at full throttle can still crawl along the rail and clear the corner.
        const vt = Math.hypot(tx, tz);
        const vt2 = Math.max(0, vt - 5.0 * dt);
        const k2 = vt > 1e-4 ? vt2 / vt : 0;
        const txs = tx * k2, tzs = tz * k2;
        const newN = -0.35 * dot;
        // friction along the barrier is a DECELERATION, not a per-frame multiplier: the
        // previous 0.82-per-frame is 0.82^60 per second, which brought the car to 2 km/h and
        // made a scrape read as a crash (measured at 95.9% of the lap, session 19g).
        const nx = txs + tnx * sgn * newN;
        const nz = tzs + tnz * sgn * newN;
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
      // The barrier holds the car on the road plane, so it is on the ground by definition. Without
      // this the car stayed flagged airborne: the airborne landing test compares y against the
      // ground height at the car's position, the wall clamp holds y at the banked barrier height,
      // and when the barrier plane sits above that ground the car never lands. Airborne means
      // grip = 0, so the drive force was zero - the recovery log caught it at rpm 950 (idle),
      // 0.0 m/s, throttle 0.55, air true, at the barrier line on a near-straight.
      this.airborne = false;
      this.yVel = 0;
      // These two were applied every frame the car was outside the barrier line, not just when it
      // was pressing into it: vLat *= 0.86 at 60 fps is 0.86^60 per second, so a car beyond the
      // line could not build any lateral speed at all - including the lateral speed needed to
      // drive back onto the road. Equilibrium was about 0.14 m/s, which is 8 m a minute, so the
      // AI progress watchdog fired every 2.5 s and teleported it. That is the stuck field: not a
      // corner, not contact, not resistance. Only scrub the velocity that is pressing outward.
      const pressingIn = (fwd.x * this.vLong + right.x * this.vLat) * tnx * Math.sign(lat)
        + (fwd.z * this.vLong + right.z * this.vLat) * tnz * Math.sign(lat);
      if (pressingIn > 0) {
        this.vLat *= Math.pow(0.86, dt * 60);
        this.vLong *= Math.pow(0.995, dt * 60);
      }
    }

    // A car outside the barrier line that has stopped must be on the ground. It cannot be airborne
    // and stationary at the same time, and airborne means grip 0 means no drive force: that is how
    // cars were sitting at 0 m/s with the throttle down (recovery log: air true, rpm 950, thr 0.55).
    // The wall clamp only fires strictly beyond the limit, so a car resting exactly on the line was
    // never grounded by it.
    if (Math.abs(surf.lateral) > half + 1.4 && Math.abs(this.vLong) < 2 && Math.abs(this.vLat) < 2) {
      this.airborne = false;
      this.yVel = 0;
      this.y = Math.min(this.y, groundY + this.wheelR + 0.02);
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
        if (this.dbgF) this.dbgF.res = 1;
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
    this.model.materials.head.emissiveIntensity = on ? 1.6 : 0.5;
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
      this.model.shadow.position.y = 0.088;
      this.model.shadow.material.opacity = 0.85 * (1 - air * 0.75);
      this.model.shadow.visible = !p.airborne;
    }
  }
}
