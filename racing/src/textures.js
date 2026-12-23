// Procedural canvas textures. No external image assets: everything is drawn at
// load time so the game is a self-contained download.
import * as THREE from 'three';
import { mulberry32, clamp, lerp } from './util.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Tileable value noise on a canvas grid.
function tileNoise(w, h, scale, seed) {
  const rnd = mulberry32(seed);
  const gw = Math.max(2, Math.round(w / scale)), gh = Math.max(2, Math.round(h / scale));
  const g = new Float32Array(gw * gh);
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = y / h * gh, y0 = Math.floor(fy) % gh, y1 = (y0 + 1) % gh, ty = fy - Math.floor(fy);
    const sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < w; x++) {
      const fx = x / w * gw, x0 = Math.floor(fx) % gw, x1 = (x0 + 1) % gw, tx = fx - Math.floor(fx);
      const sx = tx * tx * (3 - 2 * tx);
      const a = g[y0 * gw + x0], b = g[y0 * gw + x1], c = g[y1 * gw + x0], d = g[y1 * gw + x1];
      out[y * w + x] = lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
    }
  }
  return out;
}

function fbmCanvas(w, h, octaves, seed) {
  const out = new Float32Array(w * h);
  let amp = 1, total = 0, scale = w / 4;
  for (let o = 0; o < octaves; o++) {
    const n = tileNoise(w, h, scale, seed + o * 977);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    total += amp; amp *= 0.5; scale = Math.max(2, scale / 2);
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

export function normalMapFromHeight(height, w, h, strength = 2.0) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const at = (x, y) => height[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const nx = -dx, ny = -dy, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * w + x) * 4;
      img.data[i] = (nx / len * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny / len * 0.5 + 0.5) * 255;
      img.data[i + 2] = (nz / len * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function asphaltTextures() {
  const W = 512, H = 1024;
  const c = makeCanvas(W, H), ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const fine = fbmCanvas(W, H, 5, 11);
  const coarse = fbmCanvas(W, H, 3, 91);
  const rnd = mulberry32(7);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const u = x / W;
      // worn wheel tracks
      const track = Math.exp(-Math.pow((u - 0.29) / 0.10, 2)) + Math.exp(-Math.pow((u - 0.71) / 0.10, 2));
      // coarse aggregate
      // The road is what the eye follows at speed, and at 26 + 22 of noise the surface read as flat grey.
      // More aggregate contrast and deeper wheel tracks give it something to move against.
      let v = 74 + fine[i] * 34 + coarse[i] * 30 - track * 13;
      // Tone. A flat grey with fine noise reads as static at speed; the eye needs value changes at
      // the scale it actually travels. Two cycles down the tile keeps it seamless, the crown of the
      // road is lighter than its edges, and the coarse aggregate carries more weight.
      v += Math.sin((y / H) * Math.PI * 4) * 9;
      v += (coarse[i] - 0.5) * 26;
      v += Math.exp(-Math.pow((u - 0.5) / 0.26, 2)) * 10;
      // darker seam down the middle and at the edges
      v -= Math.exp(-Math.pow((u - 0.5) / 0.012, 2)) * 10;
      v -= (Math.exp(-Math.pow(u / 0.02, 2)) + Math.exp(-Math.pow((1 - u) / 0.02, 2))) * 14;
      const speck = rnd() < 0.02 ? 30 : 0;
      v += speck;
      const p = i * 4;
      // the light rig is warm sun plus cool sky, which left a magenta cast on a
      // neutral grey; the albedo carries a small counter-tint to keep tarmac neutral
      // neutral: the old counter-tint (R 0.94, G 1.10) was cancelling a magenta cast from a light rig
      // that no longer exists, and it was tinting the tarmac green against a neutral ambient.
      img.data[p] = clamp(v * 0.99, 0, 255);
      img.data[p + 1] = clamp(v * 1.00, 0, 255);
      img.data[p + 2] = clamp(v * 1.01, 0, 255);
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Cracks. 26 six-segment squiggles over the whole tile tiled into a field of thin worms across
  // every metre of tarmac. Real tarmac cracks in patches: a few short branching runs in one area
  // of the tile, and nothing over most of it.
  for (let c = 0; c < 3; c++) {
    const cx = rnd() * W, cy = rnd() * H;
    const arms = 2 + Math.floor(rnd() * 3);
    for (let a = 0; a < arms; a++) {
      let x = cx + (rnd() - 0.5) * 14, y = cy + (rnd() - 0.5) * 14;
      const dir = rnd() * Math.PI * 2;
      ctx.strokeStyle = `rgba(22,22,24,${0.20 + rnd() * 0.10})`;
      ctx.lineWidth = 0.9 + rnd() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const steps = 2 + Math.floor(rnd() * 3);
      for (let k = 0; k < steps; k++) {
        x += Math.cos(dir + (rnd() - 0.5) * 1.1) * (7 + rnd() * 9);
        y += Math.sin(dir + (rnd() - 0.5) * 1.1) * (7 + rnd() * 9);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  const hh = new Float32Array(W * H);
  const nrm = fbmCanvas(W, H, 5, 33);
  for (let i = 0; i < hh.length; i++) hh[i] = nrm[i] * 0.6 + fine[i] * 0.4;
  const nmap = new THREE.CanvasTexture(normalMapFromHeight(hh, W, H, 1.6));
  nmap.wrapS = nmap.wrapT = THREE.RepeatWrapping;
  nmap.anisotropy = 4;

  const rc = makeCanvas(W, H), rctx = rc.getContext('2d');
  const rimg = rctx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const u = (i % W) / W;
    const track = Math.exp(-Math.pow((u - 0.29) / 0.10, 2)) + Math.exp(-Math.pow((u - 0.71) / 0.10, 2));
    const r = clamp(214 + track * 22 - fine[i] * 26, 0, 255);
    rimg.data[i * 4] = rimg.data[i * 4 + 1] = rimg.data[i * 4 + 2] = r;
    rimg.data[i * 4 + 3] = 255;
  }
  rctx.putImageData(rimg, 0, 0);
  const rough = new THREE.CanvasTexture(rc);
  rough.wrapS = rough.wrapT = THREE.RepeatWrapping;
  return { map: tex, normalMap: nmap, roughnessMap: rough };
}

// Concrete for the viaduct parapets and piers. They were a single flat 0x8a8781 with no map at all,
// which made the parapet the largest untextured surface in the frame. Panel joints every 3 m (the u
// repeat is set by the caller to match), blotchy tone, and staining running down from the top edge and
// pooling at the base.
export function concreteTexture() {
  const S = 256;
  const c = makeCanvas(S, S), ctx = c.getContext('2d');
  const blot = fbmCanvas(S, S, 4, 17);
  const fine = fbmCanvas(S, S, 6, 53);
  const img = ctx.createImageData(S, S);
  const rnd = mulberry32(29);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x, u = x / S, v = y / S;
      let g = 128 + (blot[i] - 0.5) * 40 + (fine[i] - 0.5) * 14;
      // staining: darker at the base, streaks running down the panel
      const streak = Math.exp(-Math.pow((u - 0.32) / 0.06, 2)) + Math.exp(-Math.pow((u - 0.71) / 0.05, 2));
      g -= streak * 10 * (0.4 + 0.6 * v);
      g -= Math.pow(Math.max(0, v - 0.55) / 0.45, 2) * 22;
      g -= Math.pow(Math.max(0, 0.10 - v) / 0.10, 2) * 16;
      // panel joints: one vertical at u 0 and one horizontal at v 0
      const joint = Math.exp(-Math.pow(Math.min(u, 1 - u) / 0.008, 2)) + Math.exp(-Math.pow(Math.min(v, 1 - v) / 0.010, 2));
      g -= joint * 34;
      if (rnd() < 0.012) g += 12;
      const p = i * 4;
      img.data[p] = clamp(g * 1.00, 0, 255);
      img.data[p + 1] = clamp(g * 0.995, 0, 255);
      img.data[p + 2] = clamp(g * 0.975, 0, 255);
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function gravelTexture() {
  const W = 256, H = 256;
  const c = makeCanvas(W, H), ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const n = fbmCanvas(W, H, 4, 5);
  const rnd = mulberry32(3);
  for (let i = 0; i < W * H; i++) {
    const g = 118 + n[i] * 60 + (rnd() < 0.08 ? 40 : 0);
    img.data[i * 4] = g * 1.02;
    img.data[i * 4 + 1] = g * 0.94;
    img.data[i * 4 + 2] = g * 0.78;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(4, 4);
  return tex;
}

export function groundTextures() {
  // Two things read as "flat green plane" from the chase camera: a texture that
  // tiles far too finely (mipmaps average it to grey) and vertex colours with
  // no patch structure. This is a ~11 m grass/scrub tile with patches, flecks
  // and a matching normal map so raking sun shows relief.
  const S = 512;
  const patch = fbmCanvas(S, S, 4, 71);
  const mid = fbmCanvas(S, S, 5, 83);
  const fine = tileNoise(S, S, 2, 91);
  const blade = tileNoise(S, S, 3, 97);
  const c = makeCanvas(S, S), ctx = c.getContext('2d');
  const img = ctx.createImageData(S, S);
  const height = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) {
    const p = patch[i], m = mid[i], f = fine[i], b = blade[i];
    // A DETAIL map, not an albedo. The terrain's vertex colours carry the hue and the value, so this
    // texture is a near-white modulation on top of them; a full-value grass texture multiplied by a
    // full-value vertex colour gave an albedo that was the product of two mid tones, which is black.
    let r = 0.80 + p * 0.16 + m * 0.06 + f * 0.05;
    let g = 0.84 + p * 0.15 + m * 0.06 + f * 0.05;
    let bl = 0.78 + p * 0.16 + m * 0.06 + f * 0.04;
    // straw flecks and darker scrub clumps, kept low-contrast so the ground
    // does not read as popcorn under the chase camera
    const straw = Math.max(0, b - 0.74) * 1.9;
    const scrub = Math.max(0, 0.28 - b) * 1.2;
    r += straw * 0.10 - scrub * 0.22;
    g += straw * 0.08 - scrub * 0.18;
    bl += straw * 0.02 - scrub * 0.16;
    img.data[i * 4] = clamp(r, 0, 1) * 255;
    img.data[i * 4 + 1] = clamp(g, 0, 1) * 255;
    img.data[i * 4 + 2] = clamp(bl, 0, 1) * 255;
    img.data[i * 4 + 3] = 255;
    height[i] = m * 0.26 + b * 0.12;
  }
  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const nrm = new THREE.CanvasTexture(normalMapFromHeight(height, S, S, 1.6));
  nrm.wrapS = nrm.wrapT = THREE.RepeatWrapping;
  nrm.anisotropy = 4;
  return { map, normalMap: nrm };
}

export function rockTexture() {
  const W = 256, H = 256;
  const c = makeCanvas(W, H), ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const n = fbmCanvas(W, H, 5, 88);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const strata = Math.sin(y * 0.18 + n[i] * 6) * 0.5 + 0.5;
      const v = 96 + n[i] * 70 + strata * 22;
      img.data[i * 4] = v * 1.04; img.data[i * 4 + 1] = v * 0.99; img.data[i * 4 + 2] = v * 0.9; img.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function tyreTexture() {
  const W = 128, H = 256;
  const c = makeCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#333338'; ctx.fillRect(0, 0, W, H);
  const n = fbmCanvas(W, H, 4, 21);
  const img = ctx.getImageData(0, 0, W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      // two stacked tyres: a dark groove between them, lighter crown, shaded sidewall
      const band = (y % 128) / 128;                    // 0..1 within one tyre
      const groove = Math.exp(-Math.pow((band - 0.5) * 9, 2)) * 34;   // dark gap between tyres
      const crown = Math.exp(-Math.pow((band - 0.16) * 6, 2)) * 26;   // lit top face of each tyre
      const tread = Math.sin(band * Math.PI * 22) * 5;
      // bright base: this multiplies with the material colour, and a dark map on a dark
      // colour is what made the stacks render as flat black blocks under this lighting
      const v = 52 + crown * 1.9 - groove * 1.4 + tread * 2.6 + (n[i] - 0.5) * 16;
      img.data[i * 4] = v * 1.02; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v * 1.04; img.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function textTexture(text, opts = {}) {
  const W = opts.w || 1024, H = opts.h || 256;
  const c = makeCanvas(W, H), ctx = c.getContext('2d');
  if (opts.bg) { ctx.fillStyle = opts.bg; ctx.fillRect(0, 0, W, H); }
  if (opts.stripe) {
    ctx.fillStyle = opts.stripe;
    ctx.fillRect(0, 0, W, H * 0.18);
    ctx.fillRect(0, H * 0.82, W, H * 0.18);
  }
  ctx.fillStyle = opts.color || '#ffffff';
  ctx.font = `${opts.weight || 700} ${opts.size || H * 0.5}px ${opts.font || '"Barlow Condensed", sans-serif'}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (opts.letterSpacing) ctx.letterSpacing = opts.letterSpacing;
  ctx.fillText(text, W / 2, H / 2 + (opts.dy || 0));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function checkerTexture(cells = 16) {
  const S = 512;
  const c = makeCanvas(S, S), ctx = c.getContext('2d');
  const s = S / cells;
  for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) {
    ctx.fillStyle = (x + y) % 2 ? '#111' : '#eee';
    ctx.fillRect(x * s, y * s, s, s);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
