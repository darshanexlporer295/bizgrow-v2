// Phase 1A test harness: PGlite (Postgres 17) loaded with the live state of the BizGrow database.
// Test data is synthetic only. Never point this at a live Supabase project.
// Usage: import { baseline, asRole, reset } from './harness.mjs';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SUPA = path.resolve(HERE, '../..');            // .../db-clone/supabase
export const PH1A = path.resolve(HERE, '..');               // .../db-clone/supabase/phase1a
const PGLITE = '/workspace/agent/projects/bizgrow-inspect-2026-12-19/scratch-tools/pg17/node_modules/@electric-sql/pglite/dist/index.js';

let PGliteClass = null;
async function loadPGlite() {
  if (!PGliteClass) {
    const mod = await import(pathToFileURL(PGLITE).href);
    PGliteClass = mod.PGlite;
  }
  return PGliteClass;
}

const read = (p) => fs.readFileSync(p, 'utf8');

// The live project: schema.sql, patches 01-07 (already run), then run-all-pending.sql (patches 08, 09, 11-20).
// patch-10-lockdown is NOT live, so it is not applied here.
export const LIVE_FILES = [
  'schema.sql', 'patch-01.sql', 'patch-02.sql', 'patch-03.sql', 'patch-04.sql', 'patch-05.sql', 'patch-06.sql',
  'patch-07.sql', 'run-all-pending.sql',
];

// Load the live-equivalent state. Optional extra SQL files (absolute paths) run after it, in order.
export async function baseline({ extra = [] } = {}) {
  const PGlite = await loadPGlite();
  const db = new PGlite();
  // Test-only shims: roles anon/authenticated/service_role, auth.uid(), auth.jwt(), and the default rights
  // that Supabase gives new objects in public (live shows them; see phase0 CSV "default privileges").
  await db.exec(read(path.join(SUPA, 'tests/local-auth-shim.sql')));
  await db.exec(read(path.join(SUPA, 'tests/supabase-defaults.sql')));
  for (const f of LIVE_FILES) await db.exec(read(path.join(SUPA, f)));
  for (const f of extra) await db.exec(read(f));
  return db;
}

// Run SQL as a role with JWT claims. Returns rows of the last statement, or throws the Postgres error.
// role: 'anon' | 'authenticated' | 'service_role' | 'postgres'
export async function asRole(db, role, sql, { uid = null, params = [] } = {}) {
  const claims = JSON.stringify(uid ? { sub: uid, role: role === 'service_role' ? 'service_role' : 'authenticated' }
                                    : { role: role === 'service_role' ? 'service_role' : 'anon' });
  await db.query('select set_config($1, $2, false), set_config($3, $4, false)',
    ['request.jwt.claims', claims, 'request.jwt.claim.sub', uid || '']);
  await db.query(`set role ${role}`);
  try {
    const r = await db.query(sql, params);
    return r.rows;
  } finally {
    await db.query('reset role');
    await db.query("select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false)");
  }
}

// Expect a SQL statement to fail; returns the error message, or null when it succeeded.
export async function expectError(fn) {
  try { await fn(); return null; } catch (e) { return e.message || String(e); }
}
