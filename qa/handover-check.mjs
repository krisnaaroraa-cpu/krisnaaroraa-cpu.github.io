// The handover check. The gate reads the tree this build made; this reads the thing that
// is actually handed over - the patch - against the tree the reader will apply it to.
//
//   node qa/handover-check.mjs --patch FILE --base-manifest FILE [--base-tree DIR]
//
// A file whose hash changed in MANIFEST.sha256 and is not in the patch is a file the
// reader will not get: their `sha256sum -c` fails, or worse, they run a build that
// quietly repairs it. (31 Dec: works.json changed its `generated` stamp at midnight,
// MANIFEST recorded the new hash, and the patch did not carry the file.)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.SITE_ROOT || path.resolve(HERE, '..');
const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : null; };
const patchFile = opt('--patch');
const baseManifestFile = opt('--base-manifest');
const baseTree = opt('--base-tree');
if (!patchFile || !baseManifestFile) {
  console.error('usage: node qa/handover-check.mjs --patch FILE --base-manifest FILE [--base-tree DIR]');
  process.exit(2);
}

const parseManifest = (text) => {
  const m = new Map();
  for (const line of text.split('\n')) {
    const mm = /^([0-9a-f]{64})  (.+)$/.exec(line.trim());
    if (mm) m.set(mm[2], mm[1]);
  }
  return m;
};
const treeManifest = parseManifest(fs.readFileSync(path.join(ROOT, 'MANIFEST.sha256'), 'utf8'));
const baseManifest = parseManifest(fs.readFileSync(baseManifestFile, 'utf8'));

// what the patch touches, straight from git's own reading of it
const stat = execFileSync('git', ['apply', '--numstat', '--summary', patchFile], { cwd: ROOT, encoding: 'utf8' });
const inPatch = new Set();
const deletions = new Set();
for (const line of stat.split('\n')) {
  // a binary file's numstat line is "-\t-\tpath", not two counts: missing that made the
  // check call every media file absent from its own patch. (31 Dec)
  let m = /^(?:\d+|-)\t(?:\d+|-)\t(.+)$/.exec(line);
  if (m) { inPatch.add(m[1]); continue; }
  m = /^ delete mode \d+ (.+)$/.exec(line);
  if (m) { deletions.add(m[1]); inPatch.add(m[1]); }
}

const changed = [];
const added = [];
const removed = [];
for (const [p, h] of treeManifest) {
  if (!baseManifest.has(p)) added.push(p);
  else if (baseManifest.get(p) !== h) changed.push(p);
}
for (const p of baseManifest.keys()) if (!treeManifest.has(p)) removed.push(p);

const problems = [];
for (const p of changed) if (!inPatch.has(p)) problems.push(`${p}: its hash changed in MANIFEST but the patch does not carry it - the reader's sha256sum -c will fail on it`);
for (const p of added) if (!inPatch.has(p)) problems.push(`${p}: new in MANIFEST but not in the patch`);
for (const p of removed) if (!deletions.has(p)) problems.push(`${p}: gone from MANIFEST but the patch does not delete it`);
for (const p of inPatch) {
  // MANIFEST.sha256 is the one file it cannot list: it is written from the others
  if (p !== 'MANIFEST.sha256' && !treeManifest.has(p) && !deletions.has(p)) problems.push(`${p}: the patch touches a file the manifest does not list`);
  if (treeManifest.has(p) && baseManifest.has(p) && baseManifest.get(p) === treeManifest.get(p)) problems.push(`${p}: the patch touches a file whose bytes did not change`);
}

// and the patch has to land on the reader's tree and reproduce the manifest there
let applied = null;
if (baseTree) {
  const dir = fs.mkdtempSync('/tmp/handover-');
  execFileSync('cp', ['-a', baseTree + '/.', dir]);
  execFileSync('git', ['init', '-q'], { cwd: dir });
  try {
    execFileSync('git', ['apply', '--check', path.resolve(patchFile)], { cwd: dir, stdio: 'pipe' });
    execFileSync('git', ['apply', path.resolve(patchFile)], { cwd: dir, stdio: 'pipe' });
    execFileSync('sha256sum', ['-c', 'MANIFEST.sha256'], { cwd: dir, stdio: 'pipe' });
    applied = 'clean: the patch applies to the base tree and every file then matches MANIFEST.sha256';
  } catch (e) {
    const out = String((e.stdout || '') + (e.stderr || '')).trim().split('\n').slice(0, 6).join(' | ');
    problems.push('applying the patch to the base tree and checking it: ' + (out || e.message));
  }
}

if (problems.length) {
  console.error('HANDOVER CHECK FAILED: ' + problems.length + ' problem(s)');
  for (const p of problems) console.error(' - ' + p);
  process.exit(1);
}
console.log(`handover check passed: ${inPatch.size} files in the patch = ${changed.length} changed + ${added.length} added + ${removed.length} removed in the manifest${applied ? '; ' + applied : ''}`);
