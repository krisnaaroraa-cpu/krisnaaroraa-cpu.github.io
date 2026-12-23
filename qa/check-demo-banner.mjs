// Every invented brand must say on the page that it is one. This refuses a build
// where a demo page has lost its banner - the thing that protects a concept site
// from being read as a real business.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.SITE_ROOT || path.resolve(HERE, '..');
const PAGES = ['lohavira', 'bhunno', 'aalind-studio', 'chhaon', 'shwetdant', 'shikshavira'];
const problems = [];

for (const slug of PAGES) {
  const rel = `web/${slug}/index.html`;
  const fp = path.join(ROOT, rel);
  if (!fs.existsSync(fp)) { problems.push(`${rel}: page missing`); continue; }
  const html = fs.readFileSync(fp, 'utf8');
  const m = /<div id="demo-banner"([^>]*)>([\s\S]*?)<\/div>/.exec(html);
  if (!m) { problems.push(`${rel}: no demo banner - an invented brand must say so on the page`); continue; }
  const attrs = m[1], inner = m[2];
  if (!/not a real business/i.test(inner)) problems.push(`${rel}: banner does not say "not a real business"`);
  if (!/invented brand/i.test(inner)) problems.push(`${rel}: banner does not say "invented brand"`);
  if (!/position:\s*fixed/i.test(attrs)) problems.push(`${rel}: banner is not pinned (position:fixed) - it must be readable without scrolling`);
  if (!/Raaghav Arora/i.test(inner)) problems.push(`${rel}: banner does not credit the build`);
  // the banner must not be hidden at small widths
  const hides = /@media[^{]*max-width[^{]*\{[^}]*#demo-banner[^}]*display:\s*none/i.test(html);
  if (hides) problems.push(`${rel}: banner is hidden at small widths`);
}

if (problems.length) {
  console.error('DEMO BANNER CHECK FAILED: ' + problems.length + ' problem(s)');
  for (const p of problems) console.error(' - ' + p);
  process.exit(1);
}
console.log('demo banner check passed: ' + PAGES.length + ' invented brands, each pinned and labelled on the page');
