// The claim checker. Everything the site states as a measured fact is re-derived
// from the file it describes, and the deploy is refused when they disagree.
// A warning is not enough: a wrong number that ships is a wrong number.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';

import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.SITE_ROOT || path.resolve(HERE, '..');
const FFPROBE = process.env.FFPROBE || 'ffprobe';
const problems = [];
const notes = [];
const fail = (m) => problems.push(m);
const note = (m) => notes.push(m);

const works = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/works.json'), 'utf8'));
const prov = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/provenance.json'), 'utf8'));
const abs = (p) => path.join(ROOT, String(p || '').replace(/^\//, ''));

function probe(file) {
  const out = execFileSync(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], { encoding: 'utf8' });
  return JSON.parse(out);
}
function parseDuration(tok) { // "0:35" or "1:10" or "0:34.8"
  const m = /^(\d+):(\d{2}(?:\.\d+)?)$/.exec(tok);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
const RATIOS = new Set(['16:9', '4:5', '9:16', '1:1', '21:9', '3:2', '2:3']);
function parseRatio(tok) {
  if (tok === 'vertical') return { vertical: true };
  if (tok === 'square') return { w: 1, h: 1 };
  if (!RATIOS.has(tok)) return null;   // a whitelist, so "1:10" (a duration) is never read as a shape
  const m = /^(\d+):(\d+)$/.exec(tok);
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
}
const norm = (p) => String(p || '').replace(/^\//, '');

// ---- 1. every meta claim is measured against the file ----------------------
for (const p of works.pieces) {
  if (p.type !== 'video') continue;
  const f = abs(p.url);
  if (!fs.existsSync(f)) { fail(`${p.id}: media missing at ${p.url}`); continue; }
  const d = probe(f);
  const v = d.streams.find(s => s.codec_type === 'video');
  const hasAudio = d.streams.some(s => s.codec_type === 'audio');
  const dur = Number(d.format.duration);
  const toks = String(p.meta || '').split('·').map(s => s.trim()).filter(Boolean);

  const durTok = toks.map(parseDuration).find(x => x !== null);
  if (durTok === undefined) fail(`${p.id}: card states no duration - a video card must state its measured length`);
  else if (Math.abs(durTok - dur) > 0.05) fail(`${p.id}: card says ${durTok.toFixed(2)}s, file measures ${dur.toFixed(2)}s (fix the card to the measurement, or drop the duration)`);

  const ratioTok = toks.map(parseRatio).find(x => x !== null);
  if (ratioTok && ratioTok.vertical) {
    if (!(v.height > v.width)) fail(`${p.id}: card says vertical, file is ${v.width}x${v.height}`);
  } else if (ratioTok && ratioTok.w) {
    const want = ratioTok.w / ratioTok.h, got = v.width / v.height;
    if (Math.abs(want - got) > 0.01) fail(`${p.id}: card says ${ratioTok.w}:${ratioTok.h}, file is ${v.width}x${v.height} (${got.toFixed(3)})`);
  } else if (!ratioTok) fail(`${p.id}: card states no aspect`);

  if (toks.includes('silent') && hasAudio) fail(`${p.id}: card says silent, file carries an audio stream`);
  if (toks.includes('sound') && !hasAudio) fail(`${p.id}: card says sound, file has no audio stream`);
  note(`${p.id}: ${dur.toFixed(3)}s ${v.width}x${v.height} audio=${hasAudio ? 'yes' : 'no'} - card "${p.meta}" verified`);
}

// ---- 2. poster and thumb must exist and match the piece's shape ------------
for (const p of works.pieces) {
  if (p.type === 'video') {
    for (const [kind, file] of [['poster', p.poster], ['thumb', p.thumb]]) {
      if (!file) { if (kind === 'poster') fail(`${p.id}: no poster`); continue; }
      const fp = abs(file);
      if (!fs.existsSync(fp)) { fail(`${p.id}: ${kind} missing at ${file}`); continue; }
      const s = probe(fp).streams.find(x => x.codec_type === 'video');
      const pr = s.width / s.height;
      const vr = (() => { const d = probe(abs(p.url)); const v = d.streams.find(x => x.codec_type === 'video'); return v.width / v.height; })();
      if (Math.abs(pr - vr) > 0.02) fail(`${p.id}: ${kind} is ${s.width}x${s.height} (${pr.toFixed(3)}) but the piece is ${vr.toFixed(3)} - a still with a different shape is a crop`);
    }
  }
}

// ---- 3. a tool claim needs a provenance record that names the same tools ---
for (const p of works.pieces) {
  const rec = prov.pieces[p.id];
  if (!rec) { fail(`${p.id}: no provenance record - every published piece needs one`); continue; }
  const card = (p.tools || []).map(String).sort();
  const recTools = (rec.tools || []).map(String).sort();
  if (card.length && !rec.tools_basis) fail(`${p.id}: card prints tools (${card.join(', ')}) with no basis for knowing them`);
  if (JSON.stringify(card) !== JSON.stringify(recTools)) fail(`${p.id}: card tools [${card.join(', ')}] != provenance [${recTools.join(', ')}]`);
}

// ---- 4. the date is the day the piece was made, and no piece is in two days -
const dayFiles = fs.readdirSync(path.join(ROOT, 'days')).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f));
const inDay = new Map(); // normalised url -> [dates]
for (const f of dayFiles) {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'days', f), 'utf8'));
  const items = [{ src: d.src }, ...(d.pieces || [])];
  for (const it of items) {
    const k = norm(it.src);
    if (!k) continue;
    if (!inDay.has(k)) inDay.set(k, []);
    if (!inDay.get(k).includes(d.date)) inDay.get(k).push(d.date);
  }
}
for (const p of works.pieces) {
  if (p.type === 'site') continue;   // demo sites are standing pages, not day pieces
  const dates = inDay.get(norm(p.url)) || [];
  if (dates.length > 1) fail(`${p.id}: appears in ${dates.length} day files (${dates.join(', ')}) - a piece goes in one day`);
  if (dates.length === 1 && p.added !== dates[0]) fail(`${p.id}: card says added ${p.added}, the day file that holds it says ${dates[0]}`);
  if (dates.length === 0 && !(prov.unlogged_pieces || {})[p.id]) fail(`${p.id}: in no day file and not declared as an unlogged showreel piece`);
}

// ---- 5. any size or count on the page is computed from the artifact --------
const labIndex = path.join(ROOT, 'lab/index.html');
if (fs.existsSync(labIndex)) {
  const html = fs.readFileSync(labIndex, 'utf8');
  const gdir = path.join(ROOT, 'lab/pocket-circuit');
  const claim = /([0-9]+(?:\.[0-9])?)\s*MB download/.exec(html);
  if (claim) {
    if (!fs.existsSync(gdir)) fail('lab card states a download size but lab/pocket-circuit is missing');
    else {
      let gz = 0;
      for (const f of fs.readdirSync(gdir)) {
        const fp = path.join(gdir, f);
        if (fs.statSync(fp).isFile()) gz += zlib.gzipSync(fs.readFileSync(fp), { level: 9 }).length;
      }
      const mb = (gz / 1e6).toFixed(1);
      if (claim[1] !== mb) fail(`lab card says ${claim[1]} MB download, the files gzip to ${mb} MB - the number is generated, not typed`);
      else note(`lab card size ${claim[1]} MB matches the gzipped download (${gz} bytes)`);
    }
  }
}

// ---- 6. a stock or licensed claim needs a media basis ----------------------
for (const p of works.pieces) {
  const rec = prov.pieces[p.id] || {};
  if (p.type !== 'site') continue;
  const html = (() => { const f = abs(p.url + (String(p.url).endsWith('/') ? 'index.html' : '')); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; })();
  const claimsStock = /stock|licensed/i.test(html);
  if (claimsStock && !/stock|authored/i.test(rec.media_basis || '')) fail(`${p.id}: page claims stock or licensed media but the provenance record has no media basis`);
}

// ---- 7. an honesty line on every piece that carries media, and it must not
//         claim something the file contradicts ---------------------------------
for (const p of works.pieces) {
  const carriesMedia = p.type === 'video' || p.type === 'image';
  if (!carriesMedia) continue;
  const line = String(p.honesty || '').trim();
  if (!line) { fail(`${p.id}: no honesty line - a piece with media does not publish without one`); continue; }
  const rec7 = prov.pieces[p.id] || {};
  if (!String(rec7.honesty_basis || '').trim()) fail(`${p.id}: honesty line has no basis recorded in provenance.json - a claim with no support is the thing this checker exists to stop`);
  if (/silent/i.test(line)) {
    const d = probe(abs(p.url));
    if (d.streams.some(s => s.codec_type === 'audio')) fail(`${p.id}: honesty says silent, the file has audio`);
  }
  for (const m of line.matchAll(/\b(\d+):(\d{2})\b/g)) {
    const stated = Number(m[1]) * 60 + Number(m[2]);
    const d = probe(abs(p.url));
    const actual = Number(d.format.duration);
    if (Math.abs(stated - actual) > 0.05) fail(`${p.id}: honesty line states ${m[0]}, file measures ${actual.toFixed(2)}s`);
  }
  if (/no stock|nothing stock|no third-party/i.test(line)) {
    const rec = prov.pieces[p.id] || {};
    if (!/authored/i.test(rec.media_basis || '')) fail(`${p.id}: honesty claims no stock or no third party, provenance does not support it`);
  }
}

// ---- 8. a credential on the page needs its record and its source document ---
const idxHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const creds = prov.credentials || {};
const shown = [...idxHtml.matchAll(/<a class="cred" href="([^"]+)"/g)].map(m => norm(m[1]));
if (!shown.length) note('no credentials shown on the page');
for (const src of shown) {
  const rec = Object.values(creds).find(c => norm(c.source) === src);
  if (!rec) { fail(`credential ${src} is on the page with no record in provenance.json`); continue; }
  if (!String(rec.basis || '').trim()) fail(`credential ${src} has no basis - say where the facts on the card come from`);
  if (!fs.existsSync(path.join(ROOT, src))) fail(`credential ${src} is linked but the document is missing from the tree`);
  if (!rec.issued) fail(`credential ${src} has no issue date`);
  note(`credential ${src} verified: ${rec.issuer}, issued ${rec.issued}, basis recorded`);
}
for (const [k, c] of Object.entries(creds)) {
  if (!fs.existsSync(path.join(ROOT, norm(c.source)))) fail(`credential record ${k} points at a missing document: ${c.source}`);
}

// ---- 9. a Blender piece needs its scene, or the render is unprovable ------
// A Blender render that kept no scene cannot be shown to anyone who asks whether
// it is real geometry: the file alone proves nothing. From 30 Dec 2026 a piece
// whose tools name Blender must record its scene here - the .blend file name and
// a viewport capture that ships with the piece - or the deploy is refused.
// Pieces added before that date are reported, not refused, so the check does not
// retroactively block the work that is already up.
const SCENE_RULE_FROM = '2026-12-30';
for (const p of works.pieces) {
  const rec = prov.pieces[p.id] || {};
  const tools = (rec.tools || p.tools || []).join(' ');
  if (!/blender/i.test(tools)) continue;
  const scene = rec.scene || {};
  const missing = [];
  if (!String(scene.blend || '').trim()) missing.push('no .blend name');
  if (!String(scene.viewport || '').trim()) missing.push('no viewport capture');
  else if (!fs.existsSync(abs(scene.viewport))) missing.push(`viewport capture missing from the tree: ${scene.viewport}`);
  const added = String(p.added || rec.added || '');
  if (missing.length) {
    const line = `${p.id}: Blender piece with ${missing.join(', ')}`;
    if (added >= SCENE_RULE_FROM) fail(`${line} - a piece added on or after ${SCENE_RULE_FROM} must record its scene`);
    else note(`${line} (added ${added || 'unknown'}, before ${SCENE_RULE_FROM}: reported only)`);
  } else {
    note(`${p.id}: scene recorded (${scene.blend}) with viewport capture ${scene.viewport}`);
  }
}

// ---- verdict ---------------------------------------------------------------
if (problems.length) {
  console.error('CLAIM CHECK FAILED: ' + problems.length + ' problem(s)');
  for (const m of problems) console.error(' - ' + m);
  process.exit(1);
}
for (const n of notes) console.log('  ✓ ' + n);
console.log('claim check passed: ' + works.pieces.length + ' pieces, every measured claim re-derived from its file');
