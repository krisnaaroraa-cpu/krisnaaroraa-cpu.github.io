// Every link on the day log must open the piece it names.
//
// /days/ links each posted piece to /index.html#piece-<id>. Those ids are written by site.js
// when it paints the SELECTED grid, and a held piece has no card there by design: the hold
// keeps it off the grid and the day log still records it. So "does an element with that id
// exist" is the wrong test — it calls a working link dead. The contract is that following
// the link shows the piece. That is what this measures, in a browser: the lightbox is
// visible and it is playing or showing that piece's media.
//
// It also proves it can fail: an id that names no piece must NOT open anything. If that
// control opens a lightbox, the check is not measuring what it claims and it fails itself.
//
// usage: node qa/check-deeplinks.mjs        (SITE_ROOT, CHROME_PATH as usual)
// exit 0 = every link opens its piece, 1 = at least one does not
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { CHROME } from './chrome.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.SITE_ROOT || path.resolve(HERE, '..');
const problems = [];
const fail = (m) => problems.push(m);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
  const file = path.join(ROOT, rel.endsWith('/') ? rel + 'index.html' : rel);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const listen = () => new Promise((r) => server.listen(0, '127.0.0.1', r));

// what "opened" means: the lightbox is on screen, it carries media, and that media is
// actually there. A player pointed at a missing file still reports a src, so the src is
// fetched and the video is asked whether it ever got metadata.
async function opened(page, base, hash) {
  await page.goto(base + '/index.html?cb=' + Date.now() + hash, { waitUntil: 'networkidle2', timeout: 45000 });
  await new Promise((r) => setTimeout(r, 1400));
  return page.evaluate(() => {
    const lb = document.getElementById('lightbox');
    if (!lb || lb.hidden) return { open: false, src: null, title: null };
    const media = lb.querySelector('video') || lb.querySelector('img');
    return {
      open: true,
      url: media ? (media.currentSrc || media.src || null) : null,
      src: media ? decodeURIComponent((media.currentSrc || media.src || '').split('/').pop()) : null,
      ready: media && media.tagName === 'VIDEO' ? media.readyState : null,
      title: (document.getElementById('lbTitle') || {}).textContent || null
    };
  });
}

await listen();
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required']
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(base + '/days/?cb=' + Date.now(), { waitUntil: 'networkidle2', timeout: 45000 });
  await new Promise((r) => setTimeout(r, 2000));
  const hrefs = await page.evaluate(() =>
    [...new Set([...document.querySelectorAll('a[href*="#piece-"]')].map((a) => a.getAttribute('href')))]);

  if (!hrefs.length) fail('the day log carries no piece links at all - the check measured nothing');

  for (const href of hrefs) {
    const hash = '#' + href.split('#')[1];
    const r = await opened(page, base, hash);
    if (!r.open) { fail(`${href}: following it opened nothing (the lightbox stayed closed)`); continue; }
    if (!r.url) { fail(`${href}: the lightbox opened with no media in it`); continue; }
    const reach = await page.evaluate(async (u) => {
      try { const res = await fetch(u, { method: 'GET' }); return res.ok ? 200 : res.status; }
      catch (e) { return 'fetch failed'; }
    }, r.url);
    if (reach !== 200) fail(`${href}: the piece's media is not there (${reach} for ${r.src})`);
    else if (r.ready === 0) fail(`${href}: the player never loaded ${r.src}`);
    else console.log(`  ✓ ${hash.slice(1).padEnd(16)} opens ${r.src}${r.title ? ' (' + r.title.trim() + ')' : ''}`);
  }

  // the control: a link to a piece that does not exist must open nothing, or the check
  // above would pass for any id at all
  const control = await opened(page, base, '#piece-__no_such_piece__');
  if (control.open) fail('control failed: an id that names no piece opened a lightbox, so a passing link here proves nothing');
  else console.log('  ✓ control: an id that names no piece opens nothing');
} finally {
  await browser.close();
  server.close();
}

if (problems.length) {
  console.log(`\nDEEP-LINK CHECK FAILED: ${problems.length} problem(s)`);
  for (const p of problems) console.log(' - ' + p);
  process.exit(1);
}
console.log(`\ndeep-link check passed: every link on the day log opens the piece it names`);
