// Combined Phase 1A runner (integrated branch phase1a-db-integrated). Usage: node supabase/phase1a/tests/run-all.mjs
// Synthetic data only. PGlite (Postgres 17). Never point this at a live project. Prints counts and failures; never forces a pass.
//   1. Chain: live-equivalent database (repo schema, patches 01-20 through run-all-pending.sql), test stub and lockdown
//      fixture, then p1a-01, 02, 03, 04, 05, 05b, 06, 07 in order. Each verify runs read only.
//   2. Child suites from both branches, each on its own database (their output is parsed).
//   3. Integration tests on the chain database (roles, prices, shops, phone and client limits, HMAC key, secret).
//   4. Rollback 7 to 1 (including 5b) on a fresh database, then a snapshot diff against the pre-chain state.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  baseline, testDb, applyFile, verify, asRole, expectError, snapshot, migPath, rollbackPath,
  STUB, FIXTURE_LOCKDOWN, PH1A,
} from './harness.mjs';
import { checkGrants } from '../scripts/check-grants.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHAIN = [1, 2, 3, 4, 5, '5b', 6, 7];

let passed = 0;
let failed = 0;
const out = [];
function record(label, ok, detail = '') {
  if (ok) passed++; else failed++;
  out.push(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok || !detail ? '' : '\n      ' + detail}`);
}
// fn returns true for pass, or a string explaining the failure.
async function check(label, fn) {
  try {
    const r = await fn();
    record(label, r === true, r === true ? '' : String(r ?? 'assertion returned no result'));
  } catch (e) {
    record(label, false, String(e.message || e).slice(0, 300));
  }
}

// ---------- 1. Chain ----------
const chainLog = [];
let chainOk = true;
const chain = await baseline();
await applyFile(chain, STUB);
await applyFile(chain, FIXTURE_LOCKDOWN);
// Synthetic stock so that the integration tests do not run out of the fixture stock.
await chain.exec("update public.products set stock_qty = 1000 where deleted_at is null");
try {
  for (const n of CHAIN) {
    await applyFile(chain, migPath(n));
    const rows = await verify(chain, n);   // throws on any FAIL, or no rows
    chainLog.push(`verify-p1a-${String(n).padStart(2, '0')}: ${rows.length} rows, ${rows.filter((r) => r.result === 'PASS').length} PASS, ${rows.filter((r) => r.result === 'INFO').length} INFO`);
  }
  record('chain: 01, 02, 03, 04, 05, 05b, 06, 07 apply in order and every verify passes', true);
} catch (e) {
  chainOk = false;
  record('chain: 01, 02, 03, 04, 05, 05b, 06, 07 apply in order and every verify passes', false, String(e.message).slice(0, 300));
}
for (const l of chainLog) out.push('      ' + l);

// ---------- 2. Child suites (own databases) ----------
const children = [
  ['run-tests (fixes suites 01-05, before, matrix)', 'tests/run-tests.mjs', /Summary: (\d+) pass, (\d+) fail/],
  ['run-phase1a (lockdown suites 03-07, rollbacks)', 'tests/run-phase1a.mjs', /phase1a db tests: (\d+) passed, (\d+) failed/],
  ['frontend-queries-test (after 02)', 'tests/frontend-queries-test.mjs', /Summary: (\d+) pass, (\d+) fail/],
  ['rollback-test (p1a-01, p1a-02 snapshot diff)', 'tests/rollback-test.mjs', /Rollback summary: (\d+) pass, (\d+) fail/],
  ['self-check-verify (verify files: no write verbs; read-only run)', 'scripts/self-check-verify.mjs', null],
];
const childEnv = { ...process.env };
delete childEnv.PHASE;   // frontend-queries-test: default is post-02
for (const [label, rel, re] of children) {
  const r = spawnSync(process.execPath, [path.join(PH1A, rel)], { cwd: PH1A, env: childEnv, encoding: 'utf8', timeout: 540000, maxBuffer: 20 * 1024 * 1024 });
  const text = (r.stdout || '') + (r.stderr || '');
  if (re) {
    const m = text.match(re);
    const p = m ? Number(m[1]) : 0, f = m ? Number(m[2]) : 1;
    record(`child: ${label}: ${p} pass, ${f} fail`, r.status === 0 && f === 0 && !!m, m ? '' : 'summary line not found; exit ' + r.status);
  } else {
    record(`child: ${label}`, r.status === 0, `exit ${r.status}`);
  }
}

// ---------- 3. Integration tests on the chain database ----------
const TEA = 'c0000000-0000-4000-8000-000000000001';
const DELETED = 'c0000000-0000-4000-8000-000000000002';
const BISCUIT_B = 'c0000000-0000-4000-8000-000000000003';
const items = (id, qty = 1, extra = {}) => JSON.stringify([{ product_id: id, qty, ...extra }]);
const svc = (sql, params) => asRole(chain, 'service_role', sql, { params });
const placeDirect = (slug, phone, it) => svc('select public.place_store_order($1,$2,$3,$4,$5::jsonb) as r', [slug, 'Test Buyer', phone, '', it]);
const placeClient = (slug, phone, it, key) => svc('select public.place_store_order_for_client($1,$2,$3,$4,$5::jsonb,$6) as r', [slug, 'Test Buyer', phone, '', it, key]);
const trackClient = (slug, ref, phone, key) => svc('select public.track_store_order_for_client($1,$2,$3,$4) as r', [slug, ref, phone, key]);
const errOf = (fn) => expectError(fn);

// Roles that must not run the store functions directly. Permission denied is the required answer.
const STORE_CALLS = [
  ['place_store_order', 'select public.place_store_order($1,$2,$3,$4,$5::jsonb)', ['test-shop-a', 'Test Buyer', '9800000090', '', items(TEA)]],
  ['place_store_order_for_client', 'select public.place_store_order_for_client($1,$2,$3,$4,$5::jsonb,$6)', ['test-shop-a', 'Test Buyer', '9800000090', '', items(TEA), 'k-deny']],
  ['track_store_order', 'select public.track_store_order($1,$2,$3)', ['test-shop-a', 'ABC123', '9800000090']],
  ['track_store_order_for_client', 'select public.track_store_order_for_client($1,$2,$3,$4)', ['test-shop-a', 'ABC123', '9800000090', 'k-deny']],
  ['public_store_catalogue', 'select public.public_store_catalogue($1)', ['test-shop-a']],
];
for (const [fn, sql, params] of STORE_CALLS) {
  await check(`${fn}: anon and authenticated are denied (permission denied)`, async () => {
    for (const role of ['anon', 'authenticated']) {
      const m = await errOf(() => asRole(chain, role, sql, { params, uid: role === 'authenticated' ? 'b0000000-0000-4000-8000-000000000001' : null }));
      if (!m || !/permission denied/i.test(m)) return `${role}: ${m ?? 'call succeeded'}`;
    }
    return true;
  });
}

await check('service_role: catalogue works and carries no cost, buy price or profit fields', async () => {
  const rows = await svc('select public.public_store_catalogue($1) as r', ['test-shop-a']);
  const text = JSON.stringify(rows[0].r);
  if (!text.includes('Test Tea 250g')) return 'catalogue did not list Test Tea 250g';
  if (/buy_price|"cost"|profit/i.test(text)) return 'catalogue exposed a cost field';
  return true;
});

await check('service_role: direct order uses the database sell price (client price field ignored)', async () => {
  await placeDirect('test-shop-a', '9800000001', items(TEA, 1, { price: 1, sell_price: 1 }));
  const rows = await svc("select i.price from public.store_order_items i join public.store_orders o on o.id = i.order_id where o.customer_phone = '9800000001' order by o.created_at desc limit 1", []);
  return rows[0] && Number(rows[0].price) === 120 ? true : `stored price ${rows[0]?.price}, expected 120`;
});

await check('other-shop product is rejected (direct order)', async () => {
  const m = await errOf(() => placeDirect('test-shop-a', '9800000011', items(BISCUIT_B)));
  return m && /no longer available/.test(m) ? true : `got: ${m ?? 'success'}`;
});
await check('other-shop product is rejected (client order, shop B slug with shop A product)', async () => {
  const m = await errOf(() => placeClient('test-shop-b', '9800000012', items(TEA), 'k-x'));
  return m && /no longer available/.test(m) ? true : `got: ${m ?? 'success'}`;
});
await check('deleted product is rejected', async () => {
  const m = await errOf(() => placeDirect('test-shop-a', '9800000013', items(DELETED)));
  return m && /no longer available/.test(m) ? true : `got: ${m ?? 'success'}`;
});
await check('quantity of zero is rejected', async () => {
  const m = await errOf(() => placeDirect('test-shop-a', '9800000014', items(TEA, 0)));
  return m && /Please check the quantities/.test(m) ? true : `got: ${m ?? 'success'}`;
});
await check('closed store (test-shop-c, store off) is rejected', async () => {
  const m = await errOf(() => placeDirect('test-shop-c', '9800000015', items(TEA)));
  return m && /not open right now/.test(m) ? true : `got: ${m ?? 'success'}`;
});

await check('changing p_client_key does not reset the phone order limit (client path, 5 an hour)', async () => {
  for (let i = 1; i <= 5; i++) await placeClient('test-shop-a', '9800000002', items(TEA), `k-${i}`);
  const m = await errOf(() => placeClient('test-shop-a', '9800000002', items(TEA), 'k-rotated-6'));
  return m && /Too many|call the shop/.test(m) ? true : `6th order with a new key was not refused: ${m ?? 'success'}`;
});
await check('one phone rule in the database: 5 orders an hour from an unseen phone, 6th refused (direct path)', async () => {
  for (let i = 1; i <= 5; i++) await placeDirect('test-shop-a', '9800000003', items(TEA));
  const m = await errOf(() => placeDirect('test-shop-a', '9800000003', items(TEA)));
  return m && /Too many orders from this number/.test(m) ? true : `6th order not refused: ${m ?? 'success'}`;
});

await check('track: the phone key is the 64-character HMAC, not a 32-character md5', async () => {
  await trackClient('test-shop-a', 'ZZZZZZ', '9800000004', 'k-track');
  const rows = await svc('select length(phone_key) n from public.store_track_log order by tried_at desc limit 1', []);
  return rows[0] && rows[0].n === 64 ? true : `latest key length ${rows[0]?.n}`;
});
await check('track: an order is found by its reference and phone', async () => {
  await placeDirect('test-shop-a', '9800000005', items(TEA));
  const ref = (await svc("select upper(substr(md5(o.id::text), 1, 6)) r from public.store_orders o where o.customer_phone = '9800000005' limit 1", []))[0]?.r;
  if (!ref) return 'no order row for the reference';
  const r = (await trackClient('test-shop-a', ref, '9800000005', 'k-track-2'))[0].r;
  return r.ok === true && r.ref === ref ? true : `tracking result ${JSON.stringify(r)}`;
});
await check('track: 10 tries in 15 minutes for one phone, then refused, whatever the client key', async () => {
  for (let i = 1; i <= 10; i++) await trackClient('test-shop-a', 'ABC123', '9800000006', `t-${i}`);
  const m = await errOf(() => trackClient('test-shop-a', 'ABC123', '9800000006', 't-rotated-11'));
  if (m) return /Too many/.test(m) ? true : `unexpected error: ${m}`;
  const r = (await trackClient('test-shop-a', 'ABC123', '9800000006', 't-rotated-12'))[0].r;
  return r.limited === true ? true : `11th try not refused: ${JSON.stringify(r)}`;
});

await check('API roles cannot read the phone key secret (private schema)', async () => {
  for (const role of ['anon', 'authenticated']) {
    const m = await errOf(() => asRole(chain, role, 'select count(*) from private.store_secret', { uid: role === 'authenticated' ? 'b0000000-0000-4000-8000-000000000001' : null }));
    if (!m || !/permission denied/i.test(m)) return `${role}: ${m ?? 'read succeeded'}`;
  }
  return true;
});
await check('authenticated has no direct rows in store orders (RLS with no policy, or permission denied)', async () => {
  const m = await errOf(() => asRole(chain, 'authenticated', 'select count(*)::int c from public.store_orders', { uid: 'b0000000-0000-4000-8000-000000000001' }));
  if (m) return /permission denied/i.test(m) ? true : `unexpected: ${m}`;
  const r = await asRole(chain, 'authenticated', 'select count(*)::int c from public.store_orders', { uid: 'b0000000-0000-4000-8000-000000000001' });
  return r[0].c === 0 ? true : `authenticated read ${r[0].c} rows`;
});

await check('check-grants reports zero violations on the chain database', async () => {
  const v = await checkGrants(chain);
  return v.length === 0 ? true : v.slice(0, 5).join('; ');
});

// ---------- 4. Rollback 7 to 1 and snapshot diff ----------
const rb = await testDb();
const before = await snapshot(rb);
try {
  for (const n of CHAIN) { await applyFile(rb, migPath(n)); await verify(rb, n); }
  for (const n of [...CHAIN].reverse()) await applyFile(rb, rollbackPath(n));
  const after = await snapshot(rb);
  const diffs = [];
  for (const k of Object.keys(before)) {
    const sa = new Set(before[k].map((r) => JSON.stringify(r)));
    const sb = new Set(after[k].map((r) => JSON.stringify(r)));
    for (const x of sa) if (!sb.has(x)) diffs.push(`${k} before only: ${x.slice(0, 160)}`);
    for (const x of sb) if (!sa.has(x)) diffs.push(`${k} after only: ${x.slice(0, 160)}`);
  }
  record(`rollback 7 to 1 (incl. 5b) restores the pre-chain catalogue snapshot (public schema): ${diffs.length} differences`,
    diffs.length === 0, diffs.slice(0, 12).join('\n      '));
} catch (e) {
  record('rollback 7 to 1 (incl. 5b) restores the pre-chain catalogue snapshot (public schema)', false, String(e.message).slice(0, 300));
}

out.push('');
out.push(chainOk ? 'Chain: applied in order, all verifies passed.' : 'Chain: STOPPED at a failing step; integration tests ran on the partial chain.');
out.push(`run-all: ${passed} passed, ${failed} failed`);
console.log(out.join('\n'));
process.exitCode = failed ? 1 : 0;
