// Worker limits against the database (phase 1A). Synthetic data only. No network: Turnstile and Supabase are mocked.
// The mock database counts a created order only when it returns ok, so the tests can check what reached the
// database and what was created, not just what the Worker answered.
// Run: node --test tests/worker/limits.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const mod = await import(path.join(here, '..', '..', 'worker', 'index.mjs'));
const worker = mod.default;
const { limitReset, limitPeek, ORDER_PHONE_RULE } = mod;

// Fake test values only. They are not real keys.
const SERVICE = 'svc-test-key-limits-61a0';
const TURNSTILE = 'ts-secret-test-limits-72b3';
const CLIENT_SECRET = 'store-secret-test-limits-83c4';
const SB = 'https://db.example.test';
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const HOUR = 60 * 60 * 1000;
const BAD_PRODUCT = 999;          // the mock database refuses any order that contains this product (as a stock or price check would)
const DB_ORDER_LIMIT = 'Too many orders from this number for now. Please wait a while or call the shop.';
const DB_TRACK_LIMIT = 'Too many tries for now. Please wait a few minutes and try again, or call the shop.';
const LIMITED_ORDER = 'Too many orders for now. Please wait a while, or call the shop.';
const LIMITED_TRACK = 'Too many tries for now. Please wait a few minutes and try again, or call the shop.';

let db;
let site;
let logged;
const realFetch = globalThis.fetch;

function install({ siteMode = 'pass' } = {}) {
  db = { calls: [], created: [], dbOrderLimit: false, dbTrackLimit: false };
  site = siteMode;
  limitReset();
  globalThis.fetch = async (input, init = {}) => {
    const u = String(input);
    if (u === SITEVERIFY) {
      if (site === 'throw') throw new Error('network down');
      return Response.json({ success: site === 'pass' });
    }
    const m = u.match(/^https:\/\/db\.example\.test\/rest\/v1\/rpc\/(\w+)$/);
    if (m) return dbRpc(m[1], init);
    throw new Error('unexpected outbound call in test: ' + u.split('?')[0]);
  };
}
function uninstall() { globalThis.fetch = realFetch; }

function dbRpc(name, init) {
  const args = JSON.parse(init.body);
  db.calls.push({ name, args });
  if (name === 'place_store_order_for_client') {
    if (db.dbOrderLimit) return Response.json({ code: 'P0001', message: DB_ORDER_LIMIT }, { status: 400 });
    if (args.p_items.some(it => it.product_id === BAD_PRODUCT)) {
      return Response.json({ code: 'P0001', message: 'This item is not in stock.' }, { status: 400 });
    }
    db.created.push({ phone: args.p_phone, key: args.p_client_key });
    return Response.json({ ok: true, ref: 'ORD-TEST-' + db.created.length });
  }
  if (name === 'track_store_order_for_client') {
    if (db.dbTrackLimit) return Response.json({ ok: false, limited: true, message: DB_TRACK_LIMIT });
    return Response.json({ ok: true, status: 'packed' });
  }
  return Response.json({ found: true, items: [] });
}

const ENV = {
  TURNSTILE_SECRET_KEY: TURNSTILE,
  TURNSTILE_SITE_KEY: 'site-public-1',
  SUPABASE_URL: SB,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE,
  STORE_CLIENT_KEY_SECRET: CLIENT_SECRET,
  ASSETS: { fetch: async () => new Response('asset', { status: 200 }) }
};

const addr = (n) => '203.0.113.' + n;
const orderReq = (a, { shop = 'ravi-kirana', phone = '9000000001', headers = {}, body = {} } = {}) => new Request('https://bizgrow.example/api/public/order', {
  method: 'POST',
  headers: Object.assign({ 'content-type': 'application/json', 'CF-Connecting-IP': a }, headers),
  body: JSON.stringify(Object.assign({ shop, name: 'Test Buyer', phone, note: '', items: [{ product_id: 1, qty: 1 }], turnstile_token: 'tok-ok' }, body))
});
const trackReq = (a, { shop = 'ravi-kirana', phone = '9000000001', headers = {}, body = {} } = {}) => new Request('https://bizgrow.example/api/public/track', {
  method: 'POST',
  headers: Object.assign({ 'content-type': 'application/json', 'CF-Connecting-IP': a }, headers),
  body: JSON.stringify(Object.assign({ shop, ref: 'ORD-TEST-1', phone, turnstile_token: 'tok-ok' }, body))
});

// ---------- Turnstile: no database call, and no limit is used up ----------

test('Turnstile refused: zero database calls and the phone quota is untouched', async () => {
  install({ siteMode: 'fail' });
  try {
    for (let i = 0; i < 8; i++) {
      const r = await worker.fetch(orderReq(addr(1), { body: { turnstile_token: 'bad' } }), ENV);
      assert.equal(r.status, 403);
    }
    assert.equal(db.calls.length, 0);
  } finally { uninstall(); }
  // Same run, now with a good check: the phone still has its full quota.
  install();
  try {
    for (let i = 0; i < 5; i++) assert.equal((await worker.fetch(orderReq(addr(2 + i)), ENV)).status, 200);
  } finally { uninstall(); }
});

// ---------- Tampering cannot reset a limit ----------

test('tamper: a new visitor code in the body, a header or the query each time does not reset the connection limit', async () => {
  install();
  try {
    for (let i = 0; i < 10; i++) {
      const forged = String(i).padStart(64, 'b');
      const r = await worker.fetch(orderReq(addr(20), {
        phone: '90000002' + i,
        body: { p_client_key: forged, visitor_key: forged },
        headers: { 'x-client-key': forged, 'x-forwarded-for': '198.51.100.' + i, 'user-agent': 'Browser/' + i }
      }), ENV);
      assert.equal(r.status, 200, 'order ' + i);
    }
    const before = db.calls.length;
    const r = await worker.fetch(orderReq(addr(20), { phone: '9000000299', headers: { 'x-client-key': 'c'.repeat(64) }, body: { p_client_key: 'd'.repeat(64) } }), ENV);
    assert.equal(r.status, 400);
    assert.equal(db.calls.length, before, 'refused before the database');
  } finally { uninstall(); }
});

test('tamper: the same limit holds on tracking when the body and headers change every time', async () => {
  install();
  try {
    for (let i = 0; i < 10; i++) {
      await worker.fetch(trackReq(addr(21), { body: { p_client_key: String(i).repeat(64) }, headers: { 'user-agent': 'UA-' + i } }), ENV);
    }
    const before = db.calls.length;
    const r = await worker.fetch(trackReq(addr(21), { headers: { 'x-client-key': 'e'.repeat(64) } }), ENV);
    assert.equal((await r.json()).limited, true);
    assert.equal(db.calls.length, before);
  } finally { uninstall(); }
});

// ---------- Failed attempts do not use up the victim's phone quota (Worker to database) ----------

test('failed attempts do not use the victim phone quota: 20 rejected orders on the number, then 5 real ones', async () => {
  install();
  try {
    // The attacker: 20 orders on the victim's number from 20 connections, each with an item the database refuses.
    for (let i = 0; i < 20; i++) {
      const r = await worker.fetch(orderReq(addr(40 + i), { phone: '9000000777', body: { items: [{ product_id: BAD_PRODUCT, qty: 1 }] } }), ENV);
      assert.equal(r.status, 400);
      assert.equal((await r.json()).error, 'This item is not in stock.');
    }
    assert.equal(db.calls.length, 20, 'each rejected attempt reached the database');
    assert.equal(db.created.length, 0, 'none was created');
    // The victim's own five orders still go through, from one connection.
    for (let i = 0; i < 5; i++) {
      const r = await worker.fetch(orderReq(addr(70), { phone: '9000000777' }), ENV);
      assert.equal(r.status, 200, 'victim order ' + (i + 1));
    }
    assert.equal(db.created.length, 5);
    // Then the sixth is refused by the Worker, with no database call.
    const before = db.calls.length;
    const r = await worker.fetch(orderReq(addr(71), { phone: '9000000777' }), ENV);
    assert.equal(r.status, 400);
    assert.equal(db.calls.length, before);
  } finally { uninstall(); }
});

test('database refuses the order limit: the Worker counts nothing and the reply is the stable limited shape', async () => {
  install();
  try {
    db.dbOrderLimit = true;
    const r = await worker.fetch(orderReq(addr(80), { phone: '9000000888' }), ENV);
    const body = await r.json();
    assert.equal(r.status, 400);
    assert.deepEqual(Object.keys(body).sort(), ['error', 'limited', 'ok']);
    assert.equal(body.error, LIMITED_ORDER);
    assert.equal(body.limited, true);
    db.dbOrderLimit = false;
    // Refused attempts did not count: the number still has its five.
    for (let i = 0; i < 5; i++) assert.equal((await worker.fetch(orderReq(addr(81 + i), { phone: '9000000888' }), ENV)).status, 200);
  } finally { uninstall(); }
});

// ---------- The victim-phone attack scenario ----------

test('victim-phone attack: rotating connections uses up the number for the hour, the victim waits, other numbers and other shops are not affected', async () => {
  install();
  try {
    // Five real orders on the victim's number from five connections, with different user agents each time.
    for (let i = 0; i < 5; i++) {
      assert.equal((await worker.fetch(orderReq(addr(90 + i), { phone: '9000000555', headers: { 'user-agent': 'Attacker-' + i } }), ENV)).status, 200);
    }
    // The victim's own order on that number is refused for now (documented trade-off: up to one hour).
    const victim = await worker.fetch(orderReq(addr(120), { phone: '9000000555' }), ENV);
    assert.equal(victim.status, 400);
    assert.equal((await victim.json()).limited, true);
    // Another number on the same shop is not affected.
    assert.equal((await worker.fetch(orderReq(addr(121), { phone: '9000000556' }), ENV)).status, 200);
    // The same number on another shop is not affected (the number's count is kept per shop).
    assert.equal((await worker.fetch(orderReq(addr(122), { phone: '9000000555', shop: 'tea-stall' }), ENV)).status, 200);
    // The number's window clears after an hour: checked with a later time, as the limit is a sliding window.
    const later = Date.now() + HOUR + 1000;
    assert.equal(limitPeek('order', ORDER_PHONE_RULE, await phoneKeyFor('ravi-kirana', '9000000555'), later), true);
  } finally { uninstall(); }
});

// The phone key the Worker uses (same HMAC as in the Worker), for the window check above.
async function phoneKeyFor(shop, phone) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(CLIENT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digits = String(phone).replace(/\D/g, '').slice(-10);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('phone|' + shop + '|' + digits));
  return Array.from(new Uint8Array(sig), b => b.toString(16).padStart(2, '0')).join('');
}

// ---------- Phone normalisation matches the database (last 10 digits) ----------

test('the same number written three ways shares one phone quota (last 10 digits)', async () => {
  install();
  try {
    const forms = ['9000000001', '09000000001', '+91 90000 00001', '+91-9000000001'];
    for (let i = 0; i < 5; i++) {
      assert.equal((await worker.fetch(orderReq(addr(130 + i), { phone: forms[i % forms.length] }), ENV)).status, 200, 'form ' + forms[i % forms.length]);
    }
    const before = db.calls.length;
    assert.equal((await worker.fetch(orderReq(addr(140), { phone: '9000000001' }), ENV)).status, 400);
    assert.equal(db.calls.length, before);
  } finally { uninstall(); }
});

// ---------- Tracking: every try that reaches the database counts against the phone ----------

test('tracking: the 11th try on one number within 15 minutes is limited, from any connection, with zero database calls', async () => {
  install();
  try {
    for (let i = 0; i < 10; i++) {
      const r = await worker.fetch(trackReq(addr(150 + i), { phone: '9000000600' }), ENV);
      assert.equal((await r.json()).ok, true, 'try ' + (i + 1));
    }
    assert.equal(db.calls.filter(c => c.name === 'track_store_order_for_client').length, 10);
    const before = db.calls.length;
    const r = await worker.fetch(trackReq(addr(170), { phone: '9000000600' }), ENV);
    const body = await r.json();
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(body).sort(), ['error', 'limited', 'ok']);
    assert.equal(body.error, LIMITED_TRACK);
    assert.equal(db.calls.length, before);
  } finally { uninstall(); }
});

test('database limited reply for tracking: the same stable shape, with no database key or text passed on', async () => {
  install();
  try {
    db.dbTrackLimit = true;
    const r = await worker.fetch(trackReq(addr(180), { phone: '9000000601' }), ENV);
    const body = await r.json();
    assert.equal(r.status, 200);
    assert.equal(body.limited, true);
    assert.equal(body.error, LIMITED_TRACK);
    assert.equal(Object.prototype.hasOwnProperty.call(body, 'message'), false);
  } finally { uninstall(); }
});

// ---------- Secrets stay out of every reply, header and log on the limit paths ----------

test('service role key and visitor secret never appear on the limit, database-error or success paths', async () => {
  install();
  logged = [];
  const origLog = console.log, origErr = console.error, origWarn = console.warn;
  console.log = (...a) => logged.push(a.join(' '));
  console.error = (...a) => logged.push(a.join(' '));
  console.warn = (...a) => logged.push(a.join(' '));
  const seen = [];
  try {
    for (let i = 0; i < 11; i++) {
      const r = await worker.fetch(orderReq(addr(190), { phone: '9000000700' + (i % 3) }), ENV);
      seen.push(await r.text(), [...r.headers].map(([k, v]) => k + ': ' + v).join('\n'));
    }
    db.dbOrderLimit = true;
    seen.push(await (await worker.fetch(orderReq(addr(191), { phone: '9000000701' }), ENV)).text());
    db.dbOrderLimit = false;
    seen.push(await (await worker.fetch(orderReq(addr(192), { body: { items: [{ product_id: BAD_PRODUCT, qty: 1 }] } }), ENV)).text());
    db.dbTrackLimit = true;
    seen.push(await (await worker.fetch(trackReq(addr(193)), ENV)).text());
    db.dbTrackLimit = false;
    const all = seen.join('\n') + '\n' + logged.join('\n') + '\n' + JSON.stringify(db.calls);
    for (const secret of [SERVICE, CLIENT_SECRET, TURNSTILE]) {
      assert.equal(all.indexOf(secret), -1, 'secret text found in output');
    }
    // The service role key reaches the database only in the request header, never in a reply or a log.
    assert.ok(db.calls.length > 0);
  } finally {
    console.log = origLog; console.error = origErr; console.warn = origWarn;
    uninstall();
  }
});
