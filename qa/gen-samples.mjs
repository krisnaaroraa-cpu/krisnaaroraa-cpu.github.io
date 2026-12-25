// Publish a batch of outreach sample reels as standalone pages.
//
//   node qa/gen-samples.mjs <batch-dir> [--keep]
//
// Batch layout:  <batch-dir>/<slug>/reel.mp4        (required)
//                <batch-dir>/<slug>/poster.jpg      (optional; a frame is taken if absent)
//                <batch-dir>/<slug>/meta.json       (optional: {"business": "...", "title": "..."})
//
// Output: site/samples/<slug>/index.html + reel.mp4 + poster.jpg, and site/samples/manifest.json.
// Each page is deliberately bare: the recipient of a cold email should land on a page that
// looks made for them, not on the portfolio. No nav, no branding, no link back, no analytics.
// Pages carry noindex: they are for one recipient, not for search.
//
// Pruning: any slug not in the incoming batch is removed, so the repo does not grow without
// limit. --keep skips pruning. Slugs that collide with a top-level site path get a "reel-" prefix.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.SITE_ROOT || path.resolve(here, '..');
const OUT = path.join(ROOT, 'samples');
const FFMPEG = process.env.FFMPEG || '/opt/instinct/media/bin/ffmpeg';
const FFPROBE = process.env.FFPROBE || '/opt/instinct/media/bin/ffprobe';

const argv = process.argv.slice(2);
const batchDir = argv.find(a => !a.startsWith('--'));
const keep = argv.includes('--keep');
if (!batchDir || !fs.existsSync(batchDir)) { console.error('usage: node qa/gen-samples.mjs <batch-dir> [--keep]'); process.exit(2); }

const RESERVED = new Set(['index.html', 'lab', 'web', 'world', 'racing', 'days', 'assets', 'qa', 'privacy.html', 'terms.html', 'samples']);

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const slugify = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'sample';
const probe = f => JSON.parse(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-show_entries', 'stream=codec_type,codec_name,width,height', '-of', 'json', f], { encoding: 'utf8' }));
const atomOrder = f => { const d = fs.readFileSync(f); return { moov: d.indexOf('moov'), mdat: d.indexOf('mdat') }; };

const page = (title, posterAttr, business) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title}</title>
<style>
  html,body{margin:0;height:100%;background:#0a0a0c}
  body{display:flex;flex-direction:column}
  video{flex:1 1 auto;min-height:0;width:100%;object-fit:contain;background:#0a0a0c;display:block}
  /* one quiet line, so a page of someone else's photos says what it is */
  .about{margin:0;padding:10px 14px calc(12px + env(safe-area-inset-bottom));
    font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.02em;
    color:rgba(244,240,232,.5);text-align:center}
</style>
</head>
<body>
<video src="reel.mp4"${posterAttr ? ' poster="poster.jpg"' : ''} controls playsinline preload="metadata"></video>
<p class="about">A sample edit of ${business}, made from their public photos. Raaghav Arora</p>
</body>
</html>
`;

const slugsIn = fs.readdirSync(batchDir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
if (!slugsIn.length) { console.error('no <slug>/ directories in ' + batchDir); process.exit(2); }

const problems = [];
const published = [];

// ---- validate the whole batch first -------------------------------------
// A partial publish is worse than a refusal: the hunter would have to work out
// which URLs are real. Under-spec reels are refused, never resized here - the
// resolution belongs at the cutting stage.
const SPEC = { w: 1080, h: 1920, maxBytes: 15e6 };
const incoming = [];
for (const raw of slugsIn) {
  const src = path.join(batchDir, raw, 'reel.mp4');
  if (!fs.existsSync(src)) { problems.push(`${raw}: no reel.mp4`); continue; }
  let info;
  try { info = probe(src); } catch (e) { problems.push(`${raw}: ffprobe cannot read reel.mp4`); continue; }
  const st = (info.streams || []).find(s => s.codec_type === 'video') || (info.streams || [])[0] || {};
  const bytes = fs.statSync(src).size;
  if (st.width !== SPEC.w || st.height !== SPEC.h) problems.push(`${raw}: ${st.width}x${st.height}, spec is ${SPEC.w}x${SPEC.h} - refusing rather than resizing; the resolution belongs at the cutting stage`);
  if (st.codec_name && st.codec_name !== 'h264') problems.push(`${raw}: codec ${st.codec_name}, spec is H.264`);
  if (bytes > SPEC.maxBytes) problems.push(`${raw}: ${(bytes / 1e6).toFixed(1)} MB, spec is under 15 MB each`);
  incoming.push({ raw, src });
}
if (problems.length) {
  console.log(`REFUSING the batch: ${problems.length} problem(s) - nothing published, nothing pruned`);
  for (const p of problems) console.log(' - ' + p);
  process.exit(1);
}

fs.mkdirSync(OUT, { recursive: true });

for (const { raw, src } of incoming) {
  const src = path.join(batchDir, raw, 'reel.mp4');
  if (!fs.existsSync(src)) { problems.push(`${raw}: no reel.mp4`); continue; }
  let slug = slugify(raw);
  if (RESERVED.has(slug)) slug = 'reel-' + slug;

  let meta = {};
  const metaPath = path.join(batchDir, raw, 'meta.json');
  if (fs.existsSync(metaPath)) { try { meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')); } catch (e) { problems.push(`${raw}: meta.json is not valid JSON`); } }

  const dir = path.join(OUT, slug);
  fs.mkdirSync(dir, { recursive: true });
  const dst = path.join(dir, 'reel.mp4');

  // every video on this site must be faststart; remux losslessly if it is not
  let order = atomOrder(src);
  if (order.moov < 0 || order.moov > order.mdat) {
    execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', src, '-c', 'copy', '-movflags', '+faststart', dst]);
    order = atomOrder(dst);
    if (order.moov > order.mdat) { problems.push(`${raw}: could not be made faststart`); continue; }
  } else {
    fs.copyFileSync(src, dst);
  }

  let hasPoster = false;
  const posterSrc = path.join(batchDir, raw, 'poster.jpg');
  if (fs.existsSync(posterSrc)) { fs.copyFileSync(posterSrc, path.join(dir, 'poster.jpg')); hasPoster = true; }
  else {
    try {
      execFileSync(FFMPEG, ['-v', 'error', '-y', '-ss', '1', '-i', dst, '-frames:v', '1', '-q:v', '3', path.join(dir, 'poster.jpg')]);
      hasPoster = true;
    } catch (e) { problems.push(`${raw}: no poster and no frame could be taken`); }
  }

  const info = probe(dst);
  const st = (info.streams || [])[0] || {};
  const business = (meta.business || raw.replace(/[-_]+/g, ' ')).toString().trim();
  const title = (meta.title || meta.business || raw).toString();
  fs.writeFileSync(path.join(dir, 'index.html'), page(esc(title), hasPoster, esc(business)));

  published.push({ slug, title, business, bytes: fs.statSync(dst).size, w: st.width, h: st.height, duration: Number(info.format?.duration || 0).toFixed(1), faststart: order.moov < order.mdat });
}

// prune: anything published before that is not in this batch
const pruned = [];
if (!keep) {
  for (const d of fs.readdirSync(OUT, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    if (!published.some(p => p.slug === d.name)) { fs.rmSync(path.join(OUT, d.name), { recursive: true, force: true }); pruned.push(d.name); }
  }
}

fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({
  published_at: new Date().toISOString(), batch: path.basename(batchDir), samples: published, pruned
}, null, 1) + '\n');

console.log(`published ${published.length} sample page${published.length === 1 ? '' : 's'} at /samples/<slug>/`);
for (const p of published) console.log(`  ${p.slug}: ${p.w}×${p.h}, ${p.duration}s, ${(p.bytes / 1e6).toFixed(1)} MB, faststart ${p.faststart}`);
if (pruned.length) console.log(`pruned ${pruned.length}: ${pruned.join(', ')}`);
if (problems.length) { console.log('PROBLEMS:'); for (const p of problems) console.log(' - ' + p); process.exit(1); }
