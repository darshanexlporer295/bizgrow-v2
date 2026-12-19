// Grants hygiene check for Phase 1A (PGlite test database; migrations 03-07 applied by default).
// Flags: anon table, sequence or function rights; authenticated TRUNCATE/TRIGGER/REFERENCES/MAINTAIN;
// PUBLIC EXECUTE on any public function; authenticated EXECUTE on plan/billing/promo/admin/voice or store functions;
// default privileges that give anon rights on new objects.
// Usage: node supabase/phase1a/scripts/check-grants.mjs   (exit 1 when violations are found)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testDb, migrate } from '../tests/harness.mjs';

export const DENY_FN = /^(admin_|billing_|promo|redeem_promo_code|request_plan_upgrade|get_my_plan$|get_plans$|is_platform_admin$|voice_|_sync_shop_plan$|_plan_|rls_auto_enable$)/;
export const STORE_FN = ['place_store_order', 'place_store_order_for_client', 'track_store_order',
  'track_store_order_for_client', 'public_store_catalogue'];

export async function checkGrants(db) {
  const v = [];
  const q = async (sql) => (await db.query(sql)).rows;

  for (const r of await q(`select c.relname, p.priv from pg_class c, unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) p(priv)
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege('anon', c.oid, p.priv)`)) {
    v.push(`anon has ${r.priv} on table ${r.relname}`);
  }
  for (const r of await q(`select c.relname, p.priv from pg_class c, unnest(array['TRUNCATE','TRIGGER','REFERENCES','MAINTAIN']) p(priv)
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege('authenticated', c.oid, p.priv)`)) {
    v.push(`authenticated has ${r.priv} on table ${r.relname}`);
  }
  for (const r of await q(`select c.relname, p.priv from pg_class c, unnest(array['USAGE','SELECT','UPDATE']) p(priv)
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'S' and has_sequence_privilege('anon', c.oid, p.priv)`)) {
    v.push(`anon has ${r.priv} on sequence ${r.relname}`);
  }
  for (const f of await q(`select p.oid::regprocedure::text sig, p.proname nm,
      has_function_privilege('anon', p.oid, 'EXECUTE') a,
      has_function_privilege('authenticated', p.oid, 'EXECUTE') u,
      exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE') pub
    from pg_proc p where p.pronamespace = 'public'::regnamespace`)) {
    if (f.a) v.push(`anon can execute ${f.sig}`);
    if (f.pub) v.push(`PUBLIC can execute ${f.sig}`);
    if (f.u && (DENY_FN.test(f.nm) || STORE_FN.includes(f.nm))) v.push(`authenticated can execute ${f.sig}`);
  }
  for (const d of await q(`select d.defaclobjtype::text o from pg_default_acl d cross join lateral aclexplode(d.defaclacl) x
      where x.grantee = (select oid from pg_roles where rolname = 'anon')`)) {
    v.push(`default privileges give anon rights on new objects (type ${d.o})`);
  }
  return v;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const db = await testDb();
  await migrate(db, [3, 4, 5, 6, 7]);
  const v = await checkGrants(db);
  console.log(v.length ? v.map((x) => 'VIOLATION ' + x).join('\n') : 'check-grants: 0 violations');
  await db.close();
  process.exit(v.length ? 1 : 0);
}
