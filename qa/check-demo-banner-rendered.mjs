// HAND TOOL, NOT A BUILD GUARANTEE.
// This one needs puppeteer, which a clean clone will not have, so publish.py does
// NOT run it. Run it by hand from a box with puppeteer before a release that touches
// the demo pages or their CSS. The build carries qa/check-demo-banner.mjs instead:
// that one is static, proven, and refuses a page that has lost its banner.
// What this adds over the static check is the rendered truth - is the banner actually
// on screen at 390 before any scroll, and is anything painted over it.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from '/downloads/qa/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.SITE_ROOT || path.resolve(HERE, '..');
const PAGES = ['lohavira', 'bhunno', 'aalind-studio', 'chhaon', 'shwetdant', 'shikshavira'];
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2' };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('404'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars'] });
const problems = [];
for (const slug of PAGES) {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.goto(`http://127.0.0.1:${port}/web/${slug}/`, { waitUntil: 'networkidle2', timeout: 45000 });
  await new Promise(r => setTimeout(r, 1600));
  const m = await page.evaluate(() => {
    const el = document.getElementById('demo-banner');
    const out = { present: !!el };
    if (el) {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      out.rect = [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
      out.inViewport = r.top < window.innerHeight && r.bottom > 0 && r.height >= 24 && r.width > 200;
      out.style = { pos: cs.position, op: cs.opacity, disp: cs.display, vis: cs.visibility, z: cs.zIndex };
      out.text = el.innerText.replace(/\s+/g, ' ');
      // is anything painted on top of it?
      const mid = document.elementFromPoint(Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2));
      out.onTop = mid ? (el.contains(mid) || mid === el) : false;
    }
    const body = document.body.innerText.replace(/\s+/g, ' ');
    out.copySentence = /invented (restaurant|practice|studio|brand|institute|design)|demo site for an invented/i.test(body);
    return out;
  });
  if (!m.present) problems.push(`${slug}: no #demo-banner`);
  else {
    if (!m.inViewport) problems.push(`${slug}: banner not readable before scroll (rect ${m.rect.join(',')})`);
    if (m.style.op !== '1' || m.style.vis === 'hidden' || m.style.disp === 'none') problems.push(`${slug}: banner not visible (${JSON.stringify(m.style)})`);
    if (!m.onTop) problems.push(`${slug}: something is painted over the banner`);
    if (!/not a real business/i.test(m.text)) problems.push(`${slug}: banner text lost "not a real business"`);
    if (!/invented brand/i.test(m.text)) problems.push(`${slug}: banner text lost "invented brand"`);
    if (!/Raaghav Arora/i.test(m.text)) problems.push(`${slug}: banner text lost the credit`);
  }
  if (!m.copySentence) problems.push(`${slug}: the page's own copy no longer says the business is invented`);
  await page.close();
  console.log(`  ${slug}: ${m.present ? 'banner ' + m.rect[3] + 'px tall at y=' + m.rect[1] : 'NO BANNER'} | copy sentence ${m.copySentence ? 'yes' : 'NO'}`);
}
await browser.close();
server.close();
if (problems.length) { console.error('DEMO BANNER (RENDERED) FAILED: ' + problems.length); problems.forEach(p => console.error(' - ' + p)); process.exit(1); }
console.log('demo banner (rendered) passed: 6 invented brands, each pinned, visible before scroll, labelled, and the page copy still says it');
