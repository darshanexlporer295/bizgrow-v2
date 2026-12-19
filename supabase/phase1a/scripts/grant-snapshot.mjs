// Grant and function snapshot for the Phase 1A harness (PGlite, Postgres 17). Synthetic test database only.
// Usage:
//   node grant-snapshot.mjs --out <file.json> [--extra <a.sql,b.sql>]   write a snapshot
//   node grant-snapshot.mjs --diff <before.json> <after.json>           print differences, exit 1 if any
// Snapshot covers: table and view ACLs, column ACLs, function ACLs with md5 of the body, triggers,
// RLS flags and default privileges. Used for the rollback test (grants and function md5 before and after).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { baseline } from '../tests/harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const SQL = {
  tables: `
    select c.relname as obj, coalesce(g.rolname, 'PUBLIC') as grantee, a.privilege_type as priv
      from pg_class c
      cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
      left join pg_roles g on g.oid = a.grantee
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'p')
     order by 1, 2, 3`,
  columns: `
    select c.relname || '.' || at.attname as obj, coalesce(g.rolname, 'PUBLIC') as grantee, a.privilege_type as priv
      from pg_attribute at
      join pg_class c on c.oid = at.attrelid
      cross join lateral aclexplode(at.attacl) a
      left join pg_roles g on g.oid = a.grantee
     where c.relnamespace = 'public'::regnamespace and at.attnum > 0 and at.attacl is not null
     order by 1, 2, 3`,
  functions: `
    select p.oid::regprocedure::text as obj, coalesce(g.rolname, 'PUBLIC') as grantee, a.privilege_type as priv,
           md5(p.prosrc) as body_md5, p.prosecdef as definer
      from pg_proc p
      cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      left join pg_roles g on g.oid = a.grantee
     where p.pronamespace = 'public'::regnamespace
     order by 1, 2, 3`,
  bodies: `
    select p.oid::regprocedure::text as obj, md5(p.prosrc) as body_md5, p.prosecdef as definer
      from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`,
  triggers: `
    select c.relname || '.' || t.tgname as obj, t.tgenabled::text as enabled
      from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where not t.tgisinternal and c.relnamespace = 'public'::regnamespace order by 1`,
  rls: `
    select c.relname as obj, c.relrowsecurity::text || '/' || c.relforcerowsecurity::text as rls
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1`,
  defaults: `
    select d.defaclrole::regrole::text || ' ' || d.defaclobjtype::text as obj,
           coalesce(g.rolname, 'PUBLIC') as grantee, a.privilege_type as priv
      from pg_default_acl d
      cross join lateral aclexplode(d.defaclacl) a
      left join pg_roles g on g.oid = a.grantee
     where d.defaclnamespace = 'public'::regnamespace order by 1, 2, 3`,
};

export async function snapshot(db) {
  const out = {};
  for (const [k, sql] of Object.entries(SQL)) {
    const r = await db.query(sql);
    out[k] = r.rows.map((row) => Object.values(row).join(' | '));
  }
  return out;
}

export function diff(before, after) {
  const lines = [];
  for (const k of Object.keys(before)) {
    const a = new Set(before[k]), b = new Set(after[k] || []);
    for (const x of a) if (!b.has(x)) lines.push(`${k}: removed  ${x}`);
    for (const x of b) if (!a.has(x)) lines.push(`${k}: added    ${x}`);
  }
  return lines;
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--diff') {
    const before = JSON.parse(fs.readFileSync(args[1], 'utf8'));
    const after = JSON.parse(fs.readFileSync(args[2], 'utf8'));
    const d = diff(before, after);
    if (d.length === 0) { console.log('no differences'); return; }
    console.log(d.join('\n'));
    process.exitCode = 1;
    return;
  }
  const outIdx = args.indexOf('--out');
  const extraIdx = args.indexOf('--extra');
  const extra = extraIdx >= 0 ? args[extraIdx + 1].split(',').filter(Boolean).map((f) => path.resolve(f)) : [];
  const db = await baseline({ extra });
  const snap = await snapshot(db);
  const json = JSON.stringify(snap, null, 1);
  if (outIdx >= 0) fs.writeFileSync(args[outIdx + 1], json);
  else process.stdout.write(json + '\n');
  console.log(`counts: ${Object.entries(snap).map(([k, v]) => `${k}=${v.length}`).join(' ')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error('check-grants failed:', e.message); process.exit(2); });
}
