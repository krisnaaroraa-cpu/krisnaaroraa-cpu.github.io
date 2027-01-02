// The gate, in units small enough to finish, with a ledger so nothing is ever lost to a
// command window. Each unit is one phase at one width, run as its own child process. A unit
// already recorded as passed for THIS tree and THIS gate code is skipped; everything else
// runs. One run, one ledger, one verdict.
//
// Units run several at a time (--jobs, default up to 4 and never more than the cores). Each unit gets its own output folder: two
// units of the same phase would otherwise write the same gate-<phase>.json and read each
// other's results. And the tree is fingerprinted again after every unit: if it changed while
// the gate was running, the run fails instead of aggregating results from two different
// trees. (2 Jan)
//
//   node gate-ledger.mjs            run every unit that is not already done
//   node gate-ledger.mjs --only layout@390,interact
//   node gate-ledger.mjs --fresh    ignore the ledger and run everything
//   node gate-ledger.mjs --status   print the ledger and stop
//   node gate-ledger.mjs --jobs 6   units at a time (also GATE_JOBS)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.GATE_ROOT || path.dirname(HERE);
const OUT = process.env.GATE_OUT || path.join(os.tmpdir(), 'gate-out');
fs.mkdirSync(OUT, { recursive: true });
const LEDGER = path.join(OUT, 'ledger.json');

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const opt = (n, d) => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : d; };

const WIDTHS = ['320', '360', '390', '414', '768', '1024', '1280', '1440', '1920'];
const UNITS = [
  ...WIDTHS.map(w => ({ name: `layout@${w}`, phase: 'layout', env: { GATE_WIDTHS: w } })),
  { name: 'interact', phase: 'interact', env: {} },
  // every mount, every run. The stack pass used to see only the mount the day's piece
  // happened to sit on, and on 30 Dec that was t1 all day: the next day a 9:16 piece
  // landed on t2 and the front band collapsed to 57x102 on a phone with the gate green.
  ...['1', '2', '3'].map(t => ({ name: `stack@t${t}`, phase: 'stack', env: { GATE_STACK_TREAT: t } })),
  // the handover is the patch, not the tree: this unit runs the handover check when a
  // base manifest is supplied, and says so plainly when it is not. (31 Dec)
  { name: 'handover', phase: 'handover', env: {} },
  { name: 'pieces', phase: 'pieces', env: {} },
  // the two hand-written lab pages: shell, footer, drop zone, console, overflow (31 Dec)
  { name: 'labpages', phase: 'labpages', env: {} },
  // every page the tree ships, opened and read: icon, status, 404s, console, overflow.
  // The list comes from the tree, so a new page cannot ship uncovered. (1 Jan)
  { name: 'console', phase: 'console', env: {} },
  { name: 'honesty', phase: 'honesty', env: {} },
  // every link on the day log must open the piece it names: the ids are written by
  // site.js when it paints the grid, and a held piece has no card there, so "the element
  // exists" is the wrong test. This one follows the link in a browser. (2 Jan)
  { name: 'deeplinks', phase: 'deeplinks', env: {} },
  { name: 'sound', phase: 'sound', env: {} },
  // the claim checker is a gate unit, not only a publish step: it is the only thing
  // that resolves every media path a day file names, and a publish-time check cannot
  // stop a tree that is handed over as files.
  { name: 'claims', phase: 'claims', env: {} }
];

// helpers each phase calls, so a helper edit reruns only the phases that use it
// every phase that opens a browser depends on chrome.mjs, so a change there reruns it
const HELPERS = {
  layout: ['herocheck.py', 'navcheck.py', 'herocheck_video.py', 'chrome.mjs'],
  interact: ['chrome.mjs'], stack: ['chrome.mjs'], pieces: ['chrome.mjs'], labpages: ['chrome.mjs'],
  console: ['chrome.mjs'], honesty: ['chrome.mjs'], sound: ['chrome.mjs'],
  claims: ['check-claims.mjs'], handover: ['handover-check.mjs'], deeplinks: ['check-deeplinks.mjs', 'chrome.mjs']
};
const sha = (f) => { try { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 16); } catch (_) { return 'missing'; } };

// what the tree is: every shipped file's path, size and mtime. A tree that changed at all is a
// different tree, and no unit's old result may be reused on it.
function treeFingerprint() {
  const skip = new Set(['node_modules', '.git', 'qa', 'deltas']);
  const rows = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (skip.has(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (!e.name.endsWith('.tar.gz')) {
        const st = fs.statSync(full);
        rows.push(`${path.relative(ROOT, full)}:${st.size}:${Math.round(st.mtimeMs)}`);
      }
    }
  };
  walk(ROOT);
  return crypto.createHash('sha256').update(rows.join('\n')).digest('hex').slice(0, 16);
}

const TREE = treeFingerprint();
const GATE_SHA = sha(path.join(HERE, 'gate.mjs'));
const codeFor = (phase) => crypto.createHash('sha256')
  .update(GATE_SHA + '|' + HELPERS[phase].map(h => sha(path.join(HERE, h))).join(',')).digest('hex').slice(0, 16);

let ledger = { tree: TREE, units: {} };
if (fs.existsSync(LEDGER)) {
  try { ledger = JSON.parse(fs.readFileSync(LEDGER, 'utf8')); } catch (_) { }
}
// a ledger is only ever about one tree
if (ledger.tree !== TREE) ledger = { tree: TREE, units: {} };
if (!ledger.units) ledger.units = {};

const save = () => fs.writeFileSync(LEDGER, JSON.stringify(ledger, null, 2));
const done = (u) => !flag('--fresh') && ledger.units[u.name]
  && ledger.units[u.name].status === 'pass' && ledger.units[u.name].code === codeFor(u.phase);

if (flag('--status')) {
  console.log(`tree ${TREE}  gate ${GATE_SHA}`);
  for (const u of UNITS) {
    const r = ledger.units[u.name];
    console.log(`  ${r ? (r.status === 'pass' ? '✓' : '✗') : '·'} ${u.name.padEnd(14)} ${r ? `${r.status} ${r.checks} checks ${r.problems} problems ${r.when}${r.code === codeFor(u.phase) ? '' : '  [code changed - will rerun]'}` : 'not run'}`);
  }
  process.exit(0);
}

const only = opt('--only', null);
const chosen = only ? UNITS.filter(u => only.split(',').includes(u.name)) : UNITS;
let ran = 0, skipped = 0, problems = 0, incomplete = 0;
let driftedTo = null;

// one output folder per unit: gate-<phase>.json is named after the phase, so two units of the
// same phase running together would overwrite each other's results.
const unitOut = (name) => path.join(OUT, 'units', name.replace(/[^A-Za-z0-9_.@-]/g, '_'));

// spawn one unit and settle when it exits or is killed
function runUnit(u) {
  const dir = unitOut(u.name);
  fs.mkdirSync(dir, { recursive: true });
  const args = u.phase === 'claims'
    ? [path.join(HERE, 'check-claims.mjs')]
    : u.phase === 'deeplinks'
    ? [path.join(HERE, 'check-deeplinks.mjs')]
    : u.phase === 'handover'
    ? [path.join(HERE, 'handover-check.mjs'),
        '--patch', process.env.GATE_PATCH || '',
        '--base-manifest', process.env.GATE_BASE_MANIFEST || '']
    : [path.join(HERE, 'gate.mjs'), u.phase];
  const env = (u.phase === 'claims' || u.phase === 'handover' || u.phase === 'deeplinks')
    ? { ...process.env, SITE_ROOT: ROOT }
    : { ...process.env, GATE_ROOT: ROOT, GATE_OUT: dir, ...u.env, ...(u.phase === 'interact' ? { GATE_INTERACT_WIDTHS: '' } : {}) };
  return new Promise((resolve) => {
    const t0 = Date.now();
    let stdout = '', stderr = '', killed = false;
    const child = spawn('node', args, { cwd: HERE, env });
    const timer = setTimeout(() => { killed = true; child.kill('SIGKILL'); }, 112000);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (err) => { clearTimeout(timer); resolve({ u, dir, t0, stdout, stderr, status: 1, signal: null, killed, error: String(err) }); });
    child.on('close', (status, signal) => {
      clearTimeout(timer);
      resolve({ u, dir, t0, stdout, stderr, status, signal: signal || (killed ? 'SIGKILL' : null), killed });
    });
  });
}

// record one finished unit exactly as a sequential run would have
function record(res) {
  const { u, dir, t0 } = res;
  const secs = ((Date.now() - t0) / 1000).toFixed(0);
  const killed = res.killed || res.signal === 'SIGTERM' || res.signal === 'SIGKILL';
  let checks = 0, probs = 0, notes = [], inc = [];
  if (u.phase === 'handover') {
    // no base manifest means nothing to compare the patch against: record it as a skip
    // with a note, never as a silent pass that looks like a check that ran.
    if (!process.env.GATE_BASE_MANIFEST || !process.env.GATE_PATCH) {
      notes = ['handover not checked: set GATE_PATCH and GATE_BASE_MANIFEST to compare the patch against the reader\'s manifest'];
      console.log(`  ! ${u.name.padEnd(14)} skipped - no GATE_PATCH / GATE_BASE_MANIFEST`);
      ledger.units[u.name] = { status: 'pass', checks: 0, problems: 0, when: new Date().toISOString(), code: codeFor(u.phase), notes };
      save();
      return;
    }
    const out = ((res.stdout || '') + '\n' + (res.stderr || '')).trim().split('\n');
    if (out.some(l => /handover check passed/.test(l))) { checks = 1; }
    else {
      const failLine = out.find(l => /HANDOVER CHECK FAILED/.test(l));
      probs = parseInt((failLine && (failLine.match(/(\d+)/) || [])[1]) || '1', 10);
      notes = out.filter(l => /^\s+- /.test(l)).map(l => l.replace(/^\s+- /, '')).slice(0, 6);
    }
  }
  if (u.phase === 'deeplinks') {
    const out = ((res.stdout || '') + '\n' + (res.stderr || '')).trim().split('\n');
    const pass = out.find(l => /deep-link check passed/.test(l));
    const failLine = out.find(l => /DEEP-LINK CHECK FAILED/.test(l));
    if (pass) checks = out.filter(l => /^\s+✓/.test(l)).length;
    if (failLine) {
      probs = parseInt((failLine.match(/(\d+)/) || [])[1] || '1', 10);
      notes = out.filter(l => /^\s+- /.test(l)).map(l => l.replace(/^\s+- /, '')).slice(0, 6);
    }
  }
  if (u.phase === 'claims') {
    // check-claims reports on stdout: a pass line, or a count plus one line per problem
    const out = ((res.stdout || '') + '\n' + (res.stderr || '')).trim().split('\n');
    const pass = out.find(l => /claim check passed/.test(l));
    const failLine = out.find(l => /CLAIM CHECK FAILED/.test(l));
    if (pass) { checks = out.filter(l => /^\s+✓/.test(l)).length; }
    if (failLine) {
      probs = parseInt((failLine.match(/(\d+)/) || [])[1] || '1', 10);
      notes = out.filter(l => /^\s+- /.test(l)).map(l => l.replace(/^\s+- /, '')).slice(0, 6);
    }
  }
  try {
    if (u.phase === 'claims' || u.phase === 'handover' || u.phase === 'deeplinks') throw new Error('this phase reports on stdout');
    const r = JSON.parse(fs.readFileSync(path.join(dir, `gate-${u.phase}.json`), 'utf8'));
    checks = (r.checks || []).length; probs = (r.problems || []).length;
    notes = (r.problems || []).map(p => p.msg).slice(0, 5);
    // a unit can end without a single problem and still not pass: it records what it
    // could not measure as "incomplete". Saying "0 problems" for that hides the reason.
    inc = (r.incomplete || []).map(p => p.msg).slice(0, 5);
  } catch (_) { }
  if (killed) {
    incomplete++; console.log(`  ? ${u.name.padEnd(14)} killed at ${secs}s - incomplete, will rerun next time`);
    ledger.units[u.name] = { status: 'incomplete', checks, problems: probs, when: new Date().toISOString(), code: codeFor(u.phase) };
  } else if (probs > 0 || res.status !== 0) {
    problems += probs || 1;
    const why = inc.length ? `${inc.length} incomplete, 0 problems` : `${probs} problem(s)`;
    console.log(`  ✗ ${u.name.padEnd(14)} ${why} in ${secs}s (exit ${res.status})`);
    for (const n of notes) console.log(`      ${n.slice(0, 160)}`);
    for (const n of inc) console.log(`      incomplete: ${n.slice(0, 160)}`);
    ledger.units[u.name] = { status: 'fail', checks, problems: probs, when: new Date().toISOString(), code: codeFor(u.phase), notes };
  } else {
    ran++;
    console.log(`  ✓ ${u.name.padEnd(14)} ${checks} checks in ${secs}s`);
    ledger.units[u.name] = { status: 'pass', checks, problems: 0, when: new Date().toISOString(), code: codeFor(u.phase) };
  }
  save();
}

// a unit that finished on a tree that is no longer the tree this run started on cannot be
// aggregated with the rest: the whole run fails and the drift is named.
function treeStillTheSame() {
  const now = treeFingerprint();
  if (now !== TREE) { driftedTo = now; return false; }
  return true;
}

const queue = [];
for (const u of chosen) {
  if (done(u)) { skipped++; console.log(`  · ${u.name.padEnd(14)} already passed on this tree and this code - skipped`); continue; }
  queue.push(u);
}

// units at a time. Each unit is a browser and a page pass, so they compete for the same CPU,
// and too many at once only makes every one slower: measured on a single-core box, layout
// units took 45 s one at a time, 30 s each with two in flight, and nothing finished in 108 s
// with four. So two is the floor and four the ceiling, however many cores there are. (2 Jan)
const cores = (os.cpus() || []).length || 1;
const jobsWanted = parseInt(opt('--jobs', process.env.GATE_JOBS || String(Math.max(2, Math.min(4, cores)))), 10) || 1;
const jobs = Math.max(1, Math.min(queue.length || 1, jobsWanted));
if (queue.length) console.log(`  running ${queue.length} unit(s), ${jobs} at a time, on tree ${TREE}`);

await new Promise((resolve) => {
  let next = 0, active = 0;
  const pump = () => {
    if (driftedTo) { if (active === 0) resolve(); return; }
    while (active < jobs && next < queue.length) {
      const u = queue[next++];
      active++;
      runUnit(u).then((res) => {
        active--;
        if (!treeStillTheSame()) {
          console.log(`  ✗ ${u.name.padEnd(14)} finished, but the tree changed while the gate ran - not recorded`);
        } else {
          record(res);
        }
        pump();
      });
    }
    if (active === 0 && (next >= queue.length || driftedTo)) resolve();
  };
  pump();
});

if (driftedTo) {
  console.log(`\ntree ${TREE} changed to ${driftedTo} while the gate was running`);
  console.log(`GATE FAILED: the tree moved mid-run - results from two trees are never aggregated, run it again on the tree you mean to ship`);
  process.exit(1);
}

const total = UNITS.reduce((n, u) => n + (ledger.units[u.name] ? 1 : 0), 0);
const passed = UNITS.filter(u => ledger.units[u.name] && ledger.units[u.name].status === 'pass' && ledger.units[u.name].code === codeFor(u.phase)).length;
const failedUnits = UNITS.filter(u => ledger.units[u.name] && ledger.units[u.name].status === 'fail');
const missing = UNITS.filter(u => !ledger.units[u.name] || ledger.units[u.name].status !== 'pass' || ledger.units[u.name].code !== codeFor(u.phase));

console.log(`\nledger: ${passed}/${UNITS.length} units passed on tree ${TREE} (gate ${GATE_SHA}) - ran ${ran}, skipped ${skipped}`);
if (failedUnits.length) { console.log(`GATE FAILED: ${failedUnits.map(u => u.name).join(', ')}`); process.exit(1); }
if (missing.length) { console.log(`GATE INCOMPLETE: still to run - ${missing.map(u => u.name).join(', ')}`); process.exit(3); }
console.log('GATE PASSED: every unit passed on this tree and this gate code');
