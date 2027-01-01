// The gate. Runs the whole site the way a hostile visitor would, at every width
// the parent named, and refuses to pass on anything that is not verified.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { execFileSync, spawnSync } from 'node:child_process';

// The gate runs against the tree it lives in: qa/gate.mjs inside a site tree means
// that tree, so the deployed copy can be gated by the same command the author ran.
// GATE_ROOT overrides it (the mutation harness needs that), and nothing is read from
// or written to a path outside the tree except the temp output folder.
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.GATE_ROOT || path.dirname(HERE);
const OUT = process.env.GATE_OUT || path.join(os.tmpdir(), 'gate-out');
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.md': 'text/markdown'
};

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'content-type': 'text/plain' }); res.end('404'); return;
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const ALL_WIDTHS = [
  { w: 320, h: 640, name: '320' },
  { w: 360, h: 640, name: '360' },
  { w: 390, h: 844, name: '390', phone: true },
  { w: 414, h: 896, name: '414', phone: true },
  { w: 768, h: 1024, name: '768' },
  { w: 1024, h: 768, name: '1024' },
  { w: 1280, h: 800, name: '1280' },
  { w: 1440, h: 900, name: '1440' },
  { w: 1920, h: 1080, name: '1920' }
];
const WIDTHS = process.env.GATE_WIDTHS
  ? ALL_WIDTHS.filter(vp => process.env.GATE_WIDTHS.split(',').includes(vp.name))
  : ALL_WIDTHS;

const problems = [];
const notes = [];
// A check that was killed (timeout, OOM, SIGTERM) did not run to an answer. It is not a
// failure of the site and it is not a pass: it is an incomplete run, and it says so.
const incomplete = [];
const add = (kind, msg) => { problems.push({ kind, msg }); console.log(`  ✗ [${kind}] ${msg}`); };
const ok = (msg) => { notes.push(msg); console.log(`  ✓ ${msg}`); };

// A run identity, written before any check runs. A check that reads a file out of OUT
// must prove the file came from this run: a screenshot left over from an earlier run is a
// green light on a picture this run never drew. Screenshots carry no run id of their own,
// so the run's start time is the fence: anything older than it is stale input, not a pass.
const RUN_STARTED_MS = Date.now();
const RUN_ID = `${RUN_STARTED_MS}-${Math.random().toString(36).slice(2, 8)}`;
const RUN_FILE = path.join(OUT, 'run.json');
let RUN_BEGAN_AT = RUN_STARTED_MS;
try {
  const prev = JSON.parse(fs.readFileSync(RUN_FILE, 'utf8'));
  if (prev && prev.started_at_ms && prev.started_at_ms > RUN_BEGAN_AT) RUN_BEGAN_AT = prev.started_at_ms;
} catch (_) {}
fs.writeFileSync(RUN_FILE, JSON.stringify({ run_id: RUN_ID, started_at_ms: RUN_BEGAN_AT, phase: process.argv[2] || 'all', root: ROOT, when: new Date().toISOString() }, null, 2));
const fresh = (file) => {
  try { return fs.statSync(file).mtimeMs >= RUN_BEGAN_AT; } catch (_) { return false; }
};

let BASE = 'http://127.0.0.1:8931';
const PHASE = process.argv[2] || 'all';
const want = k => PHASE === 'all' || PHASE === k;

async function attach(browser, { reduced = false, slow = false } = {}) {
  const page = await browser.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const badRequests = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => pageErrors.push(String(e)));
  page.on('requestfailed', r => {
    const u = r.url();
    const err = r.failure()?.errorText || '';
    // a lazy video that scrolls out of view is cancelled by the browser: not a fault
    if (u.startsWith('data:')) return;
    if (err.includes('ERR_ABORTED')) return;
    badRequests.push(`${err} ${u}`);
  });
  page.on('response', r => { if (r.status() >= 400) badRequests.push(`${r.status()} ${r.url()}`); });
  if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  // the site opens behind a three-level game for a first-time visitor: every
  // check below is about the site, so it arrives as a returning one. The game
  // has its own block that opens cold and plays it.
  await page.evaluateOnNewDocument(() => {
    try { localStorage.setItem('raaghav.gate.v1', 'cleared'); } catch (e) {}
  });
  if (slow) {
    const cdp = await page.target().createCDPSession();
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: 400, downloadThroughput: 400 * 1024 / 8, uploadThroughput: 400 * 1024 / 8
    });
  }
  return { page, consoleErrors, pageErrors, badRequests };
}


// The visit counter is a third-party, no-cors, fire-and-forget beacon: the page
// cannot read its answer and does not wait for it. When its host rate-limits us
// (429) the browser still logs a network error, which is not the site breaking.
// It is reported, never failed - but only the counter gets that treatment, and
// only the checks that ran in the same unit still have to pass.
const COUNTER_HOST = 'abacus.jasoncameron.dev';
function splitBeaconNoise(consoleErrors, badRequests) {
  const counterBad = (badRequests || []).filter(b => b.includes(COUNTER_HOST));
  const otherBad = (badRequests || []).filter(b => !b.includes(COUNTER_HOST));
  // the browser echoes the failed request as a bare "status of 429" console error
  const counterConsole = counterBad.length ? consoleErrors.filter(e => /status of 4\d\d/.test(e)) : [];
  // The counter is called with navigator.sendBeacon, and a beacon has no response the
  // page can see: on a rate limit the console carries a bare "status of 429" with no URL,
  // so there is nothing in badRequests to match it to, and it failed whole units on
  // 31 Dec while the pages themselves were clean. A bare 429 is that beacon and is
  // recorded as a note; any other failed resource still names its URL and still fails.
  const bareLimit = consoleErrors.filter(e => /status of 429/.test(e) && !/https?:\/\//.test(e));
  const otherConsole = consoleErrors.filter(e => !counterConsole.includes(e) && !bareLimit.includes(e));
  return { counterBad, otherBad, counterConsole, bareLimit, otherConsole };
}

// one place that turns a page's console errors into gate results, with the beacon rule
// applied: a bare 429 (no URL) is the visit counter's rate limit, not the page.
function addConsoleNoise(label, consoleErrors, add, ok) {
  const sp = splitBeaconNoise(consoleErrors, []);
  sp.otherConsole.forEach(e => add('console', `${label}: ${e}`));
  if (sp.bareLimit.length) ok(`${label}: the visit-counter beacon was rate limited (bare 429, no URL) - fire-and-forget, page unaffected`);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function settle(page, ms = 1200) { await sleep(ms); }

// Click a control the way a person does: bring it into view, let the page
// settle, aim at its centre, and check that the aim actually landed on it.
async function clickReal(page, selector, { tries = 3 } = {}) {
  for (let i = 0; i < tries; i++) {
    const box = await page.evaluate(sel => {
      const el = document.querySelector(sel);
      if (!el) return null;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      return null;
    }, selector);
    await sleep(450);
    const geo = await page.evaluate(sel => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      const inside = !!(hit && (hit === el || el.contains(hit)));
      return { x, y, inside, hit: hit ? (hit.id || hit.className || hit.tagName) : 'none' };
    }, selector);
    if (!geo) return { ok: false, why: 'missing' };
    if (!geo.inside) { await sleep(250); continue; }
    await page.mouse.click(geo.x, geo.y);
    return { ok: true, hit: geo.hit };
  }
  return { ok: false, why: 'never hit the control' };
}


async function structural(page, label) {
  // console / network hygiene
  // broken images
  const imgs = await page.$$eval('img', els => els.map(e => ({
    src: e.currentSrc || e.src, w: e.naturalWidth, h: e.naturalHeight,
    complete: e.complete, loading: e.getAttribute('loading'),
    alt: e.getAttribute('alt'),
    inView: (() => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; })()
  })));
  for (const i of imgs) {
    // complete && zero width is a real failure; an unrequested lazy image is not
    if (i.complete && !i.w) add('image', `${label}: broken image ${i.src}`);
    if (i.inView && !i.w) add('image', `${label}: image in view has no pixels ${i.src}`);
    if (i.alt === null) add('a11y', `${label}: img without alt ${i.src.split('/').pop()}`);
  }
  // videos
  const vids = await page.$$eval('video', els => els.map(v => ({
    id: v.id, src: (v.currentSrc || '').split('/').pop(), rs: v.readyState, err: v.error && v.error.code,
    w: v.videoWidth, h: v.videoHeight, paused: v.paused, muted: v.muted
  })));
  const inView = await page.evaluate(() => {
    const o = {};
    document.querySelectorAll('video').forEach(v => {
      const r = v.getBoundingClientRect();
      o[v.id || (v.currentSrc || '').split('/').pop()] =
        r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    });
    return o;
  });
  for (const v of vids) {
    const key = v.id || v.src;
    if (v.err) add('video', `${label}: video error ${v.err} on ${v.src}`);
    if (!v.w && inView[key] && v.rs > 0) add('video', `${label}: video in view with no frames ${key}`);
  }
  // anchors
  const anchors = await page.$$eval('a[href]', els => els.map(a => ({ href: a.getAttribute('href'), text: (a.textContent || '').trim().slice(0, 40) })));
  const ids = await page.$$eval('[id]', els => els.map(e => e.id));
  const idSet = new Set(ids);
  for (const a of anchors) {
    const h = a.href;
    if (!h) { add('anchor', `${label}: empty href on "${a.text}"`); continue; }
    if (h.startsWith('#')) {
      const id = h.slice(1);
      if (id && !idSet.has(id)) add('anchor', `${label}: dead in-page anchor ${h} ("${a.text}")`);
      if (h === '#') add('anchor', `${label}: href="#" placeholder ("${a.text}")`);
    } else if (h.startsWith('http') || h.startsWith('mailto:')) {
      if (h.includes('darkroom')) add('link', `${label}: darkroom still linked ("${a.text}")`);
      if (h.startsWith('mailto:') && !/^mailto:[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(h)) add('anchor', `${label}: malformed mailto ${h}`);
    } else {
      const target = new URL(h, BASE + '/').toString();
      const r = await fetch(target, { method: 'GET' }).catch(() => null);
      if (!r || !r.ok) add('anchor', `${label}: internal link ${h} -> ${r ? r.status : 'no response'}`);
    }
  }
  // horizontal overflow
  const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  if (ov.sw > ov.iw + 1) add('layout', `${label}: horizontal overflow scrollWidth ${ov.sw} > ${ov.iw}`);
  // elements sticking out
  const spill = await page.evaluate(() => {
    const out = [];
    const iw = window.innerWidth;
    const clipped = el => {
      let n = el.parentElement;
      while (n && n !== document.documentElement) {
        const cs = getComputedStyle(n);
        if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') return true;
        n = n.parentElement;
      }
      return false;
    };
    document.querySelectorAll('body *').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.visibility === 'hidden' || cs.opacity === '0') return;
      if (r.right > iw + 2 || r.left < -2) {
        // deliberate motion lives inside a clipping parent: not a layout break
        if (clipped(el)) return;
        if (el.closest('.cursor,#lightbox,.demo-banner')) return;
        out.push(`${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0] : ''} right=${Math.round(r.right)} left=${Math.round(r.left)}`);
      }
    });
    return out.slice(0, 6);
  });
  spill.forEach(s => add('layout', `${label}: element out of viewport ${s}`));
  // text that ends up invisible
  const invisible = await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('h1,h2,h3,p,a,button,span,li').forEach(el => {
      if (!el.textContent.trim()) return;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      if (r.bottom < 0 || r.top > innerHeight) return;              // only what is on screen
      if (el.closest('#lightbox') && el.closest('#lightbox').hidden) return;
      if (parseFloat(cs.opacity) < 0.05 && !el.closest('.title,.tagline,.ov-foot,.playbtn,[data-fade]')) bad.push(el.tagName + '.' + (el.className || '').toString().split(' ')[0]);
      if (cs.color === 'rgba(0, 0, 0, 0)') bad.push('transparent ' + el.tagName);
    });
    return [...new Set(bad)].slice(0, 6);
  });
  invisible.forEach(s => add('visibility', `${label}: invisible text ${s}`));
  return { imgs, vids, anchors };
}


async function occlusion(page, label, doJumps) {
  const hits = await page.evaluate(() => {
    const nav = document.querySelector('nav.nav, .nav');
    if (!nav) return [{ txt: 'no nav element found', ov: 0 }];
    const nb = nav.getBoundingClientRect();
    const out = [];
    document.querySelectorAll('h1,h2,h3,h4,p,li,button,.slate,.band-title,.band-note,.meta').forEach(el => {
      if (nav.contains(el)) return;
      const txt = (el.textContent || '').trim();
      if (!txt) return;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.5) return;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      if (r.bottom <= 0 || r.top >= innerHeight) return;
      const ov = Math.min(r.bottom, nb.bottom) - Math.max(r.top, nb.top);
      if (ov > 2 && r.left < nb.right && r.right > nb.left) out.push({ txt: txt.slice(0, 36), ov: Math.round(ov) });
    });
    return out;
  });
  if (hits.length) hits.forEach(h => add('occlusion', `${label}: "${h.txt}" is ${h.ov}px under the nav`));
  else ok(`${label}: nothing above the fold sits under the nav`);
  // nav must hold every link inside the viewport at this width
  const fit = await page.evaluate(() => {
    const links = [...document.querySelectorAll('.nav-links a')];
    if (!links.length) return null;
    const last = links[links.length - 1].getBoundingClientRect();
    return { right: Math.round(last.right), innerW: innerWidth, docW: document.documentElement.scrollWidth,
             txt: links[links.length - 1].textContent.trim() };
  });
  if (fit && fit.right > fit.innerW - 2) add('nav', `${label}: nav link "${fit.txt}" runs ${fit.right - fit.innerW}px past the right edge`);
  else if (fit) ok(`${label}: nav fits, last link ${fit.innerW - fit.right}px inside the edge`);
  if (fit && fit.docW > fit.innerW + 1) add('overflow', `${label}: page scrolls sideways (${fit.docW} > ${fit.innerW})`);
  if (!doJumps) return;
  const links = await page.evaluate(() => [...document.querySelectorAll('.nav-links a[href^="#"]')].map(a => a.getAttribute('href')));
  for (const href of links) {
    await page.evaluate(h => {
      window.scrollTo(0, 0);
      const a = [...document.querySelectorAll('.nav-links a')].find(x => x.getAttribute('href') === h);
      if (a) a.click();
    }, href);
    await new Promise(r => setTimeout(r, 700));
    const j = await page.evaluate(h => {
      const nav = document.querySelector('nav.nav, .nav');
      const nb = nav.getBoundingClientRect();
      const sec = document.querySelector(h);
      if (!sec) return { miss: true };
      const first = [...sec.querySelectorAll('.slate,.band-title,h2,p')].find(e => e.textContent.trim());
      if (!first) return { none: true };
      const r = first.getBoundingClientRect();
      return { txt: first.textContent.trim().slice(0, 28), clear: Math.round(r.top - nb.bottom) };
    }, href);
    if (j.miss) add('occlusion', `${label}: nav target ${href} is missing`);
    else if (j.clear !== undefined && j.clear < 8) add('occlusion', `${label}: jumping to ${href} leaves "${j.txt}" only ${j.clear}px below the nav`);
  }
  ok(`${label}: every nav jump lands with its first line clear of the nav (${links.length} targets)`);
}

async function run() {

  // LOUDNESS. The site standard is -18 LUFS integrated with a true peak at or under -1.0 dBTP.
  // The piece in the newest day file is what this delta deploys, so it is held to the standard
  // hard. Older pieces print as a table and do not stop the deploy: the live catalogue predates
  // the standard, and a gate that fails on twelve historical files on its first day is a gate
  // that gets switched off. Flip GATE_LOUDNESS_STRICT=1 once the backfill is done.
  if (want('sound')) {
    const TARGET = Number(process.env.GATE_LOUDNESS_TARGET || -18);
    const TOL = Number(process.env.GATE_LOUDNESS_TOL || 1.5);
    const TP_MAX = Number(process.env.GATE_LOUDNESS_TP || -1.0);
    const STRICT = process.env.GATE_LOUDNESS_STRICT === '1';
    const daysDir = path.join(ROOT, 'days');
    const dayFiles = fs.readdirSync(daysDir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    const rows = [];
    for (const f of dayFiles) {
      const d = JSON.parse(fs.readFileSync(path.join(daysDir, f), 'utf8'));
      const list = Array.isArray(d.pieces) && d.pieces.length
        ? d.pieces.map(p => ({ ...p, day: d.date }))
        : [{ ...d, day: d.date }];
      for (const p of list) if (p.src) rows.push({ day: p.day, title: p.title || p.src, src: p.src });
    }
    const newest = rows.map(r => r.day).sort().pop();
    const table = [];
    let softOff = 0;
    for (const r of rows) {
      const abs = path.join(ROOT, r.src);
      if (!fs.existsSync(abs)) { add('sound', `${r.src} is named by a day file but is not in the tree`); continue; }
      const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', abs], { encoding: 'utf8' });
      if (!String(probe.stdout || '').trim()) { table.push({ ...r, note: 'no audio stream' }); continue; }
      const res = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', abs, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
        { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      const err = String(res.stderr || '');
      const last = (re) => { const m = [...err.matchAll(re)].pop(); return m ? Number(m[1]) : null; };
      const I = last(/I:\s+(-?\d+(?:\.\d+)?) LUFS/g);
      const TP = last(/Peak:\s+(-?\d+(?:\.\d+)?) dBFS/g);
      const LRA = last(/LRA:\s+(-?\d+(?:\.\d+)?) LU/g);
      if (I == null) { incomplete.push({ kind: 'sound', msg: `sound: could not measure ${r.src} (ffmpeg gave no integrated loudness)` }); console.log(`  ? sound: no reading for ${r.src}`); continue; }
      const hard = STRICT || r.day === newest;
      const off = Math.abs(I - TARGET) > TOL || (TP != null && TP > TP_MAX);
      table.push({ ...r, I, TP, LRA, hard, off });
      const line = `${r.day} ${String(r.title).slice(0, 26).padEnd(26)} ${String(I).padStart(6)} LUFS ${String(TP).padStart(6)} dBTP ${String(LRA).padStart(4)} LRA${hard ? '  [deploying]' : ''}`;
      console.log(`  ${off && hard ? '✗' : off ? '·' : '✓'} ${line}`);
      if (hard && off) add('sound', `${r.day} ${r.title}: ${I} LUFS / ${TP} dBTP is outside ${TARGET} +/-${TOL} LUFS or above ${TP_MAX} dBTP`);
      else if (hard) ok(`sound: ${r.day} ${r.title} - ${I} LUFS / ${TP} dBTP, inside ${TARGET} +/-${TOL} LUFS and under ${TP_MAX} dBTP (the deploying piece)`);
      else if (off) softOff++;
    }
    if (softOff) ok(`sound: ${softOff} older piece(s) are outside ${TARGET} +/-${TOL} LUFS - printed above, not blocking (catalogue backfill is separate work)`);
    fs.writeFileSync(`${OUT}/loudness.json`, JSON.stringify({ target: TARGET, tol: TOL, tpMax: TP_MAX, newest, rows: table }, null, 2));
  }
  // Bind a port the OS picks. A fixed port meant two gate runs could not overlap: the
  // second one died before its first check, so the units could only be run one process
  // at a time. (2 Jan)
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  console.log(`serving ${ROOT} on ${BASE}`);
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || (fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : '/home/sandbox/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome'),
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required',
      '--force-device-scale-factor=1', '--hide-scrollbars']
  });

  // ── 1. every width: layout, media, anchors, console ──────
  if (want('layout')) for (const vp of WIDTHS) {
    const label = `${vp.name}w`;
    console.log(`\n[width ${vp.name}]`);
    const { page, consoleErrors, pageErrors, badRequests } = await attach(browser);
    await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 1, isMobile: !!vp.phone, hasTouch: !!vp.phone });
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await settle(page, 1500);
    await structural(page, label);
    await occlusion(page, label, vp.name === '390' || vp.name === '1280');
    // scroll the whole page so lazy things wake up
    await page.evaluate(async () => {
      const h = document.body.scrollHeight;
      for (let y = 0; y < h; y += window.innerHeight * 0.8) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 90)); }
      window.scrollTo(0, 0);
    });
    await settle(page, 1200);
    await structural(page, label + ' after scroll');
    // boxes first, then the shot: a screenshot taken before the geometry is read
    // can be measured against boxes that no longer line up with it
    const navBoxes = await page.evaluate(() => {
      const out = [];
      document.querySelectorAll('.brand, .nav-links a').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width > 2 && r.height > 2) {
          const col = getComputedStyle(el).color.match(/\d+/g);
          out.push({ name: (el.textContent || '').trim().slice(0, 14), x: r.left, y: r.top, w: r.width, h: r.height,
                     color: col ? col.slice(0, 3).map(Number) : null });
        }
      });
      return out;
    });
    await page.screenshot({ path: `${OUT}/front-${vp.name}.png`, fullPage: false });
    fs.writeFileSync(`${OUT}/nav-${vp.name}.json`, JSON.stringify(navBoxes));
    // every destination the page has must be reachable from the nav at this width.
    // A link set to display:none is 0x0: it cannot overflow, cannot fail contrast and
    // cannot break a click test, so nothing else here would ever notice it is gone.
    {
      const navRes = await page.evaluate(() => {
        const links = [...document.querySelectorAll('#nav .nav-links a')];
        const secs = new Set([...document.querySelectorAll('section[id],header[id],[id]')].map(e => e.id));
        const gone = [], missing = [], pages = [];
        links.forEach(a => {
          const cs = getComputedStyle(a), r = a.getBoundingClientRect();
          const t = (a.textContent || '').trim();
          if (cs.display === 'none' || cs.visibility === 'hidden' || r.width < 2 || r.height < 2) gone.push(t);
          const raw = a.getAttribute('href') || '';
          // a nav destination is either a section on this page or a page of its own;
          // an in-page anchor must resolve here, a page link is checked on disk below
          if (raw.startsWith('#')) {
            const href = raw.replace(/^#/, '');
            if (href && !secs.has(href)) missing.push(t + '->' + href);
          } else if (raw) {
            pages.push(t + '->' + raw);
          }
        });
        const target = Math.min(...links.filter(a => getComputedStyle(a).display !== 'none').map(a => Math.round(a.getBoundingClientRect().height)));
        return { n: links.length, gone, missing, pages, target };
      });
      // a page link in the nav must land on a page that exists in the tree
      const deadPages = [];
      for (const pl of (navRes.pages || [])) {
        const raw = pl.split('->')[1];
        if (/^https?:/.test(raw)) continue;
        let rel = raw.replace(/^\//, '').split('#')[0].split('?')[0];
        if (rel === '' || rel.endsWith('/')) rel += 'index.html';
        if (!fs.existsSync(path.join(ROOT, rel))) deadPages.push(pl);
      }
      if (navRes.gone.length) add('nav-reach', `${vp.name}w: ${navRes.gone.length} destination(s) in the nav not rendered: ${navRes.gone.join(', ')}`);
      else if (navRes.missing.length) add('nav-reach', `${vp.name}w: nav link points at no section: ${navRes.missing.join(', ')}`);
      else if (deadPages.length) add('nav-reach', `${vp.name}w: nav link points at a page that is not in the tree: ${deadPages.join(', ')}`);
      else ok(`${vp.name}w: all ${navRes.n} destinations rendered, smallest target ${navRes.target}px`);
    }
    // nothing dated after today in IST may render: not on the log, not on the
    // grid, not on the archive. The manifest carries future days on purpose, so
    // this is the check that keeps them off the page until their day arrives.
    if (vp.name === '1280') {
      const istToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Calcutta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'days/index.json'), 'utf8'));
      const allDays = man.days || [];
      const futureDays = allDays.filter(e => e.date && e.date > istToday).map(e => e.date);
      const visDays = allDays.filter(e => !e.date || e.date <= istToday).length;

      const logDates = await page.$$eval('#logDays [data-date]', els => els.map(e => e.getAttribute('data-date')));
      const logFuture = logDates.filter(d => d > istToday);
      if (logFuture.length) add('future', `root log renders ${logFuture.length} day(s) after ${istToday} IST: ${logFuture.join(', ')}`);
      else ok(`root log: ${logDates.length} days rendered, none after ${istToday} IST (${futureDays.length} future day(s) held back)`);

      const wk = await page.$$eval('#frontWeek button[data-date]', els => els.map(e => e.getAttribute('data-date')));
      const wkFuture = wk.filter(d => d && d > istToday);
      if (wkFuture.length) add('future', `the week strip shows a day after today: ${wkFuture.join(', ')}`);

      const gridIds = await page.$$eval('#grid .card', els => els.map(e => e.getAttribute('data-piece') || ''));
      const worksJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/works.json'), 'utf8'));
      const futurePieces = (worksJson.pieces || []).filter(x => x.added && x.added > istToday).map(x => x.id);
      const shownFuture = gridIds.filter(id => futurePieces.includes(id));
      if (shownFuture.length) add('future', `the index grid shows ${shownFuture.length} piece(s) dated after today: ${shownFuture.join(', ')}`);
      else ok(`index grid: ${gridIds.length} cards, none dated after ${istToday} IST (${futurePieces.length} held back)`);

      const ap = await browser.newPage();
      await ap.setViewport({ width: 1280, height: 900 });
      await ap.goto(BASE + '/days/', { waitUntil: 'networkidle2' });
      await sleep(900);
      const archDates = await ap.$$eval('.day[data-date]', els => els.map(e => e.getAttribute('data-date')));
      await ap.close();
      const archFuture = archDates.filter(d => d > istToday);
      if (archFuture.length) add('future', `the day archive renders ${archFuture.length} day(s) after today: ${archFuture.join(', ')}`);
      else if (archDates.length !== visDays) add('future', `the day archive renders ${archDates.length} cards but ${visDays} day(s) have arrived`);
      else ok(`day archive: ${archDates.length} cards, none after ${istToday} IST`);
    }

    // the lightbox is its own surface: check its title is actually readable
    // on it, on the widths a reader is most likely to open a piece at
    if (vp.name === '390' || vp.name === '1280') {
      // open a piece that carries the honesty label, so the label itself is measured
      await page.evaluate(() => {
        const cards = [...document.querySelectorAll('#grid .card')];
        const c = cards.find(el => /SPILL/i.test(el.textContent || '')) || cards[0];
        if (c) c.click();
      });
      await settle(page, 1400);
      // measure first, then shoot: if anything shifts between the two the boxes no
      // longer line up with the pixels and every number below is meaningless
      const lbBoxes = await page.evaluate(() => {
        const out = [];
        document.querySelectorAll('.lb-body h3, .lb-blurb, .lb-note, .lb-honest').forEach(el => {
          const r = el.getBoundingClientRect();
          if (r.width > 2 && r.height > 2) out.push({ name: (el.textContent || '').trim().slice(0, 16), x: r.left, y: r.top, w: r.width, h: r.height });
        });
        return out;
      });
      // a contrast number is worthless without knowing what it was computed from:
      // assert the label we meant to measure is actually in the set
      if (!lbBoxes.some(b => /^Honesty/i.test(b.name))) add('lightbox-honesty-missing', `${vp.name}: honesty label not in the measured boxes (${lbBoxes.map(b=>b.name).join(' | ')})`);
      await page.screenshot({ path: `${OUT}/lb-${vp.name}.png`, fullPage: false });
      fs.writeFileSync(`${OUT}/lb-${vp.name}.json`, JSON.stringify(lbBoxes));
      await page.keyboard.press('Escape');
      await settle(page, 500);
    }
    {
      const sp = splitBeaconNoise(consoleErrors, badRequests);
      sp.otherConsole.forEach(e => add('console', `${label}: ${e}`));
      pageErrors.forEach(e => add('pageerror', `${label}: ${e}`));
      sp.otherBad.forEach(e => add('network', `${label}: ${e}`));
      if (sp.counterBad.length) ok(`${label}: visit counter answered ${sp.counterBad[0].split(' ')[0]} - fire-and-forget beacon, page unaffected`);
      if (sp.bareLimit.length) ok(`${label}: the visit-counter beacon was rate limited (bare 429, no URL) - fire-and-forget, page unaffected`);
      if (!sp.otherConsole.length && !pageErrors.length && !sp.otherBad.length) ok(`${label}: console clean, no failed requests${sp.counterBad.length ? ' (visit counter aside)' : ''}`);
    }
    await page.close();
  }

  // ── 2. interaction pass at 1280 and 390 ─────────────────
  const INTERACT_ALL = [{ w: 1280, h: 800, name: '1280' }, { w: 390, h: 844, name: '390', phone: true }];
  const INTERACT_WIDTHS = process.env.GATE_INTERACT_WIDTHS
    ? INTERACT_ALL.filter(vp => process.env.GATE_INTERACT_WIDTHS.split(',').includes(vp.name))
    : INTERACT_ALL;
  if (want('interact')) for (const vp of INTERACT_WIDTHS) {
    const label = `interact-${vp.name}`;
    console.log(`\n[interaction ${vp.name}]`);
    const { page, consoleErrors, pageErrors, badRequests } = await attach(browser);
    await page.setViewport({ width: vp.w, height: vp.h, deviceScaleFactor: 1, isMobile: !!vp.phone, hasTouch: !!vp.phone });
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await settle(page, 1500);

    // nav links
    const navHrefs = await page.$$eval('.nav-links a', els => els.map(a => a.getAttribute('href')).filter(h => h && h.startsWith('#')));
    for (const h of navHrefs) {
      await page.evaluate(hh => document.querySelector(`.nav-links a[href="${hh}"]`).click(), h);
      await settle(page, 500);
      const y = await page.evaluate(() => window.scrollY);
      const target = await page.evaluate(hh => {
        const el = document.querySelector(hh); if (!el) return null;
        const r = el.getBoundingClientRect(); return Math.round(r.top);
      }, h);
      const atEnd = await page.evaluate(() => window.scrollY + innerHeight >= document.body.scrollHeight - 3);
      if (target === null) add('nav', `${label}: nav target ${h} missing`);
      else if (Math.abs(target) > 220 && !atEnd) add('nav', `${label}: nav ${h} did not land (offset ${target}px)`);
      else ok(`${label}: nav ${h} landed`);
    }
    // back to top
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await settle(page, 400);
    // the hero is the page top now, so the footer link points at #hero; #top stays in
    // the selector for pages that still use it. (31 Dec)
    const backTop = await page.$('.foot a[href="#hero"], .foot a[href="#top"], a[href="#hero"], a[href="#top"]');
    if (backTop) { await backTop.click(); await settle(page, 600); const y = await page.evaluate(() => window.scrollY); if (y > 60) add('nav', `${label}: back-to-top left at ${y}`); else ok(`${label}: back to top works`); }
    else add('nav', `${label}: no back-to-top link`);

    // filters
    const chips = await page.$$('#filters button');
    if (!chips.length) add('filter', `${label}: no filter buttons`);
    const counts = {};
    for (let i = 0; i < chips.length; i++) {
      const name = await page.evaluate(i => document.querySelectorAll('#filters button')[i].textContent.trim(), i);
      await page.evaluate(i => document.querySelectorAll('#filters button')[i].click(), i);
      await settle(page, 350);
      const shown = await page.$$eval('#grid .card', els => els.filter(e => e.offsetParent !== null).length);
      const pressed = await page.evaluate(i => document.querySelectorAll('#filters button')[i].getAttribute('aria-selected'), i);
      counts[name] = shown;
      if (shown === 0) add('filter', `${label}: filter "${name}" shows nothing`);
      if (pressed !== 'true') add('filter', `${label}: filter "${name}" not marked selected`);
    }
    ok(`${label}: filters ${JSON.stringify(counts)}`);
    await page.evaluate(() => document.querySelectorAll('#filters button')[0].click());
    await settle(page, 400);

    // the day line on the front must not be cut by the fixed transport bar
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page, 400);
    const dayline = await page.evaluate(() => {
      const p = document.getElementById('frontPending');
      const bar = document.querySelector('.transport');
      if (!p || !bar) return null;
      const r = p.getBoundingClientRect(), b = bar.getBoundingClientRect();
      return { h: Math.round(r.height), bottom: Math.round(r.bottom), barTop: Math.round(b.top),
        hidden: getComputedStyle(p).display === 'none' || p.hidden };
    });
    if (!dayline) add('front-line', `${label}: no front day line`);
    else if (!dayline.hidden && dayline.bottom > dayline.barTop) add('front-line', `${label}: the day line runs under the transport bar (${dayline.bottom} > ${dayline.barTop})`);
    else ok(`${label}: day line clears the transport bar`);

    // the pending line must not sit inside the actions, at every width we gate,
    // and it must clear the fixed transport bar. A line painted over the buttons
    // is worse than a line under the bar: nobody can read either. (Main, 28 Dec)
    for (const w of (process.env.GATE_FRONTLINE_WIDTHS || '320,360,375,390,420,520,1280').split(',').map(Number)) {
      const pp = await browser.newPage();
      await pp.setViewport({ width: w, height: 844 });
      await pp.evaluateOnNewDocument(() => { try { localStorage.setItem('raaghav.gate.v1', 'cleared'); } catch (e) {} });
      await pp.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
      await sleep(1500);
      const g = await pp.evaluate(() => {
        const l = document.getElementById('frontPending');
        const a = document.querySelector('.front-actions');
        const bar = document.querySelector('.transport');
        if (!l || !a || !bar) return null;
        if (l.hidden || getComputedStyle(l).display === 'none') return { hidden: true };
        const L = l.getBoundingClientRect(), A = a.getBoundingClientRect(), B = bar.getBoundingClientRect();
        return { hidden: false, lt: Math.round(L.top), lb: Math.round(L.bottom), ab: Math.round(A.bottom), bar: Math.round(B.top) };
      });
      if (g && !g.hidden) {
        const gap = g.lt - g.ab;
        if (gap < 4) add('front-line-gap', `@${w}: the pending line is inside the actions (gap ${gap}px, line ${g.lt}-${g.lb}, actions end ${g.ab})`);
        else if (g.lb > g.bar - 6) add('front-line-gap', `@${w}: the pending line runs under the transport bar (${g.lb} > ${g.bar - 6})`);
        else ok(`@${w}: pending line ${gap}px clear of the actions, ${g.bar - g.lb}px clear of the bar`);
      } else ok(`@${w}: no pending line on the front`);
      await pp.close();
    }



    // The spec-work disclosure belongs to the set, not to a card: a per-card
    // label dies the moment the grid order changes (it was hard-wired to SPILL,
    // then to CARRIER). One line under the grid, asserted where it lives.
    const spec = await page.evaluate(() => {
      const el = document.getElementById('specLine');
      if (!el) return { present: false };
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      const grid = document.getElementById('grid');
      const gr = grid ? grid.getBoundingClientRect() : null;
      const cards = [...document.querySelectorAll('#grid .card .honest')].map(x => x.textContent.trim());
      return { present: true, text: el.textContent.trim(), h: Math.round(r.height), w: Math.round(r.width),
        op: cs.opacity, display: cs.display, vis: cs.visibility,
        belowGrid: gr ? Math.round(r.top) >= Math.round(gr.bottom) - 2 : null,
        overflow: el.scrollWidth - el.clientWidth, cardLabels: cards.length };
    });
    if (!spec.present) add('honesty-label', `${label}: no site-level spec line (#specLine) on the page`);
    else if (!/spec work/i.test(spec.text) || !/honesty line/i.test(spec.text)) add('honesty-label', `${label}: the spec line does not say what it is for ("${spec.text}")`);
    else if (spec.h < 8 || spec.display === 'none' || spec.op === '0' || spec.vis === 'hidden') add('honesty-label', `${label}: spec line is in the DOM but not painted`);
    else if (spec.belowGrid !== true) add('honesty-label', `${label}: spec line does not sit under the grid`);
    else if (spec.overflow > 1) add('honesty-label', `${label}: spec line overflows its box by ${spec.overflow}px`);
    else if (spec.cardLabels) add('honesty-label', `${label}: ${spec.cardLabels} card(s) still carry their own disclosure line - the set speaks once`);
    else ok(`${label}: spec line under the grid, painted ${spec.w}x${spec.h}; no card carries its own disclosure (DOM only - this check cannot read text baked into card art)`);

    // lightbox: open every card, check it opens and closes
    const cardCount = await page.$$eval('#grid .card', els => els.length);
    let cycles = 0;
    for (let i = 0; i < cardCount; i++) {
      const opened = await page.evaluate(i => {
        const c = document.querySelectorAll('#grid .card')[i];
        c.scrollIntoView({ block: 'center' }); c.click(); return true;
      }, i);
      await settle(page, 320);
      const state = await page.evaluate(() => {
        const lb = document.getElementById('lightbox');
        const open = lb && (lb.hidden === false && getComputedStyle(lb).display !== 'none');
        return { open, title: (document.getElementById('lbTitle') || {}).textContent || '', media: !!document.querySelector('#lbMedia video, #lbMedia img') };
      });
      if (!state.open) add('lightbox', `${label}: card ${i} did not open the lightbox`);
      if (!state.title) add('lightbox', `${label}: card ${i} opened with no title`);
      if (!state.media) add('lightbox', `${label}: card ${i} opened with no media`);
      // the meta line must never pass under the close button: a control on top of
      // text is the same defect as a line under the transport bar. (Main, 29 Dec)
      const metaGap = await page.evaluate(() => {
        const k = document.getElementById('lbKicker'), c = document.getElementById('lbClose');
        if (!k || !c) return null;
        const kr = k.getBoundingClientRect(), cr = c.getBoundingClientRect();
        const overlapY = !(kr.bottom < cr.top || kr.top > cr.bottom);
        return { gap: Math.round(cr.left - kr.right), overlapY, kick: k.textContent.trim().slice(0, 44) };
      });
      // A centred grid overflows on BOTH sides when the content is taller than the
      // box, and the top part is unreachable because scroll cannot go negative. So:
      // nothing may start above the scroll box, and the bottom must be scrollable to.
      const reach = await page.evaluate(() => {
        const lb = document.getElementById('lightbox'), inner = lb.querySelector('.lb-inner');
        if (!inner) return null;
        lb.scrollTop = 0;
        const lr = lb.getBoundingClientRect(), ir = inner.getBoundingClientRect();
        const topGap = Math.round(ir.top - lr.top);
        lb.scrollTop = lb.scrollHeight;
        const bottomOk = inner.getBoundingClientRect().bottom <= lb.getBoundingClientRect().bottom + 1;
        lb.scrollTop = 0;
        return { topGap, bottomOk, maxScroll: lb.scrollHeight - lb.clientHeight };
      });
      if (reach && reach.topGap < -1)
        add('lightbox', `${label}: card ${i} content starts ${-reach.topGap}px above the scroll box - unreachable`);
      else if (reach && reach.maxScroll > 0 && !reach.bottomOk)
        add('lightbox', `${label}: card ${i} content runs past the bottom and will not scroll to it`);
      if (metaGap && metaGap.overlapY && metaGap.gap < 0)
        add('lightbox', `${label}: card ${i} meta line runs ${-metaGap.gap}px under the close button ("${metaGap.kick}")`);
      else if (metaGap && metaGap.overlapY && metaGap.gap >= 0 && metaGap.gap < 8)
        add('lightbox', `${label}: card ${i} meta line clears the close button by only ${metaGap.gap}px`);
      await page.evaluate(() => document.getElementById('lbClose').click());
      await settle(page, 260);
      const closed = await page.evaluate(() => {
        const lb = document.getElementById('lightbox');
        return lb.hidden === true || getComputedStyle(lb).display === 'none';
      });
      if (!closed) { add('lightbox', `${label}: card ${i} would not close`); break; }
      cycles++;
    }
    ok(`${label}: ${cycles}/${cardCount} lightbox open/close cycles`);

    // deep link
    const deepId = await page.evaluate(() => (window.WORKS && window.WORKS.pieces[2] && window.WORKS.pieces[2].id) || null);
    if (deepId) {
      await page.goto(`${BASE}/index.html#piece-${deepId}`, { waitUntil: 'load' });
      await settle(page, 1600);
      const opened = await page.evaluate(() => {
        const lb = document.getElementById('lightbox');
        return lb && lb.hidden === false && getComputedStyle(lb).display !== 'none';
      });
      if (!opened) add('deeplink', `${label}: #piece-${deepId} did not open the lightbox`); else ok(`${label}: deep link opens ${deepId}`);
    }

    // reel: the showreel is a YouTube facade now - nothing third-party may load
    // until the play button is pressed, and pressing it must produce the player
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await settle(page, 1200);
    const preReel = await page.evaluate(() => {
      const f = document.getElementById('reelFrame');
      return { frame: !!f, iframes: f ? f.querySelectorAll('iframe').length : -1,
               poster: !!(document.getElementById('reelPoster')),
               yt: [...document.querySelectorAll('script,iframe,img')].filter(e => /youtube|ytimg/.test(e.src || '')).length };
    });
    if (!preReel.frame) add('reel', `${label}: no reel frame`);
    else if (!preReel.poster) add('reel', `${label}: no poster on the reel frame`);
    else if (preReel.iframes !== 0 || preReel.yt !== 0) add('reel', `${label}: something third-party loads before the play button is pressed (${preReel.iframes} iframes, ${preReel.yt} requests)`);
    else {
      await page.evaluate(() => document.getElementById('hero').scrollIntoView({ block: 'center' }));
      await settle(page, 800);
      const aimed = await clickReal(page, '#reelPlay');
      if (!aimed.ok) add('reel', `${label}: could not reach the play button (${aimed.why})`);
      await settle(page, 1800);
      const st = await page.evaluate(() => {
        const f = document.getElementById('reelFrame');
        const ifr = f && f.querySelector('iframe');
        const vid = f && f.querySelector('video');
        // the reel now plays from this site's own file; the YouTube iframe was the old
        // player, so either one is accepted as long as it is the reel. (31 Dec)
        return { iframe: !!ifr, src: ifr ? ifr.src : '', video: !!vid, vsrc: vid ? (vid.getAttribute('src') || '') : '',
                 vready: vid ? vid.readyState : -1, vdur: vid ? (isFinite(vid.duration) ? +vid.duration.toFixed(2) : -1) : -1,
                 hidden: document.getElementById('reelPlay').classList.contains('hide') };
      });
      if (!st.iframe && !st.video) add('reel', `${label}: pressing play did not load the player`);
      else if (st.iframe && !/youtube-nocookie\.com\/embed\/qX3pRIxg5BQ/.test(st.src)) add('reel', `${label}: player is not the showreel (${st.src.slice(0, 60)})`);
      else if (st.video && !/assets\/media\/reel\.mp4/.test(st.vsrc)) add('reel', `${label}: the local player is not the reel (${st.vsrc.slice(0, 60)})`);
      else if (st.video && st.vdur > 0 && Math.abs(st.vdur - 45) > 0.5) add('reel', `${label}: the reel plays ${st.vdur}s, the page says forty-five`);
      else if (!st.hidden) add('reel', `${label}: play button still showing over the player`);
      else ok(`${label}: reel plays on press (${st.video ? 'own file, ' + st.vdur + 's' : 'youtube'}), nothing loads before it`);
    }

    // sound control both ways
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page, 700);
    const s1 = await page.evaluate(() => { const b = document.getElementById('soundBtn'); const v = document.querySelector('#frontMedia video'); return { pressed: b.getAttribute('aria-pressed'), muted: v ? v.muted : null, label: document.getElementById('soundTxt').textContent }; });
    await page.evaluate(() => document.getElementById('soundBtn').click());
    await settle(page, 700);
    const s2 = await page.evaluate(() => { const b = document.getElementById('soundBtn'); const v = document.querySelector('#frontMedia video'); return { pressed: b.getAttribute('aria-pressed'), muted: v ? v.muted : null, label: document.getElementById('soundTxt').textContent }; });
    await page.evaluate(() => document.getElementById('soundBtn').click());
    await settle(page, 700);
    const s3 = await page.evaluate(() => { const b = document.getElementById('soundBtn'); const v = document.querySelector('#frontMedia video'); return { pressed: b.getAttribute('aria-pressed'), muted: v ? v.muted : null, label: document.getElementById('soundTxt').textContent }; });
    // a still front (a piece flagged frontPoster) has no hero video and no sound control
    if (s1.muted === null) {
      const hidden = await page.evaluate(() => { const b = document.getElementById('soundBtn'); return !b || getComputedStyle(b).display === 'none' || b.offsetParent === null; });
      if (!hidden) add('sound', `${label}: still front still shows a sound control`);
      else ok(`${label}: still front has no sound control`);
    } else {
    if (s1.muted !== true) add('sound', `${label}: hero starts unmuted (${JSON.stringify(s1)})`);
    if (s2.muted !== false) add('sound', `${label}: sound on did not unmute (${JSON.stringify(s2)})`);
    if (s3.muted !== true) add('sound', `${label}: sound off did not re-mute (${JSON.stringify(s3)})`);
    if (s1.muted && !s2.muted && s3.muted) ok(`${label}: sound toggles both ways`);
    }

    // hero video playing in place
    const hero = await page.evaluate(() => { const v = document.querySelector('#frontMedia video'); return v ? { paused: v.paused, t: v.currentTime, w: v.videoWidth, muted: v.muted } : { paused: true, t: 0, w: 0, muted: true, none: true }; });
    if (hero.none) {
      const still = await page.evaluate(() => { const i = document.querySelector('#frontMedia img'); return !!(i && i.complete && i.naturalWidth > 0); });
      if (!still) add('hero', `${label}: still front has no poster image`); else ok(`${label}: still front shows its poster`);
    } else {
    if (hero.paused) add('hero', `${label}: hero video not playing`);
    if (!hero.w) add('hero', `${label}: hero video has no frames`);
    if (!hero.paused) ok(`${label}: hero plays in place (${hero.w}px wide)`);
    }

    // usable with sound off: content reachable without ever enabling sound
    const textLen = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').length);
    if (textLen < 800) add('content', `${label}: very little text without sound (${textLen})`); else ok(`${label}: ${textLen} chars of text with sound off`);

    {
      const sp = splitBeaconNoise(consoleErrors, badRequests);
      sp.otherConsole.forEach(e => add('console', `${label}: ${e}`));
      pageErrors.forEach(e => add('pageerror', `${label}: ${e}`));
      sp.otherBad.forEach(e => add('network', `${label}: ${e}`));
      if (sp.counterBad.length) ok(`${label}: visit counter answered ${sp.counterBad[0].split(' ')[0]} - fire-and-forget beacon, page unaffected`);
      if (sp.bareLimit.length) ok(`${label}: the visit-counter beacon was rate limited (bare 429, no URL) - fire-and-forget, page unaffected`);
    }
    await page.close();
  }

  // the class of bug that shipped twice in two days: something in the same vertical
// stack as a control collides with it, or a control is pushed under the fixed bar
// or below the fold. Run it as its own pass (`node gate.mjs stack`) so the interact
// run stays inside one call. (Main, 28 Dec)
  if (want('stack')) for (const vp of (process.env.GATE_STACK_WIDTHS || '320x844,360x844,375x844,390x844,420x844,520x844,768x800,768x1024,1024x800,1280x800,1440x900').split(',')) {
    const [w, h] = vp.split('x').map(Number);
    console.log(`[stack @${vp}]`);
    const pp = await browser.newPage();
    await pp.setViewport({ width: w, height: h });
    await pp.evaluateOnNewDocument(() => { try { localStorage.setItem('raaghav.gate.v1', 'cleared'); } catch (e) {} });
    await pp.goto(BASE + '/index.html' + (process.env.GATE_STACK_TREAT ? '?treat=' + process.env.GATE_STACK_TREAT : ''), { waitUntil: 'domcontentloaded' });
    await sleep(1600);
    // the day's piece is no longer the first screen - the showreel is - so this pass
    // scrolls it to the top before measuring. The rule it enforces (nothing in the
    // block hides under the transport bar, nothing is pushed past the fold) is about
    // the block when a reader is looking at it, not about which screen it lands on. (31 Dec)
    // the intro gate locks scrolling while it is open, so it has to be dismissed before
    // the block can be brought to the top - otherwise the page cannot move and the
    // measurement happens wherever the browser happens to be. (31 Dec)
    await pp.evaluate(() => { const s = document.getElementById('gateSkip'); if (s) s.click(); });
    await sleep(500);
    // scrollIntoView respects scroll-margin and can stop short of the top; the block has
    // to be measured at the top of the viewport, so set the scroll position directly and
    // then confirm it landed. (31 Dec)
    for (let k = 0; k < 3; k++) {
      await pp.evaluate(() => { const t = document.getElementById('top'); if (t) window.scrollTo(0, t.getBoundingClientRect().top + window.scrollY); });
      await sleep(350);
    }
    await sleep(400);
    const r = await pp.evaluate(() => {
      const vis = e => { const c = getComputedStyle(e), b = e.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
      const rect = e => { const b = e.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right) }; };
      const stack = [...document.querySelectorAll('#frontPending,.front-actions,.front-day,.front-title,.front-line,.front-honest,#nav')].filter(vis);
      const pairs = [];
      for (let i = 0; i < stack.length; i++) for (let j = i + 1; j < stack.length; j++) {
        const a = stack[i], b = stack[j];
        if (a.contains(b) || b.contains(a)) continue;
        const A = rect(a), B = rect(b);
        const ox = Math.min(A.r, B.r) - Math.max(A.l, B.l), oy = Math.min(A.b, B.b) - Math.max(A.t, B.t);
        if (ox > 0 && oy > 0) pairs.push({ a: a.id || a.className || a.tagName, b: b.id || b.className || b.tagName, ox, oy });
      }
      const bar = document.querySelector('.transport');
      const barTop = bar ? Math.round(bar.getBoundingClientRect().top) : null;
      const ctrls = [...document.querySelectorAll('.front-inner a, .front-inner button')].filter(vis)
        .map(e => ({ name: (e.textContent || '').trim().slice(0, 24), ...rect(e) }));
      const media = document.querySelector('.front-media');
      const MR = media ? media.getBoundingClientRect() : null;
      const front = document.querySelector('.front');
      const innerEl = document.querySelector('.front-inner');
      const IR = innerEl ? innerEl.getBoundingClientRect() : null;
      return { pairs, barTop, vh: innerHeight, ctrls,
        band: MR ? Math.round(MR.height) : null,
        mount: front ? front.className.replace('front ', '').trim() : null,
        under: barTop === null ? [] : ctrls.filter(c => c.b > barTop - 2),
        below: ctrls.filter(c => c.b > innerHeight) };
    });
    if (r.pairs.length) add('front-stack', `@${vp}: front elements overlap: ` + r.pairs.map(p => `${p.a} over ${p.b} (${p.ox}x${p.oy}px)`).join('; '));
    else ok(`@${vp}: front stack does not overlap`);
    if (r.under.length) add('front-controls', `@${vp}: controls under the transport bar: ` + r.under.map(c => `"${c.name}" ends ${c.b} > ${r.barTop}`).join('; '));
    else ok(`@${vp}: every front control clears the transport bar`);
    if (r.below.length) add('front-controls', `@${vp}: controls pushed below the fold: ` + r.below.map(c => `"${c.name}" ends ${c.b} > ${r.vh}`).join('; '));
    else ok(`@${vp}: every front control is inside the first screen`);
    // the band: the piece has to stay big enough to be worth looking at. A rule that
    // loses on specificity shows up here as a band under the bound instead of
    // silently doing nothing.
    //
    // There was a second bound here - a band taller than 72% of the screen "when the
    // piece sits above the words" - and it is gone. The break test on 30 Dec forced
    // the band to 88% of the viewport at every width and this check stayed green: at
    // 1280x800 the media is a full-bleed 0-800 with the words overlaid at 281-697, so
    // the condition it tested for was false by design and the bound could not fire.
    // A rule that its own condition keeps away from the state it was written to catch
    // is not a rule. The risk it named - no clear space for the words - belongs to the
    // layout and contrast checks, which read the words' own boxes.
    if (r.band === null) add('front-band', `@${vp}: no front media band`);
    else if (r.band < 200) add('front-band', `@${vp}: band only ${r.band}px tall (${r.mount}) - the piece is a thumbnail`);
    else ok(`@${vp}: band ${r.band}px of ${r.vh} (${Math.round(100 * r.band / r.vh)}%), ${r.mount}`);
    await pp.close();
}

  // ── a lab page is a page on this site: it wears the shell and it loads clean ──
  // The two tool pages are hand-written single files. A missing favicon (a 404 in the console)
  // and a six-column table that pushed 390px sideways both got into a draft before this
  // existed, so the gate opens them and looks. (31 Dec)
  if (want('labpages')) for (const vp of (process.env.GATE_LAB_WIDTHS || '390x844,1280x800').split(',')) {
    const [lw, lh] = vp.split('x').map(Number);
    console.log(`[labpages @${vp}]`);
    const lp = await browser.newPage();
    await lp.setViewport({ width: lw, height: lh });
    const errs = [];
    lp.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 120)); });
    lp.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 120)));
    // /lab/ itself is a page on this site too: it shipped a favicon 404 that the two tool
    // pages had already been fixed for. Every lab surface is opened here. (1 Jan)
    // third flag: does this page have to wear the full site shell? The two new pages do;
    // /lab/ is the older index of the lab and carries its own small header, so only its
    // console and its layout are asserted here. (1 Jan)
    for (const [url, dropId, shell] of [['/lab/', null, false], ['/lab/motion-gate-checker/', 'drop', true], ['/lab/how-i-judge/', null, true]]) {
      errs.length = 0;
      await lp.goto(BASE + url, { waitUntil: 'networkidle0' });
      await sleep(700);
      const r = await lp.evaluate((d) => {
        const el = d ? document.getElementById(d) : null;
        const box = el ? el.getBoundingClientRect() : null;
        return {
          nav: !!document.querySelector('.nav'),
          foot: !!document.querySelector('.foot'),
          footLinks: document.querySelectorAll('.foot-links a').length,
          drop: d ? !!(box && box.width > 40 && box.height > 40) : null,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          // a paragraph must not become a flex container: that is what pushed every <code>
          // in the checker's footer onto its own line. Inline code stays inline. (31 Dec)
          flexParas: [...document.querySelectorAll('p')].filter(e => getComputedStyle(e).display === 'flex').length,
          codeBlock: [...document.querySelectorAll('p code')].filter(e => getComputedStyle(e).display !== 'inline').length,
        };
      }, dropId);
      if (shell && !r.nav) add('labpages', `${url} @${vp}: no site nav`);
      if (shell && (!r.foot || r.footLinks < 5)) add('labpages', `${url} @${vp}: footer missing or short (${r.footLinks} links)`);
      if (dropId && !r.drop) add('labpages', `${url} @${vp}: drop zone not visible`);
      if (r.overflow > 0) add('labpages', `${url} @${vp}: ${r.overflow}px of horizontal overflow`);
      if (r.flexParas) add('labpages', `${url} @${vp}: ${r.flexParas} paragraph(s) laid out as flex - inline code breaks mid-sentence`);
      if (r.codeBlock) add('labpages', `${url} @${vp}: ${r.codeBlock} inline code element(s) are not inline`);
      if (errs.length) add('labpages', `${url} @${vp}: console not clean - ${errs.slice(0, 2).join(' | ')}`);
      else ok(`${url} @${vp}: shell, ${r.footLinks} footer links${dropId ? ', drop zone visible' : ''}, console clean, no overflow`);
    }
    await lp.close();
  }

  // ── every page on the site loads clean, and every page says what its icon is ──
  // A favicon 404 was fixed on /lab/ and left standing on /days/ because the labpages unit
  // opens only the pages somebody remembered to list. The list here is read off the tree,
  // so a page is covered the moment it ships rather than the moment it is remembered.
  // A page that declares no icon makes the browser ask for /favicon.ico, which this site
  // does not serve: the 404 is the page's, not the browser's. (1 Jan)
  if (want('console')) {
    const routes = [];
    const walk = (dir, urlBase) => {
      for (const name of fs.readdirSync(dir).sort()) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) {
          if (['qa', 'deltas', 'node_modules', '.git'].includes(name)) continue;
          walk(full, urlBase + name + '/');
        } else if (name === 'index.html' && dir !== ROOT) routes.push(urlBase);
        else if (/\.html$/.test(name) && dir === ROOT) routes.push('/' + name);
      }
    };
    walk(ROOT, '/');
    routes.sort();
    // Pages that draw with WebGL or a Godot runtime need a GPU this browser does not have,
    // so their console is not a verdict this environment can give. Their icon, their
    // status and their layout still are.
    const GPU = new Set(['/racing/', '/world/', '/lab/pocket-circuit/']);
    for (const vp of (process.env.GATE_CONSOLE_WIDTHS || '390x844,1280x800').split(',')) {
      const [cw, ch] = vp.split('x').map(Number);
      console.log(`[console @${vp}] ${routes.length} pages`);
      const cp = await browser.newPage();
      await cp.setViewport({ width: cw, height: ch });
      const errs = [], bad = [];
      cp.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 120)); });
      cp.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 120)));
      cp.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(BASE)) bad.push(r.status() + ' ' + r.url().slice(BASE.length).split('?')[0]); });
      for (const url of routes) {
        errs.length = 0; bad.length = 0;
        const gpu = GPU.has(url);
        let status = 0;
        try { const resp = await cp.goto(BASE + url, { waitUntil: 'networkidle0', timeout: 45000 }); status = resp ? resp.status() : 0; }
        catch (e) { add('console', `${url} @${vp}: did not finish loading - ${String(e).slice(0, 90)}`); continue; }
        await sleep(500);
        const r = await cp.evaluate(async () => {
          const link = document.querySelector('link[rel~="icon"]');
          let iconStatus = null;
          if (link) { try { const res = await fetch(link.href, { cache: 'no-store' }); iconStatus = res.status; } catch (e) { iconStatus = 0; } }
          return { hasIcon: !!link, iconHref: link ? link.getAttribute('href') : null, iconStatus,
                   overflow: document.documentElement.scrollWidth - window.innerWidth };
        });
        if (status !== 200) add('console', `${url} @${vp}: answers ${status}`);
        if (!r.hasIcon) add('console', `${url} @${vp}: no favicon declared - a browser then asks for /favicon.ico, which this site does not serve`);
        else if (r.iconStatus !== 200) add('console', `${url} @${vp}: favicon ${r.iconHref} answers ${r.iconStatus}`);
        if (r.overflow > 0) add('console', `${url} @${vp}: ${r.overflow}px of horizontal overflow`);
        // a missing icon already names its own 404 above; every other 4xx is its own problem
        const missing = [...new Set(bad)].filter(x => !/\/favicon\.ico$/.test(x));
        if (missing.length) add('console', `${url} @${vp}: ${missing.slice(0, 3).join(', ')}`);
        if (gpu) { ok(`${url} @${vp}: ${status}, icon ${r.iconHref}, ${r.overflow}px overflow (console not judged - needs a GPU)`); continue; }
        if (errs.length) add('console', `${url} @${vp}: console not clean - ${[...new Set(errs)].slice(0, 2).join(' | ')}`);
        else if (r.hasIcon && r.iconStatus === 200 && r.overflow <= 0 && !missing.length) ok(`${url} @${vp}: icon ${r.iconHref}, console clean, no 404, no overflow`);
      }
      await cp.close();
    }
  }

  // ── every piece a day names must be openable from the log ──────────────
  // A day that holds more than one piece used to name the others in plain text: the
  // names were there, the route was not, so the piece could not be watched at all.
  // Assert the route, not the label. (28 Dec)
  if (want('pieces')) for (const vp of (process.env.GATE_PIECES_WIDTHS || '390x844,1280x800').split(',')) {
    const [w, h] = vp.split('x').map(Number);
    console.log(`[pieces @${vp}]`);
    const pp = await browser.newPage();
    await pp.setViewport({ width: w, height: h });
    await pp.evaluateOnNewDocument(() => { try { localStorage.setItem('raaghav.gate.v1', 'cleared'); } catch (e) {} });
    await pp.goto(BASE + '/index.html', { waitUntil: 'networkidle0' });
    await sleep(1800);
    const names = await pp.evaluate(() => [...document.querySelectorAll('.log-more-b')].map(b => b.textContent.trim()));
    if (!names.length) add('pieces', `@${vp}: no second piece has a control in the log`);
    else {
      const bad = [];
      for (const n of names) {
        const r = await pp.evaluate(async (name) => {
          const b = [...document.querySelectorAll('.log-more-b')].find(x => x.textContent.trim() === name);
          if (!b) return { why: 'control vanished' };
          b.click();
          await new Promise(r => setTimeout(r, 1400));
          const box = document.getElementById('lightbox'), t = document.getElementById('lbTitle');
          const out = { open: box ? !box.hidden : false, title: t ? t.textContent.trim() : null,
            src: (document.querySelector('#lbMedia video, #lbMedia img') || {}).getAttribute ? (document.querySelector('#lbMedia video, #lbMedia img') || {}).getAttribute('src') : null };
          const c = document.getElementById('lbClose'); if (c) c.click();
          await new Promise(r => setTimeout(r, 300));
          return out;
        }, n);
        if (!r.open) bad.push(`${n}: dialog did not open`);
        else if (r.title !== n) bad.push(`${n}: opened "${r.title}" instead`);
        else if (!r.src) bad.push(`${n}: opened with no media`);
      }
      if (bad.length) add('pieces', `@${vp}: ` + bad.join('; '));
      else ok(`@${vp}: every second piece opens from the log (${names.join(', ')})`);
    }
    await pp.close();
  }

  // ── a piece must not say the same disclaimer twice ──────────────────────
  // The dialog renders the labelled honesty block from the piece's honesty field and
  // the note from its note field. When the two carry the same sentence the visitor
  // reads the same disclaimer twice in one screen. Assert they are not the same claim.
  if (want('honesty')) for (const vp of (process.env.GATE_HONESTY_WIDTHS || '390x844,1280x800').split(',')) {
    const [w, h] = vp.split('x').map(Number);
    console.log(`[honesty @${vp}]`);
    const pp = await browser.newPage();
    await pp.setViewport({ width: w, height: h });
    await pp.evaluateOnNewDocument(() => { try { localStorage.setItem('raaghav.gate.v1', 'cleared'); } catch (e) {} });
    await pp.goto(BASE + '/index.html', { waitUntil: 'networkidle0' });
    await sleep(1800);
    const names = await pp.evaluate(() => [...document.querySelectorAll('.log-more-b')].map(b => b.textContent.trim()));
    const titles = [null, ...names];              // null = the day's lead, opened by the card
    for (const name of titles) {
      const r = await pp.evaluate(async (want) => {
        if (want) {
          const b = [...document.querySelectorAll('.log-more-b')].find(x => x.textContent.trim() === want);
          if (!b) return { skip: true };
          b.click();
        } else {
          const card = document.querySelector('.log-more-b') && document.querySelector('.log-more-b').closest('[role], a, article, li, div');
          if (!card) return { skip: true };
          card.click();
        }
        await new Promise(r => setTimeout(r, 1400));
        const t = document.getElementById('lbTitle');
        const hon = document.querySelector('.lb-honest');
        const note = document.querySelector('.lb-note');
        const words = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(x => x.length > 3);
        const A = new Set(words(hon && hon.textContent)), B = new Set(words(note && note.textContent));
        let shared = 0; A.forEach(x => { if (B.has(x)) shared++; });
        const jac = (A.size && B.size) ? shared / (A.size + B.size - shared) : 0;
        const out = { title: t ? t.textContent.trim() : null, hon: hon ? hon.textContent.trim().length : 0,
          note: note ? note.textContent.trim().length : 0, jac: Math.round(jac * 100) };
        const c = document.getElementById('lbClose'); if (c) c.click();
        await new Promise(r => setTimeout(r, 300));
        return out;
      }, name);
      if (r && !r.skip && r.hon > 0 && r.note > 0) {
        if (r.jac >= 55) add('honesty-once', `@${vp}: "${r.title}" says the same thing twice (honesty and note share ${r.jac}% of their words)`);
        else ok(`@${vp}: "${r.title}" honesty and note are different claims (${r.jac}% shared)`);
      }
    }
    await pp.close();
  }

  // ── 3. reduced motion ───────────────────────────────────
  if (want('interact')) {
    const label = 'reduced-motion';
    console.log('\n[reduced motion]');
    const { page, consoleErrors, pageErrors } = await attach(browser, { reduced: true });
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await settle(page, 2000);
    const state = await page.evaluate(() => {
      const t = document.querySelector('.title');
      const cs = t ? getComputedStyle(t) : null;
      const vis = [];
      document.querySelectorAll('h1,h2,h3,.card,.scene,.webtile').forEach(el => {
        const r = el.getBoundingClientRect(); const c = getComputedStyle(el);
        if (r.height > 4 && parseFloat(c.opacity) < 0.1) vis.push(el.className || el.tagName);
      });
      return { titleOpacity: cs && cs.opacity, hidden: vis.slice(0, 6), anim: cs && cs.animationName };
    });
    if (state.hidden.length) add('reduced-motion', `content hidden under reduced motion: ${state.hidden.join(', ')}`);
    await page.screenshot({ path: `${OUT}/reduced-motion.png` });
    await page.evaluate(async () => { const h = document.body.scrollHeight; for (let y = 0; y < h; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); } });
    await settle(page, 800);
    const after = await page.evaluate(() => {
      const vis = [];
      document.querySelectorAll('h1,h2,h3,.card,.scene,.webtile').forEach(el => {
        const r = el.getBoundingClientRect(); const c = getComputedStyle(el);
        if (r.height > 4 && parseFloat(c.opacity) < 0.1) vis.push(el.className || el.tagName);
      });
      return vis.slice(0, 6);
    });
    if (after.length) add('reduced-motion', `still hidden after scroll: ${after.join(', ')}`);
    else ok('reduced motion: everything visible');
    const still = await page.evaluate(() => { const v = document.querySelector('#frontMedia video'); return v ? { paused: v.paused, poster: !!v.poster } : { paused: true, poster: true }; });
    if (!still.paused) add('reduced-motion', 'the front piece is still running under reduced motion');
    else ok('reduced motion: the front piece is held still');
    addConsoleNoise(label, consoleErrors, add, ok);
    if (pageErrors.length) pageErrors.forEach(e => add('pageerror', `${label}: ${e}`));
    await page.close();
  }

  // ── overflow ────────────────────────────────────────────
  // A document-level clamp (html{overflow-x:clip}) makes a scrollWidth comparison
  // meaningless: it reports 390 whatever is out there. So look for the thing itself -
  // an element past the viewport that no ancestor clips. That is what would actually
  // be reachable, or would push a phone sideways where the clamp is not honoured.
  async function overflowCheck(page, label) {
    await page.evaluate(async () => {
      const h = document.body.scrollHeight;
      for (let y = 0; y < h; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 50)); }
      window.scrollTo(0, 0);
      await new Promise(r => setTimeout(r, 400));
    });
    const res = await page.evaluate(() => {
      const iw = window.innerWidth, bad = [];
      document.querySelectorAll('*').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return;
        // only the right side: a negative left edge never extends the document or
        // gives a phone anything to scroll to, and decorative bleeds use it deliberately
        if (!(r.right > iw + 2)) return;
        let e = el.parentElement, clipped = false;
        while (e && e !== document.body && e !== document.documentElement) {
          const cs = getComputedStyle(e);
          if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') { clipped = true; break; }
          e = e.parentElement;
        }
        // body and html are excluded on purpose: their overflow is the thing under test.
        // Counting body's overflow-x:hidden as a clip would make this check pass always.
        if (clipped) return;
        bad.push({ tag: el.tagName, cls: (el.className || '').toString().slice(0, 28), left: Math.round(r.left), right: Math.round(r.right) });
      });
      return { iw, n: bad.length, bad: bad.slice(0, 4) };
    });
    if (res.n) add('overflow', `${label}: ${res.n} element(s) past the ${res.iw}px viewport with no clipping ancestor - ` + res.bad.map(b => `${b.tag}.${b.cls} [${b.left}..${b.right}]`).join('; '));
    else ok(`${label}: nothing past the viewport without a clipping ancestor`);
  }

  // ── 3b. the demo subpages ───────────────────────────────
  if (want('layout')) for (const sub of ['web/lohavira/', 'web/bhunno/', 'web/aalind-studio/', 'web/chhaon/']) {
    for (const vp of [{ w: 390, h: 844, phone: true, n: '390' }, { w: 1280, h: 800, n: '1280' }]) {
      const label = `${sub}@${vp.n}`;
      const { page, consoleErrors, pageErrors, badRequests } = await attach(browser);
      await page.setViewport({ width: vp.w, height: vp.h, isMobile: !!vp.phone, hasTouch: !!vp.phone });
      const resp = await page.goto(BASE + '/' + sub, { waitUntil: 'load' });
      if (!resp || !resp.ok()) { add('subpage', `${label}: HTTP ${resp && resp.status()}`); await page.close(); continue; }
      await settle(page, 1200);
      await structural(page, label);
      const banner = await page.evaluate(() => {
        const b = document.getElementById('demo-banner');
        if (!b) return null;
        const cs = getComputedStyle(b); const r = b.getBoundingClientRect();
        return { visible: cs.display !== 'none' && r.height > 4, text: b.innerText.replace(/\s+/g, ' ').slice(0, 90) };
      });
      if (!banner || !banner.visible) add('subpage', `${label}: demo banner missing or invisible`);
      else ok(`${label}: banner "${banner.text}"`);
      const back = await page.evaluate(() => {
        const a = document.querySelector('#demo-banner a, a[href*="raaghav-arora"], a[href*="../"]');
        return a ? a.getAttribute('href') : null;
      });
      if (!back) add('subpage', `${label}: no way back to the portfolio`);
      await overflowCheck(page, label);
      addConsoleNoise(label, consoleErrors, add, ok);
      pageErrors.forEach(e => add('pageerror', `${label}: ${e}`));
      badRequests.forEach(e => add('network', `${label}: ${e}`));
      await page.close();
    }
  }

  // ── 4. slow connection ──────────────────────────────────
  if (want('interact')) {
    const label = 'slow-3g';
    console.log('\n[slow connection]');
    const { page, consoleErrors, badRequests } = await attach(browser, { slow: true });
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    const t0 = Date.now();
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await settle(page, 3500);
    const first = await page.evaluate(() => ({
      text: document.body.innerText.length,
      poster: (document.querySelector('#frontMedia img') || {}).src || null,
      painted: !!document.querySelector('.front-title') && document.querySelector('.front-title').textContent.trim().length > 0,
      fonts: document.fonts ? document.fonts.status : 'n/a'
    }));
    const ms = Date.now() - t0;
    if (!first.painted) add('slow', `${label}: nothing painted at 3.5s`);
    await page.screenshot({ path: `${OUT}/slow-3g.png` });
    ok(`${label}: painted in ${ms}ms, ${first.text} chars, fonts ${first.fonts}`);
    addConsoleNoise(label, consoleErrors, add, ok);
    badRequests.filter(b => !b.includes('favicon')).forEach(e => add('network', `${label}: ${e}`));
    await page.close();
  }

  // ── 4b. the PAPERWORK series page ───────────────────────
  // the series page was pulled on 21 Dec with the pieces it documented; set
  // GATE_SKIP_PAPERWORK=1 while it is off the site rather than deleting the check
  for (const vp of (process.env.GATE_SKIP_PAPERWORK ? [] : [{ w: 390, h: 844, phone: true, n: '390' }, { w: 1280, h: 800, n: '1280' }])) {
    const label = `paperwork@${vp.n}`;
    const { page, consoleErrors, pageErrors, badRequests } = await attach(browser);
    await page.setViewport({ width: vp.w, height: vp.h, isMobile: !!vp.phone, hasTouch: !!vp.phone });
    const resp = await page.goto(BASE + '/paperwork/', { waitUntil: 'load' });
    if (!resp || !resp.ok()) {
      // a 404 on paperwork/ is this tree lacking the page, not the site failing: say
      // so and skip it, so a gate reader is never trained to ignore a red line
      const local = fs.existsSync(path.join(process.env.SITE_ROOT || '.', 'paperwork', 'index.html'));
      if (!local) { ok(`${label}: skipped - this tree has no paperwork/index.html`); await page.close(); continue; }
      add('paperwork', `${label}: HTTP ${resp && resp.status()}`); await page.close(); continue;
    }
    await settle(page, 1200);
    const shape = await page.evaluate(() => {
      const items = [...document.querySelectorAll('.pw-item')];
      return {
        items: items.length,
        cards: document.querySelectorAll('.pw-card').length,
        titles: items.map(i => (i.querySelector('.pw-title') || {}).textContent || ''),
        noPoster: items.filter(i => { const v = i.querySelector('video'); return !v || !v.getAttribute('poster'); }).length,
        noBlurb: items.filter(i => !((i.querySelector('.pw-blurb') || {}).textContent || '').trim()).length,
        noNote: items.filter(i => !((i.querySelector('.pw-note') || {}).textContent || '').trim()).length,
        sw: document.documentElement.scrollWidth, iw: innerWidth,
        navLink: !!document.querySelector('.nav-links a[href="./"], .nav-links a[href="/paperwork/"], .nav-links a[href$="paperwork/"]'),
        stand: (document.querySelector('.pw-stand') || {}).textContent || ''
      };
    });
    if (shape.items !== 15) add('paperwork', `${label}: ${shape.items} tiles, expected 15`);
    if (shape.cards !== 21) add('paperwork', `${label}: ${shape.cards} archive cards, expected 21`);
    if (shape.noPoster) add('paperwork', `${label}: ${shape.noPoster} tiles without a poster`);
    if (shape.noBlurb) add('paperwork', `${label}: ${shape.noBlurb} tiles without a blurb`);
    if (shape.noNote) add('paperwork', `${label}: ${shape.noNote} tiles without a provenance note`);
    if (shape.sw > shape.iw + 1) add('paperwork', `${label}: horizontal overflow ${shape.sw} > ${shape.iw}`);
    if (!shape.navLink) add('paperwork', `${label}: no nav entry`);
    if (!/No footage, no stock, no client material/.test(shape.stand)) add('paperwork', `${label}: standfirst missing`);
    else ok(`${label}: ${shape.items} tiles, ${shape.cards} cards, standfirst and nav present`);
    await page.screenshot({ path: `${OUT}/paperwork-${vp.n}.png` });
    if (want('interact')) {
      await page.evaluate(() => document.querySelector('.pw-item').scrollIntoView({ block: 'center' }));
      await settle(page, 1800);
      const playing = await page.evaluate(() => { const v = document.querySelector('.pw-item video'); return { src: v.currentSrc || v.src, paused: v.paused, t: v.currentTime }; });
      if (!playing.src) add('paperwork', `${label}: preview never loaded in view`);
      else if (playing.paused) add('paperwork', `${label}: preview not playing in view (t=${playing.t})`);
      else ok(`${label}: preview plays in view (${playing.src.split('/').pop()})`);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await settle(page, 900);
      const paused = await page.evaluate(() => [...document.querySelectorAll('.pw-item video')].every(v => v.paused));
      if (!paused) add('paperwork', `${label}: a preview is still playing off screen`);
      else ok(`${label}: previews pause off screen`);
      await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('.pw-item .pw-open').click(); });
      await settle(page, 1000);
      const lbOpen = await page.evaluate(() => { const lb = document.getElementById('lightbox'); const v = lb.querySelector('video'); return { open: !lb.hidden, src: v ? v.src : '', title: (document.getElementById('lbTitle') || {}).textContent || '', note: ((document.getElementById('lbNote') || {}).textContent || '').length }; });
      if (!lbOpen.open) add('paperwork', `${label}: clicking a tile did not open the lightbox`);
      else if (!/\.mp4$/.test(lbOpen.src)) add('paperwork', `${label}: lightbox opened ${lbOpen.src || 'nothing'}`);
      else if (!lbOpen.note) add('paperwork', `${label}: lightbox has no note`);
      else ok(`${label}: full file opens (${lbOpen.src.split('/').pop()}) for ${lbOpen.title}`);
      await page.keyboard.press('Escape'); await settle(page, 500);
      const closed = await page.evaluate(() => document.getElementById('lightbox').hidden);
      if (!closed) add('paperwork', `${label}: Escape did not close the lightbox`);
      else ok(`${label}: Escape closes it`);
    }
    addConsoleNoise(label, consoleErrors, add, ok);
    pageErrors.forEach(e => add('pageerror', `${label}: ${e}`));
    badRequests.filter(b => !b.includes('favicon')).forEach(e => add('network', `${label}: ${e}`));
    await page.close();
  }

  // ── 4c. the day log holds more than one piece on a busy day ─
  {
    const label = 'daylog@1280';
    const { page, consoleErrors, pageErrors } = await attach(browser);
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(BASE + '/', { waitUntil: 'load' });
    await settle(page, 1400);
    await page.evaluate(() => { const s = document.getElementById('index'); if (s) s.scrollIntoView(); });
    await settle(page, 900);
    const log = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#logDays .logcard')].map(c => ({
        date: c.getAttribute('data-date'),
        head: (c.querySelector('.log-n') || {}).textContent || '',
        more: (c.querySelector('.log-more') || {}).textContent || '',
        hasMore: !!c.querySelector('.log-more')
      }));
      return {
        cards,
        line: (document.getElementById('logLine') || {}).textContent || '',
        frontTitle: (document.querySelector('.front-title') || {}).textContent || '',
        idx: window.__log || { days: [] }
      };
    });
    // data-driven: the busiest day and a one-piece day come from the index, not from
    // dates frozen on the day this check was written
    const idxDays = (log.idx.days || []).filter(d => d.hasPiece);
    const busyDay = idxDays.slice().sort((a, b) => b.count - a.count)[0];
    const busyCard = busyDay ? log.cards.filter(c => c.date === busyDay.date)[0] : null;
    const oneDay = idxDays.filter(d => d.count === 1)[0];
    const oneCard = oneDay ? log.cards.filter(c => c.date === oneDay.date)[0] : null;
    if (!busyDay || !busyCard) add('daylog', `${label}: no day card for the busiest day in the index`);
    else if (busyDay.count > 1 && !busyCard.head.endsWith(`· ${busyDay.count} PIECES`)) add('daylog', `${label}: ${busyDay.date} head reads "${busyCard.head}", data says ${busyDay.count}`);
    else if (busyDay.count > 1 && busyDay.titles && busyDay.titles.length) {
      // the "also that day" line must name every piece that is not the day's lead,
      // and must not name the lead itself: the lead is the card's own title
      const others = busyDay.titles.filter(t => t !== busyDay.title);
      const missing = others.filter(t => !busyCard.more.includes(t));
      const leadListed = busyCard.more.indexOf("Also that day: " + busyDay.title) === 0 ||
        busyCard.more.split(" · ").indexOf(busyDay.title) > -1;
      if (missing.length) add('daylog', `${label}: ${busyDay.date} does not list ${missing.join(', ')} ("${busyCard.more.slice(0, 60)}")`);
      else if (leadListed) add('daylog', `${label}: ${busyDay.date} lists its own lead "${busyDay.title}" as an "also that day"`);
      else ok(`${label}: ${busyDay.date} records ${busyDay.count} pieces and lists the ${others.length} that are not its lead`);
    }
    else if (oneCard && oneCard.hasMore) add('daylog', `${label}: a one-piece day grew an "also that day" line`);
    else ok(`${label}: ${busyDay.date} records ${busyDay.count} pieces, one-piece days clean`);
    // the line must match the data, not a number frozen on the day it was written
    const idx = await page.evaluate(async () => (await (await fetch('days/index.json', { cache: 'no-store' })).json()));
    const want = `${idx.posted} ${idx.posted === 1 ? 'piece' : 'pieces'} across ${idx.span} ${idx.span === 1 ? 'day' : 'days'}`;
    if (!log.line.startsWith(want)) add('daylog', `${label}: the log line reads "${log.line}" but the data says "${want}"`);
    // and the line must not explain absences: "missing numbers are days with nothing
    // posted" was cut on 29 Dec because it teaches a stranger about a hole they would
    // never have noticed. A startsWith check cannot see the tail, so this one does.
    else if (/missing numbers|nothing posted/i.test(log.line)) add('daylog', `${label}: the log line still explains gaps - "${log.line}"`);
    else if (!/Newest first\.$/.test(log.line.trim())) add('daylog', `${label}: the log line does not end with the reading instruction - "${log.line}"`);
    else ok(`${label}: log line "${log.line.slice(0, 60)}"`);
    // The front shows TODAY's piece when today has one, and otherwise the newest
    // day that is not in the future. A day filed ahead of its date must never front
    // the page - the house rule - so "newest day in the index" is the wrong
    // expectation the moment a piece is prepared the night before. (29 Dec)
    const istToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Calcutta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const withPiece = (idx.days || []).filter(d => d.hasPiece);
    const todays = withPiece.filter(d => d.date === istToday)[0];
    const newest = todays || withPiece.filter(d => d.date <= istToday).slice(-1)[0] || {};
    const future = withPiece.filter(d => d.date > istToday);
    if (!newest.title) add('daylog', `${label}: days/index.json has no day with a piece on or before today`);
    else if (!String(log.frontTitle).includes(newest.title)) add('daylog', `${label}: the front is showing "${log.frontTitle}", expected "${newest.title}" (today ${istToday})`);
    else if (future.length && future.some(d => String(log.frontTitle).includes(d.title) && d.title !== newest.title)) add('daylog', `${label}: the front is showing a future day's piece`);
    else ok(`${label}: front shows ${newest.title}${todays ? ' (today\'s piece)' : ''}${future.length ? `, and does not front the ${future.length} future day(s): ${future.map(d => d.title).join(', ')}` : ''}`);
    addConsoleNoise(label, consoleErrors, add, ok);
    pageErrors.forEach(e => add('pageerror', `${label}: ${e}`));
    await page.screenshot({ path: `${OUT}/daylog-1280.png` });
    await page.close();
  }

  // ── 4d. the opening: a real game that gates the site ────────
  if (want('interact') && !process.env.GATE_SKIP_GAME) {
    // the game is part of the interact phase, so it follows the same width filter:
    // when interact is run for one width, the game must not quietly run both and
    // double the phase's cost.
    const gameWant = process.env.GATE_GAME_WIDTHS
      || (process.env.GATE_INTERACT_WIDTHS ? process.env.GATE_INTERACT_WIDTHS : null);
    const gameWidths = [{ w: 390, h: 844, phone: true, n: '390' }, { w: 1280, h: 800, n: '1280' }]
      .filter(vp => !gameWant || gameWant.split(',').includes(vp.n));
    for (const vp of gameWidths) {
      const label = `game@${vp.n}`;
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', e => errs.push(String(e)));
      page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
      await page.setViewport({ width: vp.w, height: vp.h, isMobile: !!vp.phone, hasTouch: !!vp.phone });
      await page.goto(BASE + '/', { waitUntil: 'load' });
      await settle(page, 900);
      await page.evaluate(() => { window.__marker = 1; });
      const cold = await page.evaluate(() => ({
        gateShown: !document.getElementById('gate').hasAttribute('hidden'),
        gated: document.body.classList.contains('is-gated'),
        hiddenSections: document.querySelectorAll('main > [data-gate]').length,
        visibleFront: (function () { const f = document.getElementById('top'); return f ? getComputedStyle(f).display !== 'none' : false; })()
      }));
      if (!cold.gateShown || !cold.gated) add('game', `${label}: the site was not gated on a cold visit`);
      else if (cold.visibleFront) add('game', `${label}: the front was visible behind the gate`);
      else ok(`${label}: cold visit is gated, ${cold.hiddenSections} sections held back`);

      // play it: press only when the playhead is genuinely inside the range.
      // The state is polled every 25ms while the intro runs. If the page navigates
      // during that poll the frame detaches and page.evaluate throws, and the whole
      // unit used to die as a harness crash ("Attempted to use detached Frame") - which
      // reads as a broken build when the real finding is that the page reloaded. Poll
      // through this guard so a navigation is recorded as the failure it is. (30 Dec:
      // two crashes in a row on this exact step, both at 1280.)
      let detached = false;
      const stateOf = async () => {
        try { return await page.evaluate(() => window.__gate.state()); }
        catch (e) {
          const m = String((e && e.message) || e);
          if (/detached Frame|Execution context was destroyed|Cannot find context|Target closed/i.test(m)) { detached = true; return null; }
          throw e;
        }
      };
      let cleared = 0;
      for (let level = 0; level < 3; level++) {
        const before = await stateOf();
        if (!before) { add('game', `${label}: the page navigated during the intro (frame detached before level ${level + 1})`); break; }
        let pressed = false;
        for (let i = 0; i < 220 && !pressed; i++) {
          const st = await stateOf();
          if (!st) { add('game', `${label}: the page navigated during the intro (frame detached at level ${level + 1})`); break; }
          if (st.pos >= st.r0 + 0.02 && st.pos <= st.r0 + st.rw - 0.02) {
            await page.keyboard.press('Space');
            pressed = true;
          } else {
            await new Promise(r => setTimeout(r, 25));
          }
        }
        if (!pressed) { add('game', `${label}: the playhead never entered the range at level ${level + 1}`); break; }
        await settle(page, 1100);
        const after = await stateOf();
        if (!after) { add('game', `${label}: the page navigated during the intro (frame detached after level ${level + 1})`); break; }
        if (after.cleared > before.cleared) cleared = after.cleared;
        else add('game', `${label}: a press inside the range did not clear level ${level + 1}`);
      }
      await settle(page, 1600);
      let end = null;
      try { end = await page.evaluate(() => ({
        cleared: window.__gate.state().cleared,
        gateGone: document.getElementById('gate').hasAttribute('hidden') || getComputedStyle(document.getElementById('gate')).display === 'none',
        gated: document.body.classList.contains('is-gated'),
        stillLocked: document.querySelectorAll('main > [data-gate]').length,
        marker: window.__marker === 1,
        frontVisible: (function () { const f = document.getElementById('top'); return f ? getComputedStyle(f).display !== 'none' : false; })(),
        scrolled: window.scrollY
      })); } catch (e) { if (!detached) throw e; }
      if (!end) add('game', `${label}: the page navigated during the intro, so the end state could not be read`);
      else if (end.cleared !== 3) add('game', `${label}: ${end.cleared} levels cleared, expected 3`);
      else if (!end.gateGone || end.gated) add('game', `${label}: the gate did not step aside after the third clear`);
      else if (end.stillLocked) add('game', `${label}: ${end.stillLocked} sections are still held back`);
      else if (!end.frontVisible) add('game', `${label}: the front is still hidden after clearing`);
      else ok(`${label}: three cuts opened the whole site without a reload`);
      if (end.marker !== true) add('game', `${label}: the page reloaded instead of opening in place`);
      {
        // same beacon rule as everywhere else: a bare 429 with no URL is the visit
        // counter's rate limit, not a page error. (31 Dec)
        const pageErrs = errs.filter(e => !/Failed to load resource/.test(e));
        const beaconErrs = errs.filter(e => /Failed to load resource/.test(e) && /status of 429/.test(e) && !/https?:\/\//.test(e));
        addConsoleNoise(label, errs.filter(e => /Failed to load resource/.test(e)), add, ok);
        pageErrs.forEach(e => add('pageerror', `${label}: ${e}`));
        if (beaconErrs.length) ok(`${label}: the visit-counter beacon was rate limited (bare 429, no URL) - fire-and-forget, page unaffected`);
      }
      await page.screenshot({ path: `${OUT}/gate-${vp.n}.png` });
      await page.close();
      await ctx.close();
    }
  }

  // ── 5. the two defects a DOM check cannot see ────────────
  if (want('layout')) {
    console.log('\n[hero pixels]');
    const py = (args) => {
      try { const out = execFileSync('python3', args, { encoding: 'utf8' }).trim(); return { ok: true, out }; }
      catch (e) {
        // a failure with no stderr cannot be explained, so keep all of it:
        // the command, the child's stderr, then any stdout it managed.
        const bits = [String(e.message),
                      e.signal ? `signal=${e.signal}` : (e.status != null ? `exit=${e.status}` : ''),
                      (e.stderr || '').toString().trim(), (e.stdout || '').toString().trim()]
          .map(b => String(b).trim()).filter(Boolean);
        const killed = e.signal === 'SIGTERM' || e.signal === 'SIGKILL';
        return { ok: false, killed, signal: e.signal || null, out: bits.join('\n') };
      }
    };
    const record = (kind, r) => {
      if (r.killed) {
        const msg = `${kind}: the check was killed before it finished (signal=${r.signal}) - incomplete, not a failure`;
        incomplete.push({ kind, msg }); console.log(`  ? ${msg}`);
      } else if (r.ok) ok(r.out); else add(kind, r.out);
    };
    for (const vp of WIDTHS) {
      record('hero-pixels', py([path.join(HERE, 'herocheck.py'), `${OUT}/front-${vp.name}.png`, '--label', vp.name + 'w']));
      record('header-contrast', py([path.join(HERE, 'navcheck.py'), `${OUT}/front-${vp.name}.png`, `${OUT}/nav-${vp.name}.json`, '--label', vp.name + 'w']));
    }
    // only the lightbox widths this run actually visited: a width that was not run has no
    // screenshot of its own, and asking another run's file to answer for it is the stale-input
    // problem in another shape.
    for (const w of ['390', '1280'].filter(w => WIDTHS.some(v => v.name === w))) {
      const lbPng = `${OUT}/lb-${w}.png`;
      if (!fresh(lbPng)) {
        add('lightbox-contrast', `lightbox@${w}: the screenshot is older than this run (stale input, not a pass) - ${lbPng}`);
        continue;
      }
      const r = py([path.join(HERE, 'navcheck.py'), lbPng, `${OUT}/lb-${w}.json`, '--label', 'lightbox@' + w]);
      if (r.ok) ok(r.out); else add('lightbox-contrast', r.out);
    }
    for (const f of ['hero-cut.mp4', 'hero-vertical.mp4']) {
      record('hero-pixels', py([path.join(HERE, 'herocheck_video.py'), path.join(ROOT, 'assets/media', f), '--label', f]));
    }
  }

  await browser.close();
  server.close();

  const report = { when: new Date().toISOString(), problems, incomplete, passed: problems.length === 0 && incomplete.length === 0, checks: notes };
  const file = PHASE === 'all' ? 'gate.json' : `gate-${PHASE}.json`;
  fs.writeFileSync(`${OUT}/${file}`, JSON.stringify(report, null, 2));
  const verdict = problems.length ? 'GATE FAILED' : (incomplete.length ? 'GATE INCOMPLETE' : 'GATE PASSED');
  console.log(`\n${verdict}: ${problems.length} problems, ${incomplete.length} incomplete, ${notes.length} checks`);
  if (problems.length) {
    const byKind = {};
    problems.forEach(p => { byKind[p.kind] = (byKind[p.kind] || 0) + 1; });
    console.log(JSON.stringify(byKind, null, 2));
    process.exitCode = 1;
  } else if (incomplete.length) {
    process.exitCode = 3;
  }
}

run().catch(e => {
  // A page that navigates while a check is reading it destroys the frame and every
  // later page.evaluate throws. That is a finding about the page, not a crash in the
  // harness, and it used to end the unit as exit 2 with 0 problems - which reads as a
  // broken gate instead of "the page reloaded mid-check". It is recorded as a problem
  // now, so the run is red with a reason. (30 Dec: the intro game at 1280 did this
  // twice, and the same error came back when a reload was forced on purpose.)
  const msg = String((e && e.message) || e);
  const navigated = /detached Frame|Execution context was destroyed|Cannot find context|Target closed/i.test(msg);
  if (navigated) {
    problems.push({ kind: 'navigation', msg: `the page navigated while a check was reading it: ${msg.slice(0, 160)}` });
    console.error('the page navigated mid-check:', msg);
  } else {
    console.error('harness crashed:', e);
  }
  try {
    fs.writeFileSync(`${OUT}/gate.json`, JSON.stringify({ when: new Date().toISOString(), crashed: navigated ? null : String(e), problems, passed: false, checks: notes }, null, 2));
  } catch (_) {}
  process.exitCode = navigated ? 1 : 2;
  try { server.close(); } catch (_) {}
});
