// works.js is the single source. This writes works.json from it, so nobody has
// to hand-edit the pair (which is exactly how they drift).
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.SITE_ROOT || path.resolve(HERE, '..');
global.window = {};
new Function(fs.readFileSync(ROOT + '/assets/data/works.js', 'utf8'))();
const src = window.WORKS.pieces;
const abs = (p) => (p ? (String(p).startsWith('/') ? p : '/' + p) : null);
const pieces = src.map(p => {
  const isSite = p.type === 'site';
  const poster = isSite ? abs(p.poster) : (p.type === 'image' ? abs(p.url) : abs(p.poster));
  return {
    id: p.id,
    title: p.title,
    category: p.category,
    kind: p.kind,
    type: p.type,
    added: p.added,
    url: abs(p.url),
    media: isSite ? null : abs(p.url),
    poster,
    ratio: p.ratio || null,
    cardRatio: p.cardRatio || null,
    href: isSite ? abs(p.href || p.url) : null,
    anchor: '/index.html#piece-' + p.id,
    openUrl: isSite ? abs(p.href || p.url) : '/index.html#piece-' + p.id,
    meta: p.meta || '',
    blurb: p.blurb || '',
    note: p.note || '',
    honesty: p.honesty || '',
    tools: p.tools || [],
  };
});
// deterministic: the stamp is the newest piece date, so the file only changes
// when the work changes, never because a day passed.
const today = pieces.map(p => p.added).filter(Boolean).sort().pop();
const out = { site: '/', generated: today, count: pieces.length, pieces };
fs.writeFileSync(ROOT + '/assets/data/works.json', JSON.stringify(out, null, 2) + '\n');
console.log('works.json written from works.js: ' + pieces.length + ' pieces');
