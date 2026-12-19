// Front-end query check: runs the SQL the v2 front end now issues, under the synthetic fixture.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { baseline, asRole } from './harness.mjs';

const T = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOP_A = '10000000-0000-0000-0000-00000000000a';
const RICE = '20000000-0000-0000-0000-0000000000a1';
const OWNER = '00000000-0000-0000-0000-00000000a001';
const CASHIER = '00000000-0000-0000-0000-00000000a003';
const results = [];
function rec(name, ok, detail) { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`); }

const db = await baseline({ extra: [
  path.join(T, 'tests/rls-auto-enable-stub.sql'), path.join(T, 'tests/fixture.sql'),
  path.join(T, 'p1a-01-create-sale-server-price.sql'),
  // PHASE=pre02 runs the front end against the database before p1a-02 (deploy-order check); default is post-02.
  ...(process.env.PHASE === 'pre02' ? [] : [path.join(T, 'p1a-02-cost-owner-only.sql')])] });

const PRODUCT_COLS = 'id,shop_id,name,sku,category,unit,sell_price,stock_qty,low_stock_at,gst_rate,hsn,quick,deleted_at,created_at';
const BILL_LINES = 'bills?select=product_id,name,rate,qty';

async function tryRun(name, role, uid, sql, params, check) {
  try {
    const rows = await asRole(db, role, sql, { uid, params });
    rec(name, check ? check(rows) : true, `rows=${rows.length}`);
    return rows;
  } catch (e) { rec(name, false, e.message.slice(0, 160)); return null; }
}

// 1. Product list and single product as owner and cashier (explicit columns, no buy_price).
await tryRun('owner: products list with explicit columns', 'authenticated', OWNER,
  `select ${PRODUCT_COLS} from public.products where shop_id = $1 and deleted_at is null order by name`, [SHOP_A], r => r.length >= 2 && !('buy_price' in r[0]));
await tryRun('cashier: products list with explicit columns', 'authenticated', CASHIER,
  `select ${PRODUCT_COLS} from public.products where shop_id = $1 and deleted_at is null order by name`, [SHOP_A], r => r.length >= 2 && !('buy_price' in r[0]));
await tryRun('owner: single product read (PUT pre-read)', 'authenticated', OWNER,
  `select ${PRODUCT_COLS} from public.products where id = $1`, [RICE], r => r.length === 1);
await tryRun('owner: select * on products is refused (front end must not use it)', 'authenticated', OWNER,
  `select * from public.products where id = $1`, [RICE], () => false).then(() => {});
// Drop the last entry: that check was a "must fail" probe; recorded below instead.
results.pop();
try { await asRole(db, 'authenticated', 'select * from public.products where id = $1', { uid: OWNER, params: [RICE] });
  rec('owner: select * on products is refused by column grants', false, 'it succeeded');
} catch (e) { rec('owner: select * on products is refused by column grants', true, e.message.slice(0, 80)); }

// 2. Owner cost reads for the product list and dashboard.
const costs = await tryRun('owner: owner_product_costs returns costs', 'authenticated', OWNER,
  `select product_id, cost from public.owner_product_costs($1)`, [SHOP_A], r => r.some(x => Number(x.cost) === 60));
await tryRun('cashier: owner_product_costs refused', 'authenticated', CASHIER,
  `select product_id, cost from public.owner_product_costs($1)`, [SHOP_A], () => false).then(() => {});
results.pop();
try { await asRole(db, 'authenticated', 'select * from public.owner_product_costs($1)', { uid: CASHIER, params: [SHOP_A] });
  rec('cashier: owner_product_costs refused', false, 'it succeeded');
} catch (e) { rec('cashier: owner_product_costs refused', true, e.message.slice(0, 80)); }

// 3. Update with p_buy null keeps the stored cost (front end sends null when no cost is given).
await tryRun('owner: upsert_product with null cost keeps stored cost', 'authenticated', OWNER,
  `select public.upsert_product($1::uuid,$2::uuid,'Test Rice 1kg',null,'pc',null,100,10,2,null,0,null,false,false)`, [SHOP_A, RICE]);
await tryRun('owner: rice cost still 60 (fixture) after null-cost save', 'authenticated', OWNER,
  `select cost from public.owner_product_costs($1) where product_id = $2`, [SHOP_A, RICE], r => r.length === 1 && Number(r[0].cost) === 60);

// 4. Owner-only bill line costs for reports (range covers the fixture sales, if any).
await tryRun('owner: owner_bill_item_costs over a date range', 'authenticated', OWNER,
  `select bill_id, qty, cost from public.owner_bill_item_costs($1, $2::date, $3::date)`, [SHOP_A, '2000-01-01', '2999-12-31'], r => Array.isArray(r));
await tryRun('cashier: owner_bill_item_costs refused', 'authenticated', CASHIER,
  `select * from public.owner_bill_item_costs($1, $2::date, $3::date)`, [SHOP_A, '2000-01-01', '2999-12-31'], () => false).then(() => {});
results.pop();
try { await asRole(db, 'authenticated', 'select * from public.owner_bill_item_costs($1, $2::date, $3::date)', { uid: CASHIER, params: [SHOP_A, '2000-01-01', '2999-12-31'] });
  rec('cashier: owner_bill_item_costs refused', false, 'it succeeded');
} catch (e) { rec('cashier: owner_bill_item_costs refused', true, e.message.slice(0, 80)); }

// 5. Export reads of the other tables the export uses with select('*'), as owner.
for (const t of ['shops', 'signup_answers', 'consent_records', 'staff', 'payments', 'expenses', 'tasks', 'suppliers', 'audit_log']) {
  await tryRun(`owner: export select * on ${t}`, 'authenticated', OWNER, `select * from public.${t} limit 1`, [], () => true);
}
await tryRun('owner: export bills with bill_items explicit columns', 'authenticated', OWNER,
  `select b.*, (select json_agg(i) from (select id,shop_id,bill_id,product_id,name,qty,rate,amount from public.bill_items i where i.bill_id = b.id) i) as bill_items from public.bills b limit 5`, [], () => true);

// 6. Sale line read without cost (front end sale GET).
await tryRun('owner: bill_items read without cost column', 'authenticated', OWNER,
  `select product_id, name, rate, qty from public.bill_items limit 5`, [], () => true);
try { await asRole(db, 'authenticated', 'select cost from public.bill_items limit 1', { uid: OWNER });
  rec('owner: direct bill_items.cost read refused', false, 'it succeeded');
} catch (e) { rec('owner: direct bill_items.cost read refused', true, e.message.slice(0, 80)); }

for (const r of results) console.log(r);
console.log(`Summary: ${results.filter(r => r.startsWith('PASS')).length} pass, ${results.filter(r => r.startsWith('FAIL')).length} fail`);
