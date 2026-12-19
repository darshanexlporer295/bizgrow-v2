// Phase 1A database tests (PGlite, Postgres 17, synthetic data only).
// Run: node supabase/phase1a/tests/run-phase1a.mjs   (exit 1 on any failure)
import { testDb, asRole, expectError, snapshot, migrate, rollback } from './harness.mjs';
import { checkGrants, STORE_FN } from '../scripts/check-grants.mjs';

const SHOP_A = 'a0000000-0000-4000-8000-000000000001';
const SHOP_B = 'a0000000-0000-4000-8000-000000000002';
const SHOP_C = 'a0000000-0000-4000-8000-000000000003';
const UID_NEW = 'b0000000-0000-4000-8000-000000000009';
const P_A1 = 'c0000000-0000-4000-8000-000000000001';
const P_A2_DELETED = 'c0000000-0000-4000-8000-000000000002';
const P_B1 = 'c0000000-0000-4000-8000-000000000003';
const P_MISSING = 'c0000000-0000-4000-8000-0000000000ff';
const ALL_MIG = [3, 4, 5, 6, 7];
const PLAN_RX = '^(admin_|billing_|promo|redeem_promo_code|request_plan_upgrade|get_my_plan$|get_plans$|is_platform_admin$|voice_|_sync_shop_plan$|_plan_)';
const RLS_ONLY = ['plan_payments', 'platform_admins', 'promo_attempts', 'promo_codes', 'promo_redemptions',
  'store_client_log', 'store_order_items', 'store_orders', 'store_track_log', 'voice_attempts'];

const ok = (cond, msg) => { if (!cond) throw new Error(msg || 'assertion failed'); };
const one = async (db, sql, params = []) => (await db.query(sql, params)).rows;
const itemsFor = (pid, qty = 1, extra = {}) => JSON.stringify([{ product_id: pid, qty, ...extra }]);

const results = [];
let open = [];
const newDb = async (migrations = []) => {
  const d = await testDb();
  open.push(d);
  if (migrations.length) await migrate(d, migrations);
  return d;
};
async function test(name, fn) {
  try { await fn(); results.push([true, name]); }
  catch (e) { results.push([false, name, String(e.message || e).slice(0, 260)]); }
  for (const d of open.splice(0)) await d.close();
}
const fill = async (db, n, sql, mk) => { for (let i = 1; i <= n; i++) await db.query(sql, mk(i)); };
const billsSql = `insert into public.bills (shop_id, bill_no, sale_date) values ($1, $2, '2026-12-10')`;
const productsSql = `insert into public.products (shop_id, name, sell_price, stock_qty) values ($1, $2, 10, 1)`;
const suppliersSql = `insert into public.suppliers (shop_id, name) values ($1, 'Test supplier')`;
const invitesSql = `insert into public.staff_invites (shop_id, email, name, role) values ($1, $2, 'Test invitee', 'cashier')`;

function diffSnap(a, b) {
  const out = [];
  for (const k of Object.keys(a)) {
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) {
      const i = a[k].findIndex((row, j) => JSON.stringify(row) !== JSON.stringify(b[k][j]));
      out.push(`${k} (first diff: ${JSON.stringify(a[k][i] ?? null)?.slice(0, 120)} vs ${JSON.stringify(b[k][i] ?? null)?.slice(0, 120)})`);
    }
  }
  return out;
}

// ---------- BEFORE: live-equivalent state, no migrations ----------
await test('before: anon can call public_store_catalogue (live state)', async () => {
  const db = await newDb();
  const rows = await asRole(db, 'anon', "select public.public_store_catalogue('test-shop-a') as c");
  ok(rows.length === 1, 'anon got no catalogue row');
});
await test('before: plan guard blocks the online store on a free shop', async () => {
  const db = await newDb();
  const err = await expectError(() => db.query('update public.shops set store_enabled = true where id = $1', [SHOP_C]));
  ok(err && /online store is not on your plan/.test(err), 'not blocked: ' + err);
});
await test('before: plan guard blocks bill 31 of the month on a free shop', async () => {
  const db = await newDb();
  await fill(db, 30, billsSql, (i) => [SHOP_C, i]);
  const err = await expectError(() => db.query(billsSql, [SHOP_C, 31]));
  ok(err && /bills for this month are used up/.test(err), 'not blocked: ' + err);
});
await test('before: plan guard blocks product 51 on a free shop', async () => {
  const db = await newDb();
  await fill(db, 50, productsSql, (i) => [SHOP_C, 'Item ' + i]);
  const err = await expectError(() => db.query(productsSql, [SHOP_C, 'Item 51']));
  ok(err && /allows 50 items/.test(err), 'not blocked: ' + err);
});
await test('before: plan guard blocks suppliers on a free shop', async () => {
  const db = await newDb();
  const err = await expectError(() => db.query(suppliersSql, [SHOP_C]));
  ok(err && /Suppliers are not on your/.test(err), 'not blocked: ' + err);
});
await test('before: plan guard blocks staff invites beyond the free limit', async () => {
  const db = await newDb();
  let blocked = null;
  for (let i = 1; i <= 6 && !blocked; i++) blocked = await expectError(() => db.query(invitesSql, [SHOP_C, `inv${i}@example.test`]));
  ok(blocked && /allows 2 people/.test(blocked), 'not blocked: ' + blocked);
});
await test('before (finding): anon holds TRUNCATE on tasks and staff_invites', async () => {
  const db = await newDb();
  const r = await one(db, `select has_table_privilege('anon', 'public.tasks', 'TRUNCATE') t,
    has_table_privilege('anon', 'public.staff_invites', 'TRUNCATE') s`);
  ok(r[0].t === true && r[0].s === true, 'expected the documented before-state');
});

// ---------- AFTER: migrations 03-07 applied, each verify passed ----------
await test('after: migrations 03-07 apply and every verify file passes', async () => {
  await newDb(ALL_MIG);
});
await test('after: five store functions are service_role only (anon, authenticated, PUBLIC)', async () => {
  const db = await newDb(ALL_MIG);
  const rows = await one(db, `select p.proname, has_function_privilege('anon', p.oid, 'EXECUTE') a,
      has_function_privilege('authenticated', p.oid, 'EXECUTE') u,
      exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE') pub,
      has_function_privilege('service_role', p.oid, 'EXECUTE') s
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (${STORE_FN.map((f) => `'${f}'`).join(',')})`);
  ok(rows.length === 5, 'expected 5 store functions, got ' + rows.length);
  for (const r of rows) ok(!r.a && !r.u && !r.pub && r.s, `${r.proname}: anon=${r.a} auth=${r.u} public=${r.pub} service=${r.s}`);
});
await test('after: direct anon catalogue call fails with permission denied', async () => {
  const db = await newDb(ALL_MIG);
  const err = await expectError(() => asRole(db, 'anon', "select public.public_store_catalogue('test-shop-a')"));
  ok(err && /permission denied/.test(err), 'anon was not denied: ' + err);
});
await test('after: direct authenticated order call fails with permission denied', async () => {
  const db = await newDb(ALL_MIG);
  const err = await expectError(() => asRole(db, 'authenticated',
    'select public.place_store_order_for_client($1,$2,$3,$4,$5::jsonb,$6)',
    { uid: UID_NEW, params: ['test-shop-a', 'Test Buyer', '9800000001', '', itemsFor(P_A1), 'k-auth'] }));
  ok(err && /permission denied/.test(err), 'authenticated was not denied: ' + err);
});
await test('after: service_role catalogue and order work', async () => {
  const db = await newDb(ALL_MIG);
  const cat = await asRole(db, 'service_role', "select public.public_store_catalogue('test-shop-a') as c");
  ok(cat.length === 1, 'no catalogue for service_role');
  const r = await asRole(db, 'service_role', 'select public.place_store_order_for_client($1,$2,$3,$4,$5::jsonb,$6) as r',
    { params: ['test-shop-a', 'Test Buyer', '9800000002', '', itemsFor(P_A1), 'k-svc'] });
  ok(r.length === 1, 'order not placed');
});
await test('after: price tampering fails and the database sell price is used', async () => {
  const db = await newDb(ALL_MIG);
  await asRole(db, 'service_role', 'select public.place_store_order_for_client($1,$2,$3,$4,$5::jsonb,$6)',
    { params: ['test-shop-a', 'Test Buyer', '9800000004', '', itemsFor(P_A1, 2, { price: 1 }), 'k-tamper'] });
  const t = await one(db, `select total from public.store_orders where shop_id = $1 and right(customer_phone, 10) = '9800000004'`, [SHOP_A]);
  ok(t.length === 1 && Number(t[0].total) === 240, 'total was ' + JSON.stringify(t));
});
await test('after: other-shop product is rejected', async () => {
  const db = await newDb(ALL_MIG);
  const err = await expectError(() => asRole(db, 'service_role', 'select public.place_store_order_for_client($1,$2,$3,$4,$5::jsonb,$6)',
    { params: ['test-shop-a', 'Test Buyer', '9800000005', '', itemsFor(P_B1), 'k-x'] }));
  ok(err && /no longer available/.test(err), 'not rejected: ' + err);
});
await test('after: missing and deleted products are rejected', async () => {
  const db = await newDb(ALL_MIG);
  for (const pid of [P_MISSING, P_A2_DELETED]) {
    const err = await expectError(() => asRole(db, 'service_role', 'select public.place_store_order_for_client($1,$2,$3,$4,$5::jsonb,$6)',
      { params: ['test-shop-a', 'Test Buyer', '9800000006', '', itemsFor(pid), 'k-y'] }));
    ok(err && /no longer available/.test(err), `${pid} not rejected: ` + err);
  }
});
await test('after: rotating p_client_key does not bypass the order limit for one phone', async () => {
  const db = await newDb(ALL_MIG);
  const order = (key) => asRole(db, 'service_role', 'select public.place_store_order_for_client($1,$2,$3,$4,$5::jsonb,$6)',
    { params: ['test-shop-a', 'Test Buyer', '9800000007', '', itemsFor(P_A1), key] });
  await order('rot-1');
  await order('rot-2');
  const err = await expectError(() => order('rot-3'));
  ok(err && /Too many orders from this number/.test(err), 'third order with a new key was not limited: ' + err);
});
await test('after: rotating p_client_key does not bypass the track limit for one phone', async () => {
  const db = await newDb(ALL_MIG);
  const track = (key) => asRole(db, 'service_role', 'select public.track_store_order_for_client($1,$2,$3,$4) as r',
    { params: ['test-shop-a', 'ABC123', '9800000008', key] });
  let last = null;
  for (let i = 1; i <= 11; i++) last = (await track('trk-' + i))[0].r;
  ok(last.limited === true, 'eleventh try with a new key was not limited: ' + JSON.stringify(last));
});
await test('after: plan guard disabled allows shop store, bills, products, suppliers and invites beyond old limits', async () => {
  const db = await newDb(ALL_MIG);
  await db.query('update public.shops set store_enabled = true where id = $1', [SHOP_C]);
  await fill(db, 31, billsSql, (i) => [SHOP_C, i]);
  await fill(db, 51, productsSql, (i) => [SHOP_C, 'Item ' + i]);
  await db.query(suppliersSql, [SHOP_C]);
  await fill(db, 6, invitesSql, (i) => [SHOP_C, `inv${i}@example.test`]);
  const n = await one(db, 'select (select count(*) from public.bills where shop_id = $1) b, (select count(*) from public.staff_invites where shop_id = $1) i', [SHOP_C]);
  ok(n[0].b === 31 && n[0].i === 6, 'rows not inserted: ' + JSON.stringify(n));
});
await test('after: create_my_shop works for a signed-in user', async () => {
  const db = await newDb(ALL_MIG);
  await db.query("insert into auth.users (id, email) values ($1, 'new-owner@example.test')", [UID_NEW]);
  const r = await asRole(db, 'authenticated', "select public.create_my_shop('Shop Z', '', 'Pune', 'en', 'Owner Z') as id", { uid: UID_NEW });
  ok(r.length === 1 && /^[0-9a-f-]{36}$/.test(r[0].id), 'no shop id: ' + JSON.stringify(r));
});
await test('after: admin, billing, promo, plan and voice functions deny anon, authenticated and PUBLIC', async () => {
  const db = await newDb(ALL_MIG);
  const rows = await one(db, `select p.proname, has_function_privilege('anon', p.oid, 'EXECUTE') a,
      has_function_privilege('authenticated', p.oid, 'EXECUTE') u,
      exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE') pub
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ $1`, [PLAN_RX]);
  ok(rows.length >= 15, 'expected the plan/admin/voice set, got ' + rows.length);
  const open = rows.filter((r) => r.a || r.u || r.pub).map((r) => r.proname);
  ok(open.length === 0, 'still open: ' + open.join(', '));
});
await test('after: cross-shop - a shop A owner cannot call plan functions for shop B', async () => {
  const db = await newDb(ALL_MIG);
  const err = await expectError(() => asRole(db, 'authenticated', 'select public.get_my_plan($1)',
    { uid: 'b0000000-0000-4000-8000-000000000001', params: [SHOP_B] }));
  ok(err && /permission denied/.test(err), 'not denied: ' + err);
});
await test('after: table hygiene - anon has no table rights; authenticated keeps row access to products', async () => {
  const db = await newDb(ALL_MIG);
  const anon = await one(db, `select count(*)::int n from pg_class c, unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) p(priv)
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege('anon', c.oid, p.priv)`);
  ok(anon[0].n === 0, 'anon table rights: ' + anon[0].n);
  const auth = await one(db, `select has_table_privilege('authenticated', 'public.products', 'SELECT') s,
    has_table_privilege('authenticated', 'public.products', 'INSERT') i,
    has_table_privilege('authenticated', 'public.products', 'TRUNCATE') t`);
  ok(auth[0].s === true && auth[0].i === true && auth[0].t === false, 'products rights: ' + JSON.stringify(auth));
});
await test('after: rls_auto_enable is not executable by anon or authenticated', async () => {
  const db = await newDb(ALL_MIG);
  const r = await one(db, `select has_function_privilege('anon', 'public.rls_auto_enable()', 'EXECUTE') a,
    has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE') u`);
  ok(r[0].a === false && r[0].u === false, JSON.stringify(r));
});
await test('after: the ten RLS-without-policy tables keep RLS on and no policies', async () => {
  const db = await newDb(ALL_MIG);
  const r = await one(db, `select count(*) filter (where c.relrowsecurity)::int rls,
      (select count(*)::int from pg_policies where schemaname = 'public' and tablename = any($1::text[])) pol
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname = any($1::text[])`, [RLS_ONLY]);
  ok(r[0].rls === 10 && r[0].pol === 0, JSON.stringify(r));
});
await test('after: check-grants reports zero violations', async () => {
  const db = await newDb(ALL_MIG);
  const v = await checkGrants(db);
  ok(v.length === 0, v.join('; '));
});

// ---------- ROLLBACK: each migration and the full chain restore the pre-migration catalogue ----------
for (const n of ALL_MIG) {
  await test(`rollback ${n} restores the pre-migration state`, async () => {
    const db = await newDb();
    const before = await snapshot(db);
    await migrate(db, [n]);
    await rollback(db, [n]);
    const d = diffSnap(before, await snapshot(db));
    ok(d.length === 0, 'differs in: ' + d.join(' | '));
  });
}
await test('full chain 03-07 then rollback 07-03 restores the pre-migration state', async () => {
  const db = await newDb();
  const before = await snapshot(db);
  await migrate(db, ALL_MIG);
  await rollback(db, ALL_MIG);
  const d = diffSnap(before, await snapshot(db));
  ok(d.length === 0, 'differs in: ' + d.join(' | '));
});

// ---------- summary ----------
let pass = 0, fail = 0;
for (const r of results) {
  if (r[0]) { pass++; console.log('PASS  ' + r[1]); }
  else { fail++; console.log('FAIL  ' + r[1] + '\n      ' + r[2]); }
}
console.log(`\nphase1a db tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
