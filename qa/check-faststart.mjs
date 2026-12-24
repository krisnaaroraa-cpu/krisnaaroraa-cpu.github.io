// Every video on the site must be faststart: the moov atom before the mdat.
// A moov at the end means a browser downloads almost the whole file before it
// can start playing, and some players refuse the file outright (Chrome reports
// MEDIA_ERR_SRC_NOT_SUPPORTED). SLATE shipped that way on 24 Dec and broke the
// gate's video checks; this refuses the next one at publish time.
//
//   ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4      (lossless)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.SITE_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
global.window = {};
new Function(fs.readFileSync(root + '/assets/data/works.js', 'utf8'))();
const pieces = (window.WORKS && window.WORKS.pieces) || [];

const problems = [];
let checked = 0;
for (const p of pieces) {
  if (p.type !== 'video') continue;
  const rel = p.src || p.url || '';
  if (!rel) { problems.push(`${p.id}: video with no src`); continue; }
  const file = path.join(root, rel.replace(/^\//, ''));
  if (!fs.existsSync(file)) { problems.push(`${p.id}: video file missing: ${rel}`); continue; }
  const buf = fs.readFileSync(file);
  const moov = buf.indexOf('moov');
  const mdat = buf.indexOf('mdat');
  checked++;
  if (moov < 0 || mdat < 0) { problems.push(`${p.id}: not a readable MP4 (moov ${moov}, mdat ${mdat}): ${rel}`); continue; }
  if (moov > mdat) problems.push(`${p.id}: NOT faststart - moov at ${moov}, mdat at ${mdat} (${(buf.length / 1e6).toFixed(1)} MB): ${rel}. Remux: ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4`);
}

if (problems.length) {
  console.log('faststart check FAILED: ' + problems.length + ' problem(s)');
  for (const p of problems) console.log(' - ' + p);
  process.exit(1);
}
console.log(`faststart check passed: ${checked} video${checked === 1 ? '' : 's'}, moov before mdat in every one`);
