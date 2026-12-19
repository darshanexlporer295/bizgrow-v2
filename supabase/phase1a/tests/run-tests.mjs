// Phase 1A database tests. PGlite (Postgres 17 harness, see harness.mjs). Synthetic data only.
// Usage: node run-tests.mjs [suite-name ...]
// Each suite starts from a fresh live-equivalent database, then loads the test stub, the fixture and the
// migrations it needs. "info" rows record the before-state (what the live database does today).

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { baseline, asRole } from './harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STUB = path.join(HERE, 'rls-auto-enable-stub.sql');
const FIXTURE = path.join(HERE, 'fixture.sql');
const mig = (n) => path.join(HERE, '..', n);

export const SHOP_A = '10000000-0000-0000-0000-00000000000a';
export const SHOP_B = '10000000-0000-0000-0000-00000000000b';
export const RICE = '20000000-0000-0000-0000-0000000000a1';   // buy 60, sell 100, stock 10
export const OIL = '20000000-0000-0000-0000-0000000000a2';     // buy 120, sell 150, stock 5
export const GONE = '20000000-0000-0000-0000-0000000000a3';    // soft-deleted
export const B_ITEM = '20000000-0000-0000-0000-0000000000b1';  // shop B
export const CUST_A = '30000000-0000-0000-0000-0000000000a1';
export const U = {
  ownerA: '00000000-0000-0000-0000-00000000a001',
  managerA: '00000000-0000-0000-0000-00000000a002',
  cashierA: '00000000-0000-0000-0000-00000000a003',
  stockA: '00000000-0000-0000-0000-00000000a004',
  accountantA: '00000000-0000-0000-0000-00000000a005',
  ownerB: '00000000-0000-0000-0000-00000000b001',
};

const results = [];
export const SUITES = {};

function record(suite, kind, label, pass, detail = '') {
  results.push({ suite, kind, label, pass, detail });
}

// Runs sql as a role. Returns { rows } or { error } so tests can assert on either.
async function run(db, role, uid, sql, params = []) {
  try {
    return { rows: await asRole(db, role, sql, { uid, params }) };
  } catch (e) {
    return { error: e.message || String(e) };
  }
}

function makeT(suite, db) {
  return {
    db,
    // Expect success. Pass when no error.
    async mustPass(label, role, uid, sql, params) {
      const r = await run(db, role, uid, sql, params);
      record(suite, 'test', label, !r.error, r.error || '');
      return r.rows;
    },
    // Expect an error whose message contains `text`.
    async mustFail(label, role, uid, sql, params, text) {
      const r = await run(db, role, uid, sql, params);
      const pass = !!r.error && (!text || r.error.includes(text));
      record(suite, 'test', label, pass, r.error ? r.error : 'SUCCEEDED (expected a refusal)');
      return r;
    },
    // Expect a value to equal `want` (compared as JSON strings).
    async expectEq(label, role, uid, sql, params, want) {
      const r = await run(db, role, uid, sql, params);
      const got = r.error ? 'ERROR: ' + r.error : JSON.stringify(r.rows);
      const pass = !r.error && JSON.stringify(r.rows) === JSON.stringify(want);
      record(suite, 'test', label, pass, pass ? '' : `got ${got}`);
      return r.rows;
    },
    // Records what the database does today; never a pass or fail.
    async info(label, role, uid, sql, params) {
      const r = await run(db, role, uid, sql, params);
      record(suite, 'info', label, true, r.error ? 'ERROR: ' + r.error : JSON.stringify(r.rows));
      return r;
    },
    // Passes when the answer (or refusal) holds no cost or profit values or keys. Used for roles that must not see cost.
    async noLeak(label, role, uid, sql, params) {
      const r = await run(db, role, uid, sql, params);
      const text = r.error ? '' : JSON.stringify(r.rows);
      const hit = /61\.25|137\.5|"buy_price"|"cost"|"profit"/.exec(text);
      record(suite, 'test', label, !hit, hit ? `leaked ${hit[0]}` : (r.error ? 'refused' : 'no cost or profit in answer'));
    },
    run: (role, uid, sql, params) => run(db, role, uid, sql, params),
  };
}

const SALE = `select public.create_sale($1::uuid, $2::jsonb, $3::numeric, $4::text, $5::uuid,
  $6::numeric, $7::date, $8::date, $9::boolean) as r`;
const saleArgs = (items, o = {}) => [SHOP_A, JSON.stringify(items), o.discount ?? 0, o.method ?? 'cash',
  o.customer ?? null, o.paid ?? null, null, null, o.override ?? false];

// ---------- before (no migrations): what the live database does today ----------
SUITES.before = { files: [STUB, FIXTURE], async run(t) {
  await t.info('before: cashier reads buy_price (products)', 'authenticated', U.cashierA,
    `select id, buy_price from products where shop_id = '${SHOP_A}' order by name`);
  await t.info('before: cashier reads bill_items.cost', 'authenticated', U.cashierA,
    `select cost from bill_items limit 1`);
  await t.info('before: browser price 1 accepted for stock item (cashier)', 'authenticated', U.cashierA,
    SALE, saleArgs([{ product_id: RICE, name: 'Rice', qty: 2, price: 1 }]));
  await t.info('before: honest sale (rice x3, sell 100, discount 10) total', 'authenticated', U.cashierA,
    SALE, saleArgs([{ product_id: RICE, name: 'Rice', qty: 3, price: 100 }], { discount: 10 }));
  await t.info('before: manager day_summary keys', 'authenticated', U.managerA,
    `select (public.day_summary('${SHOP_A}', (now() at time zone 'Asia/Kolkata')::date))::text`);
  await t.info('before: anon runs place_store_order', 'anon', null,
    `select public.place_store_order('test-shop-a', 'X', '9999999999', '', '[]'::jsonb)`);
  await t.info('before: anon runs rls_auto_enable', 'anon', null, `select public.rls_auto_enable()`);
} };

// ---------- suite 01: create_sale uses the database sell price ----------
SUITES['01-create-sale'] = { files: [STUB, FIXTURE, mig('p1a-01-create-sale-server-price.sql')], async run(t) {
  await t.mustPass('owner: sale with browser price 1 uses sell price 100 (total 200)', 'authenticated', U.ownerA,
    SALE, saleArgs([{ product_id: RICE, name: 'Rice', qty: 2, price: 1 }]));
  await t.expectEq('owner: bill total is 200 (not 2)', 'authenticated', U.ownerA,
    `select total::text from bills where shop_id = '${SHOP_A}' order by created_at desc limit 1`, [], [{ total: '200.00' }]);
  await t.mustPass('cashier: sale with browser price 1 succeeds at sell price', 'authenticated', U.cashierA,
    SALE, saleArgs([{ product_id: OIL, name: 'Oil', qty: 1, price: 1 }]));
  await t.expectEq('cashier: bill line rate is the database sell price 150', 'authenticated', U.cashierA,
    `select rate::text from bill_items where product_id = '${OIL}'`, [], [{ rate: '150.00' }]);
  await t.mustFail('other-shop product rejected', 'authenticated', U.ownerA, SALE,
    saleArgs([{ product_id: B_ITEM, name: 'Test B Item', qty: 1, price: 45 }]), 'is not in your stock list');
  await t.mustFail('deleted product rejected', 'authenticated', U.ownerA, SALE,
    saleArgs([{ product_id: GONE, name: 'Test Gone Item', qty: 1, price: 20 }]), 'is not in your stock list');
  await t.mustFail('missing product id rejected', 'authenticated', U.ownerA, SALE,
    saleArgs([{ product_id: '20000000-0000-0000-0000-0000000000ff', name: 'Ghost', qty: 1, price: 5 }]), 'is not in your stock list');
  await t.mustFail('custom line with price 0 rejected', 'authenticated', U.ownerA, SALE,
    saleArgs([{ name: 'Bag', qty: 1, price: 0 }]), 'Price must be a number above 0');
  await t.mustPass('custom line keeps its typed price (5) and cost 0', 'authenticated', U.ownerA,
    SALE, saleArgs([{ name: 'Bag', qty: 1, price: 5 }]));
  await t.expectEq('custom line stored with cost 0', 'authenticated', U.ownerA,
    `select rate::text, cost::text from bill_items where name = 'Bag'`, [], [{ rate: '5.00', cost: '0.00' }]);
  await t.expectEq('rice stock goes 10 to 8 after selling 2', 'authenticated', U.ownerA,
    `select (stock_qty = 8) as ok from products where id = '${RICE}'`, [], [{ ok: true }]);
  // Tamper attempts on the browser price: a negative or zero price on a stock line is ignored, the sell price is used.
  await t.mustPass('cashier: browser price -5 on a stock line is ignored (sell price used)', 'authenticated', U.cashierA,
    SALE, saleArgs([{ product_id: RICE, name: 'Rice', qty: 1, price: -5 }]));
  await t.mustPass('cashier: browser price 0.01 on a stock line is ignored', 'authenticated', U.cashierA,
    SALE, saleArgs([{ product_id: RICE, name: 'Rice', qty: 1, price: 0.01 }]));
  await t.expectEq('tamper: no bill line for rice has a rate other than 100', 'authenticated', U.ownerA,
    `select count(*)::text as n from bill_items where product_id = '${RICE}' and rate <> 100`, [], [{ n: '0' }]);
  // Quantity limits.
  await t.mustFail('zero quantity rejected', 'authenticated', U.ownerA, SALE,
    saleArgs([{ product_id: RICE, name: 'Rice', qty: 0, price: 100 }]), 'Quantity must be a number above 0');
  await t.mustFail('negative quantity rejected', 'authenticated', U.ownerA, SALE,
    saleArgs([{ product_id: RICE, name: 'Rice', qty: -3, price: 100 }]), 'Quantity must be a number above 0');
  await t.mustFail('huge quantity rejected', 'authenticated', U.ownerA, SALE,
    saleArgs([{ product_id: RICE, name: 'Rice', qty: 1000000000, price: 100 }]), 'Quantity is too large');
  // Discount limit for staff (shop limit is 50).
  await t.mustFail('cashier: discount 60 above the shop limit refused', 'authenticated', U.cashierA, SALE,
    saleArgs([{ product_id: OIL, name: 'Oil', qty: 1 }], { discount: 60 }), 'needs the owner');
  await t.mustPass('cashier: discount 50 at the limit allowed', 'authenticated', U.cashierA, SALE,
    saleArgs([{ product_id: OIL, name: 'Oil', qty: 1 }], { discount: 50 }));
  // Stock override: only the owner can sell below zero.
  await t.mustFail('cashier: sell 6 oil (stock 5) without override refused', 'authenticated', U.cashierA, SALE,
    saleArgs([{ product_id: OIL, name: 'Oil', qty: 6 }]), 'can allow more');
  await t.mustFail('cashier: sell 6 oil with override refused', 'authenticated', U.cashierA, SALE,
    saleArgs([{ product_id: OIL, name: 'Oil', qty: 6 }], { override: true }), 'Only the owner can allow stock below zero');
  await t.mustPass('owner: sell 6 oil with override allowed (stock goes to -1)', 'authenticated', U.ownerA, SALE,
    saleArgs([{ product_id: OIL, name: 'Oil', qty: 6 }], { override: true }));
  await t.expectEq('owner: oil stock is -3 after override sale (5 less 1 less 1 less 6)', 'authenticated', U.ownerA,
    `select stock_qty::text from products where id = '${OIL}'`, [], [{ stock_qty: '-3.000' }]);
  // Honest totals: same sale as the before-state record. 3 x 100 less 10 discount = 290.
  await t.mustPass('honest sale: rice x3, discount 10', 'authenticated', U.cashierA,
    SALE, saleArgs([{ product_id: RICE, name: 'Rice', qty: 3, price: 100 }], { discount: 10 }));
  await t.expectEq('honest sale: bill total 290 and line amount 300', 'authenticated', U.cashierA,
    `select b.total::text as total, (select sum(amount)::text from bill_items where bill_id = b.id) as lines
       from bills b where b.shop_id = '${SHOP_A}' order by b.created_at desc limit 1`, [],
    [{ total: '290.00', lines: '300.00' }]);
} };

// ---------- suite 02: cost and profit are owner-only ----------
SUITES['02-cost-owner-only'] = { files: [STUB, FIXTURE, mig('p1a-01-create-sale-server-price.sql'), mig('p1a-02-cost-owner-only.sql')], async run(t) {
  // Sentinel costs (unusual values) so the leak checks can look for them: rice 61.25, oil 137.5.
  await t.mustPass('setup: owner sets sentinel cost on rice (61.25)', 'authenticated', U.ownerA,
    `select public.upsert_product($1::uuid, $2::uuid, 'Test Rice 1kg', null, 'pc', 61.25, 100, 10, 2, null, 0, null, false, false)`, [SHOP_A, RICE]);
  await t.mustPass('setup: owner sets sentinel cost on oil (137.5)', 'authenticated', U.ownerA,
    `select public.upsert_product($1::uuid, $2::uuid, 'Test Oil 1L', null, 'pc', 137.5, 150, 5, 1, null, 0, null, false, false)`, [SHOP_A, OIL]);
  // Make one bill as the owner so there is a bill_items row to read.
  await t.mustPass('setup: owner makes a bill', 'authenticated', U.ownerA, SALE, saleArgs([{ product_id: RICE, name: 'Rice', qty: 1 }]));
  const costDenied = 'permission denied';
  for (const [who, uid] of [['cashier', U.cashierA], ['manager', U.managerA], ['stock-keeper', U.stockA], ['accountant', U.accountantA], ['owner', U.ownerA]]) {
    await t.mustFail(`${who}: cannot read products.buy_price directly`, 'authenticated', uid,
      `select buy_price from products where shop_id = '${SHOP_A}'`, [], costDenied);
    await t.mustFail(`${who}: cannot read bill_items.cost directly`, 'authenticated', uid,
      `select cost from bill_items`, [], costDenied);
  }
  await t.mustFail('cashier: cannot read products with select *', 'authenticated', U.cashierA,
    `select * from products`, [], costDenied);
  await t.mustPass('cashier: can read product name and sell price', 'authenticated', U.cashierA,
    `select name, sell_price from products where shop_id = '${SHOP_A}'`);
  await t.mustPass('cashier: can read bill line name, qty, rate, amount', 'authenticated', U.cashierA,
    `select name, qty, rate, amount from bill_items`);
  await t.expectEq('owner: owner_product_costs returns buy prices (rice 61.25, oil 137.5)', 'authenticated', U.ownerA,
    `select product_id::text, cost::text from owner_product_costs('${SHOP_A}') order by cost::numeric`, [],
    [{ product_id: RICE, cost: '61.25' }, { product_id: OIL, cost: '137.50' }]);
  await t.mustFail('manager: owner_product_costs refused', 'authenticated', U.managerA,
    `select * from owner_product_costs('${SHOP_A}')`, [], 'Only the owner');
  await t.mustFail('cashier: owner_bill_item_costs refused', 'authenticated', U.cashierA,
    `select * from owner_bill_item_costs('${SHOP_A}', null, null)`, [], 'Only the owner');
  await t.mustFail('anon: owner_product_costs refused', 'anon', null,
    `select * from owner_product_costs('${SHOP_A}')`, [], 'permission denied');
  await t.expectEq('owner: bill line cost is 61.25 (through the owner function)', 'authenticated', U.ownerA,
    `select cost::text from owner_bill_item_costs('${SHOP_A}', null, null) where item_name = 'Test Rice 1kg' limit 1`, [],
    [{ cost: '61.25' }]);
  // day_summary: profit only for the owner
  const ds = `select (public.day_summary('${SHOP_A}', (now() at time zone 'Asia/Kolkata')::date)) ? 'profit' as has_profit`;
  await t.expectEq('owner: day_summary has profit key', 'authenticated', U.ownerA, ds, [], [{ has_profit: true }]);
  await t.expectEq('manager: day_summary has no profit key', 'authenticated', U.managerA, ds, [], [{ has_profit: false }]);
  await t.expectEq('accountant: day_summary has no profit key', 'authenticated', U.accountantA, ds, [], [{ has_profit: false }]);
  await t.expectEq('manager: day_summary still returns sales (above 0)', 'authenticated', U.managerA,
    `select ((public.day_summary('${SHOP_A}', (now() at time zone 'Asia/Kolkata')::date) ->> 'sales')::numeric > 0)::text`, [], [{ text: 'true' }]);
  // direct writes gone; owner functions still work
  await t.mustFail('owner: direct update of products refused', 'authenticated', U.ownerA,
    `update products set sell_price = 1 where id = '${RICE}'`, [], 'permission denied');
  await t.mustFail('owner: direct insert into bill_items refused', 'authenticated', U.ownerA,
    `insert into bill_items (shop_id, bill_id, name, qty, rate, amount, cost) values ('${SHOP_A}', gen_random_uuid(), 'x', 1, 1, 1, 0)`, [], 'permission denied');
  await t.mustPass('owner: upsert_product still saves a new item with a cost', 'authenticated', U.ownerA,
    `select public.upsert_product($1::uuid, null, 'Test Salt', 'Salt', 'pc', 20, 30, 4, 1, null, 0, null, false, false)`,
    [SHOP_A]);

  // Cost is owner-only on writes too: a manager's cost input is ignored.
  await t.mustPass('manager: edits rice with cost 999 (saved, cost ignored)', 'authenticated', U.managerA,
    `select public.upsert_product($1::uuid, $2::uuid, 'Test Rice 1kg', null, 'pc', 999, 100, 9, 2, null, 0, null, false, false)`, [SHOP_A, RICE]);
  await t.expectEq('owner: rice cost still 61.25 after manager edit', 'authenticated', U.ownerA,
    `select cost::text from owner_product_costs('${SHOP_A}') where product_id = '${RICE}'`, [], [{ cost: '61.25' }]);
  await t.mustPass('manager: new item with cost 50 saved', 'authenticated', U.managerA,
    `select public.upsert_product($1::uuid, null, 'Test Salt M', 'Salt', 'pc', 50, 30, 4, 1, null, 0, null, false, false)`, [SHOP_A]);
  await t.expectEq('owner: manager-made item has cost 0', 'authenticated', U.ownerA,
    `select cost::text from owner_product_costs('${SHOP_A}') where product_id = (select id from products where name = 'Test Salt M')`, [], [{ cost: '0.00' }]);

  // edit_sale: manager and owner only; takes no price; answer has no cost or profit.
  const LAST = `(select id from public.bills where shop_id = '${SHOP_A}' and deleted_at is null order by created_at desc limit 1)`;
  await t.mustFail('cashier: edit_sale refused', 'authenticated', U.cashierA,
    `select public.edit_sale(${LAST}, 'upi', null, null)`, [], 'Only the owner or manager');
  await t.noLeak('manager: edit_sale answer has no cost or profit', 'authenticated', U.managerA,
    `select public.edit_sale(${LAST}, 'upi', null, null)::text as r`);

  // Leak scan for every role that must not see cost. Owner is the only role that sees it.
  // Turn the online store on for shop A (test setup; the plan guard needs the plan-change flag set first).
  await t.db.exec(`select set_config('bizgrow.plan_change', 'on', false);
    update public.shops set plan = 'all', store_enabled = true where id = '${SHOP_A}';`);
  const roles = [
    ['manager', 'authenticated', U.managerA], ['cashier', 'authenticated', U.cashierA],
    ['stock-keeper', 'authenticated', U.stockA], ['accountant', 'authenticated', U.accountantA],
    ['other-shop owner', 'authenticated', U.ownerB], ['anon', 'anon', null],
  ];
  for (const [who, role, uid] of roles) {
    await t.noLeak(`${who}: day_summary has no cost or profit`, role, uid,
      `select public.day_summary('${SHOP_A}', (now() at time zone 'Asia/Kolkata')::date)::text`);
    await t.noLeak(`${who}: adjust_product_stock answer has no cost`, role, uid,
      `select public.adjust_product_stock('${RICE}', 0, 'leak check', false)::text`);
    await t.noLeak(`${who}: customer_detail has no cost`, role, uid,
      `select public.customer_detail('${CUST_A}')::text`);
    await t.noLeak(`${who}: audit_log rows have no cost`, role, uid,
      `select coalesce(string_agg(to_jsonb(a)::text, ' '), '') from public.audit_log a`);
    await t.noLeak(`${who}: store catalogue has no cost`, role, uid,
      `select public.public_store_catalogue('test-shop-a')::text`);
    await t.noLeak(`${who}: products rows via to_jsonb have no cost`, role, uid,
      `select coalesce(string_agg(to_jsonb(p)::text, ' '), '') from public.products p`);
    await t.noLeak(`${who}: bill_items rows via to_jsonb have no cost`, role, uid,
      `select coalesce(string_agg(to_jsonb(i)::text, ' '), '') from public.bill_items i`);
  }
} };

export async function runAll(only = []) {
  const names = only.length ? only : Object.keys(SUITES);
  for (const name of names) {
    const suite = SUITES[name];
    if (!suite) throw new Error(`no suite ${name}`);
    const db = await baseline({ extra: suite.files.filter((f) => fs.existsSync(f)) });
    await suite.run(makeT(name, db));
    await db.close?.();
  }
  let pass = 0, fail = 0, info = 0;
  for (const r of results) {
    if (r.kind === 'info') { info++; console.log(`INFO  [${r.suite}] ${r.label} -> ${r.detail}`); continue; }
    if (r.pass) { pass++; console.log(`PASS  [${r.suite}] ${r.label}`); }
    else { fail++; console.log(`FAIL  [${r.suite}] ${r.label} -> ${r.detail}`); }
  }
  console.log(`\nSummary: ${pass} pass, ${fail} fail, ${info} before-state records`);
  return { pass, fail, info, results };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runAll(process.argv.slice(2)).then((s) => { process.exitCode = s.fail ? 1 : 0; })
    .catch((e) => { console.error('test run crashed:', e.message); process.exitCode = 2; });
}
