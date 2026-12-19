// Store lockdown and Worker store routes (phase 1A). No network: Cloudflare (Turnstile) and Supabase are mocked.
// The Supabase mock models the database role rules. "lockedDown: false" is the state today (anon can run the
// five store functions). "lockedDown: true" is the state after supabase/phase1a/p1a-04-store-lockdown.sql (it supersedes supabase/patch-10-lockdown.sql, CONFLICT 6; the older file is kept): only service_role may run them.
// Run: node --test tests/worker/store-lockdown.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const mod = await import(path.join(here, '..', '..', 'worker', 'index.mjs'));
const worker = mod.default;
const { limitReset } = mod;

// Fake test values only. They are not real keys.
const SERVICE = 'svc-test-key-7d41';
const ANON = 'anon-test-key-2b8e';
const USER_JWT = 'user-test-jwt-9f10';
const TURNSTILE = 'ts-secret-test-3c91';
const CLIENT_SECRET = 'store-secret-test-5e02';
const SB = 'https://db.example.test';
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const FIVE = ['place_store_order', 'place_store_order_for_client', 'track_store_order', 'track_store_order_for_client', 'public_store_catalogue'];

let db;
let siteCalls;
let site;
const realFetch = globalThis.fetch;

function install({ lockedDown = true, siteMode = 'pass' } = {}) {
  db = { lockedDown, calls: [] };
  siteCalls = [];
  site = siteMode;
  limitReset();
  globalThis.fetch = async (input, init = {}) => {
    const u = String(input);
    if (u === SITEVERIFY) {
      siteCalls.push(String(init.body.get('secret')));
      if (site === 'throw') throw new Error('network down');
      return Response.json({ success: site === 'pass' });
    }
    const m = u.match(/^https:\/\/db\.example\.test\/rest\/v1\/rpc\/(\w+)$/);
    if (m) return dbRpc(m[1], init);
    throw new Error('unexpected outbound call in test: ' + u.split('?')[0]);
  };
}
function uninstall() { globalThis.fetch = realFetch; }

// Who is calling, from the headers the caller sent (the database checks the same thing).
function roleOf(init) {
  const h = new Headers(init.headers || {});
  const auth = h.get('authorization') || '';
  const apikey = h.get('apikey') || '';
  if (auth === 'Bearer ' + SERVICE && apikey === SERVICE) return 'service_role';
  if (auth === 'Bearer ' + USER_JWT) return 'authenticated';
  return 'anon';
}

function dbRpc(name, init) {
  const role = roleOf(init);
  const args = JSON.parse(init.body);
  db.calls.push({ name, role, apikey: new Headers(init.headers).get('apikey'), args });
  if (db.lockedDown && role !== 'service_role') {
    // PostgREST: 401 for the anonymous role, 403 for a signed-in role, when EXECUTE is revoked.
    return Response.json({ code: '42501', message: 'permission denied for function ' + name }, { status: role === 'anon' ? 401 : 403 });
  }
  if (name === 'public_store_catalogue') return Response.json({ found: true, shop: args.p_slug, items: [{ id: 1, name: 'Tea', price: 20 }] });
  if (name.indexOf('place_store_order') === 0) return Response.json({ ok: true, ref: 'ORD-TEST-1' });
  return Response.json({ ok: true, status: 'packed' });
}

const ENV = {
  TURNSTILE_SECRET_KEY: TURNSTILE,
  TURNSTILE_SITE_KEY: 'site-public-1',
  SUPABASE_URL: SB,
  SUPABASE_ANON_KEY: ANON,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE,
  STORE_CLIENT_KEY_SECRET: CLIENT_SECRET,
  ASSETS: { fetch: async () => new Response('asset', { status: 200 }) }
};

const ip = (n) => '198.51.100.' + n;
const orderReq = (addr, opts = {}) => new Request('https://bizgrow.example/api/public/order', {
  method: 'POST',
  headers: Object.assign({ 'content-type': 'application/json' }, addr ? { 'CF-Connecting-IP': addr } : {}, opts.headers || {}),
  body: JSON.stringify(Object.assign({ shop: 'ravi-kirana', name: 'Test Buyer', phone: '9000000001', note: '', items: [{ id: 1, qty: 1 }], turnstile_token: 'tok-ok' }, opts.body || {}))
});
const trackReq = (addr, opts = {}) => new Request('https://bizgrow.example/api/public/track', {
  method: 'POST',
  headers: Object.assign({ 'content-type': 'application/json' }, addr ? { 'CF-Connecting-IP': addr } : {}, opts.headers || {}),
  body: JSON.stringify(Object.assign({ shop: 'ravi-kirana', ref: 'ORD-TEST-1', phone: '9000000001', turnstile_token: 'tok-ok' }, opts.body || {}))
});
const catalogueReq = (addr, q = '?shop=ravi-kirana', headers = {}) => new Request('https://bizgrow.example/api/public/store' + q, {
  method: 'GET', headers: Object.assign(addr ? { 'CF-Connecting-IP': addr } : {}, headers)
});

// Direct calls to the database, as a browser holding the publishable key or a signed-in user would make them.
async function directRpc(name, key, role) {
  const headers = { apikey: key, 'content-type': 'application/json' };
  if (role === 'user') headers.authorization = 'Bearer ' + USER_JWT;
  else headers.authorization = 'Bearer ' + key;
  return globalThis.fetch(SB + '/rest/v1/rpc/' + name, { method: 'POST', headers, body: JSON.stringify({ p_slug: 'ravi-kirana', p_ref: 'x', p_phone: '9000000001', p_name: 'x', p_note: '', p_items: [], p_client_key: 'x' }) });
}

// ---------- Database side (mock of the role rules) ----------

test('before lockdown (today): the publishable key reaches all five store functions', async () => {
  install({ lockedDown: false });
  try {
    for (const name of FIVE) {
      const r = await directRpc(name, ANON, 'anon');
      assert.notEqual(r.status, 401, name);
      assert.notEqual(r.status, 403, name);
    }
  } finally { uninstall(); }
});

for (const name of FIVE) {
  test('after lockdown: anonymous key is refused on ' + name, async () => {
    install({ lockedDown: true });
    try {
      const r = await directRpc(name, ANON, 'anon');
      assert.equal(r.status, 401);
      const body = await r.json();
      assert.equal(body.code, '42501');
      assert.equal(db.calls.length, 1);
    } finally { uninstall(); }
  });

  test('after lockdown: signed-in user is refused on ' + name, async () => {
    install({ lockedDown: true });
    try {
      const r = await directRpc(name, ANON, 'user');
      assert.equal(r.status, 403);
    } finally { uninstall(); }
  });

  test('after lockdown: service role still runs ' + name, async () => {
    install({ lockedDown: true });
    try {
      const r = await directRpc(name, SERVICE, 'anon');
      assert.equal(r.status, 200);
    } finally { uninstall(); }
  });
}

// ---------- Worker routes ----------

test('catalogue goes through the Worker with the server key (never the publishable key)', async () => {
  install();
  try {
    const r = await worker.fetch(catalogueReq(ip(40)), ENV);
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.found, true);
    assert.equal(db.calls.length, 1);
    assert.equal(db.calls[0].role, 'service_role');
    assert.equal(db.calls[0].apikey, SERVICE);
    assert.ok(db.calls.every(c => c.apikey !== ANON), 'publishable key never sent by the Worker');
  } finally { uninstall(); }
});

test('catalogue: a different shop slug is passed as the shop name only', async () => {
  install();
  try {
    await worker.fetch(catalogueReq(ip(41), '?shop=tea-stall'), ENV);
    assert.equal(db.calls[0].args.p_slug, 'tea-stall');
    assert.deepEqual(Object.keys(db.calls[0].args), ['p_slug']);
  } finally { uninstall(); }
});

test('order goes through the Worker and is placed with the visitor code, not the browser value', async () => {
  install();
  try {
    const r = await worker.fetch(orderReq(ip(42)), ENV);
    assert.equal(r.status, 200);
    assert.equal(db.calls.length, 1);
    assert.equal(db.calls[0].name, 'place_store_order_for_client');
    assert.equal(db.calls[0].role, 'service_role');
  } finally { uninstall(); }
});

test('track goes through the Worker with the server key', async () => {
  install();
  try {
    const r = await worker.fetch(trackReq(ip(43)), ENV);
    assert.equal(r.status, 200);
    assert.equal(db.calls[0].name, 'track_store_order_for_client');
    assert.equal(db.calls[0].role, 'service_role');
  } finally { uninstall(); }
});

test('Turnstile fails on order: zero database calls', async () => {
  install({ siteMode: 'fail' });
  try {
    const r = await worker.fetch(orderReq(ip(44), { body: { turnstile_token: 'bad' } }), ENV);
    assert.equal(r.status, 403);
    assert.equal(db.calls.length, 0);
  } finally { uninstall(); }
});

test('Turnstile fails on track: zero database calls', async () => {
  install({ siteMode: 'fail' });
  try {
    const r = await worker.fetch(trackReq(ip(45), { body: { turnstile_token: 'bad' } }), ENV);
    assert.equal(r.status, 403);
    assert.equal(db.calls.length, 0);
  } finally { uninstall(); }
});

test('Turnstile unreachable: zero database calls', async () => {
  install({ siteMode: 'throw' });
  try {
    const r = await worker.fetch(orderReq(ip(46)), ENV);
    assert.equal(r.status, 503);
    assert.equal(db.calls.length, 0);
  } finally { uninstall(); }
});

test('per-connection order limit hit: the 11th order from one connection (in one shop) makes zero database calls', async () => {
  install();
  try {
    // Each order is to a different phone, so only the connection limit (10 an hour per shop) is being tested.
    for (let i = 0; i < 10; i++) assert.equal((await worker.fetch(orderReq(ip(50), { body: { phone: '900000050' + i } }), ENV)).status, 200);
    const before = db.calls.length;
    const r = await worker.fetch(orderReq(ip(50)), ENV);
    assert.equal(r.status, 400);
    assert.equal(db.calls.length, before);
  } finally { uninstall(); }
});

test('per-phone limit (across connections) hit: the 6th created order for the same phone and shop makes zero database calls', async () => {
  install();
  try {
    for (let i = 0; i < 3; i++) assert.equal((await worker.fetch(orderReq(ip(60)), ENV)).status, 200);
    for (let i = 0; i < 2; i++) assert.equal((await worker.fetch(orderReq(ip(61)), ENV)).status, 200);
    const before = db.calls.length;
    const r = await worker.fetch(orderReq(ip(62)), ENV);
    assert.equal(r.status, 400);
    assert.equal(db.calls.length, before, 'refused before the database');
  } finally { uninstall(); }
});

test('a different phone on the same shop is not refused by the phone limit', async () => {
  install();
  try {
    const r = await worker.fetch(orderReq(ip(63), { body: { phone: '9000000099' } }), ENV);
    assert.equal(r.status, 200);
  } finally { uninstall(); }
});

test('tracking limit hit: the 11th try makes zero database calls', async () => {
  install();
  try {
    for (let i = 0; i < 10; i++) await worker.fetch(trackReq(ip(70)), ENV);
    const before = db.calls.length;
    const r = await worker.fetch(trackReq(ip(70)), ENV);
    assert.equal((await r.json()).limited, true);
    assert.equal(db.calls.length, before);
  } finally { uninstall(); }
});

// ---------- Tamper attempts ----------

test('tamper: a visitor code sent in the body, header or query is ignored', async () => {
  install();
  try {
    const forged = 'a'.repeat(64);
    await worker.fetch(orderReq(ip(80), { body: { p_client_key: forged, client_key: forged } , headers: { 'x-client-key': forged } }), ENV);
    const used = db.calls[0].args.p_client_key;
    assert.match(used, /^[0-9a-f]{64}$/);
    assert.notEqual(used, forged);
    await worker.fetch(catalogueReq(ip(81), '?shop=ravi-kirana&client_key=' + forged, { 'x-client-key': forged }), ENV);
    assert.equal(db.calls.length, 2);
    assert.ok(db.calls.every(c => c.args.p_client_key === undefined || c.args.p_client_key !== forged));
  } finally { uninstall(); }
});

test('tamper: extra fields in items (price, client key) are dropped before the database', async () => {
  install();
  try {
    const r = await worker.fetch(orderReq(ip(82), { body: { items: [{ product_id: 1, qty: 2, price: 0, p_client_key: 'x' }] } }), ENV);
    assert.equal(r.status, 200);
    assert.deepEqual(db.calls[0].args.p_items, [{ product_id: 1, qty: 2 }]);
  } finally { uninstall(); }
});

test('tamper: a forged X-Forwarded-For does not change the visitor code or the connection limit', async () => {
  install();
  try {
    await worker.fetch(orderReq(ip(83)), ENV);
    const k1 = db.calls[0].args.p_client_key;
    await worker.fetch(orderReq(ip(83), { headers: { 'x-forwarded-for': '10.0.0.1' } }), ENV);
    assert.equal(db.calls[1].args.p_client_key, k1);
  } finally { uninstall(); }
});

test('tamper: changing the user agent on each request does not bypass the Worker connection limit', async () => {
  install();
  try {
    for (let i = 0; i < 10; i++) await worker.fetch(orderReq(ip(84), { headers: { 'user-agent': 'Agent/' + i + '.0' } }), ENV);
    const before = db.calls.length;
    const r = await worker.fetch(orderReq(ip(84), { headers: { 'user-agent': 'Brand-new-browser/9.9' } }), ENV);
    assert.equal(r.status, 400);
    assert.equal(db.calls.length, before);
  } finally { uninstall(); }
});

test('tamper: oversized body is refused before any check or database call', async () => {
  install();
  try {
    const big = JSON.stringify({ shop: 'ravi-kirana', name: 'x'.repeat(9000), phone: '9000000001', items: [], turnstile_token: 'tok-ok' });
    const r = await worker.fetch(new Request('https://bizgrow.example/api/public/order', { method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': ip(85) }, body: big }), ENV);
    assert.equal(r.status, 413);
    assert.equal(db.calls.length, 0);
    assert.equal(siteCalls.length, 0);
  } finally { uninstall(); }
});

test('tamper: too many items is refused before any database call', async () => {
  install();
  try {
    const items = Array.from({ length: 51 }, (_, i) => ({ product_id: i + 1, qty: 1 }));
    const r = await worker.fetch(orderReq(ip(86), { body: { items } }), ENV);
    assert.equal(r.status, 400);
    assert.equal(db.calls.length, 0);
  } finally { uninstall(); }
});

test('tamper: a quantity that is not a whole number from 1 to 999 is refused', async () => {
  install();
  try {
    for (const qty of [0, -1, 1.5, '2', 1000]) {
      const r = await worker.fetch(orderReq(ip(87), { body: { items: [{ product_id: 1, qty }] } }), ENV);
      assert.equal(r.status, 400, 'qty ' + qty);
    }
    assert.equal(db.calls.length, 0);
  } finally { uninstall(); }
});

test('tamper: a body that is not a JSON object is refused', async () => {
  install();
  try {
    const r = await worker.fetch(new Request('https://bizgrow.example/api/public/order', { method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': ip(88) }, body: '["a"]' }), ENV);
    assert.equal(r.status, 400);
    assert.equal(db.calls.length, 0);
  } finally { uninstall(); }
});

// ---------- Fail closed ----------

test('missing server key: store routes give a plain 503 and make zero database calls', async () => {
  install();
  try {
    const env = Object.assign({}, ENV, { SUPABASE_SERVICE_ROLE_KEY: '' });
    for (const req of [catalogueReq(ip(90)), orderReq(ip(90)), trackReq(ip(90))]) {
      const r = await worker.fetch(req, env);
      assert.equal(r.status, 503);
      assert.equal(r.headers.get('content-type').indexOf('text/plain'), 0);
    }
    assert.equal(db.calls.length, 0);
  } finally { uninstall(); }
});

test('missing visitor-code secret: store routes give a plain 503 and make zero database calls', async () => {
  install();
  try {
    const env = Object.assign({}, ENV, { STORE_CLIENT_KEY_SECRET: '' });
    const r = await worker.fetch(orderReq(ip(91)), env);
    assert.equal(r.status, 503);
    assert.equal(await r.text(), 'Service unavailable');
    assert.equal(db.calls.length, 0);
  } finally { uninstall(); }
});

test('the Worker never falls back to the publishable key when the server key is missing', async () => {
  install({ lockedDown: false });
  try {
    const env = Object.assign({}, ENV, { SUPABASE_SERVICE_ROLE_KEY: '' });
    await worker.fetch(catalogueReq(ip(92)), env);
    assert.equal(db.calls.length, 0);
  } finally { uninstall(); }
});

// ---------- Secrets stay out of replies, headers and logs ----------

test('no secret value appears in any reply, header or log line', async () => {
  install();
  const logged = [];
  const origLog = console.log, origErr = console.error, origWarn = console.warn;
  console.log = (...a) => logged.push(a.join(' '));
  console.error = (...a) => logged.push(a.join(' '));
  console.warn = (...a) => logged.push(a.join(' '));
  const seen = [];
  try {
    const reqs = [
      catalogueReq(ip(100)), orderReq(ip(100)), trackReq(ip(100)),
      orderReq(ip(100), { body: { turnstile_token: 'bad' } }),
      new Request('https://bizgrow.example/api/public/bot-check'),
      new Request('https://bizgrow.example/api/public/order', { method: 'GET', headers: { 'CF-Connecting-IP': ip(100) } })
    ];
    for (const req of reqs) {
      const r = await worker.fetch(req, ENV);
      seen.push(await r.text());
      seen.push([...r.headers].map(([k, v]) => k + ': ' + v).join('\n'));
    }
    const envMissing = Object.assign({}, ENV, { STORE_CLIENT_KEY_SECRET: '' });
    seen.push(await (await worker.fetch(orderReq(ip(101)), envMissing)).text());
    const all = seen.join('\n') + '\n' + logged.join('\n') + '\n' + JSON.stringify(db.calls.map(c => c.args));
    for (const secret of [SERVICE, CLIENT_SECRET, TURNSTILE]) {
      assert.equal(all.indexOf(secret), -1, 'secret text found in output');
    }
    // Names of missing secrets may be logged; values never.
    assert.equal(logged.join('\n').indexOf(ENV.STORE_CLIENT_KEY_SECRET), -1);
  } finally {
    console.log = origLog; console.error = origErr; console.warn = origWarn;
    uninstall();
  }
});

test('bot-check reply carries the public site key only', async () => {
  install();
  try {
    const r = await worker.fetch(new Request('https://bizgrow.example/api/public/bot-check'), ENV);
    const body = await r.json();
    assert.deepEqual(Object.keys(body).sort(), ['enabled', 'siteKey']);
    assert.equal(body.siteKey, 'site-public-1');
  } finally { uninstall(); }
});
