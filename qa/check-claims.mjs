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

// ---- the colour tags, read from the file's own bytes -------------------------
// ffprobe's answer depends on which build it is and on what it infers: the same files read
// bt709 on ffprobe 8.1.3 here and primaries=none / transfer=none / matrix=bt470bg on the apt
// build CI installs, and it calls an HD file bt709 when the file declares nothing at all
// (yuvj420p, no colr box, no VUI colour). A check whose verdict changes with the tool, or
// with the tool's guess, is not checking the file. So one source of truth: the colr box's
// nclx codes. ffprobe stays for what it does read correctly - codec, duration, faststart.
// No colr box, or a colr box that is not nclx, refuses the file by name. (2 Jan)
// The nclx box carries three codes from three DIFFERENT tables - ISO/IEC 14496-12 Annex E.
// One shared map read transfer 11 as smpte428; 11 is xvYCC in the transfer table and
// SMPTE 428-1 in the primaries and matrix tables, and smpte428 is transfer 17. These labels
// are diagnostics only, the verdict is "all three are 1", but a label that names the wrong
// standard sends the next reader after the wrong file. (2 Jan)
const COLR_PRIMARIES = { 1: 'bt709', 2: 'unspecified', 4: 'bt470m', 5: 'bt470bg', 6: 'smpte170m', 7: 'smpte240m', 8: 'film', 9: 'bt2020', 10: 'smpte428', 11: 'smpte431', 12: 'smpte432', 22: 'ebu3213' };
const COLR_TRANSFER = { 1: 'bt709', 2: 'unspecified', 4: 'gamma22', 5: 'gamma28', 6: 'smpte170m', 7: 'smpte240m', 8: 'linear', 9: 'log100', 10: 'log316', 11: 'iec61966-2-4', 12: 'bt1361e', 13: 'iec61966-2-1', 14: 'bt2020-10', 15: 'bt2020-12', 16: 'smpte2084', 17: 'smpte428', 18: 'arib-std-b67' };
const COLR_MATRIX = { 0: 'gbr', 1: 'bt709', 2: 'unspecified', 4: 'fcc', 5: 'bt470bg', 6: 'smpte170m', 7: 'smpte240m', 8: 'ycgco', 9: 'bt2020nc', 10: 'bt2020c', 11: 'smpte2085', 12: 'chroma-derived-nc', 13: 'chroma-derived-c', 14: 'ictcp' };
const name = (table, code) => table[code] || `code ${code}`;

function boxes(buf, start, end) {
  const out = [];
  let off = start;
  while (off + 8 <= end) {
    let size = buf.readUInt32BE(off);
    const type = buf.toString('latin1', off + 4, off + 8);
    let head = 8;
    if (size === 1) {
      if (off + 16 > end) break;
      size = Number(buf.readBigUInt64BE(off + 8));
      head = 16;
    } else if (size === 0) {
      size = end - off;
    }
    if (size < head || off + size > end) break;
    out.push({ type, start: off, body: off + head, end: off + size });
    off += size;
  }
  return out;
}

// a visual sample entry carries 78 bytes of fixed fields after its box header before any
// child box can start: 6 reserved + 2 data_reference_index + 2+2+12 pre_defined/reserved
// + 2 width + 2 height + 4+4 resolution + 4 reserved + 2 frame_count + 32 compressorname
// + 2 depth + 2 pre_defined
const VISUAL_ENTRY_HEAD = 78;

function readColr(file) {
  const buf = fs.readFileSync(file);
  const moov = boxes(buf, 0, buf.length).find((b) => b.type === 'moov');
  if (!moov) return { error: 'no moov box' };
  for (const trak of boxes(buf, moov.body, moov.end)) {
    if (trak.type !== 'trak') continue;
    const mdia = boxes(buf, trak.body, trak.end).find((b) => b.type === 'mdia');
    if (!mdia) continue;
    const minf = boxes(buf, mdia.body, mdia.end).find((b) => b.type === 'minf');
    if (!minf) continue;
    const stbl = boxes(buf, minf.body, minf.end).find((b) => b.type === 'stbl');
    if (!stbl) continue;
    const stsd = boxes(buf, stbl.body, stbl.end).find((b) => b.type === 'stsd');
    if (!stsd) continue;
    for (const entry of boxes(buf, stsd.body + 8, stsd.end)) {   // stsd: version+flags, entry_count, entries
      const kids = boxes(buf, entry.body + VISUAL_ENTRY_HEAD, entry.end);
      const colr = kids.find((b) => b.type === 'colr');
      if (!colr) continue;
      const kind = buf.toString('latin1', colr.body, colr.body + 4);
      // nclx carries the three codes this check is about. nclc is the older QuickTime form,
      // and rICC/prof carry an ICC profile instead: neither states primaries/transfer/matrix
      // in a form a browser reads the same way, so they are refused rather than guessed at.
      if (kind !== 'nclx') return { error: `colr box is ${JSON.stringify(kind)}, not nclx - it does not state primaries/transfer/matrix` };
      // nclx is colour_type(4) + primaries(2) + transfer(2) + matrix(2) + one byte whose top
      // bit is full_range_flag: eleven bytes in all. A shorter box is truncated, not untagged,
      // and reading past it would invent "tv" from an undefined byte.
      if (colr.end - colr.body < 11) return { error: `nclx box is ${colr.end - colr.body} bytes, needs 11 - it is truncated` };
      const primaries = buf.readUInt16BE(colr.body + 4);
      const transfer = buf.readUInt16BE(colr.body + 6);
      const matrix = buf.readUInt16BE(colr.body + 8);
      const range = (buf[colr.body + 10] >> 7) ? 'pc' : 'tv';   // always pc or tv: the flag is a bit
      return { kind, primaries, transfer, matrix, range, offset: colr.start };
    }
  }
  return { error: 'no colr box in the video sample entry - the file declares no colour at all' };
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

// ---- 10. every video must be faststart -------------------------------------
// A moov atom at the end of the file means a browser downloads nearly the whole
// video before it can start, and some players refuse it outright. A 10 MB piece
// shipped that way on 30 Dec and was stopped at the door by the publish chain, not
// by this checker - which is why this check exists here now: the file has to be
// refused where the claims are checked, not one step later.
{
  const vids = new Map();  // rel path -> label
  for (const p of works.pieces) {
    if (p.type !== 'video') continue;
    const rel = norm(p.src || p.url || '');
    if (rel) vids.set(rel, p.id);
  }
  for (const f of dayFiles) {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'days', f), 'utf8'));
    for (const it of (d.pieces || (d.piece ? [d.piece] : []))) {
      const rel = norm(it.src || '');
      if (rel && /\.mp4$/i.test(rel)) vids.set(rel, `${path.basename(f, '.json')}:${it.title || it.id || 'piece'}`);
    }
  }
  for (const [rel, label] of vids) {
    const file = abs(rel);
    if (!fs.existsSync(file)) continue;   // a missing file is another section's problem
    const buf = fs.readFileSync(file);
    const moov = buf.indexOf('moov');
    const mdat = buf.indexOf('mdat');
    if (moov < 0 || mdat < 0) { fail(`${label}: not a readable MP4 (moov ${moov}, mdat ${mdat}): ${rel}`); continue; }
    if (moov > mdat) fail(`${label}: NOT faststart - moov at ${moov}, mdat at ${mdat} (${(buf.length / 1e6).toFixed(1)} MB): ${rel}. Remux losslessly: ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4`);
  }
  note(`faststart: ${vids.size} video files checked (moov before mdat)`);
}

// ---- 11. every day piece must be reachable from works.js -------------------
// The day log and the index grid are built from two different files: the log from
// days/*.json, the index grid and works.json from works.js. On 30 Dec they drifted -
// PRESS was in the log and in days/index.json but missing from works.js, so the
// newest piece was absent from the index, from works.json and from everything that
// reads it. A piece that is published but unreachable is not published. This refuses
// a day piece that works.js does not carry.
{
  let missing = 0;
  for (const f of dayFiles) {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'days', f), 'utf8'));
    const items = [{ src: d.src, title: d.title }, ...(d.pieces || [])];
    for (const it of items) {
      const rel = norm(it.src || '');
      if (!rel) continue;
      const hit = works.pieces.some(p => norm(p.url) === rel || norm(p.src) === rel);
      if (!hit) {
        fail(`${path.basename(f, '.json')}: "${it.title || rel}" (${rel}) is in the day log but NOT in works.js - the index grid and works.json do not show it`);
        missing++;
      }
    }
  }
  note(`day pieces reachable from works.js: ${dayFiles.length} day files, ${missing} missing`);
}

// ---- 12. the day archive is reachable, and it reads the one manifest --------
// The log on the front page shows the days, but it is a section of a page that is
// about the work. The archive is the page that answers "is there really one every
// day": it has to exist, the front page has to link to it, and it has to read
// days/index.json rather than a list of its own, or the two drift apart the way
// works.js and days/ did.
{
  const arch = path.join(ROOT, 'days/index.html');
  if (!fs.existsSync(arch)) {
    fail('days/index.html is missing - the day archive has no page, so a /days/ link would serve raw JSON');
  } else {
    const a = fs.readFileSync(arch, 'utf8');
    if (!/index\.json/.test(a)) fail('days/index.html does not read days/index.json - an archive with its own list is a second source that will drift');
    const root = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    if (!/href="\/?days\/?"/.test(root)) fail('index.html links nowhere to /days/ - the archive is an orphan again');
    let holes = 0;
    const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'days/index.json'), 'utf8'));
    for (const e of man.days || []) {
      if (!e.hasPiece) continue;
      if (e.poster && !fs.existsSync(abs(e.poster))) { fail(`days/index.json ${e.date}: poster ${e.poster} does not exist - the archive wall would show a hole`); holes++; }
      if ((e.count || 1) > 1 && !(e.titles || []).length) { fail(`days/index.json ${e.date}: says ${e.count} pieces but names none`); holes++; }
    }
    note(`day archive: days/index.html reads index.json, linked from the front page, ${(man.days || []).length} days, ${holes} holes`);
  }
}

// ---- 13. webfonts are served from this domain, and every face resolves ------
// The type was loaded from fonts.googleapis.com until 30 Dec. Five gate runs hit a
// 429 from that CDN, which means a visitor can get a fallback face, and the page is
// judged on its type. All three families are OFL 1.1, so they are self-hosted here.
// A page that points at a third-party font host again, or a face whose file is
// missing, would fall back silently - so both are refused.
{
  const pages = ['index.html', 'days/index.html'];
  for (const rel of pages) {
    const f = path.join(ROOT, rel);
    if (!fs.existsSync(f)) continue;
    const html = fs.readFileSync(f, 'utf8');
    if (/fonts\.(googleapis|gstatic)\.com/.test(html)) fail(`${rel}: loads webfonts from a third-party host again - the fonts are self-hosted in assets/fonts`);
  }
  const fcss = path.join(ROOT, 'assets/fonts/fonts.css');
  if (!fs.existsSync(fcss)) {
    fail('assets/fonts/fonts.css is missing - the pages reference self-hosted faces that are not there');
  } else {
    const css = fs.readFileSync(fcss, 'utf8');
    const faces = [...css.matchAll(/url\('([^']+)'\)/g)].map(m => m[1]);
    const missing = faces.filter(u => !fs.existsSync(path.join(ROOT, 'assets/fonts', u)));
    if (missing.length) fail(`assets/fonts/fonts.css names ${missing.length} file(s) that do not exist: ${missing.slice(0, 3).join(', ')}`);
    if (!/Instrument Serif/.test(css) || !/Inter/.test(css) || !/JetBrains Mono/.test(css)) fail('assets/fonts/fonts.css does not declare all three families the site sets type in');
    note(`webfonts: ${faces.length} local faces, ${new Set(faces).size} files, no third-party font host`);
  }
}

// ---- 14. a card poster is shown whole, and it exists at its stated ratio -----
// The card poster is not a crop of the piece: it is a composition made for the card.
// Cropping one cuts whatever the composition put at its edge, which is how the
// CARRIER card lost the wordmark it had deliberately run off the frame. So the card
// poster has to exist, has to be at the ratio it is declared at, and the archive has
// to show it whole.
{
  const man14 = JSON.parse(fs.readFileSync(path.join(ROOT, 'days/index.json'), 'utf8'));
  let withCard = 0;
  for (const e of man14.days || []) {
    if (!e.cardPoster) continue;
    withCard++;
    const f = abs(e.cardPoster);
    if (!fs.existsSync(f)) { fail(`days/index.json ${e.date}: card poster ${e.cardPoster} does not exist`); continue; }
    if (e.cardRatio) {
      const m = /^(\d+):(\d+)$/.exec(String(e.cardRatio));
      if (m) {
        const d = probe(f);
        const s0 = d.streams.find(x => x.codec_type === 'video');
        if (s0 && s0.width && s0.height) {
          const want = Number(m[1]) / Number(m[2]), got = s0.width / s0.height;
          if (Math.abs(got - want) / want > 0.03) fail(`days/index.json ${e.date}: card poster is ${s0.width}x${s0.height} but declared ${e.cardRatio} - the card would letterbox or crop`);
        }
      }
    }
  }
  const arch14 = path.join(ROOT, 'days/index.html');
  if (fs.existsSync(arch14)) {
    const a = fs.readFileSync(arch14, 'utf8');
    if (!/cardPoster/.test(a)) fail('days/index.html ignores cardPoster - it is showing a crop of the poster instead of the composed card');
    if (!/object-fit:\s*contain/.test(a)) fail('days/index.html does not show the card poster whole (no object-fit: contain) - a composed card must never be cropped');
  }
  note(`card posters: ${withCard} days carry one, all present at their stated ratio, archive shows them whole`);
}

// ---- 15. there is no staging directory --------------------------------------
// days-pending/ was a second place a day file could live, and the file name is the
// same either way: on 30 Dec an abandoned draft sat there under 31 Dec's date. The
// site now carries future days in days/ and hides them until their day, so there is
// nothing left for a staging directory to do - and a directory that does nothing is
// a directory that eventually gets deployed by mistake.
{
  if (fs.existsSync(path.join(ROOT, 'days-pending'))) fail('days-pending/ exists again - day files live in days/ only, and future days are hidden by date, not by directory');
  else note('no days-pending/ staging directory');
}

// ---- 16. every file a day points at is in the tree, and is not empty -------
// A day file can name a src, a poster and a card poster. If any of them is absent
// the piece renders broken on its day, and the day file is the only place that
// knows the name. The gate ran 14/14 for weeks with three future days staged
// outside the tree, so this is checked here, on the files the tree will actually
// serve, not on a staging copy.
{
  let refs = 0, bad = 0;
  for (const f of dayFiles) {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'days', f), 'utf8'));
    const items = [{ src: d.src, poster: d.poster, cardPoster: d.cardPoster }, ...(d.pieces || [])];
    for (const it of items) {
      for (const key of ['src', 'poster', 'cardPoster']) {
        const rel = norm(it[key] || '');
        if (!rel) continue;
        refs++;
        const p = abs(rel);
        if (!fs.existsSync(p)) { fail(`${path.basename(f, '.json')}: ${key} ${rel} is not in the tree - that day would render a broken piece`); bad++; }
        else if (fs.statSync(p).size === 0) { fail(`${path.basename(f, '.json')}: ${key} ${rel} is an empty file`); bad++; }
      }
    }
  }
  if (!bad) note(`day media: ${refs} referenced files, all present and non-empty`);
}

// ---- 17. every video the site references declares its colour ---------------
// Two files arrived on 30 Dec tagged bt470bg (BT.601, SD) at 1080x1920, one with
// color_transfer=unknown. A browser then runs HD material through an SD matrix, so
// the picture is wrong on some screens and right on others - the worst kind of wrong.
//
// The first version of this check read a hand-written list of fields: works.pieces[].src
// and days/*.json pieces[].src. That list was wrong within the hour - the showreel lives
// in works.reel, three more files live in cuts[] and in provenance.json, and all four
// stayed untagged while the check reported green. So the list comes from the data now:
// every string anywhere in the site's JSON (and works.js, which is not JSON) that names
// a file under assets/media/ is collected and checked. A field nobody has written yet is
// covered on the day it appears, because nothing here knows the field names.
//
// The rule: bt709 primaries, transfer and matrix, and a declared range (pc or tv).
// Files the site does not reference are not checked - an unused mp4's tag means nothing.
const COLOUR_RULE_FROM = '2000-01-01';
const COLOUR_EXCEPTIONS = {
  // piece id or rel path -> { until: 'YYYY-MM-DD', why }
  // Empty: the sixteen pre-rule pieces were re-tagged on 30 Dec by copying the streams
  // and writing the VUI tags only, and the four referenced-but-missed files were done
  // the same way. Any new exception needs the day it dies; after that the file is refused.
};
{
  const MEDIA_RE = /assets\/media\/[A-Za-z0-9._\-/]+\.(?:mp4|webm|mov|m4v)/gi;
  const refs = new Map();   // rel path -> Set of where it was named
  const collect = (node, where) => {
    if (typeof node === 'string') {
      const hits = node.match(MEDIA_RE);
      if (hits) for (const h of hits) { if (!refs.has(h)) refs.set(h, new Set()); refs.get(h).add(where); }
    } else if (Array.isArray(node)) { for (const v of node) collect(v, where); }
    else if (node && typeof node === 'object') { for (const k of Object.keys(node)) collect(node[k], where); }
  };
  // every data file the site ships, not a list of the ones we remember: all of
  // assets/data/ (works.js, works.json, provenance.json, paperwork.js, ...) and every
  // day file. A JSON file is walked as a tree; a .js file is read as text, which is
  // enough to find a path in it. paperwork.js was the file that proved this needed
  // saying - thirty videos lived in it and none of them was in the first list.
  const dataDir = path.join(ROOT, 'assets/data');
  if (fs.existsSync(dataDir)) {
    for (const f of fs.readdirSync(dataDir).sort()) {
      const fp = path.join(dataDir, f);
      if (!/\.(json|js)$/i.test(f)) continue;
      const raw = fs.readFileSync(fp, 'utf8');
      if (/\.json$/i.test(f)) { try { collect(JSON.parse(raw), f); } catch (_) { collect(raw, f); } }
      else collect(raw, f);
    }
  }
  for (const f of dayFiles) collect(JSON.parse(fs.readFileSync(path.join(ROOT, 'days', f), 'utf8')), f);
  const idxPath = path.join(ROOT, 'days/index.json');
  if (fs.existsSync(idxPath)) collect(JSON.parse(fs.readFileSync(idxPath, 'utf8')), 'days/index.json');

  const today = new Date().toISOString().slice(0, 10);
  let tagged = 0, absent = 0, ffTagged = 0;
  const disagree = [];
  for (const [rel, where] of [...refs.entries()].sort()) {
    const file = abs(rel);
    if (!fs.existsSync(file)) { absent++; continue; }   // a missing file is section 16's problem
    let d;
    try { d = probe(file); } catch (e) {
      // A referenced video that cannot be decoded is not a colour problem, and it is
      // not a note either: paperwork/seal-720.mp4 reached live with no moov atom at all
      // and this check only reported it, so a file nobody can play still passed the gate.
      // It refuses the deploy now.
      fail(`${rel}: referenced by ${[...where].join(', ')} but cannot be read (${String(e.message || e).split('\n')[0].slice(0, 80)}) - re-export it from the full file`);
      continue;
    }
    const v = (d.streams || []).find(x => x.codec_type === 'video');
    if (!v) { note(`${rel}: no video stream found`); continue; }

    // what ffprobe says, kept only to report a disagreement with the file itself
    const ffOk = v.color_primaries === 'bt709' && v.color_transfer === 'bt709' && v.color_space === 'bt709';
    if (ffOk) ffTagged++;

    // what the file says: the colr box decides
    const c = readColr(file);
    const atomOk = !c.error && c.primaries === 1 && c.transfer === 1 && c.matrix === 1;
    if (ffOk !== atomOk) {
      disagree.push(`${rel}: atom ${c.error ? c.error : `${c.kind} ${c.primaries}/${c.transfer}/${c.matrix}`} (${c.error ? '-' : `${name(COLR_PRIMARIES, c.primaries)} / ${name(COLR_TRANSFER, c.transfer)} / ${name(COLR_MATRIX, c.matrix)}`}) vs ffprobe ${v.color_primaries || 'none'}/${v.color_transfer || 'none'}/${v.color_space || 'none'}`);
    }

    const bad = [];
    if (c.error) bad.push(c.error);
    else {
      if (c.primaries !== 1) bad.push(`primaries=${name(COLR_PRIMARIES, c.primaries)} (${c.primaries})`);
      if (c.transfer !== 1) bad.push(`transfer=${name(COLR_TRANSFER, c.transfer)} (${c.transfer})`);
      if (c.matrix !== 1) bad.push(`matrix=${name(COLR_MATRIX, c.matrix)} (${c.matrix})`);
    }
    if (!bad.length) { tagged++; continue; }
    const ex = COLOUR_EXCEPTIONS[rel];
    if (ex && today <= ex.until) { note(`${rel}: colour untagged (${bad.join(', ')}) - exception until ${ex.until}`); continue; }
    if (ex) { fail(`${rel}: colour exception expired on ${ex.until} and the file is still untagged (${bad.join(', ')}) - fix the file`); continue; }
    fail(`${rel}: the file does not declare bt709 colour (${bad.join(', ')}), referenced by ${[...where].join(', ')} - re-encode with -color_primaries bt709 -color_trc bt709 -colorspace bt709`);
  }

// ---- a public file must not claim a build date in the future -------------------
// Two files carry a date stamp and they mean different things. works.json's `generated`
// is when the build was made; days/index.json's `latest_day` is the newest day in the
// log, which is ahead of today while three pieces wait for their day. The first was
// stamped from the newest entry (a future day) and read as a build from the future, so
// it is clamped; the second is named for what it is and may look forward. What is
// refused: any public data file whose build-sounding key holds a date after today.
{
  const todayIST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Calcutta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const BUILD_KEYS = /^(generated|updated|built|modified|created|published_at|build_date)$/i;
  const walk = (node, where, out) => {
    if (Array.isArray(node)) return node.forEach(v => walk(v, where, out));
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
      if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && BUILD_KEYS.test(k)) out.push({ where, key: k, value: v.slice(0, 10) });
      walk(v, where, out);
    }
  };
  const stamps = [];
  const dataDir = path.join(ROOT, 'assets/data');
  for (const f of (fs.existsSync(dataDir) ? fs.readdirSync(dataDir) : [])) {
    if (!/\.json$/i.test(f)) continue;
    try { walk(JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8')), f, stamps); } catch (_) {}
  }
  const idxFile = path.join(ROOT, 'days/index.json');
  if (fs.existsSync(idxFile)) {
    const idx = JSON.parse(fs.readFileSync(idxFile, 'utf8'));
    walk(idx, 'days/index.json', stamps);
    const days = (idx.days || []).map(e => e.date).filter(Boolean).sort();
    const newest = days[days.length - 1] || null;
    if (!idx.latest_day) fail('days/index.json: no latest_day (the newest day in the log, which may be ahead of today)');
    else if (newest && idx.latest_day !== newest) fail(`days/index.json: latest_day ${idx.latest_day} is not the newest day in the log (${newest})`);
    else note(`latest_day: ${idx.latest_day} (newest day in the log; today is ${todayIST})`);
    // `last` is the day the log has reached, so it cannot be a day that has not
    // happened: a file saying the log runs to 2 Jan tells a reader the site got there.
    // posted / span / gaps / counts describe the site as it stands, so they are counted
    // over the days that have arrived and no others. (31 Dec)
    const shown = (idx.days || []).filter(e => !e.date || e.date <= todayIST);
    if (!idx.last) fail('days/index.json: no last (the day the log has reached)');
    else if (idx.last > todayIST) fail(`days/index.json: last ${idx.last} is ahead of today (${todayIST}) - the log cannot have reached a day that has not happened`);
    else if (shown.length && idx.last < shown.map(e => e.date).sort().slice(-1)[0]) fail(`days/index.json: last ${idx.last} is behind the newest day it lists (${shown.map(e => e.date).sort().slice(-1)[0]})`);
    else {
      const posted = shown.reduce((n, e) => n + (e.count || (e.hasPiece ? 1 : 0)), 0);
      if (idx.posted !== posted) fail(`days/index.json: posted ${idx.posted} but the days that have arrived hold ${posted} pieces`);
      if (idx.span !== shown.length) fail(`days/index.json: span ${idx.span} but ${shown.length} days have arrived`);
      const sum = Object.values(idx.counts || {}).reduce((a, b) => a + b, 0);
      if (sum !== posted) fail(`days/index.json: counts add up to ${sum}, not to the ${posted} pieces that have arrived`);
      if (sum === posted && idx.posted === posted) note(`index stamps: last ${idx.last}, posted ${posted}, span ${shown.length}, gaps ${idx.gaps}, counts add up to ${sum} (today ${todayIST})`);
    }
  }
  const future = stamps.filter(s => s.value > todayIST);
  if (future.length) fail('a build-sounding stamp is in the future: ' + future.map(s => `${s.where} ${s.key}=${s.value}`).join(', ') + ` (today is ${todayIST}) - name a content date for what it is instead`);
  else if (stamps.length) note(`build stamps: ${stamps.map(s => `${s.where} ${s.key}=${s.value}`).join(', ')} - none after today (${todayIST})`);
}

// ---- the archive's own arithmetic -------------------------------------------
// The count line states a total, a piece count and a breakdown. A reader can add the
// breakdown up, so it has to add up: total = with-a-piece + empty, and pieces = the
// sum of the day counts. (30 Dec: the line printed "8 days ... 8 with a piece ...
// 2 empty", which is 10 days by its own numbers.)
{
  const idxPath = path.join(ROOT, 'days/index.json');
  const pagePath = path.join(ROOT, 'days/index.html');
  if (fs.existsSync(idxPath) && fs.existsSync(pagePath)) {
    const idx = JSON.parse(fs.readFileSync(idxPath, 'utf8'));
    const page = fs.readFileSync(pagePath, 'utf8');
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Calcutta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const shown = (idx.days || []).filter(e => !e.date || e.date <= today);
    const withPiece = shown.filter(e => e.hasPiece).length;
    const pieces = shown.reduce((n, e) => n + (e.count || (e.hasPiece ? 1 : 0)), 0);
    const start = shown.filter(e => e.hasPiece).map(e => e.date).sort()[0];
    const have = new Set(shown.map(e => e.date));
    let missing = 0;
    if (start && idx.last) {
      let d = new Date(start + 'T00:00:00+05:30');
      const end = new Date(idx.last + 'T00:00:00+05:30');
      while (d <= end) {
        const k = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Calcutta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
        if (!have.has(k) && k <= today) missing++;
        d = new Date(d.getTime() + 86400000);
      }
    }
    const statesTotal = new RegExp(`var total = withPiece \\+ missing\\.length`).test(page);
    if (!statesTotal) fail('days/index.html: the count line does not state a total that equals with-a-piece + empty');
    else note(`archive count: ${withPiece + missing} days = ${withPiece} with a piece + ${missing} empty, ${pieces} pieces (the page computes the same sum)`);
    if (pieces !== shown.reduce((n, e) => n + (e.count || (e.hasPiece ? 1 : 0)), 0)) fail('archive count: the piece total disagrees with the day entries');

    // A day that holds more than one piece has to be able to hand a visitor each of
    // them. The wall draws one card per day, so a second piece is only reachable if
    // the day names it, the catalogue has an entry for it on that date, and the card
    // links it. Any of the three missing and the piece is on the site but not in the
    // log. (30 Dec)
    for (const e of shown) {
      if (!e.hasPiece || !(e.count > 1)) continue;
      const titles = e.titles || [];
      const list = e.pieces || [];
      if (list.length !== e.count) fail(`archive: ${e.date} says ${e.count} pieces but names ${list.length}`);
      for (const t of titles) {
        const hit = (works.pieces || []).some(p => p.added === e.date && p.title === t);
        if (!hit) fail(`archive: ${e.date} names the piece "${t}" but the catalogue has no entry dated that day, so the card cannot link it`);
      }
    }
    if (shown.some(e => e.hasPiece && e.count > 1) && !/Also that day:/.test(page)) {
      fail('days/index.html: a day with more than one piece draws no per-piece link, so the later pieces are unreachable from the log');
    }
  }
}

  // The atom count is the verdict. The ffprobe count is reported beside it so that a
  // tool that reads the same bytes differently is visible instead of becoming a mystery:
  // the runner's ffprobe called 18 of these files untagged while the files carried nclx
  // 1/1/1 at offset 606. (2 Jan)
  note(`colour: atom bt709: ${tagged}/${refs.size} · ffprobe bt709: ${ffTagged}/${refs.size} · disagree: ${disagree.length}${absent ? ` · ${absent} named but absent` : ''}`);
  for (const line of disagree) note(`  disagree: ${line}`);
}

// ---- verdict ---------------------------------------------------------------
if (problems.length) {
  console.error('CLAIM CHECK FAILED: ' + problems.length + ' problem(s)');
  for (const m of problems) console.error(' - ' + m);
  process.exit(1);
}
for (const n of notes) console.log('  ✓ ' + n);
console.log('claim check passed: ' + works.pieces.length + ' pieces, every measured claim re-derived from its file');
