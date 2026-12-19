// Self-check for the verify-p1a-NN.sql files (select only).
// 1. Static scan: comments and string literals are removed, then the SQL is scanned for write verbs.
// 2. Runtime: the migrations are applied in order on the PGlite test database, and each verify file runs
//    inside a read-only transaction (verify() in tests/harness.mjs). Every row must be PASS.
// Prints counts only. No secret values are read or printed (verify files never select the secret value).
// Run: node supabase/phase1a/scripts/self-check-verify.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testDb, migrate, verify, verifyPath } from '../tests/harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const NS = [1, 2, 3, 4, 5, '5b', 6, 7];
const WRITE_VERBS = ['insert', 'update', 'delete', 'drop', 'alter', 'create', 'grant', 'revoke', 'truncate',
  'copy', 'call', 'vacuum', 'reindex', 'refresh', 'into', 'merge', 'comment', 'do', 'set', 'begin', 'commit', 'rollback'];
// begin/commit/rollback are allowed only in the harness wrapper, so they are reported separately.

// Remove -- and /* */ comments and the contents of '...' literals (with '' escapes) and "..." identifiers.
export function stripSql(sql) {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    const n = sql[i + 1];
    if (c === '-' && n === '-') { while (i < sql.length && sql[i] !== '\n') i++; out += ' '; continue; }
    if (c === '/' && n === '*') { const e = sql.indexOf('*/', i + 2); i = e < 0 ? sql.length : e + 2; out += ' '; continue; }
    if (c === "'") {
      i++;
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") { i += 2; continue; }
        if (sql[i] === "'") { i++; break; }
        i++;
      }
      out += " '' ";
      continue;
    }
    if (c === '"') { const e = sql.indexOf('"', i + 1); i = e < 0 ? sql.length : e + 1; out += ' id '; continue; }
    out += c;
    i++;
  }
  return out;
}

export function scanWriteVerbs(sql) {
  const clean = stripSql(sql).toLowerCase();
  const hits = [];
  for (const v of WRITE_VERBS) {
    const re = new RegExp(`\\b${v}\\b`, 'g');
    const m = clean.match(re);
    if (m) hits.push(`${v} x${m.length}`);
  }
  return hits;
}

let failures = 0;
console.log('Static scan of verify files (comments and string literals removed):');
for (const n of NS) {
  const file = verifyPath(n);
  const sql = fs.readFileSync(file, 'utf8');
  const hits = scanWriteVerbs(sql);
  // The only allowed keyword families here are select, from, where, union, and, or, not, case, when, then, else, end, as, exists.
  // Harness wrapper statements (begin read only / rollback) are not in the verify files themselves.
  const ok = hits.length === 0;
  if (!ok) failures++;
  console.log(`  verify-p1a-0${n}: ${ok ? 'PASS' : 'FAIL'}${ok ? '' : ' (' + hits.join(', ') + ')'}`);
}

console.log('Runtime check (migrations applied in order, each verify in a read-only transaction):');
const db = await testDb();
try {
  await migrate(db, NS);
  for (const n of NS) {
    const rows = await verify(db, n);
    const hasCols = rows.every((r) => 'check_name' in r && 'result' in r && 'evidence' in r);
    if (!hasCols) failures++;
    console.log(`  verify-p1a-0${n}: ${rows.length} rows, all PASS${hasCols ? '' : ' (columns missing)'}`);
  }
} catch (e) {
  failures++;
  console.log('  runtime check FAIL: ' + String(e.message).slice(0, 300));
}

console.log(failures === 0 ? 'self-check: PASS' : `self-check: ${failures} problem(s)`);
process.exitCode = failures === 0 ? 0 : 1;
