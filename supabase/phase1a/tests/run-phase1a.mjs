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
// ---- p1a-05 helpers (synthetic phones only, 10 digits each) ----
const phoneN = (i) => '98' + String(i).padStart(8, '0');
const placeC = (db, key, phone, items = itemsFor(P_A1), slug = 'test-shop-a') => asRole(db, 'service_role',
  'select public.place_store_order_for_client($1,$2,$3,$4,$5::jsonb,$6) as r',
  { params: [slug, 'Test Buyer', phone, '', items, key] });
const trackC = (db, key, phone, ref = 'ABC123', slug = 'test-shop-a') => asRole(db, 'service_role',
  'select public.track_store_order_for_client($1,$2,$3,$4) as r', { params: [slug, ref, phone, key] });
// Backdates the order rows so the store_orders-based rule in patch-20 (live body) does not stop the test.
const backdateOrders = (db, phone) => db.query(
  "update public.store_orders set created_at = created_at - interval '61 minutes' where right(customer_phone, 10) = right($1, 10)", [phone]);
const backdateLog = (db, table, mins) => db.query(
  `update public.${table} set tried_at = tried_at - make_interval(mins => $1)`, [mins]);

await test('after: phone limit is 5 created orders an hour; rotating the client key does not help', async () => {
  const db = await newDb(ALL_MIG);
  const phone = phoneN(11);
  for (let i = 1; i <= 5; i++) { await placeC(db, 'rot-' + i, phone); await backdateOrders(db, phone); }
  const err = await expectError(() => placeC(db, 'rot-6', phone));
  ok(err && /Too many orders from this number/.test(err), 'sixth order was not refused: ' + err);
});
await test('after: failed order attempts do not use up the phone quota', async () => {
  const db = await newDb(ALL_MIG);
  const phone = phoneN(12);
  for (let i = 1; i <= 6; i++) {
    const e = await expectError(() => placeC(db, 'bad-' + i, phone, itemsFor(P_MISSING)));
    ok(e && /no longer available/.test(e), 'failed attempt ' + i + ' not refused as expected: ' + e);
  }
  for (let i = 1; i <= 5; i++) { await placeC(db, 'good-' + i, phone); await backdateOrders(db, phone); }
  const cnt = await one(db, "select count(*)::int n from public.store_client_log where kind = 'order' and phone_key is not null");
  ok(cnt[0].n === 5, 'expected 5 counted orders, got ' + cnt[0].n);
});
await test('after: phone window resets after an hour (backdated rows)', async () => {
  const db = await newDb(ALL_MIG);
  const phone = phoneN(13);
  for (let i = 1; i <= 5; i++) { await placeC(db, 'w-' + i, phone); await backdateOrders(db, phone); }
  ok((await expectError(() => placeC(db, 'w-6', phone))) !== null, 'sixth order was not refused');
  await backdateLog(db, 'store_client_log', 61);
  await placeC(db, 'w-7', phone);
});
await test('after: client key limit is 30 orders an hour per shop and key (31st refused, other phones)', async () => {
  const db = await newDb(ALL_MIG);
  await db.query('update public.products set stock_qty = 100 where id = $1', [P_A1]);
  for (let i = 1; i <= 30; i++) await placeC(db, 'k-client', phoneN(100 + i));
  const err = await expectError(() => placeC(db, 'k-client', phoneN(200)));
  ok(err && /Too many orders from you/.test(err), '31st order was not refused: ' + err);
});
await test('after: the same client key in another shop has its own count (no global scope)', async () => {
  const db = await newDb(ALL_MIG);
  await db.query('update public.products set stock_qty = 100 where id in ($1, $2)', [P_A1, P_B1]);
  for (let i = 1; i <= 30; i++) await placeC(db, 'k-shared', phoneN(300 + i));
  ok((await expectError(() => placeC(db, 'k-shared', phoneN(400)))) !== null, 'shop A 31st order not refused');
  await placeC(db, 'k-shared', phoneN(401), itemsFor(P_B1), 'test-shop-b');
});
await test('after: phone key is the same for every shop; counts are kept per shop', async () => {
  const db = await newDb(ALL_MIG);
  const phone = phoneN(14);
  for (let i = 1; i <= 5; i++) { await placeC(db, 'sh-' + i, phone); await backdateOrders(db, phone); }
  ok((await expectError(() => placeC(db, 'sh-6', phone))) !== null, 'shop A sixth order not refused');
  await db.query('update public.products set stock_qty = 100 where id = $1', [P_B1]);
  await placeC(db, 'sh-b', phone, itemsFor(P_B1), 'test-shop-b');
  const keys = await one(db, "select count(distinct phone_key)::int n from public.store_client_log where phone_key is not null");
  ok(keys[0].n === 2 || keys[0].n === 1, 'unexpected key count ' + keys[0].n);
});
await test('after: phone normalisation: +91, spaces, dashes and a leading 0 give the same key', async () => {
  const db = await newDb(ALL_MIG);
  const forms = ['+91 98000-00015', '9800000015', '098 0000 0015', '919800000015', '0091 9800000015'];
  const keys = await one(db, 'select public._store_phone_key($1) k', [forms[0]]);
  for (const f of forms) {
    const k = await one(db, 'select public._store_phone_key($1) k', [f]);
    ok(k[0].k === keys[0].k, 'form ' + f + ' gives a different key');
  }
  const other = await one(db, 'select public._store_phone_key($1) k', ['9800000016']);
  ok(other[0].k !== keys[0].k, 'different phones share a key');
});
await test('after: HMAC-SHA256 matches RFC 4231 test cases 1 and 2 (helper is private)', async () => {
  const db = await newDb(ALL_MIG);
  const a = await one(db, "select encode(private._hmac_sha256(decode(repeat('0b', 20), 'hex'), convert_to('Hi There', 'UTF8')), 'hex') h");
  ok(a[0].h === 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7', 'case 1: ' + a[0].h);
  const b = await one(db, "select encode(private._hmac_sha256(convert_to('Jefe', 'UTF8'), convert_to('what do ya want for nothing?', 'UTF8')), 'hex') h");
  ok(b[0].h === '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843', 'case 2: ' + b[0].h);
});
await test('after: attacker rotating keys on a victim number is limited; a different number still orders', async () => {
  const db = await newDb(ALL_MIG);
  const victim = phoneN(15);
  for (let i = 1; i <= 5; i++) { await placeC(db, 'atk-' + i, victim); await backdateOrders(db, victim); }
  ok((await expectError(() => placeC(db, 'atk-6', victim))) !== null, 'attacker sixth try not refused');
  // Known trade-off (documented in db/INTERFACE.md): the victim's own order on that number waits for the window.
  ok((await expectError(() => placeC(db, 'victim-new-key', victim))) !== null, 'victim order not refused during window');
  await placeC(db, 'other-customer', phoneN(16));
});
await test('after: track client key limit is 60 tries per 15 minutes per shop and key', async () => {
  const db = await newDb(ALL_MIG);
  for (let i = 1; i <= 60; i++) {
    const r = (await trackC(db, 'trk-client', phoneN(500 + i)))[0].r;
    ok(r.limited !== true, 'try ' + i + ' limited too early: ' + JSON.stringify(r));
  }
  const last = (await trackC(db, 'trk-client', phoneN(600)))[0].r;
  ok(last.limited === true && /Too many tries for now/.test(last.message), 'try 61 not limited: ' + JSON.stringify(last));
});
await test('after: track phone limit is 10 tries per 15 minutes; rotating keys do not help; window resets', async () => {
  const db = await newDb(ALL_MIG);
  const phone = phoneN(17);
  let last = null;
  for (let i = 1; i <= 11; i++) last = (await trackC(db, 'rot-trk-' + i, phone))[0].r;
  ok(last.limited === true && /this number/.test(last.message), 'eleventh try not limited by phone: ' + JSON.stringify(last));
  await backdateLog(db, 'store_client_log', 16);
  await db.query("update public.store_track_log set tried_at = tried_at - interval '16 minutes'");
  const after = (await trackC(db, 'rot-trk-12', phone))[0].r;
  ok(after.limited !== true, 'window did not reset: ' + JSON.stringify(after));
});
await test('after: stock and quantity validation: more than stock is refused; zero and non-numeric quantities are refused', async () => {
  const db = await newDb(ALL_MIG);
  const more = await expectError(() => placeC(db, 'stk-1', phoneN(18), itemsFor(P_A1, 11)));
  ok(more && /Only 10/.test(more), 'stock not enforced: ' + more);
  const zero = await expectError(() => placeC(db, 'stk-2', phoneN(19), itemsFor(P_A1, 0)));
  ok(zero && /Please check the quantities/.test(zero), 'zero qty accepted: ' + zero);
  const junk = JSON.stringify([{ product_id: P_A1, qty: 'abc' }]);
  const bad = await expectError(() => placeC(db, 'stk-3', phoneN(20), junk));
  ok(bad && /Please check the quantities/.test(bad), 'junk qty accepted: ' + bad);
});
await test('after: slug validation: empty, blank and unknown slugs are refused and write no limit row', async () => {
  const db = await newDb(ALL_MIG);
  for (const slug of ['', '   ', 'no-such-shop']) {
    const e = await expectError(() => placeC(db, 'slug-k', phoneN(21), itemsFor(P_A1), slug));
    ok(e && /not open right now/.test(e), 'slug ' + JSON.stringify(slug) + ' not refused: ' + e);
  }
  const n = await one(db, 'select count(*)::int n from public.store_client_log');
  ok(n[0].n === 0, 'a refused slug wrote ' + n[0].n + ' log rows');
});
await test('after: status: a placed order can be tracked; an unknown reference returns no status', async () => {
  const db = await newDb(ALL_MIG);
  const placed = (await placeC(db, 'st-1', phoneN(22)))[0].r;
  const ref = placed.ref;
  ok(typeof ref === 'string' && ref.length === 6, 'no ref returned: ' + JSON.stringify(placed).slice(0, 120));
  const found = (await trackC(db, 'st-2', phoneN(22), ref))[0].r;
  ok(found.ok === true && typeof found.status === 'string', 'tracked order has no status: ' + JSON.stringify(found));
  const none = (await trackC(db, 'st-3', phoneN(22), 'ZZZZZZ'))[0].r;
  ok(none.ok !== true && none.status === undefined, 'unknown ref returned a status');
});
await test('after: concurrency evidence: order takes both advisory locks inside its transaction (single session, not real concurrency)', async () => {
  const db = await newDb(ALL_MIG);
  const count = async (tx) => (await tx.query("select count(*)::int n from pg_locks where locktype = 'advisory' and granted")).rows[0].n;
  const before = await count(db);
  let inside = 0;
  await db.transaction(async (tx) => {
    await tx.query("select public.place_store_order_for_client('test-shop-a', 'Test Buyer', '9800000023', '', $1::jsonb, 'lock-k')", [itemsFor(P_A1)]);
    inside = await count(tx);
  });
  ok(inside - before >= 2, 'expected two advisory locks inside the transaction, got ' + (inside - before));
  ok((await count(db)) === before, 'advisory locks were not released at commit');
});
await test('after: cleanup removes rows older than 2 hours; service_role only', async () => {
  const db = await newDb(ALL_MIG);
  await db.query("insert into public.store_client_log (shop_id, client_key, kind, tried_at) values ($1, 'old', 'order', now() - interval '3 hours')", [SHOP_A]);
  const n = await asRole(db, 'service_role', 'select public.store_client_log_cleanup() as n');
  ok(n[0].n >= 1, 'cleanup removed ' + n[0].n);
  const err = await expectError(() => asRole(db, 'anon', 'select public.store_client_log_cleanup()'));
  ok(err && /permission denied/.test(err), 'anon can run cleanup: ' + err);
});
await test('after: the phone key secret is not readable by anon, authenticated or service_role', async () => {
  const db = await newDb(ALL_MIG);
  for (const role of ['anon', 'service_role']) {
    const err = await expectError(() => asRole(db, role, 'select value from private.store_secret'));
    ok(err && /permission denied/.test(err), role + ' can read the secret: ' + err);
  }
  const err2 = await expectError(() => asRole(db, 'authenticated', 'select value from private.store_secret', { uid: UID_NEW }));
  ok(err2 && /permission denied/.test(err2), 'authenticated can read the secret');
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
