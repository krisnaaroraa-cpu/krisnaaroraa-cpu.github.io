// The Lab card's download size is measured, never typed. Rewrites the number in
// lab/index.html from the gzipped bytes of everything the game loads.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.SITE_ROOT || path.resolve(HERE, '..');
const dir = path.join(ROOT, 'lab/pocket-circuit');
const idx = path.join(ROOT, 'lab/index.html');
let gz = 0, n = 0;
for (const f of fs.readdirSync(dir)) {
  const fp = path.join(dir, f);
  if (fs.statSync(fp).isFile()) { gz += zlib.gzipSync(fs.readFileSync(fp), { level: 9 }).length; n++; }
}
const mb = (gz / 1e6).toFixed(1);
const html = fs.readFileSync(idx, 'utf8');
const next = html.replace(/([0-9]+(?:\.[0-9])?)(\s*MB download)/, mb + '$2');
if (next !== html) { fs.writeFileSync(idx, next); console.log(`lab card size -> ${mb} MB (${gz} bytes over ${n} files)`); }
else console.log(`lab card size already ${mb} MB (${gz} bytes over ${n} files)`);
