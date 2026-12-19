// Phase 1A DB harness (integrated branch phase1a-db-integrated). Merged from phase1a-db-fixes and phase1a-db-lockdown.
// PGlite (Postgres 17) loaded with the live-equivalent BizGrow schema. Synthetic test data only.
// Never point this at a live Supabase project. The database must report server_version_num 17xxxx; the check is in baseline().
// PGlite path: env PGLITE_PATH, else scratch-tools/pg17 (0.3.16, PG 17). scratch-tools/pg (0.6.3) reports PG 19 and is not used.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SUPA = path.resolve(HERE, '../..');   // .../supabase
export const PH1A = path.resolve(HERE, '..');      // .../supabase/phase1a
const PGLITE = process.env.PGLITE_PATH ||
  '/workspace/agent/projects/bizgrow-inspect-2026-12-19/scratch-tools/pg17/node_modules/@electric-sql/pglite/dist/index.js';

let PGliteClass = null;
async function loadPGlite() {
  if (!PGliteClass) PGliteClass = (await import(pathToFileURL(PGLITE).href)).PGlite;
  return PGliteClass;
}

const read = (p) => fs.readFileSync(p, 'utf8');

// Live state (repo files): schema.sql, patches 01-07, then run-all-pending.sql (patches 08, 09, 11-20).
// patch-10-lockdown is NOT live, so it is not applied.
export const LIVE_FILES = [
  'schema.sql', 'patch-01.sql', 'patch-02.sql', 'patch-03.sql', 'patch-04.sql', 'patch-05.sql', 'patch-06.sql',
  'patch-07.sql', 'run-all-pending.sql',
];
// Test-only shims and live default privileges for new objects in public (anon, authenticated, service_role get broad rights).
export const SHIM = path.join(SUPA, 'tests/local-auth-shim.sql');
export const LIVE_DEFAULTS = path.join(SUPA, 'tests/supabase-defaults.sql');
// Fixture for the fixes suites (shops test-shop-a / test-shop-b, store disabled) and for the lockdown suites (store enabled, plans set).
export const FIXTURE = path.join(HERE, 'fixture.sql');
export const FIXTURE_LOCKDOWN = path.join(HERE, 'fixture-lockdown.sql');
export const STUB = path.join(HERE, 'stub-live-only.sql');

export const MIGRATIONS = {
  1: 'p1a-01-create-sale-server-price.sql',
  2: 'p1a-02-cost-owner-only.sql',
  3: 'p1a-03-plan-guard-staged-disable.sql',
  4: 'p1a-04-store-lockdown.sql',
  5: 'p1a-05-store-shop-phone-limits.sql',
  '5b': 'p1a-05b-place-order-one-phone-rule.sql',
  6: 'p1a-06-grants-hygiene.sql',
  7: 'p1a-07-rls-auto-enable-revoke.sql',
};
export const migPath = (n) => path.join(PH1A, MIGRATIONS[n]);
export const verifyPath = (n) => path.join(PH1A, `verify-p1a-0${n}.sql`);
export const rollbackPath = (n) => path.join(PH1A, `rollback-p1a-0${n}.sql`);

// Live-equivalent database. extra: optional absolute SQL paths run after the live state, in order.
export async function baseline({ extra = [] } = {}) {
  const PGlite = await loadPGlite();
  const db = new PGlite();
  await db.exec(read(SHIM));
  await db.exec(read(LIVE_DEFAULTS));
  for (const f of LIVE_FILES) await db.exec(read(path.join(SUPA, f)));
  await db.exec(read(LIVE_DEFAULTS));
  const v = (await db.query("select current_setting('server_version_num')::int v")).rows[0].v;
  if (v < 170000 || v >= 180000) throw new Error(`test database must be Postgres 17, got ${v}`);
  for (const f of extra) await db.exec(read(f));
  return db;
}

// Live-equivalent state plus the lockdown fixture and the live-only helper stand-in. This is the "before" state for the chain.
export async function testDb() {
  const db = await baseline();
  await db.exec(read(STUB));
  await db.exec(read(FIXTURE_LOCKDOWN));
  return db;
}

export async function applyFile(db, file) { await db.exec(read(file)); }

// Verify files are select only. They run inside a READ ONLY transaction, so a write would fail as well.
// Every row must say PASS (INFO is allowed: p1a-01 has one INFO row by design); any other result (or no rows) throws.
export async function verify(db, n) {
  await db.exec('begin read only');
  let rows;
  try { rows = (await db.query(read(verifyPath(n)))).rows; }
  finally { await db.exec('rollback'); }
  const fails = rows.filter((r) => r.result !== 'PASS' && r.result !== 'INFO');
  if (!rows.length || fails.length) {
    throw new Error(`verify-p1a-0${n} FAIL: ` + (fails.map((r) => `${r.check_name} (${r.evidence})`).join('; ') || 'no rows'));
  }
  return rows;
}

// Apply migrations in order; each verify must pass.
export async function migrate(db, ns) {
  for (const n of ns) {
    await applyFile(db, migPath(n));
    await verify(db, n);
  }
  return db;
}

// Roll back in reverse order.
export async function rollback(db, ns) {
  for (const n of [...ns].reverse()) await applyFile(db, rollbackPath(n));   // callers pass ascending order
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
    return (await db.query(sql, params)).rows;
  } finally {
    await db.query('reset role');
    await db.query("select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false)");
  }
}

// Returns the error message when fn fails, or null when it succeeded.
export async function expectError(fn) {
  try { await fn(); return null; } catch (e) { return e.message || String(e); }
}

// ACL as a sorted text list (grantee=privilege), so that order of entries does not matter.
const acl = (expr) => `(select coalesce(string_agg(t, ',' order by t), '') from (select coalesce(r.rolname, 'PUBLIC') || '=' || x.privilege_type as t from aclexplode(${expr}) x left join pg_roles r on r.oid = x.grantee) s)`;

// Catalogue snapshot used by the rollback tests (public schema only; see PACKAGE-INDEX.md for what is not covered).
export async function snapshot(db) {
  const q = async (sql) => (await db.query(sql)).rows;
  return {
    functions: await q(`select p.oid::regprocedure::text as sig, md5(pg_get_functiondef(p.oid)) as def, ${acl('p.proacl')} as acl
      from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`),
    relations: await q(`select c.relname, c.relkind::text as kind, ${acl('c.relacl')} as acl, c.relrowsecurity as rls
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'S') order by 1`),
    triggers: await q(`select t.tgname, t.tgrelid::regclass::text as tbl, t.tgenabled::text as enabled
      from pg_trigger t where not t.tgisinternal order by 1, 2`),
    policies: await q(`select tablename, policyname, cmd, roles::text as roles from pg_policies where schemaname = 'public' order by 1, 2`),
    default_acl: await q(`select d.defaclrole::regrole::text as role, d.defaclobjtype::text as obj, d.defaclnamespace::text as ns,
      ${acl('d.defaclacl')} as acl from pg_default_acl d order by 1, 2, 3`),
  };
}
