// one source, one generated copy: this refuses a deploy where they disagree
import fs from 'node:fs';
import path from 'node:path';import { fileURLToPath } from 'node:url';
const root=process.env.SITE_ROOT||path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
global.window={}; const src=fs.readFileSync(root+'/assets/data/works.js','utf8');
new Function(src)();
const js=window.WORKS.pieces;
const json=JSON.parse(fs.readFileSync(root+'/assets/data/works.json','utf8'));
const problems=[];
if(json.count!==js.length) problems.push(`works.json count ${json.count} != works.js ${js.length}`);
const byId=Object.fromEntries(json.pieces.map(p=>[p.id,p]));
for(const p of js){
  const q=byId[p.id];
  if(!q){problems.push('missing in works.json: '+p.id); continue;}
  if(!p.added) problems.push('no added date in works.js: '+p.id);
  if(!p.type) problems.push('no type in works.js: '+p.id);
  if(!p.url) problems.push('no url in works.js: '+p.id);
  if((p.type||'')!==(q.type||'')) problems.push('type differs: '+p.id);
  if((p.url||'')!==(q.url||'')) problems.push('url differs: '+p.id);
  if((p.added||null)!==(q.added||null)) problems.push(`added differs for ${p.id}: ${p.added} vs ${q.added}`);
  if((p.title||'')!==(q.title||'')) problems.push('title differs: '+p.id);
}
for(const q of json.pieces) if(!js.find(p=>p.id===q.id)) problems.push('in works.json but not works.js: '+q.id);
if(problems.length){console.error('DATA CHECK FAILED'); problems.forEach(p=>console.error(' - '+p)); process.exit(1);}
console.log('data check passed: '+js.length+' pieces, works.json generated from works.js, every entry dated');
