import { PIECES, REEL, MEDIA_BASE } from './pieces.js';

// The city's screens are content-driven: the site publishes the work, the game reads it.
// Order of preference is the generated JSON manifest, then the site's own works.js, then the
// snapshot bundled in this folder. Every failure is soft - the city keeps playing with what it has.
const JSON_URL = '/assets/data/works.json';
const MODULE_URL = '/assets/data/works.js';

const abs = (p) => {
  if(!p) return null;
  const s = String(p);
  if(/^(https?:)?\/\//i.test(s) || s.startsWith('/')) return s;
  return '/' + s.replace(/^\.?\//,'');
};

function norm(e){
  if(!e || typeof e !== 'object') return null;
  const id = e.id || e.slug;
  const title = e.title || e.name;
  if(!id || !title) return null;
  const kind = e.kind || e.type || 'image';
  // a demo site has no media of its own: its "src" is the page, its poster is the still
  const raw = (kind === 'site')
    ? (e.url || e.href || e.openUrl)
    : (e.media || e.src || e.video || e.file || e.url);
  const src = abs(raw);
  const poster = abs(e.poster || e.thumb || e.image || (kind === 'site' ? null : null));
  if(!src) return null;
  return {
    id: String(id), title: String(title),
    category: e.category || 'work', kind,
    ratio: e.ratio || '16:9',
    src, poster,
    href: abs(e.href || e.url || null),
    meta: e.meta || '', blurb: e.blurb || '', note: e.note || '',
    tools: Array.isArray(e.tools) ? e.tools : [],
    date: (typeof e.added === 'string' ? e.added : (typeof e.date === 'string' ? e.date : null)),
  };
}

// newest first; undated entries keep their published order behind the dated ones
function byDate(list){
  const dated = list.filter(p => p.date).sort((a,b) => String(b.date).localeCompare(String(a.date)));
  const undated = list.filter(p => !p.date);
  return dated.concat(undated);
}

function fromList(list){ return (list || []).map(norm).filter(Boolean); }

// works.js is a plain script that assigns window.WORKS; it is not an ES module.
function loadScript(url){
  return new Promise((resolve, reject) => {
    const had = Object.prototype.hasOwnProperty.call(window, 'WORKS');
    const prev = window.WORKS;
    const s = document.createElement('script');
    s.src = url; s.async = true;
    const done = (ok) => { if(!ok){ try{ if(had) window.WORKS = prev; else delete window.WORKS; }catch(_){} } resolve(ok); };
    s.onload = () => done(!!(window.WORKS && (window.WORKS.pieces || window.WORKS.works)));
    s.onerror = () => done(false);
    setTimeout(() => done(!!(window.WORKS && (window.WORKS.pieces || window.WORKS.works))), 4000);
    document.head.appendChild(s);
  });
}

export async function loadContent(){
  // 1. the generated JSON manifest
  try{
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 2500);   // the city never waits on the network
    const r = await fetch(JSON_URL, { cache: 'no-cache', signal: ac.signal });
    clearTimeout(timer);
    if(r.ok){
      const j = await r.json();
      const list = Array.isArray(j) ? j : (j.works || j.pieces || j.items);
      const out = fromList(list);
      if(out.length) return { pieces: byDate(out), reel: REEL, source: JSON_URL, count: out.length };
    }
  }catch(e){ /* no manifest, fall through */ }

  // 2. the site's own works.js
  try{
    if(await loadScript(MODULE_URL)){
      const w = window.WORKS || {};
      const out = fromList(w.pieces || w.works || []);
      if(out.length) return { pieces: byDate(out), reel: (w.reel && w.reel.src) ? Object.assign({}, REEL, w.reel) : REEL,
                              source: MODULE_URL, count: out.length };
    }
  }catch(e){ /* site module not reachable, fall through */ }

  // 3. the snapshot that ships with the build
  return { pieces: byDate(fromList(PIECES)), reel: REEL, source: 'bundled', count: PIECES.length };
}
