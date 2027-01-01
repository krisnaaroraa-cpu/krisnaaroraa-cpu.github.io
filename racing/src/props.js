// Scenery: forest, rocks, the festival at the start line, the summit shrine,
// roadside furniture and the waterfall under the viaduct.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, fbm, noise2, mulberry32, TAU } from './util.js';
import { textTexture, rockTexture, concreteTexture, checkerTexture } from './textures.js';

const dummy = new THREE.Object3D();
const col = new THREE.Color();

function groundSlope(track, x, z) {
  const h = track.sampledGround(x, z);
  const hx = track.sampledGround(x + 2, z), hz = track.sampledGround(x, z + 2);
  return Math.hypot((hx - h) / 2, (hz - h) / 2);
}

function makeConifer() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.28, 3.2, 6),
    new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.95 })
  );
  trunk.position.y = 1.6;
  g.add(trunk);
  const needle = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x2a3620, emissiveIntensity: 1 });
  for (let i = 0; i < 3; i++) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(2.6 - i * 0.6, 3.4 - i * 0.5, 7), needle);
    c.position.y = 3.4 + i * 1.9;
    c.rotation.y = i * 0.7;
    g.add(c);
  }
  return g;
}

function makeBroadleaf() {
  const g = new THREE.Group();
  // A pole with a ball on top is not a broadleaf. The trunk was 0.18-0.34 m across and 3.4 m tall with the
  // canopy starting at 3.85 m, so every tree in the build read as a thin mast with a gap under the crown.
  // Thicker at the base, shorter, and the canopy brought down to meet it.
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.30, 0.52, 2.6, 7),
    new THREE.MeshStandardMaterial({ color: 0x4b3a2a, roughness: 0.95 })
  );
  trunk.position.y = 1.3;
  g.add(trunk);
  // A CROWN WITH A SILHOUETTE, not four balls. The old tree was a 3.4 m trunk nobody could see at speed and
  // four icosahedron blobs of radius 1.6-2.5 all centred within a metre of the axis, so at 1280 the tree read
  // as a green disc with no trunk and no volume (measured 25 Dec: the crown colour is white with a green
  // emissive 0x33461f, which is why every colour change to the scrub never touched them). Seven lobes now:
  // wider than they are tall, pushed out from the axis so the outline is lumpy rather than circular, and two
  // of them sit lower to fill the gap between trunk and crown. The emissive is cut to a dark moss so the
  // shading has something to work with - the bright green was the emissive floor, not the tint.
  const leafMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x131d0d, emissiveIntensity: 1, vertexColors: true });
  // A crown that is one value from top to bottom reads as a stamp however lumpy its outline is. Each lobe
  // carries a vertical gradient - dark under the mass where the sky does not reach, light on the top where it
  // does - so a tree has a lit crown and a shaded underside at any distance.
  const crownGradient = (geo) => {
    const pos = geo.attributes.position;
    const c = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const v = 0.52 + 0.48 * smoothstep(-0.95, 0.95, y);
      c[i * 3] = v; c[i * 3 + 1] = v; c[i * 3 + 2] = v;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return geo;
  };
  const blobs = [
    [0.0, 4.05, 0.0, 1.85, 1.30, 1.20, 1.0],     // main mass
    [1.45, 3.55, 0.45, 1.30, 0.90, 1.05, 0.35],  // right
    [-1.35, 3.75, -0.5, 1.25, 0.85, 1.0, -0.4],  // left
    [0.35, 5.05, -0.35, 1.05, 0.85, 0.95, 0.9],  // top
    [-0.6, 3.15, 0.9, 1.0, 0.75, 0.85, 1.6],     // front low
    [0.95, 2.85, -0.9, 0.95, 0.70, 0.9, -1.2],   // back low
    [-0.15, 4.65, 0.95, 0.85, 0.65, 0.75, 0.2],  // front top
  ];
  for (const [x, y, z, sx, sy, sz, rot] of blobs) {
    const m = new THREE.Mesh(crownGradient(new THREE.IcosahedronGeometry(1, 1)), leafMat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(rot * 0.6, rot * 1.7, rot * 0.4);
    g.add(m);
  }
  return g;
}

function makePalm() {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x9a8368 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.3, 7.5, 6), trunkMat);
  trunk.position.y = 3.75;
  trunk.rotation.z = 0.08;
  g.add(trunk);
  const frondMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    const frond = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9, 3, 1), frondMat);
    const pos = frond.geometry.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v);
      pos.setY(v, pos.getY(v) - Math.pow(Math.abs(x) / 1.8, 2) * 1.1);
      pos.setZ(v, Math.pow(Math.abs(x) / 1.8, 2) * 0.2);
    }
    frond.geometry.computeVertexNormals();
    frond.position.set(Math.cos(a) * 1.5, 7.4, Math.sin(a) * 1.5);
    frond.rotation.set(-0.25, -a, 0.1);
    g.add(frond);
  }
  return g;
}

export class Props {
  constructor(track, scene, opts = {}) {
    this.track = track;
    this.scene = scene;
    this.density = opts.density ?? 1;
    this.group = new THREE.Group();
    this.group.name = 'props';
    this.time = 0;
    this.animated = [];
    scene.add(this.group);
    this._forest();
    this._scrub();
    this._roadTrees();
    this._farForest();
    this._rocks();
    this._roadside();
    this._festival();
    this._summitShrine();
    this._waterfall();
  }

  _place(mesh, x, z, scale = 1, rotY = 0, sink = 0) {
    const y = this.track.sampledGround(x, z);
    mesh.position.set(x, y - sink, z);
    mesh.scale.setScalar(scale);
    mesh.rotation.y = rotY;
    return mesh;
  }

  _forest() {
    const track = this.track;
    const rnd = mulberry32(4242);
    const barkLo = new THREE.Color(0x6d5640), barkHi = new THREE.Color(0xa89070);
    const barkCol = new THREE.Color();
    const b = track.bbox;
    const species = [
      { make: makeConifer, count: Math.round(1500 * this.density), maxAlt: 200, minAlt: -20, size: [0.45, 1.3], height: 8.4, tint: [0x3d5132, 0x74854f] },
      { make: makeBroadleaf, count: Math.round(1200 * this.density), maxAlt: 200, minAlt: -20, size: [0.5, 1.2], height: 7.0, tint: [0x46583a, 0x7b8a58] },
      { make: makePalm, count: Math.round(260 * this.density), maxAlt: 40, minAlt: -40, size: [0.55, 1.2], height: 8.0, tint: [0x4a5a3c, 0x7d8a62] },
    ];
    for (const sp of species) {
      const proto = sp.make();
      const meshes = [];
      proto.traverse((o) => { if (o.isMesh) meshes.push(o); });
      const inst = [];
      for (const m of meshes) {
        const im = new THREE.InstancedMesh(m.geometry, m.material, sp.count);
        im.castShadow = true;
        im.receiveShadow = true;
        im.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(sp.count * 3), 3);
        inst.push({ mesh: im, base: m.position.clone(), proto: m, isTrunk: (m.material.color.getHex() === 0x4b3a2a || m.material.color.getHex() === 0x4a3a2c) });
      }
      let placed = 0, tries = 0;
      // The opening shot swings the camera off the car's centreline, and at 1.5 s a single conifer
      // 10 m away filled the right half of a 1280 frame. The start area is kept clear of forest.
      const sx = track.px[track.startIndex], sz = track.pz[track.startIndex];
      while (placed < sp.count && tries < sp.count * 30) {
        tries++;
        const x = lerp(b.minX - 380, b.maxX + 380, rnd());
        const z = lerp(b.minZ - 380, b.maxZ + 380, rnd());
        if (Math.hypot(x - sx, z - sz) < 26) continue;
        const n = track.nearestCoarse(x, z);
        if (n.distance < 9) continue;
        const h = track.sampledGround(x, z);
        if (h < sp.minAlt || h > sp.maxAlt) continue;
        if (groundSlope(track, x, z) > 0.85) continue;
        // forest clumps
        const dens = fbm(x * 0.006, z * 0.006, 3);
        if (rnd() > dens * 1.35) continue;
        if (track.viaduct[n.index] > 0.2 && n.distance < 60) continue;
        let s0 = lerp(sp.size[0], sp.size[1], rnd());
        // A tree that crosses the frame edge from inside a car is wrong at any speed, and it would keep
        // happening at other corners if the rule lived in one placement, so it lives in the generator.
        // Two rules, both from the camera rather than from taste:
        //   1. the top size class never stands inside 30 m of the centreline;
        //   2. no tree is scaled to cross the frame. The chase camera sits 3.05 m up with a 58 deg
        //      vertical field at rest, so a tree whose crown rises more than tan(29 deg) * distance
        //      above the eye fills the frame vertically. Capping the scale keeps the crown inside it,
        //      at every corner, for every species, without punching holes in the forest.
        if (n.distance < 30 && s0 > 0.85) continue;
        const carDist = Math.max(n.distance - 7, 1);
        const maxS = (0.554 * carDist + 3.05) / sp.height;
        if (s0 > maxS) s0 = maxS;
        if (s0 < 0.45) continue;
        const s = s0;
        const rot = rnd() * TAU;
        // instance tints are LINEAR multipliers: these hex values are sRGB, and used raw they made
        // tree albedo about eight times the grass around them, which is why the trees were the
        // brightest thing in every frame
        col.setHex(sp.tint[0]).lerp(new THREE.Color(sp.tint[1]), rnd());
        col.setRGB(Math.pow(col.r, 2.2), Math.pow(col.g, 2.2), Math.pow(col.b, 2.2));
        for (const { mesh, base, isTrunk } of inst) {
          dummy.position.set(x + base.x * s, h + base.y * s, z + base.z * s);
          dummy.rotation.set(0, rot, 0);
          dummy.scale.setScalar(s);
          dummy.updateMatrix();
          mesh.setMatrixAt(placed, dummy.matrix);
          // A trunk is not a leaf: tinting it with the foliage colour multiplies 0x4b3a2a down to black, so
          // every forest trunk rendered as a black post. Bark keeps its own value, varied per tree.
          mesh.setColorAt(placed, isTrunk ? barkCol.copy(barkLo).lerp(barkHi, rnd()) : col);
        }
        placed++;
      }
      for (const { mesh } of inst) {
        mesh.count = placed;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        this.group.add(mesh);
      }
    }
  }


  // Contact shadows. The renderer has no occlusion, and the sun's shadow camera covers only 90 m around the
  // car, so a tree further out stands on the hillside with nothing under it. One instanced radial-gradient
  // quad per trunk, laid on the ground, is the cheap depth cue. It is named so a capture can assert that it is
  // actually in the scene at the right height before anyone argues about whether it is strong enough.
  _blobShadows(entries, name = 'contactShadows', opacity = 1.0) {
    if (!entries.length) return;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g2 = c.getContext('2d');
    const grd = g2.createRadialGradient(32, 32, 2, 32, 32, 31);
    grd.addColorStop(0, 'rgba(0,0,0,0.80)');
    grd.addColorStop(0.5, 'rgba(0,0,0,0.42)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g2.fillStyle = grd;
    g2.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, opacity,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, entries.length);
    im.name = name;
    im.receiveShadow = false;
    im.castShadow = false;
    im.frustumCulled = false;
    im.renderOrder = 1;
    const d = new THREE.Object3D();
    const up = new THREE.Vector3(0, 0, 1);
    entries.forEach(([x, y, z, r], i) => {
      const e = 1.2;
      const hx = this.track.sampledGround(x + e, z) - this.track.sampledGround(x - e, z);
      const hz = this.track.sampledGround(x, z + e) - this.track.sampledGround(x, z - e);
      const nrm = new THREE.Vector3(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
      d.position.set(x, y + 0.06, z);
      d.quaternion.setFromUnitVectors(up, nrm);
      d.rotateZ(i * 2.399);
      d.scale.set(r * 2, r * 2, 1);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    this.group.add(im);
  }

  // Far forest. The forest is placed inside the track bbox and the far field starts 150 m beyond it, so the
  // mountains never got a single tree - a smooth dome with nothing on it. Cheap cones: two proportions, placed on
  // the far terrain below a treeline, density falling off as the ground rises so the tree line is a thinning
  // boundary rather than a scatter that stops where the loop ran out of tries.
  _farForest() {
    const track = this.track;
    const farShadows = [];
    const rnd = mulberry32(31337);
    const b = track.bbox;
    const TREELINE = 118;
    // A flat altitude limit fades the forest out in the middle of the frame. A treeline is a boundary the eye
    // can follow, and what makes it a boundary is that it is lower on the face the sun does not reach: aspect,
    // with altitude, not altitude with a tweak on top. Take the sun's own direction from the light rather than
    // hard-coding an azimuth, so the limit follows the preset.
    let sunX = 0, sunZ = -1;
    if (this.scene) {
      const light = this.scene.getObjectByProperty('isDirectionalLight', true);
      if (light) {
        const v = light.position.clone().normalize();
        const h = Math.hypot(v.x, v.z) || 1;
        sunX = v.x / h; sunZ = v.z / h;
      }
    }
    const treelineAt = (x, z) => {
      const e = 4;
      const gx = this.track.sampledGround(x + e, z) - this.track.sampledGround(x - e, z);
      const gz = this.track.sampledGround(x, z + e) - this.track.sampledGround(x, z - e);
      const g = Math.hypot(gx, gz);
      if (g < 1e-3) return TREELINE;
      // downhill is the direction the face looks; a face tilted toward the sun is warmer and carries trees higher
      const dot = (-gx / g) * sunX + (-gz / g) * sunZ;
      return TREELINE - 30 * clamp(-dot, 0, 1) + 12 * clamp(dot, 0, 1);
    };
    // THREE SILHOUETTES, not one cone at many sizes. Main's read, 27 Dec: repetition reads as generated faster
    // than anything else in the frame, and from the road this hillside is a sea of identical spires. Each kind is
    // its own instanced mesh and a stand carries one kind, chosen by a second low-frequency mask so the hill
    // reads as bands of different forest rather than as a scatter of individuals.
    const geoSpire = new THREE.ConeGeometry(1, 1, 5);
    geoSpire.translate(0, 0.5, 0);
    const geoConifer = new THREE.ConeGeometry(1, 1, 6);
    geoConifer.translate(0, 0.5, 0);
    const geoRound = new THREE.IcosahedronGeometry(1, 0);
    geoRound.translate(0, 0.86, 0);          // a broadleaf crown sits ON a short trunk, not on the ground
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const count = 7800;
    const kinds = [geoConifer, geoRound, geoSpire].map((g) => {
      const m = new THREE.InstancedMesh(g, mat, count);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
      m.castShadow = false;
      m.receiveShadow = false;
      return { im: m, n: 0 };
    });
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    // Far trees at 0x2c3a26 rendered as near-black specks on the slope: with the noon fog down there is no
    // haze left to lift them, and a cone's shaded side at that value reads as dirt on the lens rather than a
    // tree. The floor is lifted; the range keeps the stand's tonal spread.
    const lo = new THREE.Color(0x3e4f33), hi = new THREE.Color(0x5c6f46);
    const clumps = [];
    let placed = 0, tries = 0;
    // CLUMPS, not a sprinkle. Main, 30 Dec: "clump far trees 3-8 with size variation". Placing trees one at a
    // time inside a stand mask still gives Poisson spacing inside the stand, and at 300 m the eye reads that as
    // an even dot field with a soft edge, not as forest. So the unit of placement is a clump: a centre is gated
    // exactly as a tree used to be, then 3-8 trees are dropped in a disc around it at a shared size with a
    // small spread. The clump outline becomes the silhouette the eye reads, and the gaps between clumps are
    // real gaps rather than thinner dots.
    while (placed < count && tries < count * 40) {
      tries++;
      const cx = lerp(b.minX - 900, b.maxX + 900, rnd());
      const cz = lerp(b.minZ - 900, b.maxZ + 900, rnd());
      const n = track.nearestCoarse(cx, cz);
      if (n.distance < 130) continue;
      const ch = track.sampledGround(cx, cz);
      const TL = treelineAt(cx, cz);
      if (ch > TL) continue;
      const p = 1 - smoothstep(TL - 34, TL, ch);
      // Stands, not singles: a low-frequency mask puts most clumps in a minority of the area, so the mountain
      // carries bands of forest with open ground between them.
      const stand = fbm(cx * 0.0028 + 21.7, cz * 0.0028 - 13.4, 3);
      const inStand = smoothstep(0.42, 0.56, stand);
      // Clumping packs members on top of each other, so the same budget covers less ground than a sprinkle did:
      // 0.06/0.94 at 6400 trees left the stands reading thin. The open-ground floor is what makes a stand a stand,
      // so it stays; the count carries the extra cover.
      if (rnd() > (0.06 + 0.94 * inStand) * p) continue;
      const narrow = stand > 0.52;
      // Which forest this stand is. Conifer and spire are both conifers of different habit; the round one is
      // broadleaf, which mixes with conifer on a real hillside at this altitude.
      const typeMask = fbm(cx * 0.0016 + 91.3, cz * 0.0016 - 47.2, 2);
      const kind = typeMask < 0.44 ? 0 : (typeMask < 0.74 ? 1 : 2);
      const clumpTall = 6 + Math.pow(rnd(), 1.6) * 16;
      // Clump radius tied to the clump's own height: a fixed 3-9 m disc around a 20 m tree buries every
      // member inside the crown of the next, so five trees read as one blob. A radius that scales with the
      // stand spreads the members into a group whose outline is still one shape from 300 m.
      const clumpR = clumpTall * (0.30 + rnd() * 0.55);
      const members = 3 + Math.floor(rnd() * 6);          // 3..8
      clumps.push({ x: cx, z: cz, h: ch, tall: clumpTall, kind });
      // A SATELLITE at about half a clump height, so a stand is a chain of masses rather than one lump every
      // few tens of metres. Main, 30 Dec: bridges only fire when two clumps are already within reach, and the
      // spacing inside a stand is what makes the slope a field of islands. The satellite carries canopy mass
      // and shade only - no trees - so the 7800 tree budget and the tree silhouette read are untouched.
      // TWO satellites, closer in. One satellite at 0.32-0.56 turned single lumps into pairs and threes, and main's
      // read after that pass was still "groups with open grass between them". The stand has to be a continuous
      // chain, so each clump now gets up to two satellites at 0.26-0.60, which packs the same tree budget into a
      // band. Mass and shade only - no trees.
      for (let sat = 0; sat < 2; sat++) {
        if (rnd() > 0.85) continue;
        const sa = rnd() * TAU, sd = clumpTall * (0.26 + rnd() * 0.34);
        const sx = cx + Math.cos(sa) * sd, sz = cz + Math.sin(sa) * sd;
        const sh = track.sampledGround(sx, sz);
        if (sh <= TL) clumps.push({ x: sx, z: sz, h: sh, tall: clumpTall * (0.78 + rnd() * 0.3), kind });
      }
      for (let m = 0; m < members && placed < count; m++) {
        const ang = rnd() * TAU, rad = clumpR * Math.sqrt(rnd());
        const x = cx + Math.cos(ang) * rad;
        const z = cz + Math.sin(ang) * rad;
        const h = track.sampledGround(x, z);
        if (h > TL) continue;
        // Size variation inside a clump is a fraction of the clump's own size, so the clump keeps a readable
        // scale at distance instead of averaging out to a uniform field.
        const tall = clumpTall * (0.78 + rnd() * 0.44);
        let wide = tall * (narrow ? 0.17 + rnd() * 0.05 : 0.30 + rnd() * 0.09);
        let high = tall;
        if (kind === 1) { wide = tall * (0.30 + rnd() * 0.10); high = tall * (0.62 + rnd() * 0.14); }
        if (kind === 2) { wide = tall * (0.12 + rnd() * 0.035); high = tall * (1.02 + rnd() * 0.16); }
        dummy.position.set(x, h - 0.4, z);
        dummy.rotation.set(0, rnd() * TAU, 0);
        dummy.scale.set(wide, high, wide);
        dummy.updateMatrix();
        const k = kinds[kind];
        k.im.setMatrixAt(k.n, dummy.matrix);
        col.copy(lo).lerp(hi, rnd());
        k.im.setColorAt(k.n, col);
        k.n++;
        farShadows.push([x, h - 0.4, z, wide * 0.62]);
        placed++;
      }
    }
    // CANOPY MASS, not more trees. Main, 30 Dec: at 300-800 m a tree is a few pixels, so what reads there is
    // the mass of the canopy - big overlapping blobs of two or three sizes with the ground going dark under
    // them - not individuals. Adding trees cannot buy that: the budget stays where it is and the sprinkle stays
    // a sprinkle. Each clump gets two or three low-poly blobs sized from its own height, squashed, sunk into
    // the crowns so the clump's outline becomes one shape, in a darker green than the trees so the mass reads
    // as depth under the lit tops rather than as a bigger tree.
    // Detail 1, not 0: a 20-face icosahedron is a faceted lump whose silhouette reads as a boulder at 400 m.
    // 80 faces keeps the low-poly language but gives the mass a rounded outline, which is what makes it read
    // as canopy rather than as rock.
    const geoMass = new THREE.IcosahedronGeometry(1, 1);
    const massMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const massCount = Math.min(count * 2, clumps.length * 5);
    const mass = new THREE.InstancedMesh(geoMass, massMat, massCount);
    mass.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(massCount * 3), 3);
    mass.castShadow = false;
    mass.receiveShadow = false;
    // The first pass at 0x24361d/0x3b5329 read as dark pancakes lying on the slope, not as canopy: too dark
    // against the lit cones and squashed too flat. The mass sits in the same green family as the trees,
    // only a step below them, and stands up enough to have a lit top and a shaded side of its own.
    const massLo = new THREE.Color(0x33482a), massHi = new THREE.Color(0x4a6234);
    const massShadows = [];
    let mn = 0;
    for (const c of clumps) {
      if (mn >= massCount) break;
      const blobs = 2 + (rnd() < 0.45 ? 1 : 0);
      for (let b = 0; b < blobs && mn < massCount; b++) {
        const a = rnd() * TAU, off = c.tall * (0.10 + rnd() * 0.34);
        const bx = c.x + Math.cos(a) * off, bz = c.z + Math.sin(a) * off;
        const bh = track.sampledGround(bx, bz);
        const rr = c.tall * (0.42 + rnd() * 0.32);
        dummy.position.set(bx, bh + c.tall * (0.48 + rnd() * 0.28), bz);
        dummy.rotation.set(0, rnd() * TAU, 0);
        dummy.scale.set(rr, rr * (0.62 + rnd() * 0.18), rr);
        dummy.updateMatrix();
        mass.setMatrixAt(mn, dummy.matrix);
        col.copy(massLo).lerp(massHi, rnd());
        mass.setColorAt(mn, col);
        mn++;
      }
      // The ground under a mass is in its own shade. The patch is wide enough to meet its neighbours' patches,
      // so the shade reads as one band under the stand rather than as separate dots on the grass (main, 30 Dec).
      // A patch wide enough to meet its neighbours' patches: the shade is meant to be one band under the stand,
      // not a dot under every clump.
      massShadows.push([c.x, c.h - 0.4, c.z, c.tall * 1.35]);
    }
    // BRIDGES: masses that do not touch are islands, and islands are not forest. For each clump, if another
    // clump sits within reach, two blobs go on the line between them so the two masses merge into one stand.
    // This is what turns a field of separate lumps into a canopy with continuous edges.
    for (let i = 0; i < clumps.length; i++) {
      const a = clumps[i];
      let best = -1, bestD = 1e9;
      for (let j = 0; j < clumps.length; j++) {
        if (j === i) continue;
        const d = Math.hypot(clumps[j].x - a.x, clumps[j].z - a.z);
        const reach = (a.tall + clumps[j].tall) * 0.85;
        if (d < reach && d < bestD) { bestD = d; best = j; }
      }
      if (best < 0) continue;
      const b = clumps[best];
      const reachT = Math.min(a.tall, b.tall);
      for (const t of [0.36, 0.64]) {
        if (mn >= massCount) break;
        const bx = a.x + (b.x - a.x) * t, bz = a.z + (b.z - a.z) * t;
        const bh = track.sampledGround(bx, bz);
        const rr = reachT * (0.34 + rnd() * 0.22);
        dummy.position.set(bx, bh + reachT * (0.44 + rnd() * 0.22), bz);
        dummy.rotation.set(0, rnd() * TAU, 0);
        dummy.scale.set(rr, rr * (0.60 + rnd() * 0.16), rr);
        dummy.updateMatrix();
        mass.setMatrixAt(mn, dummy.matrix);
        col.copy(massLo).lerp(massHi, rnd());
        mass.setColorAt(mn, col);
        mn++;
        massShadows.push([bx, bh - 0.4, bz, reachT * 1.10]);
      }
    }
    mass.count = mn;
    mass.instanceMatrix.needsUpdate = true;
    if (mass.instanceColor) mass.instanceColor.needsUpdate = true;
    mass.name = 'farCanopyMass';
    this.group.add(mass);
    this._blobShadows(massShadows, 'canopyMassShade', 0.22);

    // The far forest had no contact shadow at all: every stand from 130 m out stood on the hillside with
    // nothing under it, which is exactly the "stickers on a green sheet" read. One instanced quad per tree,
    // sized from the crown and weaker than the roadside set, because at 300 m a full-strength patch is a black
    // dot. The patch shrinks with perspective like everything else, so no extra distance term is needed.
    // 0.40 read as black specks scattered over the slope once the noon fog came down (the fog had been
    // hiding them): a contact patch belongs under a tree, not on it as a dot. 0.12 keeps the ground anchor
    // and loses the speckle.
    this._blobShadows(farShadows, 'contactShadowsFar', 0.12);
    let total = 0;
    for (const [i, k] of kinds.entries()) {
      k.im.count = k.n;
      k.im.instanceMatrix.needsUpdate = true;
      if (k.im.instanceColor) k.im.instanceColor.needsUpdate = true;
      k.im.name = 'farForest' + i;
      this.group.add(k.im);
      total += k.n;
    }
    console.log('[props] far forest', total, 'conifer', kinds[0].n, 'broadleaf', kinds[1].n, 'spire', kinds[2].n);
  }

  // Roadside broadleaves. Every piece of vegetation at camera height on the verge was a ball, so the
  // frame had no trunks anywhere near the eye. Thirty real trees with trunks and lumpy crowns beat a
  // hundred more bushes for the two-second read, which is the bar this pass is judged on.
  _roadTrees() {
    const track = this.track;
    const rnd = mulberry32(9091);
    // TWO silhouettes at camera height, not one. The verge had 320 copies of the same broadleaf, which is the
    // repetition main sees in every frame; a third of them are conifers now, so the eye gets a spruce between
    // the round crowns. Each species keeps its own instanced set because a mesh cannot carry two geometries.
    const protos = [makeBroadleaf(), makeConifer()];
    const count = Math.round(320 * this.density);
    const sets = protos.map((proto) => {
      const parts = [];
      proto.traverse((o) => { if (o.isMesh) parts.push(o); });
      return { placed: 0, parts: parts.map((m) => {
        const im = new THREE.InstancedMesh(m.geometry, m.material, count);
        im.castShadow = true;
        im.receiveShadow = true;
        im.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
        this.group.add(im);
        // Both trunk hexes are trunks. Only the broadleaf 0x4b3a2a was in this test, so every CONIFER trunk took the
        // foliage tint and multiplied 0x4a3a2c down to a black post - which is what the near spruces show at camera
        // height. Main, 30 Dec: the near trunks are still pure black.
        return { mesh: im, base: m.position.clone(), proto: m, isTrunk: (m.material.color.getHex() === 0x4b3a2a || m.material.color.getHex() === 0x4a3a2c) };
      }) };
    });
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const lo = new THREE.Color(0x36452a), hi = new THREE.Color(0x6b7d4e);
    const barkLo = new THREE.Color(0x7a6146), barkHi = new THREE.Color(0xb39a78);
    const barkCol = new THREE.Color();
    const sx = track.px[track.startIndex], sz = track.pz[track.startIndex];
    const shadows = [];
    let placed = 0;
    for (let n = 0; n < count * 12 && placed < count; n++) {
      const k = Math.floor(rnd() * track.count);
      if (track.viaduct[k] > 0.2) continue;
      const side = rnd() < 0.5 ? -1 : 1;
      const lat = side * (track.width[k] * 0.5 + 3.4 + Math.pow(rnd(), 1.4) * 12);
      const x = track.px[k] + track.rx[k] * lat + (rnd() - 0.5) * 2.2;
      const z = track.pz[k] + track.rz[k] * lat + (rnd() - 0.5) * 2.2;
      if (Math.hypot(x - sx, z - sz) < 30) continue;
      if (track.nearestCoarse(x, z).distance < 3.2) continue;
      if (groundSlope(track, x, z) > 0.75) continue;
      const h = track.sampledGround(x, z);
      const set = sets[rnd() < 0.34 ? 1 : 0];
      const sc = (set === sets[1] ? 0.44 : 0.52) + Math.pow(rnd(), 1.3) * 0.62;
      // PROPORTION, not just size. Every roadside tree was the same crown at a different scale, which is the
      // repetition main sees in every frame. Each one is now squashed or stretched vertically and widened
      // independently, and leans a few degrees, so a row of them reads as individuals rather than one stamp.
      const yStretch = 0.82 + rnd() * 0.46;
      const wStretch = 0.88 + rnd() * 0.30;
      const lean = (rnd() - 0.5) * 0.07;
      const rotY = rnd() * TAU;
      col.copy(lo).lerp(hi, rnd());
      for (const it of set.parts) {
        dummy.position.set(x, h, z);
        dummy.rotation.set(0, rotY, lean);
        dummy.scale.set(sc * wStretch, sc * yStretch, sc * wStretch);
        dummy.updateMatrix();
        dummy.matrix.multiply(new THREE.Matrix4().makeTranslation(it.base.x, it.base.y, it.base.z));
        it.mesh.setMatrixAt(set.placed, dummy.matrix);
        // The trunk is its own mesh and was taking the leaf tint: 0x4b3a2a multiplied by a dark olive is
        // black, which is why every roadside trunk rendered as a black post with no readable bark. Bark gets
        // its own range, sampled per tree so a stand does not look stamped from one stencil.
        if (it.isTrunk) it.mesh.setColorAt(set.placed, barkCol.copy(barkLo).lerp(barkHi, rnd()));
        else it.mesh.setColorAt(set.placed, col);
      }
      set.placed++;
      // A fixed 2.1 x scale put a 1.1-2.4 m patch under a tree whose crown is 4-8 m wide, so the tree
      // still read as a sticker with a small smudge at its foot. The patch is now sized from the crown
      // (sc times the tree's own width stretch), which is what actually decides how much ground a tree
      // covers.
      shadows.push([x, h, z, 2.6 * sc * wStretch]);
      placed++;
    }
    this._blobShadows(shadows, 'contactShadows', 0.95);
    for (const set of sets) {
      for (const it of set.parts) {
        it.mesh.count = set.placed;
        it.mesh.instanceMatrix.needsUpdate = true;
        if (it.mesh.instanceColor) it.mesh.instanceColor.needsUpdate = true;
      }
    }
    console.log('[props] roadside trees', placed);
  }

  // Low scrub hugging the road: the 9 m margin the forest leaves bare is what
  // made the verge read as an empty green strip.
  _scrub() {
    const track = this.track;
    const rnd = mulberry32(777);
    // Scrub. Each vertex used to get its own random scale of 0.72-1.27, which tears an icosahedron
    // into a spiky polyhedron: on the verge at 1280 that read as a cluster of hard dark-green facets
    // with black planes between them, not as a bush. A smooth low-frequency wobble over the sphere
    // gives a lumpy blob instead, and the colour is lifted so Lambert shading never goes black.
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const pos = geo.attributes.position;
    const vtmp = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      vtmp.fromBufferAttribute(pos, i).normalize();
      // A lumpy sphere still reads as a ball. Three lobes around the vertical axis give the silhouette
      // bumps that survive at any yaw, which is what separates a bush from a ball at 1280.
      const th = Math.atan2(vtmp.z, vtmp.x);
      const wob = 1
        + 0.30 * Math.cos(3 * th + 0.5) * Math.cos(vtmp.y * 1.6)
        + 0.13 * Math.sin(vtmp.y * 3.1 + 1.3)
        + 0.07 * Math.sin(vtmp.x * 7.3 + vtmp.z * 5.1);
      pos.setXYZ(i, vtmp.x * wob, vtmp.y * wob * 0.66, vtmp.z * wob);
    }
    geo.computeVertexNormals();
    // The scrub read as black elliptical holes punched through the hillside. It is not the geometry - the
    // blob is a proper lumpy sphere - it is that at a 4-degree sun the shadow side of a Lambert bush has
    // nothing left but ambient, and against a bright slope that is a hole. An emissive floor of its own
    // colour keeps the shadow side reading as vegetation at any hour instead of as a rendering error.
    const mat = new THREE.MeshLambertMaterial({ color: 0x86a75a });
    // Per-instance emissive floor. A fixed green emissive was doing two jobs at once - keeping the
    // shadow side off black AND setting the vegetation's colour - and no single constant can do both:
    // neutralising it took the bushes back to black holes, and leaving it green made every bush the
    // same saturated cartoon green whatever its own tint. InstancedMesh has no per-instance emissive,
    // so the floor is added in the fragment shader from vColor, which already carries the instance
    // colour. The scale is set per frame from the scene's ambient in update().
    mat.userData.uEm = { value: 0.26 };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uEm = mat.userData.uEm;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uEm;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += vColor.rgb * uEm;');
    };
    mat.customProgramCacheKey = () => 'scrub-per-instance-emissive';
    const count = Math.round(1800 * this.density);
    const scrubShadows = [];
    const im = new THREE.InstancedMesh(geo, mat, count);
    im.castShadow = true;
    im.receiveShadow = true;
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    let placed = 0;
    for (let n = 0; n < count * 3 && placed < count; n++) {
      const k = Math.floor(rnd() * track.count);
      if (track.viaduct[k] > 0.2) continue;
      const side = rnd() < 0.5 ? -1 : 1;
      const lat = side * (track.width[k] * 0.5 + 2.4 + Math.pow(rnd(), 1.7) * 17);
      const x = track.px[k] + track.rx[k] * lat + (rnd() - 0.5) * 3.5;
      const z = track.pz[k] + track.rz[k] * lat + (rnd() - 0.5) * 3.5;
      if (track.nearestCoarse(x, z).distance < 3.0) continue;
      const h = track.sampledGround(x, z);
      // Silhouette, not a top face. A bush squashed to 0.62-0.92 of its own width and dropped so only its
      // crown shows reads as a flat disc lying on the slope - "green pancakes" was the verdict on the first
      // pass. Taller than wide, with the size range widened and a little tilt so no two instances share a
      // shape, gives each one an outline against the ground instead of a face.
      const s = 0.30 + Math.pow(rnd(), 1.5) * 1.35;
      const tall = 1.25 + rnd() * 0.75;
      dummy.position.set(x, h + s * tall * 0.42, z);
      dummy.rotation.set((rnd() - 0.5) * 0.22, rnd() * TAU, (rnd() - 0.5) * 0.22);
      dummy.scale.set(s * (0.75 + rnd() * 0.5), s * tall, s * (0.75 + rnd() * 0.5));
      dummy.updateMatrix();
      im.setMatrixAt(placed, dummy.matrix);
      // Vegetation at a low sun is darker and greyer than the ground it stands on, not more vivid: the
      // first pass used 0x4d6a38-0x77914f and read as bright green blobs sitting ON the slope. Pulled
      // into the slope's own family - olive-grey, desaturated, a value below the grass.
      col.setHex(0x3a4530).lerp(new THREE.Color(0x55603f), rnd());
      im.setColorAt(placed, col);
      // The bushes touch the ground too: without a contact shadow a bush on a bright slope floats. Half the
      // tree radius, because a bush sits on the ground rather than standing on a trunk.
      scrubShadows.push([x, h, z, s * 0.95]);
      placed++;
    }
    this._blobShadows(scrubShadows, 'contactShadowsScrub');
    im.count = placed;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    this.group.add(im);
    // THIS is the scrub's material, and this is where it has to be stored. The assignment used to sit at the
    // end of _rocks() instead, so `this.scrubMat` was the ROCK material: it has no `userData.uEm`, the guard in
    // update() failed, and the scrub's ambient-scaled emissive floor never ran - it sat on its construction
    // literal 0.26 instead of 0.88 at noon (measured live, tools/uemdiag.mjs: scrubMat 8db9e13f used by the two
    // rock meshes, the visible scrub mesh's own material 7d198d73 with uEm stuck at 0.26).
    this.scrubMat = mat;
  }

  _rocks() {
    const track = this.track;
    const rnd = mulberry32(99);
    const b = track.bbox;
    // Fewer, better-placed rocks. 700 identical dodecahedra tumbled at random three-axis rotations and sunk a
    // quarter of their size into the ground read as dirt on the lens, not as rock: same silhouette at every
    // scale, half-buried and half-floating, no contact with anything. Now two silhouettes, a tighter size
    // range, a resting rotation (yaw plus a small tilt, so they sit ON the slope), a deeper sink so the base is
    // buried rather than hovering, and a contact shadow under each of the large ones.
    const geoA = new THREE.DodecahedronGeometry(1, 0);
    const geoB = new THREE.IcosahedronGeometry(1, 0);
    {
      const pos = geoB.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const k = 0.72 + rnd() * 0.6;
        pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * (0.6 + rnd() * 0.5), pos.getZ(i) * k);
      }
      geoB.computeVertexNormals();
    }
    const mat = new THREE.MeshStandardMaterial({ color: 0x8f8a82, roughness: 0.95, flatShading: true, map: rockTexture() });
    const count = Math.round(260 * this.density);
    const half = Math.ceil(count / 2);
    const meshes = [
      { im: new THREE.InstancedMesh(geoA, mat, half), n: 0 },
      { im: new THREE.InstancedMesh(geoB, mat, count - half), n: 0 },
    ];
    for (const m of meshes) { m.im.castShadow = true; m.im.receiveShadow = true; }
    const shadows = [];
    let placed = 0, tries = 0;
    while (placed < count && tries < count * 20) {
      tries++;
      const x = lerp(b.minX - 300, b.maxX + 300, rnd());
      const z = lerp(b.minZ - 300, b.maxZ + 300, rnd());
      const n = track.nearestCoarse(x, z);
      if (n.distance < 7) continue;
      const slope = groundSlope(track, x, z);
      if (slope < 0.35 && rnd() > 0.25) continue;
      const h = track.sampledGround(x, z);
      const s = 0.5 + Math.pow(rnd(), 3.0) * 4.2;
      const bucket = meshes[rnd() < 0.5 ? 0 : 1];
      if (bucket.n >= bucket.im.count) continue;
      dummy.position.set(x, h + s * 0.10, z);
      dummy.rotation.set((rnd() - 0.5) * 0.35, rnd() * TAU, (rnd() - 0.5) * 0.35);
      dummy.scale.set(s * (0.85 + rnd() * 0.5), s * (0.55 + rnd() * 0.4), s * (0.85 + rnd() * 0.5));
      dummy.updateMatrix();
      bucket.im.setMatrixAt(bucket.n++, dummy.matrix);
      if (s > 1.2) shadows.push([x, h, z, s * 1.15]);
      placed++;
    }
    for (const m of meshes) {
      m.im.count = m.n;
      m.im.instanceMatrix.needsUpdate = true;
      this.group.add(m.im);
    }
    this._blobShadows(shadows, 'contactShadowsRocks');
  }

  // chevron boards, warning signs, marker posts, utility poles
  _roadside() {
    const track = this.track;
    const signs = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({ color: 0x8d9196, roughness: 0.6, metalness: 0.5 });
    const chevronTex = textTexture('>>>', { w: 256, h: 128, bg: '#b8111a', color: '#ffffff', size: 92 });
    const warnTex = textTexture('GHAT SECTION', { w: 512, h: 256, bg: '#f0c419', color: '#181818', size: 58 });
    const chevMat = new THREE.MeshStandardMaterial({ map: chevronTex, roughness: 0.5, side: THREE.DoubleSide });
    const warnMat = new THREE.MeshStandardMaterial({ map: warnTex, roughness: 0.6, side: THREE.DoubleSide });
    for (let i = 0; i < track.count; i += 4) {
      const k = i % track.count;
      const curv = track.curvSmooth[k];
      if (Math.abs(curv) > 1 / 60) {
        const side = Math.sign(curv) > 0 ? 1 : -1;
        const half = track.width[k] * 0.5;
        // 4.2 m off the edge still let the chase camera clip a pale 1.5 m post
        const lat = side * (half + 6.5);
        const x = track.px[k] + track.rx[k] * lat, z = track.pz[k] + track.rz[k] * lat;
        const y = track.py[k] + track.ry[k] * lat;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.5, 5), postMat);
        post.position.set(x, y + 0.75, z);
        const board = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.75), chevMat);
        board.position.set(x, y + 1.45, z);
        board.lookAt(new THREE.Vector3(track.px[k], y + 1.45, track.pz[k]));
        signs.add(post, board);
      }
    }
    for (const f of [0.24, 0.42, 0.66, 0.78]) {
      const k = Math.round(f * track.count) % track.count;
      const half = track.width[k] * 0.5;
      const lat = half + 3.6;
      const x = track.px[k] + track.rx[k] * lat, z = track.pz[k] + track.rz[k] * lat;
      const y = track.py[k] + track.ry[k] * lat;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 5), postMat);
      post.position.set(x, y + 1.2, z);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), warnMat);
      board.position.set(x, y + 2.3, z);
      board.lookAt(new THREE.Vector3(track.px[k], y + 2.3, track.pz[k]));
      signs.add(post, board);
    }
    // marker posts every 100 m
    const markerGeo = new THREE.BoxGeometry(0.12, 1.0, 0.12);
    const markerMat = new THREE.MeshStandardMaterial({ color: 0xcfccc2, roughness: 0.8 });
    // capacity bug: the loop runs floor(count/50)+1 times per side, so the old
    // floor(count/50)*2 allocation was short by two instances. markers.count was then
    // set past the buffer, and the GPU read uninitialised matrices for the last
    // instances - which is the pale sail that hung over the start straight.
    const markerCap = (Math.floor(track.count / 50) + 2) * 2;
    const markers = new THREE.InstancedMesh(markerGeo, markerMat, markerCap);
    let q = 0;
    for (let i = 0; i < track.count; i += 50) {
      for (const side of [-1, 1]) {
        const half = track.width[i] * 0.5;
        // 1.9 m off the edge put these white posts inside the chase camera's
        // path, where one fills a third of the frame as a pale sail shape
        const lat = side * (half + 3.4);
        dummy.position.set(track.px[i] + track.rx[i] * lat, track.py[i] + track.ry[i] * lat + 0.5, track.pz[i] + track.rz[i] * lat);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        markers.setMatrixAt(q++, dummy.matrix);
      }
    }
    markers.count = Math.min(q, markerCap);
    signs.add(markers);

    // utility poles with sagging wires on the outside of the climb
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.95 });
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.18, 9, 6);
    const armGeo = new THREE.BoxGeometry(2.2, 0.12, 0.12);
    const wireMat = new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.65 });
    let prev = null;
    for (let i = 0; i < track.count; i += 34) {
      const k = i % track.count;
      const f = track.sArr[k] / track.length;
      if (f < 0.2 || f > 0.68) continue;
      const side = -1;
      const half = track.width[k] * 0.5;
      const lat = side * (half + 5.5);
      const x = track.px[k] + track.rx[k] * lat, z = track.pz[k] + track.rz[k] * lat;
      const y = track.sampledGround(x, z);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(x, y + 4.5, z);
      const arm = new THREE.Mesh(armGeo, poleMat);
      arm.position.set(x, y + 8.2, z);
      arm.rotation.y = Math.atan2(track.tx[k], track.tz[k]);
      signs.add(pole, arm);
      if (prev) {
        for (const off of [-0.9, 0.9]) {
          const pts = [];
          for (let s = 0; s <= 8; s++) {
            const t = s / 8;
            const px = lerp(prev.x, x, t) + off * Math.cos(prev.rot);
            const pz = lerp(prev.z, z, t) + off * Math.sin(prev.rot);
            const py = lerp(prev.y, y, t) + 8.2 - Math.sin(t * Math.PI) * 1.1;
            pts.push(new THREE.Vector3(px, py, pz));
          }
          signs.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
        }
      }
      prev = { x, y, z, rot: Math.atan2(track.tx[k], track.tz[k]) };
    }
    this.group.add(signs);
  }

  _festival() {
    const track = this.track;
    const k = track.startIndex;
    const half = track.width[k] * 0.5;
    const g = new THREE.Group();

    // start gantry
    // metalness 0.8 with no environment map renders almost black, and the underside of the banner is
    // what the chase camera looks at from the spawn: a black bar hanging in the sky. Metal is 0.25 and
    // the underside is a separate painted face, not steel.
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.55, metalness: 0.25 });
    const bannerTex = textTexture('KAALI GHAT', { w: 1024, h: 192, bg: '#12161a', color: '#f4f1e8', size: 118, letterSpacing: '10px' });
    const span = half * 2 + 5.6;
    for (const side of [-1, 1]) {
      // stood 1 m off the road edge, which reads as a white pillar flashing past
      const lat = side * (half + 2.8);
      const px = track.px[k] + track.rx[k] * lat, pz = track.pz[k] + track.rz[k] * lat;
      const py = track.py[k] + track.ry[k] * lat;
      // The towers were 0.7 m boxes cut flat at 9.8 m, and at 60 m a dark banner between two dark
      // lines reads as a shape floating in the sky with nothing holding it. A cap and a base on each
      // tower, and a light frame around the banner, give the structure ends and edges.
      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.7, 9.8, 0.7), steel);
      tower.position.set(px, py + 4.9, pz);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.22, 1.05), new THREE.MeshStandardMaterial({ color: 0x6e747a, roughness: 0.5, metalness: 0.3 }));
      cap.position.set(px, py + 9.9, pz);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.5, 1.3), new THREE.MeshStandardMaterial({ color: 0x6e6b66, roughness: 0.95 }));
      foot.position.set(px, py + 0.25, pz);
      g.add(tower, cap, foot);
    }
    const bannerFace = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.5, emissive: 0x2a2f36, emissiveIntensity: 0.6 });
    const bannerUnder = new THREE.MeshStandardMaterial({ color: 0x9a9d9f, roughness: 0.85, metalness: 0.0 });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(span, 1.7, 0.35),
      [steel, steel, steel, bannerUnder, bannerFace, bannerFace]);
    banner.position.set(track.px[k], track.py[k] + 8.4, track.pz[k]);
    // The extra +PI/2 turned the banner 90 degrees: its 20.6 m span pointed down the road instead of
    // across it, so at 60 m it projected as a small dark quad hanging in the sky between the two towers,
    // which is exactly what it looked like. A box's local X is the span, and for a road heading
    // (tx, tz) that is rotation.y = atan2(tx, tz) with no extra quarter turn.
    banner.rotation.y = Math.atan2(track.tx[k], track.tz[k]);
    g.add(banner);
    // a light frame around the banner so its silhouette has an edge instead of ending in sky
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.55, metalness: 0.25 });
    for (const dy of [-0.92, 0.92]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(span + 0.3, 0.14, 0.5), frameMat);
      rail.position.set(track.px[k], track.py[k] + 8.4 + dy, track.pz[k]);
      rail.rotation.y = Math.atan2(track.tx[k], track.tz[k]);
      g.add(rail);
    }

    // grandstand on the outside of the straight
    const standX = track.px[k] + track.rx[k] * (half + 16);
    const standZ = track.pz[k] + track.rz[k] * (half + 16);
    const standY = track.sampledGround(standX, standZ);
    const stand = new THREE.Group();
    const concrete = new THREE.MeshStandardMaterial({ color: 0x6e6b66, roughness: 0.95 });
    for (let row = 0; row < 7; row++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(60, 0.9 + row * 0.55, 1.5), concrete);
      step.position.set(0, (0.9 + row * 0.55) / 2, -row * 1.5);
      stand.add(step);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(62, 0.35, 12), new THREE.MeshStandardMaterial({ color: 0x8d9298, roughness: 0.7, metalness: 0.25 }));
    roof.position.set(0, 9.2, -5);
    roof.rotation.x = -0.06;
    stand.add(roof);
    // dark fascia along the front edge: a bare pale roof reads as a wall from the road
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(62, 0.9, 0.25), new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.8 }));
    fascia.position.set(0, 8.75, 0.9);
    stand.add(fascia);
    for (const x of [-30, 0, 30]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 9.2, 6), steel);
      p.position.set(x, 4.6, 1.2);
      stand.add(p);
    }
    // crowd
    // Crowd. Cubes at 0.49 m spacing with 28% of the seats empty put one 0.62 m box every 1.7 m
    // along a 60 m stand, which from the road is a dashed line, not a crowd. A lathed figure with
    // shoulders and a head, seated shoulder to shoulder, reads as people at the same instance cost.
    // At 40 m the old profile - a body that pinched straight into a neck - read as a pin or a bottle.
    // Real spectators at that distance are a blob with a head on it, so the silhouette gets a shoulder
    // line: the widest point sits at 0.68 of the height and drops hard into the neck.
    const personProf = [
      [0.030, 0.00], [0.150, 0.03], [0.165, 0.16], [0.180, 0.34], [0.205, 0.50],
      [0.230, 0.60], [0.262, 0.68], [0.255, 0.72],
      [0.130, 0.77], [0.100, 0.82], [0.112, 0.89], [0.100, 0.97],
      [0.055, 1.03], [0.0, 1.05],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const crowdGeo = new THREE.LatheGeometry(personProf, 7);
    const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: false });
    const CROWD_MAX = 1400;
    const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, CROWD_MAX);
    crowd.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CROWD_MAX * 3), 3);
    const rnd = mulberry32(7);
    let cq = 0;
    // Empty seats come in clumps, not evenly: a uniform 14% gap still reads as a grid of identical
    // figures because every row has the same rhythm. Two to six adjacent seats empty, then a run of
    // occupied ones, plus a jitter along the row and a few people standing.
    let runLeft = 0, occupied = true;
    for (let row = 0; row < 7; row++) {
      runLeft = 0; occupied = true;
      for (let s = 0; s < 116 && cq < CROWD_MAX; s++) {
        if (runLeft <= 0) { occupied = rnd() < 0.84; runLeft = 2 + Math.floor(rnd() * 5); }
        runLeft--;
        if (!occupied) continue;
        const standing = rnd() < 0.06;
        dummy.position.set(-29 + s * 0.52 + (rnd() - 0.5) * 0.14, 0.9 + row * 0.55 + 0.04,
                           -row * 1.5 + (rnd() - 0.5) * 0.42);
        dummy.rotation.set(0, rnd() * 0.9 - 0.45, 0);
        const sy = standing ? 1.22 + rnd() * 0.12 : 0.90 + rnd() * 0.20;
        dummy.scale.set(0.92 + rnd() * 0.20, sy, 0.92 + rnd() * 0.20);
        dummy.updateMatrix();
        crowd.setMatrixAt(cq, dummy.matrix);
        // random full-hue colours merged into a rainbow confetti slab at distance, which is
        // what read as an untextured debug surface: mostly muted clothing, few bright accents
        // instance colours are LINEAR multipliers. These were set from HSL as if they were sRGB, the same
        // mistake the trees had, so muted clothing was rendering as a bright confetti slab - the thing that
        // reads as an unfinished build at the grandstand. Convert to linear, and keep the accents rare.
        // 8% bright accents on 240 people was a handful of dots; on 1100 it is a fairground.
        // 3%, less saturated, and the clothing base lifted so the mass has some tone in it.
        const acc = rnd() < 0.03;
        if (acc) col.setHSL(rnd(), 0.30, 0.34);
        else col.setHSL(0.55 + rnd() * 0.12, 0.05 + rnd() * 0.10, 0.16 + rnd() * 0.18);
        col.setRGB(Math.pow(col.r, 2.2), Math.pow(col.g, 2.2), Math.pow(col.b, 2.2));
        crowd.setColorAt(cq, col);
        cq++;
      }
    }
    crowd.count = cq;
    crowd.instanceMatrix.needsUpdate = true;
    crowd.instanceColor.needsUpdate = true;
    stand.add(crowd);
    stand.position.set(standX, standY, standZ);
    stand.rotation.y = Math.atan2(track.tx[k], track.tz[k]) + Math.PI;
    g.add(stand);

    // pit garages on the inside
    const pit = new THREE.Group();
    // The garages were six flat 0x76726c boxes with no map, and from the grid they are the largest
    // surface in the frame - a blank grey slab. Concrete panels every ~3 m, a darker plinth and a
    // lighter fascia at the roofline give the mass edges the eye can read.
    const gTex = concreteTexture();
    gTex.repeat.set(2.7, 1.3);
    const garageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: gTex, roughness: 0.92 });
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x6a6762, roughness: 0.95 });
    const fasciaMat = new THREE.MeshStandardMaterial({ color: 0x9a968f, roughness: 0.88 });
    const pitWall = new THREE.Mesh(new THREE.BoxGeometry(58, 1.1, 0.6), new THREE.MeshStandardMaterial({ color: 0x8e8a83, roughness: 0.85 }));
    pitWall.position.set(0, 0.55, 0);
    pit.add(pitWall);
    for (let i = 0; i < 6; i++) {
      const garage = new THREE.Mesh(new THREE.BoxGeometry(8, 4.2, 9), garageMat);
      garage.position.set(-24 + i * 9.6, 2.1, -5.5);
      pit.add(garage);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(8.12, 0.55, 9.12), plinthMat);
      plinth.position.set(-24 + i * 9.6, 0.275, -5.5);
      pit.add(plinth);
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(8.12, 0.32, 9.12), fasciaMat);
      fascia.position.set(-24 + i * 9.6, 4.05, -5.5);
      pit.add(fascia);
      const door = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 3.2), new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.6 }));
      door.position.set(-24 + i * 9.6, 1.8, -0.95);
      pit.add(door);
    }
    const pitX = track.px[k] - track.rx[k] * (half + 7);
    const pitZ = track.pz[k] - track.rz[k] * (half + 7);
    pit.position.set(pitX, track.sampledGround(pitX, pitZ), pitZ);
    pit.rotation.y = Math.atan2(track.tx[k], track.tz[k]) + Math.PI / 2;
    g.add(pit);

    // festival tents + flags behind the grandstand
    // The fan of angles below used to sweep a tent onto the racing line: the blue canopy sat
    // 2.7 m from the start-straight chase camera and filled the lower-left of the frame with a
    // flat blue triangle. Clearance is now enforced against the centreline, not assumed from the
    // stand's position, because the fan reaches further than the stand is wide.
    const tentColors = [0xd8442f, 0x1f6feb, 0xf0b429, 0x2fa36b];
    const minTentClear = 32;
    const clearOfLine = (x, z) => {
      let best = 1e9, bi = 0;
      for (let i = 0; i < track.count; i += 2) {
        const dx = x - track.px[i], dz = z - track.pz[i], d = dx * dx + dz * dz;
        if (d < best) { best = d; bi = i; }
      }
      return { d: Math.sqrt(best), i: bi };
    };
    for (let i = 0; i < 7; i++) {
      const ang = -0.9 + i * 0.3;
      // The two nearest tents sat just behind the bank that screens the grandstand, so only their
      // canopy tops broke the crest and read as flat blue and yellow polygons lying on the grass.
      // Pushing the whole fan further out made a different tent the near one and did not help: the
      // problem is clearance from the racing line, not the fan radius. Clearance goes from 19 m to 32 m,
      // which puts every tent well past the stand at 16 m, so the stand roof screens them from the grid
      // instead of the bank doing it by accident.
      const dist = 40 + (i % 3) * 12;
      let tx = standX + Math.cos(ang) * dist * 0.6;
      let tz = standZ + Math.sin(ang) * dist;
      for (let pass = 0; pass < 3; pass++) {
        const c = clearOfLine(tx, tz);
        if (c.d >= minTentClear) break;
        let ux = tx - track.px[c.i], uz = tz - track.pz[c.i];
        const ul = Math.hypot(ux, uz) || 1;
        ux /= ul; uz /= ul;
        tx = track.px[c.i] + ux * minTentClear;
        tz = track.pz[c.i] + uz * minTentClear;
      }
      // The tent used to sit on the ground sampled at its centre alone, so on a slope one side sank and
      // the other floated: from the grid that read as a coloured polygon lying on the grass. Take the
      // highest ground under the 5.4 m footprint so every corner is at or above the surface.
      let ty = this.track.sampledGround(tx, tz);
      for (const [dx, dz] of [[-2.7, -2.7], [2.7, -2.7], [-2.7, 2.7], [2.7, 2.7]]) {
        ty = Math.max(ty, this.track.sampledGround(tx + dx, tz + dz));
      }
      ty -= 0.12;
      const tent = new THREE.Group();
      // A four-segment cone on a white box reads as untextured debug geometry at the spawn, which is
      // the first thing anyone sees. Nine segments makes it a marquee, the body goes dark so the
      // canopy is the only bright surface, and a band in the canopy colour ties the two together.
      const tc = tentColors[i % 4];
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(4.4, 2.2, 9), new THREE.MeshStandardMaterial({ color: tc, roughness: 0.72 }));
      canopy.position.y = 3.1;
      // 0x3a3d42 body under a bright canopy made the tent read as a coloured polygon lying on the grass
      // at 40 m - the canopy was visible and the volume under it was not. A mid tone carries the body.
      const body = new THREE.Mesh(new THREE.BoxGeometry(5.4, 2.2, 5.4), new THREE.MeshStandardMaterial({ color: 0x6b6f75, roughness: 0.9 }));
      body.position.y = 1.1;
      const band = new THREE.Mesh(new THREE.BoxGeometry(5.62, 0.42, 5.62), new THREE.MeshStandardMaterial({ color: tc, roughness: 0.8 }));
      band.position.y = 2.0;
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(5.7, 0.18, 5.7), new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.95 }));
      skirt.position.y = 0.09;
      tent.add(canopy, body, band, skirt);
      tent.position.set(tx, ty, tz);
      tent.rotation.y = i * 0.7;
      g.add(tent);
    }
    // flag poles along the straight
    for (let i = 0; i < 12; i++) {
      // (i - 6) * 8 is negative for the first six poles, and JS % keeps the sign, so kk came out
      // negative, px[kk] was undefined, x/z/y were NaN, and those six flags were rendered with a
      // NaN matrix: a spray of spikes on the verge. Wrap positively and refuse anything not finite.
      const kk = ((track.startIndex + Math.floor((i - 6) * 8)) % track.count + track.count) % track.count;
      const side = i % 2 ? 1 : -1;
      const lat = side * (track.width[kk] * 0.5 + 5.5);
      const x = track.px[kk] + track.rx[kk] * lat, z = track.pz[kk] + track.rz[kk] * lat;
      const y = track.sampledGround(x, z);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      // 0.06 m radius is 12 cm across, which at 60 m is less than a pixel: the pole disappeared and the
      // flag read as a dark quad hanging in the sky with nothing holding it. Thicker, and capped with a
      // finial so the top is not a flat cut. The flag keeps a little emissive so its shaded face is not
      // a black rectangle against a bright sky.
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 6, 6), steel);
      pole.position.set(x, y + 3, z);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.20, 8, 6), steel);
      cap.position.set(x, y + 6.05, z);
      // A plain coloured rectangle 1.6 m wide at 18 m is a blank board on a pole, and that is how it
      // read from the grid. The first attempt put the event wordmark on it, which came out mirrored and
      // cropped: the plane is double sided and waves, so half the flags show their back face. A chequer
      // has no front and no back, so it reads at any angle, and a coloured border keeps the brand tone.
      const flagCol = i % 3 === 0 ? 0xd8442f : i % 3 === 1 ? 0xf0b429 : 0xf2efe6;
      const flagMap = checkerTexture(5);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0, 6, 1),
        new THREE.MeshStandardMaterial({ map: flagMap, color: flagCol, emissive: 0xffffff,
          emissiveMap: flagMap, emissiveIntensity: 0.16, side: THREE.DoubleSide, roughness: 0.8 }));
      const flagYaw = Math.atan2(track.tx[kk], track.tz[kk]);
      // The flag was centred on its own pole, so the pole ran up through the middle of the chequer.
      // Offset by half the width along the flag's own right vector and it flies from the edge.
      flag.position.set(x + 0.8 * Math.cos(flagYaw), y + 5.35, z - 0.8 * Math.sin(flagYaw));
      flag.rotation.y = flagYaw;
      this.animated.push({ obj: flag, kind: 'flag', base: flag.rotation.y, seed: i });
      g.add(pole, cap, flag);
    }
    this.group.add(g);
  }

  _summitShrine() {
    const track = this.track;
    // find the highest ground near the summit section
    let best = null;
    for (let i = 0; i < track.count; i += 6) {
      const f = track.sArr[i] / track.length;
      if (f < 0.5 || f > 0.64) continue;
      const lat = -(track.width[i] * 0.5 + 26);
      const x = track.px[i] + track.rx[i] * lat, z = track.pz[i] + track.rz[i] * lat;
      const y = track.sampledGround(x, z);
      if (!best || y > best.y) best = { x, y, z, i };
    }
    if (!best) return;
    const g = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ color: 0xd9cbb0, roughness: 0.92 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(9, 1.2, 9), stone);
    base.position.y = 0.6;
    const body = new THREE.Mesh(new THREE.BoxGeometry(6, 4.2, 6), stone);
    body.position.y = 3.3;
    const tower = new THREE.Mesh(new THREE.ConeGeometry(3.6, 7.5, 4), new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 0.8 }));
    tower.position.y = 9.1;
    tower.rotation.y = Math.PI / 4;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshStandardMaterial({ color: 0xd8b24a, metalness: 0.9, roughness: 0.25 }));
    finial.position.y = 13.1;
    g.add(base, body, tower, finial);
    // saffron flags
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4.5, 4), new THREE.MeshStandardMaterial({ color: 0x6b5a45 }));
      pole.position.set(Math.cos(a) * 7, 2.25, Math.sin(a) * 7);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8),
        new THREE.MeshStandardMaterial({ color: 0xe07b1f, side: THREE.DoubleSide, roughness: 0.85 }));
      flag.position.set(Math.cos(a) * 7 + 0.6, 3.9, Math.sin(a) * 7);
      this.animated.push({ obj: flag, kind: 'flag', base: 0, seed: i * 2 });
      g.add(pole, flag);
    }
    g.position.set(best.x, best.y - 0.4, best.z);
    this.group.add(g);
    this.shrinePos = new THREE.Vector3(best.x, best.y, best.z);
  }

  _waterfall() {
    const track = this.track;
    // place in the gorge, upstream of the viaduct
    let i0 = 0;
    for (let i = 0; i < track.count; i++) if (track.viaduct[i] > 0.6) { i0 = i; break; }
    const lat = 70;
    const x = track.px[i0] + track.rx[i0] * lat, z = track.pz[i0] + track.rz[i0] * lat;
    const top = track.py[i0] - 3;
    const bottom = this.track.sampledGround(x, z);
    const h = clamp(top - bottom, 8, 26);
    const canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 512;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(128, 512);
    for (let y = 0; y < 512; y++) for (let x2 = 0; x2 < 128; x2++) {
      const n = noise2(x2 * 0.2, y * 0.06) * 0.6 + noise2(x2 * 0.5, y * 0.2) * 0.4;
      const edge = smoothstep(0, 18, x2) * smoothstep(0, 18, 127 - x2);
      const v = 200 + n * 55;
      const p = (y * 128 + x2) * 4;
      img.data[p] = v; img.data[p + 1] = v + 5; img.data[p + 2] = v + 12;
      // vertical gradient: fade the lip at the top and the base into the mist,
      // so the sheet never presents a straight hard cut against the sky
      const vy = y / 512;
      const vfade = smoothstep(0.0, 0.20, vy) * smoothstep(1.0, 0.74, vy);
      img.data[p + 3] = 255 * edge * (0.55 + n * 0.45) * vfade;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    // spray, not a white sail: rock-adjacent tint at low opacity, and a hard
    // distance fade so it is invisible from the start line and reads only as the
    // player drives past the viaduct
    const BASE_OP = 0.35;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: BASE_OP, depthWrite: false, side: THREE.DoubleSide, color: 0x8d8f86 });
    const fade = (obj, base) => {
      obj.onBeforeRender = (_r, _s, cam) => {
        const d = cam.position.distanceTo(obj.position);
        const k = clamp((80 - d) / 50, 0, 1);
        obj.material.opacity = base * k;
        obj.visible = k > 0.004;
      };
    };
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(7, h), mat);
    plane.position.set(x, bottom + h / 2, z);
    plane.name = 'waterfall';
    plane.lookAt(new THREE.Vector3(track.px[i0], bottom + h / 2, track.pz[i0]));
    fade(plane, BASE_OP);
    this.group.add(plane);
    this.animated.push({ obj: tex, kind: 'water', speed: 1.4 });

    // mist at the base
    const mistTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g2 = c.getContext('2d');
      const grd = g2.createRadialGradient(64, 64, 2, 64, 64, 62);
      grd.addColorStop(0, 'rgba(255,255,255,0.9)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g2.fillStyle = grd; g2.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    })();
    const mistMat = new THREE.SpriteMaterial({ map: mistTex, transparent: true, opacity: 0.35, depthWrite: false, color: 0xdfeaf2 });
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(mistMat.clone());
      s.position.set(x + (Math.random() - 0.5) * 14, bottom + 2 + Math.random() * 6, z + (Math.random() - 0.5) * 14);
      s.scale.setScalar(10 + Math.random() * 14);
      fade(s, 0.35);
      this.group.add(s);
    }
  }

  update(dt, t, amb) {
    // The scrub's emissive floor is what stops its shadow side reading as a black hole, but a constant is
    // wrong at both ends: at dawn (ambient 0.45) it needs to be generous, at noon (1.0) it is over-bright and
    // at night (0.12) it makes bushes glow. Scale it by the ambient the scene is actually using.
    if (this.scrubMat && amb !== undefined) {
      if (this.scrubMat.userData && this.scrubMat.userData.uEm) {
        this.scrubMat.userData.uEm.value = 0.43 * Math.max(0.30, Math.min(1.6, amb / 0.45));
      }
    }
    for (const a of this.animated) {
      if (a.kind === 'flag') {
        a.obj.rotation.y = a.base + Math.sin(t * 2.1 + a.seed) * 0.22;
      } else if (a.kind === 'water') {
        a.obj.offset.y = (a.obj.offset.y + dt * a.speed) % 1;
      }
    }
  }
}
