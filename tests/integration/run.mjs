// Phase 1A integrated test: real Chromium page -> this repo's Worker -> local PostgREST-SUBSET shim -> PGlite Postgres 17
// with the p1a chain applied. Local only. Synthetic data, fake keys, a fake Turnstile double.
// NOT real PostgREST, NOT real Supabase auth, NOT real Turnstile. See tests/integration/README.md.
// Usage: node tests/integration/run.mjs     Exit 0 when every check passes, 1 otherwise. Secret values are never printed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loopbackFetch } from '../browser/loopback-fetch.mjs';
import { createShim } from './shim.mjs';
import { launchPage } from './browser.mjs';

process.env.NO_PROXY = ['127.0.0.1', 'localhost', process.env.NO_PROXY].filter(Boolean).join(',');
process.env.no_proxy = process.env.NO_PROXY;

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const V2 = path.join(root, 'v2');
const DB_REPO = process.env.DB_REPO || '/workspace/agent/projects/bizgrow-inspect-2026-12-19/phase1a/db-integrated-clone';
const CHROME = process.env.CHROME || '/usr/bin/chromium';
const DBG = 9950 + Math.floor(Math.random() * 40);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const realFetch = globalThis.fetch;

const worker = (await import(path.join(root, 'worker', 'index.mjs'))).default;
const { limitReset } = await import(path.join(root, 'worker', 'index.mjs'));
const H = await import(pathToFileURL(path.join(DB_REPO, 'supabase/phase1a/tests/harness.mjs')).href);

// ---------- fake keys (generated per run, never printed) ----------
const SERVICE = 'svc-' + crypto.randomBytes(24).toString('hex');
const ANON = 'anon-' + crypto.randomBytes(24).toString('hex');
const JWT_SECRET = crypto.randomBytes(32).toString('hex');
const TURNSTILE_SECRET = 'ts-secret-' + crypto.randomBytes(16).toString('hex');
const CLIENT_SECRET = 'cl-secret-' + crypto.randomBytes(16).toString('hex');
const SECRETS = [SERVICE, JWT_SECRET, TURNSTILE_SECRET, CLIENT_SECRET];

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' ' + detail : ''));
}
const EDGE_IP = '198.51.100.7';
const SHOP_A = 'a0000000-0000-4000-8000-000000000001';
const TEA = 'c0000000-0000-4000-8000-000000000001';
const OWNER = 'b0000000-0000-4000-8000-000000000001';
const UID = { cashier: 'b0000000-0000-4000-8000-000000000002', manager: 'b0000000-0000-4000-8000-000000000005',
  stock: 'b0000000-0000-4000-8000-000000000006', accountant: 'b0000000-0000-4000-8000-000000000007' };
const PHONE = '9876543210';
const FAR_PHONE = '9000000002';

// ---------- 1. database: test database, fixture, synthetic staff, p1a chain ----------
const db = await H.testDb();
await db.exec("update public.products set stock_qty = 1000 where deleted_at is null");
await db.exec(`insert into auth.users (id, email) values
  ('${UID.manager}', 'manager-a@example.test'), ('${UID.stock}', 'stock-a@example.test'), ('${UID.accountant}', 'accountant-a@example.test');
  insert into public.staff (shop_id, auth_user_id, name, email, role, active) values
  ('${SHOP_A}', '${UID.manager}', 'Manager A', 'manager-a@example.test', 'manager', true),
  ('${SHOP_A}', '${UID.stock}', 'Stock A', 'stock-a@example.test', 'stock-keeper', true),
  ('${SHOP_A}', '${UID.accountant}', 'Accountant A', 'accountant-a@example.test', 'accountant', true);`);
const CHAIN = [1, 2, 3, 4, 5, '5b', 6, 7];
let chainOk = true;
for (const n of CHAIN) {
  try { await H.applyFile(db, H.migPath(n)); await H.verify(db, n); }
  catch (e) { chainOk = false; console.log('chain step ' + n + ' failed: ' + String(e.message).slice(0, 200)); break; }
}
check('database: fixture plus p1a chain 01 to 07 (incl. 5b) applied and every verify passes', chainOk);

// ---------- 2. local shim (PostgREST subset) ----------
const shim = createShim({ db, serviceKey: SERVICE, anonKey: ANON, jwtSecret: JWT_SECRET });
const shimServer = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  let body = {};
  const text = Buffer.concat(chunks).toString('utf8');
  try { body = text ? JSON.parse(text) : {}; } catch (e) { body = {}; }
  const out = await shim.serve(req, body);
  res.writeHead(out.status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(out.body !== undefined ? out.body : {}));
});
await new Promise((r) => shimServer.listen(0, '127.0.0.1', r));
const shimBase = 'http://127.0.0.1:' + shimServer.address().port;

// ---------- 3. Turnstile double (siteverify accepts a TEST- token once) ----------
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TURNSTILE_STUB = `(function(){
  var n = 0, opts = {};
  function tok(){ return 'TEST-TS-' + Date.now().toString(36) + '-' + (++n) + '-' + Math.random().toString(36).slice(2); }
  window.turnstile = {
    render: function(el, o){ var id = 'w' + (++n); opts[id] = o; setTimeout(function(){ o.callback(tok()); }, 30); return id; },
    reset: function(id){ var o = opts[id]; if (o) setTimeout(function(){ o.callback(tok()); }, 30); }
  };
})();`;
const usedTokens = new Set();
const mintToken = () => 'TEST-TS-' + crypto.randomUUID();
globalThis.fetch = async (input, init) => {
  const u = String(input);
  if (u === SITEVERIFY) {
    const tok = String((init.body && init.body.get('response')) || '');
    const ok = tok.startsWith('TEST-TS-') && !usedTokens.has(tok);
    if (ok) usedTokens.add(tok);
    return Response.json({ success: ok });
  }
  if (u.indexOf('http://127.0.0.1:') === 0) return loopbackFetch(u, init);
  return realFetch(input, init);
};

// ---------- 4. Worker server with fake keys ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
const ASSETS = {
  fetch: async (req) => {
    const u = new URL(req.url);
    let f = path.join(V2, decodeURIComponent(u.pathname));
    if (!f.startsWith(V2)) return new Response('bad', { status: 400 });
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return new Response('not found', { status: 404 });
    return new Response(fs.readFileSync(f), { status: 200, headers: { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' } });
  }
};
const env = { TURNSTILE_SECRET_KEY: TURNSTILE_SECRET, TURNSTILE_SITE_KEY: 'test-site-key', SUPABASE_URL: shimBase,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE, STORE_CLIENT_KEY_SECRET: CLIENT_SECRET, SECURITY_HEADERS_MODE: 'report-only', ASSETS };
const seen = [];   // every response the Worker gave out: headers and body text, scanned for secrets at the end
const webServer = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  // The edge sets the connection address. The harness always sets it, and ignores any value the client sends.
  const headers = Object.assign({}, req.headers, { 'cf-connecting-ip': EDGE_IP });
  const init = { method: req.method, headers };
  if (chunks.length) init.body = Buffer.concat(chunks);
  let r;
  try { r = await worker.fetch(new Request('http://127.0.0.1:' + webServer.address().port + req.url, init), env); }
  catch (e) { r = new Response('harness error', { status: 500 }); }
  const out = Buffer.from(await r.arrayBuffer());
  const h = {};
  r.headers.forEach((v, k) => { h[k] = v; });
  seen.push({ headers: JSON.stringify(h), body: out.toString('utf8') });
  res.writeHead(r.status, h);
  res.end(out);
});
await new Promise((r) => webServer.listen(0, '127.0.0.1', r));
const webBase = 'http://127.0.0.1:' + webServer.address().port;
limitReset();

// ---------- helpers for direct calls ----------
async function api(route, { key = 'anon', jwt = null, body = null, method = 'POST' } = {}) {
  const h = { 'content-type': 'application/json', apikey: key === 'service' ? SERVICE : ANON };
  if (key === 'service') h.authorization = 'Bearer ' + SERVICE;
  if (jwt) h.authorization = 'Bearer ' + jwt;
  const r = await loopbackFetch(shimBase + route, { method, headers: h, body: body == null ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let data = text;
  try { data = JSON.parse(text); } catch (e) { /* plain text */ }
  return { status: r.status, data, text };
}
const jwtFor = (sub) => shim.signTestJwt({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 });
const ownerJwt = jwtFor(OWNER);
const ARGS = {
  catalogue: { p_slug: 'test-shop-a' },
  place: { p_slug: 'test-shop-a', p_name: 'Direct Check', p_phone: FAR_PHONE, p_note: '', p_items: [{ product_id: TEA, qty: 1 }] },
  placeClient: { p_slug: 'test-shop-a', p_name: 'Direct Check', p_phone: FAR_PHONE, p_note: '', p_items: [{ product_id: TEA, qty: 1 }], p_client_key: 'direct-check-key' },
  track: { p_slug: 'test-shop-a', p_ref: 'ZZZZZZZZ', p_phone: FAR_PHONE },
  trackClient: { p_slug: 'test-shop-a', p_ref: 'ZZZZZZZZ', p_phone: FAR_PHONE, p_client_key: 'direct-check-key' }
};
const FIVE = [['public_store_catalogue', ARGS.catalogue], ['place_store_order', ARGS.place], ['place_store_order_for_client', ARGS.placeClient],
  ['track_store_order', ARGS.track], ['track_store_order_for_client', ARGS.trackClient]];

// ---------- 5. direct checks against the shim (no browser) ----------
// 5a. The five store functions: denied for anon and authenticated, allowed for the service role.
for (const [fn, args] of FIVE) {
  const anon = await api('/rest/v1/rpc/' + fn, { key: 'anon', body: args });
  check(`direct: ${fn} denied for anon`, anon.status === 401, 'status ' + anon.status);
  const auth = await api('/rest/v1/rpc/' + fn, { key: 'anon', jwt: ownerJwt, body: args });
  check(`direct: ${fn} denied for authenticated`, auth.status === 403, 'status ' + auth.status);
  const svc = await api('/rest/v1/rpc/' + fn, { key: 'service', body: args });
  check(`direct: ${fn} allowed for service_role`, svc.status === 200, 'status ' + svc.status);
}

// 5b. Sale at the server price: owner posts a tampered price of 1; the database uses the sell price 120.
const sale = await api('/rest/v1/rpc/create_sale', { key: 'anon', jwt: ownerJwt, body: {
  p_shop: SHOP_A, p_items: [{ product_id: TEA, qty: 1, price: 1, name: 'Test Tea 250g' }], p_discount: 0, p_method: 'cash',
  p_customer_id: null, p_paid: 120, p_due_date: null, p_sale_date: null, p_stock_override: false } });
const saleText = sale.text || '';
check('create_sale as authenticated owner: database price 120 used, client price 1 ignored', sale.status === 200 && /120/.test(saleText) && !/"total":\s*1[,}]/.test(saleText), 'status ' + sale.status);
const billPrices = (await db.query("select row_to_json(b)::text as t from public.bill_items b where product_id = $1", [TEA])).rows.map((r) => JSON.parse(r.t));
const priceKeys = billPrices.map((row) => Number(row.amount));   // bill_items line value (qty 1 at the server price)
check('create_sale: stored bill item prices are 120 (none is the tampered 1)', priceKeys.length > 0 && priceKeys.every((v) => v === 120), 'rows ' + billPrices.length + ' line amounts ' + JSON.stringify(priceKeys));

// 5c. Cost leaks: non-owner staff cannot read cost, owner can.
for (const [label, uid] of Object.entries(UID)) {
  const jwt = jwtFor(uid);
  const sel = await api('/rest/v1/products?select=*', { method: 'GET', jwt });
  const noBuy = sel.status !== 200 || (Array.isArray(sel.data) && sel.data.every((row) => !('buy_price' in row)));
  check(`${label}: products select=* has no buy_price`, noBuy, 'status ' + sel.status);
  const expl = await api('/rest/v1/products?select=id,name,buy_price', { method: 'GET', jwt });
  check(`${label}: products explicit buy_price refused`, expl.status !== 200, 'status ' + expl.status);
  const bi = await api('/rest/v1/bill_items?select=*', { method: 'GET', jwt });
  const noCost = bi.status !== 200 || (Array.isArray(bi.data) && bi.data.every((row) => !('cost' in row)));
  check(`${label}: bill_items select=* has no cost`, noCost, 'status ' + bi.status);
  const biExpl = await api('/rest/v1/bill_items?select=id,cost', { method: 'GET', jwt });
  check(`${label}: bill_items explicit cost refused`, biExpl.status !== 200, 'status ' + biExpl.status);
  const exp = await api('/rest/v1/rpc/owner_export_json', { jwt, body: { p_shop: SHOP_A } });
  check(`${label}: export has no cost fields`, exp.status !== 200 || !/"(buy_price|cost)"\s*:/.test(exp.text || ''), 'status ' + exp.status);
  const pc = await api('/rest/v1/rpc/owner_product_costs', { jwt, body: { p_shop: SHOP_A } });
  check(`${label}: owner_product_costs refused`, pc.status !== 200, 'status ' + pc.status);
  const bc = await api('/rest/v1/rpc/owner_bill_item_costs', { jwt, body: { p_shop: SHOP_A, p_from: '2000-01-01', p_to: '2100-01-01' } });
  check(`${label}: owner_bill_item_costs refused`, bc.status !== 200, 'status ' + bc.status);
}
const ownerSel = await api('/rest/v1/products?select=id,name,buy_price', { method: 'GET', jwt: ownerJwt });
check('owner: direct buy_price select refused by design (cost is read through owner_product_costs)', ownerSel.status !== 200, 'status ' + ownerSel.status);
const ownerCosts = await api('/rest/v1/rpc/owner_bill_item_costs', { jwt: ownerJwt, body: { p_shop: SHOP_A, p_from: '2000-01-01', p_to: '2100-01-01' } });
check('owner: owner_bill_item_costs readable and shows cost 80', ownerCosts.status === 200 && /"cost":\s*80\b/.test(ownerCosts.text || ''), 'status ' + ownerCosts.status);
const ownerPC = await api('/rest/v1/rpc/owner_product_costs', { jwt: ownerJwt, body: { p_shop: SHOP_A } });
check('owner: owner_product_costs readable and shows the tea cost 80', ownerPC.status === 200 && /"cost":\s*80\b/.test(ownerPC.text || ''), 'status ' + ownerPC.status);
const ownerExport = await api('/rest/v1/rpc/owner_export_json', { jwt: ownerJwt, body: { p_shop: SHOP_A } });
check('owner: export readable', ownerExport.status === 200, 'status ' + ownerExport.status);

// ---------- 6. browser flow (store page, Turnstile double, order and track through the Worker) ----------
let tampered = 0;
let ref = '';
const onRequest = async ({ url, method, postData }) => {
  if (method === 'POST' && url.endsWith('/api/public/order') && postData) {
    const b = JSON.parse(postData);
    b.items = (b.items || []).map((it) => ({ product_id: it.product_id, qty: it.qty, price: 1, sell_price: 1, unit_price: 1 }));
    tampered++;
    return { postData: JSON.stringify(b) };
  }
  return null;
};
const page = await launchPage({ chrome: CHROME, port: DBG, siteBase: webBase, turnstileStub: TURNSTILE_STUB, onRequest });
const setField = (id, value) => `(function(){var el=document.getElementById(${JSON.stringify(id)}); if(!el) return false;
  el.value=${JSON.stringify(value)}; el.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`;
let productId = TEA;
try {
  await page.open('/?shop=test-shop-a', 9000);
  const catText = await page.evalJs("fetch('/api/public/store?shop=test-shop-a').then(function(r){return r.text();})");
  let cat = {};
  try { cat = JSON.parse(catText); } catch (e) { cat = {}; }
  const keys = [];
  (function walk(o) { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { keys.push(k); walk(v); } })(cat);
  check('browser: catalogue has no buy_price, cost or profit fields', keys.length > 0 && !keys.some((k) => /buy|cost|profit/i.test(k)));
  productId = (cat.items && cat.items[0] && cat.items[0].id) || TEA;
  check('browser: catalogue lists the synthetic tea', !!(cat.items && cat.items.length));

  await page.evalJs("(function(){var b=document.querySelector('[data-ps=\"add\"]'); if(b) b.click(); return !!b;})()");
  await sleep(600);
  await page.evalJs(setField('psName', 'Test Buyer') + ';' + setField('psPhone', PHONE));
  await sleep(2000);   // the Turnstile double answers after a short delay
  await page.evalJs("(function(){var b=document.getElementById('psSend'); if(b) b.click(); return !!b;})()");
  await sleep(4500);
  ref = await page.evalJs("(function(){var e=document.querySelector('[data-ps=\"trackthis\"]'); return e ? e.getAttribute('data-ref') || '' : '';})()");
  check('browser: order placed through the page (tampered prices sent)', !!ref && tampered >= 1, 'tampered sends ' + tampered);

  const items = (await db.query("select row_to_json(i)::text as t from public.store_order_items i")).rows.map((r) => JSON.parse(r.t));
  const itemPrices = items.flatMap((row) => Object.entries(row).filter(([k]) => /price/i.test(k)).map(([, v]) => Number(v)));
  check('browser: stored order item prices come from the database (120), not the page', itemPrices.length > 0 && itemPrices.every((v) => v === 120), 'items ' + items.length);

  await page.evalJs(setField('psRef', ref) + ';' + setField('psTrPhone', PHONE));
  await sleep(1500);
  await page.evalJs("(function(){var b=document.getElementById('psTrackBtn'); if(b) b.click(); return !!b;})()");
  await sleep(3000);
  const trackOut = await page.evalJs("(function(){var e=document.getElementById('psTrOut'); return e ? e.textContent.replace(/\\s+/g,' ').trim() : '';})()");
  check('browser: track by ref and phone shows an answer', trackOut.length > 0 && trackOut.indexOf(ref) >= 0, 'len ' + trackOut.length);

  // Page HTML as the browser sees it, scanned below with the Worker's replies.
  var pageHtml = await page.evalJs('document.documentElement.outerHTML');
  global.__pageHtml = pageHtml || '';
} finally {
  await page.close();
}
const browserRef = (await db.query("select count(*)::int c from public.store_orders where customer_phone like '%9876543210'")).rows[0].c;
check('browser: one order row for the test phone in the database', browserRef === 1, 'rows ' + browserRef);

// ---------- 7. HTTP checks through the Worker: order and track limits, bot gate ----------
async function workerPost(route, payload, extra = {}) {
  const h = Object.assign({ 'content-type': 'application/json', 'user-agent': 'test-agent-' + crypto.randomUUID().slice(0, 8) }, extra);
  const r = await loopbackFetch(webBase + route, { method: 'POST', headers: h, body: JSON.stringify(payload) });
  const text = await r.text();
  let data = text;
  try { data = JSON.parse(text); } catch (e) { /* not json */ }
  return { status: r.status, data };
}
const orderBody = (phone, token = mintToken()) => ({ shop: 'test-shop-a', name: 'Test Buyer', phone, note: '', turnstile_token: token, items: [{ product_id: productId, qty: 1 }] });
const PHONES_OK = ['+91 98765 43210', '098765-43210', '98765 43210', '+91-9876543210'];
for (let i = 0; i < PHONES_OK.length; i++) {
  const r = await workerPost('/api/public/order', orderBody(PHONES_OK[i]), { 'x-forwarded-for': '203.0.113.' + (10 + i) });
  check(`order ${i + 2} for the same phone (other format, other user agent) accepted`, r.status === 200 && r.data && r.data.ok === true, 'status ' + r.status);
}
const sixth = await workerPost('/api/public/order', orderBody('+919876543210'), { 'x-forwarded-for': '203.0.113.50' });
check('6th order same shop and phone in an hour refused with limited reply', sixth.status === 400 && sixth.data && sixth.data.limited === true, 'status ' + sixth.status);
const bypass = await workerPost('/api/public/order', orderBody('9876543210'), { 'x-client-key': crypto.randomUUID(), 'x-forwarded-for': '203.0.113.51', 'user-agent': 'changed-' + crypto.randomUUID() });
check('changing client-key headers and user agent does not bypass the order limit', bypass.status === 400 && bypass.data && bypass.data.limited === true, 'status ' + bypass.status);

// Tracking: the browser track was try 1. Tries 2 to 10 pass; try 11 is refused with the limited reply.
let trackLimitedEarly = false;
for (let i = 2; i <= 10; i++) {
  const r = await workerPost('/api/public/track', { shop: 'test-shop-a', ref: ref0(), phone: PHONE, turnstile_token: mintToken() }, { 'x-forwarded-for': '203.0.113.' + (60 + i) });
  if (r.data && r.data.limited === true) trackLimitedEarly = true;
}
check('tracking tries 2 to 10 for one phone are not limited', !trackLimitedEarly);
const eleventh = await workerPost('/api/public/track', { shop: 'test-shop-a', ref: ref0(), phone: PHONE, turnstile_token: mintToken() }, { 'x-forwarded-for': '203.0.113.90' });
check('11th tracking check refused with limited reply', eleventh.status === 200 && eleventh.data && eleventh.data.limited === true, 'status ' + eleventh.status);

// Bot gate: a failed or missing check gives zero database calls.
const before = shim.calls.length;
const badTs = await workerPost('/api/public/order', orderBody(FAR_PHONE, 'bad-token'));
const noTs = await workerPost('/api/public/order', orderBody(FAR_PHONE, ''));
check('failed or missing Turnstile check refused (403 bot_check)', badTs.status === 403 && badTs.data.code === 'bot_check' && noTs.status === 403, 'statuses ' + badTs.status + ' ' + noTs.status);
check('failed Turnstile check makes zero database calls', shim.calls.length === before, 'calls ' + (shim.calls.length - before));

// ---------- 8. the service key is never in anything the browser or a visitor can see ----------
const pageText = global.__pageHtml || '';
const visible = seen.map((s) => s.headers + '\n' + s.body).join('\n') + '\n' + pageText;
const leaked = SECRETS.filter((s) => visible.indexOf(s) >= 0 || visible.indexOf(s.slice(0, 16)) >= 0);
check('secrets (service key, JWT secret, Turnstile and visitor-code secrets) absent from all Worker replies and page source', leaked.length === 0, 'replies ' + seen.length);

// ---------- finish ----------
webServer.close();
shimServer.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`--- integration: ${results.length - failed} passed, ${failed} failed (${results.length} checks; tampered order sends: ${tampered})`);
process.exit(failed ? 1 : 0);

function ref0() {
  // The reference from the browser order, read from the database (the test has one order for this phone).
  return ref || '';
}
