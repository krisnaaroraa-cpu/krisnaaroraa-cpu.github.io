// The lab is one list now: assets/data/projects.json. This check is what keeps it honest.
// 1. every entry points at something that exists in this tree (a dead link fails the build)
// 2. the homepage band and the /lab/ page list the same entries, so the two surfaces cannot drift
// 3. no duplicate ids, and the band is the newest three by date, not by hand
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.SITE_ROOT || path.resolve(HERE, '..');
const problems = [];

const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/projects.json'), 'utf8'));
const items = data.lab || [];
if (!items.length) problems.push('projects.json lists nothing');

const seen = new Set();
for (const p of items) {
  if (!p.id || !p.href || !p.title) problems.push(`${p.id || '(no id)'}: needs id, title and href`);
  if (seen.has(p.id)) problems.push(`${p.id}: duplicate id`);
  seen.add(p.id);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.added || '')) problems.push(`${p.id}: added must be YYYY-MM-DD`);
  // the href has to resolve to a file in this tree
  const rel = p.href.replace(/^\//, '').replace(/\/$/, '/index.html');
  const file = path.join(ROOT, rel.endsWith('.html') || rel.endsWith('.pdf') ? rel : rel + '/index.html');
  if (!fs.existsSync(file)) problems.push(`${p.id}: ${p.href} does not resolve (looked for ${path.relative(ROOT, file)})`);
}

const surface = (file, start, end) => {
  const full = path.join(ROOT, file);
  if (!fs.existsSync(full)) return null;
  const text = fs.readFileSync(full, 'utf8');
  const m = new RegExp(start + '([\\s\\S]*?)' + end).exec(text);
  return m ? m[1] : null;
};

const band = surface('index.html', '<!-- lab:start -->', '<!-- lab:end -->');
const page = surface('lab/index.html', '<!-- labpage:start -->', '<!-- labpage:end -->');
if (band === null) problems.push('index.html has no lab:start / lab:end markers');
if (page === null) problems.push('lab/index.html has no labpage:start / labpage:end markers');

const newest = items.slice().sort((a, b) => (a.added < b.added ? 1 : a.added > b.added ? -1 : 0));
if (band !== null) {
  const want = newest.slice(0, Math.min(3, items.length));
  for (const p of want) if (!band.includes(`href="${p.href}"`)) problems.push(`homepage band is missing the newest entry ${p.id}`);
  const inBand = (band.match(/class="labcard"/g) || []).length;
  if (inBand !== want.length) problems.push(`homepage band shows ${inBand} cards, expected ${want.length}`);
}
if (page !== null) {
  for (const p of items) if (!page.includes(`href="${p.href}"`)) problems.push(`/lab/ page is missing ${p.id}`);
  const inPage = (page.match(/class="card"/g) || []).length;
  if (inPage !== items.length) problems.push(`/lab/ page shows ${inPage} cards, expected ${items.length}`);
}

if (problems.length) {
  console.log('projects check failed:');
  for (const p of problems) console.log('  - ' + p);
  process.exit(1);
}
console.log(`projects check passed: ${items.length} entries, band shows ${Math.min(3, items.length)} newest, both surfaces match, every link resolves`);
