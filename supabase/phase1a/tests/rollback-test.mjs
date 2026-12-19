// Rollback test for migrations 01 and 02. Synthetic PGlite database only.
// For each migration: snapshot the state before it, apply it and its rollback, snapshot again, and diff.
// Passes when grants, column grants, function bodies (md5) and RLS match the state before the migration.
// Usage: node rollback-test.mjs
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHECK = path.join(HERE, '..', 'scripts', 'check-grants.mjs');
const P1A = path.join(HERE, '..');
const M1 = path.join(P1A, '01-create-sale-server-price.sql');
const M2 = path.join(P1A, '02-cost-owner-only.sql');
const R1 = path.join(P1A, 'rollback', '01-create-sale-server-price.rollback.sql');
const R2 = path.join(P1A, 'rollback', '02-cost-owner-only.rollback.sql');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p1a-rb-'));

function snap(name, extra) {
  const out = path.join(tmp, name + '.json');
  const args = [CHECK, '--out', out];
  if (extra.length) args.push('--extra', extra.join(','));
  execFileSync(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  return out;
}
function diff(a, b) {
  try {
    execFileSync(process.execPath, [CHECK, '--diff', a, b], { stdio: ['ignore', 'pipe', 'pipe'] });
    return { same: true, text: '' };
  } catch (e) {
    return { same: false, text: String(e.stdout || '') + String(e.stderr || '') };
  }
}

const results = [];
const base = snap('base', []);
const s1 = snap('after01', [M1]);
const r1 = snap('rollback01', [M1, R1]);
const s2 = snap('after02', [M1, M2]);
const r2 = snap('rollback02', [M1, M2, R2]);
const checks = [
  ['rollback 01 restores the state before 01 (grants, column grants, function md5)', base, r1],
  ['01 changed something (snapshot differs from base)', base, s1],
  ['rollback 02 restores the state before 02 (grants, column grants, function md5)', s1, r2],
  ['02 changed something (snapshot differs from 01 state)', s1, s2],
];
for (const [label, a, b] of checks) {
  const d = diff(a, b);
  const want = label.startsWith('0') ? !d.same : d.same;
  results.push({ label, pass: want, detail: d.text.trim().slice(0, 600) });
}
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  [rollback] ${r.label}${r.pass || !r.detail ? '' : '\n' + r.detail}`);
const fail = results.filter((r) => !r.pass).length;
console.log(`\nRollback summary: ${results.length - fail} pass, ${fail} fail`);
fs.rmSync(tmp, { recursive: true, force: true });
process.exitCode = fail ? 1 : 0;
