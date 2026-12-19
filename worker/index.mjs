// BizGrow v2 Worker. It serves the static site from ./v2 and answers these routes:
//   GET  /api/public/store?shop=...  the shop's catalogue (through the Worker, never straight from the browser).
//   GET  /api/public/bot-check       tells the page whether the bot check is on, and the public site key.
//   POST /api/public/order           validates the shape and size, checks Turnstile, applies the Worker limits, then places the order.
//   POST /api/public/track           the same order of checks, then looks up an order's status.
//   POST /api/csp-report             receives browser CSP reports (counts only; see worker/headers.mjs).
// Every reply goes through worker/headers.mjs (security headers, only when SECURITY_HEADERS_MODE is report-only).
//
// Secrets (Cloudflare Worker secrets, never in this file, never sent to the browser, never logged or echoed):
//   TURNSTILE_SECRET_KEY        bot check. Without it the order and track routes refuse (503, fail closed).
//   SUPABASE_SERVICE_ROLE_KEY   the database key the Worker uses for the store functions. Without it the store
//                               routes refuse with a plain 503 (fail closed).
//   STORE_CLIENT_KEY_SECRET     key for the one-way visitor code and phone code (HMAC-SHA256). Without it the
//                               store routes refuse with a plain 503 (fail closed).
// The browser never supplies the visitor code. The Worker creates it from the connection address and a coarse
// user-agent hash, and ignores any code, header or field the browser sends for that purpose.
// The public key (SUPABASE_ANON_KEY) is only used by the browser. The Worker does not use it.
import { applySecurityHeaders, cspReport, CSP_REPORT_PATH } from './headers.mjs';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const NO_STORE = { 'content-type': 'application/json', 'cache-control': 'no-store' };
const GENERIC_ERROR = 'Something went wrong. Please try again.';
const CHECK_DETAILS = 'Please check the details and try again.';
const PAUSED = 'Ordering and tracking are paused for a moment. Please try again later.';
const MAX_BODY_BYTES = 8 * 1024;
const MAX_ITEMS = 50;

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}
// Plain 503 for a missing server secret. It names nothing and says nothing about the setup.
function plain503() {
  return new Response('Service unavailable', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}

function txt(v) { return v == null ? '' : String(v); }
function isStr(v, max) { return typeof v === 'string' && v.length <= max; }
function optStr(v, max) { return v === undefined || v === null || isStr(v, max); }

function secretOn(env) {
  return typeof env.TURNSTILE_SECRET_KEY === 'string' && env.TURNSTILE_SECRET_KEY.trim() !== '';
}
function serviceKey(env) {
  return typeof env.SUPABASE_SERVICE_ROLE_KEY === 'string' ? env.SUPABASE_SERVICE_ROLE_KEY.trim() : '';
}
function clientSecret(env) {
  return typeof env.STORE_CLIENT_KEY_SECRET === 'string' ? env.STORE_CLIENT_KEY_SECRET.trim() : '';
}

// Returns true (passed), false (refused), or 'unreachable' (could not ask Cloudflare).
async function verifyTurnstile(env, token, ip) {
  if (!token) return false;
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET_KEY.trim());
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  let res;
  try { res = await fetch(SITEVERIFY_URL, { method: 'POST', body: form }); } catch (e) { return 'unreachable'; }
  if (res.status >= 500) return 'unreachable';
  const out = await res.json().catch(() => null);
  if (!out || typeof out.success !== 'boolean') return 'unreachable';
  return out.success === true;
}

function botCheckInfo(env) {
  const on = secretOn(env);
  return { enabled: on, siteKey: on ? String(env.TURNSTILE_SITE_KEY || '') : '' };
}

// Hex text of a byte buffer.
function hex(buf) { return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join(''); }
const enc = new TextEncoder();
async function sha256Hex(s) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(s))); }
async function hmacHex(secret, message) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(message)));
}

// The user agent without its version numbers, so a browser update keeps the same code.
function coarseUa(ua) {
  return String(ua || '').replace(/[0-9._]+/g, '').trim().toLowerCase().slice(0, 300);
}

// The visitor's codes, made here and never taken from the browser:
//   key   the code the database limit uses (HMAC of the connection address and a coarse user-agent hash), 64 hex.
//   ipKey the same idea for the Worker's own limit (HMAC of the connection address only).
// The address is read, hashed and dropped here. It is never stored in plain form, logged, or sent to the database.
async function visitorOf(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || '';
  if (!ip) return null;
  const secret = clientSecret(env);
  const uaHash = await sha256Hex(coarseUa(request.headers.get('user-agent')));
  return {
    key: await hmacHex(secret, 'visitor|' + ip + '|' + uaHash),
    ipKey: await hmacHex(secret, 'ip|' + ip)
  };
}

// The phone digits the database keys on: the last 10 digits, so a leading 0, +91 or spaces give the same number.
// Matches phase1a/db/INTERFACE.md (phone normalisation).
function phoneDigits(phone) {
  return String(phone || '').replace(/\D/g, '').slice(-10);
}
// Phone code for the Worker's per-phone limit: the shop and the phone digits, HMAC-ed. Never sent anywhere.
// A phone with no digits shares one bucket per shop; the database rejects such a phone anyway.
async function phoneKey(env, shop, phone) {
  return hmacHex(clientSecret(env), 'phone|' + shop + '|' + phoneDigits(phone));
}

// Calls one database function with the server key. Returns { res, data }; data is the parsed reply or null.
async function callRpc(env, name, args) {
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = serviceKey(env);
  const res = await fetch(base + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json' },
    body: JSON.stringify(args)
  });
  const data = await res.json().catch(() => null);
  return { res, data };
}

// True when the database says the function does not exist (or is not allowed for the server key).
function missingFunction(r) {
  if (r.res.status === 404) return true;
  return !!(r.data && r.data.code === 'PGRST202');
}

// Plain messages raised by the database come through; anything else gets a generic reply.
function dbError(r) {
  const code = r.data && r.data.code ? String(r.data.code) : '';
  if ((code === 'P0001' || code === '22023') && r.data.message) return String(r.data.message);
  return GENERIC_ERROR;
}

// Fail closed, bot check: with no Turnstile secret, the order and track routes refuse (they never run unchecked).
function refuseWithoutBotCheck(env) {
  if (secretOn(env)) return null;
  console.error('public routes refused: TURNSTILE_SECRET_KEY is not set');
  return json(503, { ok: false, code: 'bot_check_off', error: PAUSED });
}

// Fail closed, store secrets: the server key and the visitor-code secret must both be set.
// Logs the names of missing secrets only.
function refuseWithoutStoreSecrets(env) {
  const missing = [];
  if (!serviceKey(env)) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!clientSecret(env)) missing.push('STORE_CLIENT_KEY_SECRET');
  if (!missing.length) return null;
  console.error('store route refused: not set: ' + missing.join(', '));
  return plain503();
}

// The bot check for a public route. Returns null when it passed, or the reply to send.
async function botGate(request, env, token) {
  const passed = await verifyTurnstile(env, token, request.headers.get('CF-Connecting-IP'));
  if (passed === 'unreachable') {
    return json(503, { ok: false, code: 'bot_check', error: 'The security check could not be reached. Please try again.' });
  }
  if (!passed) {
    return json(403, { ok: false, code: 'bot_check', error: 'Please complete the security check and try again.' });
  }
  return null;
}

// The Worker's own limits. Each Worker instance keeps its own counts in memory, so they are a first line only.
// The database keeps the shared counts (migration p1a-05) and is the authority; see docs/phase1a/WORKER-INTERFACE.md.
// Scopes. Every key is built here from the connection address, the shop slug and the phone digits, never from the browser:
//   ipshop  the connection address (HMAC of the address only, no user agent) within one shop
//   ip      the same connection address across all shops
//   shop    the shop slug
//   phone   the shop and the last 10 phone digits (HMAC)
// The user agent is not part of any Worker key: the browser controls it, so changing it would reset a limit.
const HOUR = 60 * 60 * 1000;
const QUARTER = 15 * 60 * 1000;
export const RULES = {
  order: [
    { scope: 'ipshop', max: 10, windowMs: HOUR },
    { scope: 'ip', max: 30, windowMs: HOUR },
    { scope: 'shop', max: 300, windowMs: HOUR }
  ],
  track: [
    { scope: 'ipshop', max: 10, windowMs: QUARTER },
    { scope: 'ip', max: 60, windowMs: QUARTER },
    { scope: 'shop', max: 300, windowMs: QUARTER },
    { scope: 'phone', max: 10, windowMs: QUARTER }
  ],
  catalogue: [
    { scope: 'ip', max: 600, windowMs: HOUR }
  ]
};
// The order phone rule is different: it is only looked at before the database call and counted after the database
// has created the order. A refused or failed attempt does not use up the number's quota (same as the database).
export const ORDER_PHONE_RULE = { scope: 'phone', max: 5, windowMs: HOUR };
const hits = new Map();
const KEEP_MS = HOUR;

function sweep(now) {
  for (const [k, v] of hits) { if (!v.length || v[v.length - 1] < now - KEEP_MS) hits.delete(k); }
}

function inWindow(k, windowMs, now) {
  return (hits.get(k) || []).filter(t => t > now - windowMs);
}

// Checks every rule for the route. If all allow it, the attempt is counted in all of them. If any refuses, nothing counts.
function checkRules(route, rules, keys, now) {
  if (!rules || !rules.length) return false;
  const plan = [];
  for (const rule of rules) {
    const key = keys[rule.scope];
    if (!key) return false;
    const k = route + ':' + rule.scope + ':' + key;
    const list = inWindow(k, rule.windowMs, now);
    if (list.length >= rule.max) return false;
    plan.push({ k, list });
  }
  for (const p of plan) { p.list.push(now); hits.set(p.k, p.list); }
  if (hits.size > 5000) sweep(now);
  return true;
}

// Looks at one rule without counting. True while the key is under the rule's maximum.
export function limitPeek(route, rule, key, now) {
  if (!key) return false;
  return inWindow(route + ':' + rule.scope + ':' + key, rule.windowMs, now).length < rule.max;
}
// Counts one attempt against one rule (used after the database has created the order).
export function limitCount(route, rule, key, now) {
  if (!key) return;
  const k = route + ':' + rule.scope + ':' + key;
  const list = inWindow(k, rule.windowMs, now);
  list.push(now);
  hits.set(k, list);
  if (hits.size > 5000) sweep(now);
}
// Full limit for a route: every scope the route has. keys = { ipshop, ip, shop, phone } as the route needs them.
export function limitCheck(route, keys, now) {
  return checkRules(route, RULES[route], keys || {}, now);
}
export function limitReset() { hits.clear(); }

// Shape and size checks, before any other work. Returns true when the body is acceptable.
// Name, phone and shop may be absent here: the database then gives its own plain message for them.
function orderShapeOk(b) {
  if (!optStr(b.shop, 80) || !optStr(b.name, 60) || !optStr(b.phone, 20)) return false;
  if (!optStr(b.note, 300) || !optStr(b.turnstile_token, 2048)) return false;
  if (!Array.isArray(b.items) || b.items.length > MAX_ITEMS) return false;
  return b.items.every(it => {
    if (!it || typeof it !== 'object' || Array.isArray(it)) return false;
    const id = it.product_id !== undefined ? it.product_id : it.id;
    const idOk = (typeof id === 'string' && id.length > 0 && id.length <= 40) || (typeof id === 'number' && Number.isFinite(id));
    return idOk && Number.isInteger(it.qty) && it.qty >= 1 && it.qty <= 999;
  });
}
function trackShapeOk(b) {
  return optStr(b.shop, 80) && optStr(b.ref, 12) && optStr(b.phone, 20) && optStr(b.turnstile_token, 2048);
}

// Reads the request body up to a limit. Returns the text, or null when it is too big.
async function readBounded(request, max) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { try { await reader.cancel(); } catch (e) { /* already closed */ } return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return new TextDecoder().decode(out);
}

async function readObject(request) {
  const text = await readBounded(request, MAX_BODY_BYTES);
  if (text === null) return { tooBig: true };
  let body;
  try { body = JSON.parse(text); } catch (e) { return { bad: true }; }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { bad: true };
  return { body };
}

// The Worker's limit keys for a visitor and shop. Built from the connection address only (see RULES).
function visitorKeys(visitor, shop) {
  return { ipshop: visitor.ipKey + '|' + shop, ip: visitor.ipKey, shop };
}
// One stable reply for each limited case, whether the Worker or the database refused. The browser reads limited.
const LIMITED_ORDER = 'Too many orders for now. Please wait a while, or call the shop.';
const LIMITED_TRACK = 'Too many tries for now. Please wait a few minutes and try again, or call the shop.';
function limitedOrder() { return json(400, { ok: false, limited: true, error: LIMITED_ORDER }); }
function limitedTrack() { return json(200, { ok: false, limited: true, error: LIMITED_TRACK }); }
// The database raises the order limit as P0001 with a message that starts "Too many orders from".
function isDbOrderLimit(r) {
  const msg = r.data && typeof r.data.message === 'string' ? r.data.message : '';
  return !r.res.ok && !!(r.data && r.data.code === 'P0001') && msg.indexOf('Too many orders from ') === 0;
}

// Only the fields the database needs. Anything else the browser sends (a price, a client key) is dropped here.
function orderItems(items) {
  return items.map(it => ({
    product_id: it.product_id !== undefined ? it.product_id : it.id,
    qty: it.qty
  }));
}

async function placeOrder(request, env) {
  const off = refuseWithoutBotCheck(env);
  if (off) return off;
  const noStore = refuseWithoutStoreSecrets(env);
  if (noStore) return noStore;
  if (request.method !== 'POST') return json(405, { ok: false, error: 'Use POST' });

  const read = await readObject(request);
  if (read.tooBig) return json(413, { ok: false, error: CHECK_DETAILS });
  if (read.bad || !orderShapeOk(read.body)) return json(400, { ok: false, error: CHECK_DETAILS });
  const body = read.body;

  const gate = await botGate(request, env, body.turnstile_token || '');
  if (gate) return gate;

  const visitor = await visitorOf(request, env);
  if (!visitor) {
    console.error('public routes refused: no connection address on request');
    return json(503, { ok: false, code: 'unavailable', error: PAUSED });
  }
  const shop = txt(body.shop);
  const phone = await phoneKey(env, shop, body.phone);
  const now = Date.now();
  // Connection and shop limits count this attempt. The phone is only looked at here (see ORDER_PHONE_RULE).
  if (!limitCheck('order', visitorKeys(visitor, shop), now) || !limitPeek('order', ORDER_PHONE_RULE, phone, now)) {
    return limitedOrder();
  }
  const args = {
    p_slug: shop, p_name: txt(body.name), p_phone: txt(body.phone), p_note: txt(body.note),
    p_items: orderItems(body.items), p_client_key: visitor.key
  };
  let r;
  try {
    r = await callRpc(env, 'place_store_order_for_client', args);
  } catch (e) {
    return json(503, { ok: false, error: GENERIC_ERROR });
  }
  // No fallback to the older function: it has no per-connection limit. If the newer one is missing, refuse.
  if (missingFunction(r)) {
    console.error('place_store_order_for_client is missing or not allowed: check supabase run order');
    return json(503, { ok: false, code: 'unavailable', error: PAUSED });
  }
  if (isDbOrderLimit(r)) return limitedOrder();
  if (!r.res.ok) return json(400, { ok: false, error: dbError(r) });
  // Only a created order uses up the number's quota. The database's own message and reply are not passed on.
  if (r.data && r.data.ok === true) limitCount('order', ORDER_PHONE_RULE, phone, Date.now());
  return json(200, r.data || { ok: false, error: GENERIC_ERROR });
}

async function trackOrder(request, env) {
  const off = refuseWithoutBotCheck(env);
  if (off) return off;
  const noStore = refuseWithoutStoreSecrets(env);
  if (noStore) return noStore;
  if (request.method !== 'POST') return json(405, { ok: false, error: 'Use POST' });

  const read = await readObject(request);
  if (read.tooBig) return json(413, { ok: false, error: CHECK_DETAILS });
  if (read.bad || !trackShapeOk(read.body)) return json(400, { ok: false, error: CHECK_DETAILS });
  const body = read.body;

  const gate = await botGate(request, env, body.turnstile_token || '');
  if (gate) return gate;

  const visitor = await visitorOf(request, env);
  if (!visitor) {
    console.error('public routes refused: no connection address on request');
    return json(503, { ok: false, code: 'unavailable', error: PAUSED });
  }
  const shop = txt(body.shop);
  // Every try that gets this far counts against the phone, as the database counts every try it sees.
  const keys = Object.assign(visitorKeys(visitor, shop), { phone: await phoneKey(env, shop, body.phone) });
  if (!limitCheck('track', keys, Date.now())) return limitedTrack();
  const args = { p_slug: shop, p_ref: txt(body.ref), p_phone: txt(body.phone), p_client_key: visitor.key };
  let r;
  try {
    r = await callRpc(env, 'track_store_order_for_client', args);
  } catch (e) {
    return json(503, { ok: false, error: GENERIC_ERROR });
  }
  if (missingFunction(r)) {
    console.error('track_store_order_for_client is missing or not allowed: check supabase run order');
    return json(503, { ok: false, code: 'unavailable', error: PAUSED });
  }
  // The database's limited reply (its own key name and text) is mapped to the one shape the browser reads.
  if (r.res.ok && r.data && r.data.limited === true) return limitedTrack();
  if (!r.res.ok) return json(400, { ok: false, error: dbError(r) });
  return json(200, r.data || { ok: false, error: GENERIC_ERROR });
}

// The shop's catalogue. No bot check (it is a read, and the shop page needs it on load); a generous
// per-connection limit only. Only the store functions the server key may call are used.
async function catalogue(request, env, url) {
  const noStore = refuseWithoutStoreSecrets(env);
  if (noStore) return noStore;
  if (request.method !== 'GET') return json(405, { error: 'Use GET' });
  const shop = url.searchParams.get('shop') || '';
  if (!isStr(shop, 80)) return json(400, { error: CHECK_DETAILS });
  const visitor = await visitorOf(request, env);
  if (!visitor) return json(503, { error: PAUSED });
  if (!limitCheck('catalogue', { ip: visitor.ipKey }, Date.now())) return json(429, { error: 'Too many requests. Please wait a while.' });
  let r;
  try {
    r = await callRpc(env, 'public_store_catalogue', { p_slug: shop });
  } catch (e) {
    return json(503, { error: GENERIC_ERROR });
  }
  if (missingFunction(r)) return json(503, { error: PAUSED });
  if (!r.res.ok) return json(400, { error: dbError(r) });
  return json(200, r.data || { found: false, items: [] });
}

// Static site (SEO): cache headers per kind of file, and noindex for the store pages (?shop=), the demo (?demo=),
// the single-file build (/dist/) and the 404 page. Unknown GET or HEAD addresses get /404.html with status 404.
const NOINDEX = 'noindex, nofollow';
function cacheFor(p) {
  if (/\.(png|jpe?g|webp|svg|ico|woff2?)$/i.test(p)) return 'public, max-age=86400';
  if (p.indexOf('/assets/') === 0) return 'public, max-age=3600, must-revalidate';
  if (/\.(txt|xml)$/i.test(p)) return 'public, max-age=3600';
  return 'no-cache';   // HTML and the app shell: the browser checks with the server each time
}
const NOT_FOUND_HTML = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found | BizGrow</title><h1>Page not found</h1><p><a href="/">Go to the BizGrow home page</a></p>';
async function serveStatic(request, env, url) {
  let res = await env.ASSETS.fetch(request);
  let status = res.status;
  if (res.status === 404 && (request.method === 'GET' || request.method === 'HEAD')) {
    // The 404 page is served under /404 (the .html name redirects), so try both, then a minimal page.
    let page = null;
    for (const f of ['/404.html', '/404']) {
      const r = await env.ASSETS.fetch(new Request(new URL(f, url), { method: 'GET' }));
      if (r.status === 200) { page = r; break; }
    }
    res = page || new Response(NOT_FOUND_HTML, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
    status = 404;
  }
  const h = new Headers(res.headers);
  h.set('cache-control', cacheFor(url.pathname));
  const p = url.pathname;
  if (url.searchParams.has('shop') || url.searchParams.has('demo') || p.indexOf('/dist/') === 0 || p === '/404.html' || status === 404) {
    h.set('x-robots-tag', NOINDEX);
  }
  return new Response(res.body, { status, headers: h });
}

async function route(request, env) {
  const url = new URL(request.url);
  const p = url.pathname;
  if (p === CSP_REPORT_PATH) return cspReport(request);
  if (p === '/api/public/bot-check') {
    if (request.method !== 'GET') return json(405, { error: 'Use GET' });
    return json(200, botCheckInfo(env));
  }
  if (p === '/api/public/store') return catalogue(request, env, url);
  if (p === '/api/public/order') return placeOrder(request, env);
  if (p === '/api/public/track') return trackOrder(request, env);
  if (p.indexOf('/api/') === 0) return json(404, { error: 'Not found' });
  return serveStatic(request, env, url);
}

export default {
  async fetch(request, env) {
    const res = await route(request, env);
    return applySecurityHeaders(res, env);
  }
};
