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

// ---------- suite 03: bill edits keep the sale-time snapshot; stock and duplicate-line rules ----------
const linesJson = (billSql, qty, extra = {}) => `(select jsonb_agg(jsonb_build_object('line_id', id, 'product_id', product_id, 'name', name, 'qty', ${qty}${Object.keys(extra).map((k) => `, '${k}', ${extra[k]}`).join('')})) from public.bill_items where bill_id = ${billSql})`;
SUITES['03-edit-sale-lines'] = { files: [STUB, FIXTURE, mig('p1a-01-create-sale-server-price.sql'), mig('p1a-02-cost-owner-only.sql')], async run(t) {
  // Bill ids are captured right after each bill is made (as quoted SQL literals).
  let LASTBILL = '', OILBILL = '';
  const latest = async () => `'${(await t.run('authenticated', U.ownerA,
    `select id::text as id from public.bills where shop_id = '${SHOP_A}' and deleted_at is null order by created_at desc limit 1`)).rows[0].id}'`;
  const EDIT = (billSql, items, disc = 'null', note = 'null') =>
    `select public.edit_sale_lines(${billSql}, ${items}, ${disc}, ${note}, null, null, null)::text as r`;
  await t.mustPass('setup: owner sets rice cost 61.25 and stock 10', 'authenticated', U.ownerA,
    `select public.upsert_product($1::uuid, $2::uuid, 'Test Rice 1kg', null, 'pc', 61.25, 100, 10, 2, null, 0, null, false, false)`, [SHOP_A, RICE]);
  await t.mustPass('setup: cashier makes bill B1 (rice x2)', 'authenticated', U.cashierA, SALE, saleArgs([{ product_id: RICE, name: 'Rice', qty: 2 }]));
  LASTBILL = await latest();
  await t.expectEq('setup: rice stock 8 after B1', 'authenticated', U.ownerA,
    `select stock_qty::text from products where id = '${RICE}'`, [], [{ stock_qty: '8.000' }]);
  // Price change after the sale: the bill line keeps rate 100 and cost 61.25.
  await t.mustPass('setup: owner raises rice sell price to 120 (stock stays 8)', 'authenticated', U.ownerA,
    `select public.upsert_product($1::uuid, $2::uuid, 'Test Rice 1kg', null, 'pc', 61.25, 120, 8, 2, null, 0, null, false, false)`, [SHOP_A, RICE]);
  await t.mustPass('B1: owner edits rice line to qty 3 (items sent)', 'authenticated', U.ownerA,
    EDIT(LASTBILL, linesJson(LASTBILL, 3)));
  await t.expectEq('B1: rice line keeps rate 100 and amount 300 after the price change', 'authenticated', U.ownerA,
    `select rate::text, amount::text from bill_items where bill_id = ${LASTBILL} and product_id = '${RICE}'`, [], [{ rate: '100.00', amount: '300.00' }]);
  await t.expectEq('B1: rice stock moves by the change (8 less 1 = 7)', 'authenticated', U.ownerA,
    `select stock_qty::text from products where id = '${RICE}'`, [], [{ stock_qty: '7.000' }]);
  await t.mustPass('setup: stock-keeper changes rice cost to 70', 'authenticated', U.stockA,
    `select public.upsert_product($1::uuid, $2::uuid, 'Test Rice 1kg', null, 'pc', 70, 120, 7, 2, null, 0, null, false, false)`, [SHOP_A, RICE]);
  await t.expectEq('B1: rice line cost stays 61.25 after the product cost changes to 70', 'authenticated', U.ownerA,
    `select cost::text from owner_bill_item_costs('${SHOP_A}', null, null) where bill_id = ${LASTBILL}`, [], [{ cost: '61.25' }]);
  // Duplicate lines: two rice lines in one bill are checked against each other.
  await t.mustPass('duplicate lines: B2 has two rice lines of qty 1 (stock 7 to 5)', 'authenticated', U.ownerA, SALE,
    saleArgs([{ product_id: RICE, name: 'Rice', qty: 1 }, { product_id: RICE, name: 'Rice', qty: 1 }]));
  await t.expectEq('duplicate lines: B2 total is 240 and stock 5', 'authenticated', U.ownerA,
    `select (select total::text from bills where shop_id = '${SHOP_A}' and deleted_at is null order by created_at desc limit 1) as total,
            (select stock_qty::text from products where id = '${RICE}') as stock`, [], [{ total: '240.00', stock: '5.000' }]);
  await t.mustFail('duplicate lines: 6 + 6 rice (stock 5) refused on the second line', 'authenticated', U.ownerA, SALE,
    saleArgs([{ product_id: RICE, name: 'Rice', qty: 6 }, { product_id: RICE, name: 'Rice', qty: 6 }]), 'Only 5 pc of Test Rice 1kg left');
  // Sequential stock race: one bill takes the last of the stock, the next one is refused.
  await t.mustPass('setup: owner adds Test Salt (cost 20, price 30, stock 10)', 'authenticated', U.ownerA,
    `select public.upsert_product($1::uuid, null, 'Test Salt', 'Salt', 'pc', 20, 30, 10, 1, null, 0, null, false, false)`, [SHOP_A]);
  await t.mustPass('race (sequential): cashier sells 6 salt', 'authenticated', U.cashierA, SALE,
    saleArgs([{ name: 'Test Salt', product_id: (await t.run('authenticated', U.ownerA, `select id::text as id from products where name = 'Test Salt'`)).rows[0].id, qty: 6 }]));
  await t.mustFail('race (sequential): second cashier sale of 6 salt refused (4 left)', 'authenticated', U.cashierA, SALE,
    saleArgs([{ name: 'Test Salt', product_id: (await t.run('authenticated', U.ownerA, `select id::text as id from products where name = 'Test Salt'`)).rows[0].id, qty: 6 }]), 'Only 4 pc');
  // Duplicate submit: no idempotency key, so a repeated submit makes a second bill (recorded, not a pass or fail).
  const dup = saleArgs([{ product_id: RICE, name: 'Rice', qty: 1 }]);
  await t.run('authenticated', U.cashierA, SALE, dup);
  await t.run('authenticated', U.cashierA, SALE, dup);
  await t.info('duplicate submit: the same payload sent twice creates two bills (documented limit)', 'authenticated', U.cashierA,
    `select count(*)::text as bills_from_two_submits from bills where shop_id = '${SHOP_A}' and total = 120`);
  // Quantity and line checks on edit.
  for (const [label, q, text] of [
    ['zero', 0, 'Quantity must be a number above 0'], ['negative', -2, 'Quantity must be a number above 0'],
    ['fraction (4 places)', 1.2345, 'at most 3 decimal'], ['huge', 1000000000, 'Quantity is too large']]) {
    await t.mustFail(`edit: ${label} quantity refused`, 'authenticated', U.ownerA, EDIT(LASTBILL, linesJson(LASTBILL, q)), [], text);
  }
  await t.mustFail('edit: a line id from another bill refused', 'authenticated', U.ownerA,
    EDIT(LASTBILL, `jsonb_build_array(jsonb_build_object('line_id', gen_random_uuid(), 'name', 'x', 'qty', 1, 'price', 5))`), [], 'That line is not on this bill');
  await t.mustFail('edit: discount above the bill refused', 'authenticated', U.ownerA,
    EDIT(LASTBILL, 'null', '9999'), [], 'Discount cannot be more than the bill');
  await t.mustFail('edit: negative discount refused', 'authenticated', U.ownerA,
    EDIT(LASTBILL, 'null', '-1'), [], 'Discount must be 0 or more');
  // Discount and note only (no items): saved.
  await t.mustPass('edit: owner sets discount 5 and a note, items left alone', 'authenticated', U.ownerA,
    `select public.edit_sale_lines(${LASTBILL}, null, 5, 'Paid by cousin', null, null, null)::text`);
  await t.expectEq('edit: note and discount saved; B1 total 295 (300 less 5)', 'authenticated', U.ownerA,
    `select note, discount::text, total::text from bills where id = ${LASTBILL}`, [], [{ note: 'Paid by cousin', discount: '5.00', total: '295.00' }]);
  // Deleted product: note and discount edits still work; quantity change on that line is refused.
  await t.mustPass('setup: B3 sells oil by cashier before oil is deleted', 'authenticated', U.cashierA, SALE, saleArgs([{ product_id: OIL, name: 'Oil', qty: 1 }]));
  OILBILL = await latest();
  await t.db.exec(`update public.products set deleted_at = now() where id = '${OIL}';`);
  await t.mustPass('deleted product: note-only edit succeeds', 'authenticated', U.ownerA,
    `select public.edit_sale_lines(${OILBILL}, null, null, 'Oil item later removed from stock', null, null, null)::text`);
  await t.mustFail('deleted product: quantity change on that line refused', 'authenticated', U.ownerA,
    EDIT(OILBILL, linesJson(OILBILL, 2)), [], 'no longer in the stock list');
  await t.mustPass('deleted product: same line with the same quantity kept (no change) allowed', 'authenticated', U.ownerA,
    EDIT(OILBILL, linesJson(OILBILL, 1)));
  // Line replaced by another product: the new line takes the current sell and buy of that product.
  await t.mustPass('setup: owner adds Test Salt line to B1 replacing the rice line', 'authenticated', U.ownerA,
    EDIT(LASTBILL, `(select jsonb_agg(jsonb_build_object('line_id', i.id, 'product_id', (select id from products where name = 'Test Salt'), 'name', 'Test Salt', 'qty', 1)) from public.bill_items i where i.bill_id = ${LASTBILL})`));
  await t.expectEq('replaced line: salt line has amount 30 and cost 20 (current product values)', 'authenticated', U.ownerA,
    `select amount::text, cost::text from owner_bill_item_costs('${SHOP_A}', null, null) where bill_id = ${LASTBILL} and item_name = 'Test Salt'`, [], [{ amount: '30.00', cost: '20.00' }]);
  await t.expectEq('replaced line: old rice line removed', 'authenticated', U.ownerA,
    `select count(*)::text as n from bill_items where bill_id = ${LASTBILL} and product_id = '${RICE}'`, [], [{ n: '0' }]);
  // Roles.
  await t.mustFail('cashier: edit_sale_lines refused', 'authenticated', U.cashierA, EDIT(LASTBILL, 'null'), [], 'Only the owner or manager');
  await t.mustFail('stock-keeper: edit_sale_lines refused', 'authenticated', U.stockA, EDIT(LASTBILL, 'null'), [], 'Only the owner or manager');
  await t.mustPass('manager: edit_sale_lines allowed (discount 0)', 'authenticated', U.managerA,
    `select public.edit_sale_lines(${LASTBILL}, null, 0, null, null, null, null)::text`);
  await t.noLeak('manager: edit_sale_lines answer has no cost or profit', 'authenticated', U.managerA,
    `select public.edit_sale_lines(${LASTBILL}, null, 0, null, null, null, null)::text`);
} };

// ---------- suite 04: who may write cost (buy price) ----------
SUITES['04-cost-write-rules'] = { files: [STUB, FIXTURE, mig('p1a-01-create-sale-server-price.sql'), mig('p1a-02-cost-owner-only.sql')], async run(t) {
  const ROW = (name, buy) => `select public.upsert_product($1::uuid, $2::uuid, '${name}', null, 'pc', ${buy}, 100, 10, 2, null, 0, null, false, false)`;
  await t.mustPass('owner: sets rice cost 61.25', 'authenticated', U.ownerA, ROW('Test Rice 1kg', 61.25), [SHOP_A, RICE]);
  await t.mustPass('stock-keeper: sets rice cost 70 (allowed)', 'authenticated', U.stockA, ROW('Test Rice 1kg', 70), [SHOP_A, RICE]);
  await t.expectEq('owner sees rice cost 70 after stock-keeper write', 'authenticated', U.ownerA,
    `select cost::text from owner_product_costs('${SHOP_A}') where product_id = '${RICE}'`, [], [{ cost: '70.00' }]);
  await t.mustPass('stock-keeper: adds new item with cost 50', 'authenticated', U.stockA,
    `select public.upsert_product($1::uuid, null, 'Test Dal', null, 'pc', 50, 80, 5, 1, null, 0, null, false, false)`, [SHOP_A]);
  await t.expectEq('owner sees new stock-keeper item cost 50', 'authenticated', U.ownerA,
    `select cost::text from owner_product_costs('${SHOP_A}') where product_id = (select id from products where name = 'Test Dal')`, [], [{ cost: '50.00' }]);
  await t.mustPass('manager: edits rice (cost 999 sent, ignored)', 'authenticated', U.managerA, ROW('Test Rice 1kg', 999), [SHOP_A, RICE]);
  await t.expectEq('rice cost still 70 after manager edit', 'authenticated', U.ownerA,
    `select cost::text from owner_product_costs('${SHOP_A}') where product_id = '${RICE}'`, [], [{ cost: '70.00' }]);
  await t.mustFail('accountant: cannot change stock items', 'authenticated', U.accountantA,
    ROW('Test Rice 1kg', 5), [SHOP_A, RICE], 'Your role cannot change stock items');
  await t.mustFail('cashier: cannot change stock items', 'authenticated', U.cashierA, ROW('Test Rice 1kg', 5), [SHOP_A, RICE], 'Your role cannot change stock items');
  await t.mustFail('owner: negative cost refused', 'authenticated', U.ownerA, ROW('Test Rice 1kg', -1), [SHOP_A, RICE], 'Cost must be 0 or more');
  await t.mustFail('stock-keeper: negative cost refused', 'authenticated', U.stockA, ROW('Test Rice 1kg', -1), [SHOP_A, RICE], 'Cost must be 0 or more');
  await t.mustFail('stock-keeper: cost above 9999999 refused', 'authenticated', U.stockA, ROW('Test Rice 1kg', 99999999), [SHOP_A, RICE], 'Cost is too large');
  await t.mustFail('stock-keeper: cannot read costs through the owner function', 'authenticated', U.stockA,
    `select * from owner_product_costs('${SHOP_A}')`, [], 'Only the owner can see cost prices.');
} };

// ---------- suite 05: column privileges, role matrix, export (SQL role simulation, not real PostgREST) ----------
SUITES['05-roles-and-export'] = { files: [STUB, FIXTURE, mig('p1a-01-create-sale-server-price.sql'), mig('p1a-02-cost-owner-only.sql')], async run(t) {
  for (const [label, sql, want] of [
    ['column: authenticated has no SELECT on products.buy_price', `select has_column_privilege('authenticated','public.products','buy_price','SELECT')::text`, 'false'],
    ['column: authenticated has no SELECT on bill_items.cost', `select has_column_privilege('authenticated','public.bill_items','cost','SELECT')::text`, 'false'],
    ['column: authenticated has no UPDATE on products.buy_price', `select has_column_privilege('authenticated','public.products','buy_price','UPDATE')::text`, 'false'],
    ['column: authenticated has no INSERT on products', `select has_table_privilege('authenticated','public.products','INSERT')::text`, 'false'],
    ['column: authenticated has no UPDATE on products', `select has_table_privilege('authenticated','public.products','UPDATE')::text`, 'false'],
    ['column: authenticated has no DELETE on products', `select has_table_privilege('authenticated','public.products','DELETE')::text`, 'false'],
    ['column: authenticated has no INSERT on bill_items', `select has_table_privilege('authenticated','public.bill_items','INSERT')::text`, 'false'],
    ['column: anon has no SELECT on products.sell_price', `select has_column_privilege('anon','public.products','sell_price','SELECT')::text`, 'false'],
    ['column: authenticated can SELECT products.sell_price', `select has_column_privilege('authenticated','public.products','sell_price','SELECT')::text`, 'true'],
  ]) {
    await t.expectEq(label, 'authenticated', U.ownerA, `${sql} as x`, [], [{ x: want }]);
  }
  const hasCost = `select (public.owner_export_json('${SHOP_A}')::text like '%buy_price%' or public.owner_export_json('${SHOP_A}')::text like '%"cost"%')::text as c`;
  await t.expectEq('export: owner sees cost keys', 'authenticated', U.ownerA, hasCost, [], [{ c: 'true' }]);
  for (const [who, uid] of [['manager', U.managerA], ['cashier', U.cashierA], ['stock-keeper', U.stockA], ['accountant', U.accountantA]]) {
    await t.expectEq(`export: ${who} gets products and lines with no cost keys`, 'authenticated', uid, hasCost, [], [{ c: 'false' }]);
  }
  await t.mustFail('export: other shop owner refused', 'authenticated', U.ownerB,
    `select public.owner_export_json('${SHOP_A}')`, [], 'Your role cannot export data');
  await t.mustFail('export: anon refused', 'anon', null, `select public.owner_export_json('${SHOP_A}')`, [], 'permission denied');
  // Role matrix for the server functions the browser calls.
  const matrix = [
    ['owner', U.ownerA, { sale: true, editLines: true, costs: true, export: true, stockItem: true }],
    ['manager', U.managerA, { sale: true, editLines: true, costs: false, export: true, stockItem: true }],
    ['cashier', U.cashierA, { sale: true, editLines: false, costs: false, export: true, stockItem: false }],
    ['stock-keeper', U.stockA, { sale: false, editLines: false, costs: false, export: true, stockItem: true }],
    ['accountant', U.accountantA, { sale: false, editLines: false, costs: false, export: true, stockItem: false }],
  ];
  for (const [who, uid, want] of matrix) {
    const sale = await t.run('authenticated', uid, SALE, saleArgs([{ name: 'Matrix probe', qty: 1, price: 1 }]));
    record('05-roles-and-export', 'test', `matrix ${who}: create_sale ${want.sale ? 'allowed' : 'refused'}`, want.sale ? !sale.error : !!sale.error, sale.error || 'ok');
    const el = await t.run('authenticated', uid, `select public.edit_sale_lines((select id from bills where shop_id='${SHOP_A}' and deleted_at is null order by created_at desc limit 1), null, 0, null, null, null, null)::text`);
    record('05-roles-and-export', 'test', `matrix ${who}: edit_sale_lines ${want.editLines ? 'allowed' : 'refused'}`, want.editLines ? !el.error : !!el.error, el.error || 'ok');
    const c = await t.run('authenticated', uid, `select count(*)::text from owner_product_costs('${SHOP_A}')`);
    record('05-roles-and-export', 'test', `matrix ${who}: cost reads ${want.costs ? 'allowed' : 'refused'}`, want.costs ? !c.error : !!c.error, c.error || 'ok');
    const st = await t.run('authenticated', uid, `select public.upsert_product('${SHOP_A}'::uuid, null, 'Matrix ${who}', null, 'pc', 1, 2, 1, 0, null, 0, null, false, false)::text`);
    record('05-roles-and-export', 'test', `matrix ${who}: stock item write ${want.stockItem ? 'allowed' : 'refused'}`, want.stockItem ? !st.error : !!st.error, st.error || 'ok');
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
