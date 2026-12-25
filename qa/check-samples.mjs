// Refuse a sample page that is not what it claims to be: standalone, silent about
// the portfolio, unindexed, and playable.
//
//   node qa/check-samples.mjs
//
// A page here goes to one recipient of a cold email. It must look made for them -
// no nav, no branding, no link back to the portfolio - and it must not be indexed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.SITE_ROOT || path.resolve(here, '..');
const OUT = path.join(ROOT, 'samples');
if (!fs.existsSync(path.join(OUT, 'manifest.json'))) {
  console.log('samples check: no manifest, nothing published');
  process.exit(0);
}
const manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));
const problems = [];
let n = 0;

for (const s of manifest.samples || []) {
  const dir = path.join(OUT, s.slug);
  const page = path.join(dir, 'index.html');
  const reel = path.join(dir, 'reel.mp4');
  if (!fs.existsSync(page)) { problems.push(`${s.slug}: no index.html`); continue; }
  if (!fs.existsSync(reel)) { problems.push(`${s.slug}: no reel.mp4`); continue; }
  const html = fs.readFileSync(page, 'utf8');
  n++;

  if (!/<meta name="robots" content="noindex/i.test(html)) problems.push(`${s.slug}: page is indexable (no robots noindex)`);
  if (/<nav\b/i.test(html)) problems.push(`${s.slug}: page carries a nav`);
  if (/krisnaaroraa-cpu\.github\.io|href="\/"|href="\.\.?\//i.test(html)) problems.push(`${s.slug}: page links back to the portfolio`);
  // exactly one line of text, and it must name the business and him
  const body = html.replace(/<style[\s\S]*?<\/style>/i, '').replace(/<script[\s\S]*?<\/script>/i, '');
  const unesc = t => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
  const paras = [...body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map(m => unesc(m[1].replace(/<[^>]+>/g, '')).trim()).filter(Boolean);
  if (paras.length !== 1) problems.push(`${s.slug}: ${paras.length} text lines, expected exactly 1 (the "what am I looking at" line)`);
  else {
    const line = paras[0];
    if (!/sample edit/i.test(line)) problems.push(`${s.slug}: the one line does not say it is a sample edit`);
    if (!/raaghav arora/i.test(line)) problems.push(`${s.slug}: the one line does not name him`);
    const biz = (s.business || '').trim();
    if (biz && !line.toLowerCase().includes(biz.toLowerCase())) problems.push(`${s.slug}: the one line does not name the business (${biz})`);
    if (/portfolio|krisnaaroraa|href|http/i.test(line)) problems.push(`${s.slug}: the one line links back or names the portfolio`);
    if (line.length > 140) problems.push(`${s.slug}: the line is ${line.length} characters - one sentence, not a paragraph`);
  }
  if (/analytics\.js|abacus/i.test(html)) problems.push(`${s.slug}: page loads the portfolio's visit counter`);
  const videos = (html.match(/<video\b/gi) || []).length;
  if (videos !== 1) problems.push(`${s.slug}: ${videos} video elements, expected exactly 1`);
  if (!/controls/.test(html)) problems.push(`${s.slug}: video has no controls`);

  const bytes = fs.statSync(reel).size;
  if (bytes > 15e6) problems.push(`${s.slug}: reel is ${(bytes / 1e6).toFixed(1)} MB, spec is under 15 MB`);
  if (s.w !== 1080 || s.h !== 1920) problems.push(`${s.slug}: manifest says ${s.w}x${s.h}, spec is 1080x1920`);

  const d = fs.readFileSync(reel);
  const moov = d.indexOf('moov'), mdat = d.indexOf('mdat');
  if (moov < 0 || mdat < 0) problems.push(`${s.slug}: reel.mp4 is not a readable MP4`);
  else if (moov > mdat) problems.push(`${s.slug}: reel.mp4 is NOT faststart`);
}

if (problems.length) {
  console.log(`samples check FAILED: ${problems.length} problem(s) across ${n} page(s)`);
  for (const p of problems) console.log(' - ' + p);
  process.exit(1);
}
console.log(`samples check passed: ${n} standalone page${n === 1 ? '' : 's'}, each one video, noindex, no nav, no link back, faststart`);
