// BizGrow v2 Worker (stage 8, stage 10). It serves the static site from ./v2 and answers these public store routes:
//   GET  /api/public/bot-check  tells the page whether the bot check is on, and the public site key.
//   POST /api/public/order      checks the Turnstile token, then places the order.
//   POST /api/public/track      checks the Turnstile token, then looks up an order's status (limited per connection).
// The secret key lives only in Cloudflare (Worker secret TURNSTILE_SECRET_KEY). It is never sent to the
// browser, never written to a file, and never echoed in a reply. With no secret, the order and track routes
// refuse with 503 (fail closed); the bot-check route still says enabled:false so the page knows.
// Stage 9: the database calls use the server key (Worker secret SUPABASE_SERVICE_KEY) when it is set.
// Until that secret is added, the public key (SUPABASE_ANON_KEY) is used, so nothing breaks.
// Stage 10 (supabase/patch-12.sql): orders and tracking are limited per connection. The Worker sends a one-way
// code made from the visitor's connection address and today's date. The address itself is never stored or sent.
// The Worker no longer falls back to the older order and track functions (they have no per-connection limit).
// If the newer ones are missing, the route refuses with 503 until supabase/run-all-pending.sql is run.
// With no connection address the route refuses too, because the limit could not apply.
// The server key is never sent to the browser, never logged, and never echoed in a reply.
//   GET  /api/billing/config, POST /api/billing/create-order, /verify, /webhook (worker/billing.mjs; payments).
// Voice (speech-to-text): the Worker secret SARVAM_API_KEY is used only here, on the server.
//   GET  /api/voice/config      says whether voice is on (the key is set) and the max recording length.
//   POST /api/voice/transcribe  takes one short recording, sends it to the speech service, returns the text.
//   Only a signed-in user may call it (401 otherwise, checked before the body is read). Limits: 1 MB per
//   recording (counted while reading), 20 requests per minute per user (shared count in the database, patch-18;
//   refused when that count cannot be checked), 20 second timeout. When voice is off or a call fails, the page uses its own
//   browser recognition instead. Only product names are sent as hints; customer names never are.

import { handleBilling, signedInUser } from './billing.mjs';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const NO_STORE = { 'content-type': 'application/json', 'cache-control': 'no-store' };
const GENERIC_ERROR = 'Something went wrong. Please try again.';

const SARVAM_URL = 'https://api.sarvam.ai/speech-to-text';
const SARVAM_MODEL = 'saaras:v4';
const VOICE_MAX_BYTES = 1024 * 1024;
const VOICE_BODY_MAX = VOICE_MAX_BYTES + 64 * 1024;   // the clip plus the form wrapper
const VOICE_MAX_SECONDS = 25;
const VOICE_LANGS = ['unknown', 'hi-IN', 'en-IN', 'mr-IN', 'gu-IN'];
const VOICE_RATE_MAX = 20;
const VOICE_RATE_WINDOW_MS = 60000;
const VOICE_TIMEOUT_MS = 20000;
const VOICE_FAILED = 'Voice typing did not work this time. Please try again or type it.';

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

function txt(v) { return v == null ? (v === null ? null : '') : String(v); }

function secretOn(env) {
  return typeof env.TURNSTILE_SECRET_KEY === 'string' && env.TURNSTILE_SECRET_KEY.trim() !== '';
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

// The key the Worker uses to call the database: the server key when set, else the public key.
function serverKey(env) {
  const svc = typeof env.SUPABASE_SERVICE_KEY === 'string' ? env.SUPABASE_SERVICE_KEY.trim() : '';
  if (svc) return svc;
  return String(env.SUPABASE_ANON_KEY || '').trim();
}

function botCheckInfo(env) {
  const on = secretOn(env);
  return { enabled: on, siteKey: on ? String(env.TURNSTILE_SITE_KEY || '') : '' };
}

// One-way code for this connection and today (UTC): SHA-256 of "address|date", in hex.
// The address is read, hashed, and dropped here. It is never stored, logged, or sent to the database.
async function clientKey(request) {
  const ip = request.headers.get('CF-Connecting-IP') || '';
  if (!ip) return null;
  const day = new Date().toISOString().slice(0, 10);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip + '|' + day));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

// Calls one database function. Returns { res, data }; data is the parsed reply or null.
async function callRpc(env, name, args) {
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = serverKey(env);
  const res = await fetch(base + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json' },
    body: JSON.stringify(args)
  });
  const data = await res.json().catch(() => null);
  return { res, data };
}

// True when the database says the function does not exist yet (before patch-12 is run).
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

// Fail closed: with no bot-check secret, the public order and track routes refuse (they never run unchecked).
// Returns a reply to send, or null when the bot check is set up.
const PAUSED = 'Ordering and tracking are paused for a moment. Please try again later.';
function refuseWithoutBotCheck(env) {
  if (secretOn(env)) return null;
  console.error('public routes refused: TURNSTILE_SECRET_KEY is not set');
  return json(503, { ok: false, code: 'bot_check_off', error: PAUSED });
}

// The visitor code for the per-connection limit. With no connection address there is no code, and the limit
// would be skipped, so the route refuses instead (fail closed). Cloudflare always sends the address.
async function visitorKeyOr503(request) {
  const key = await clientKey(request);
  if (key) return { key };
  console.error('public routes refused: no connection address on request');
  return { reply: json(503, { ok: false, code: 'unavailable', error: PAUSED }) };
}

// The bot check for a public route. Returns null when it passed, or the reply to send. Used by order and track,
// so a tracking try needs a fresh check token too (the shop-wide tracking cap cannot be spent by plain requests).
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

// In-Worker limit per visitor, the same numbers the database uses (patch-12 and patch-13): 10 orders an hour,
// 10 tracking tries per 15 minutes. Needs no dashboard rule. Each Worker instance keeps its own count, so this
// is a first line that spares the database; the database keeps the shared count across instances.
const LIMITS = {
  order: { max: 10, windowMs: 60 * 60 * 1000 },
  track: { max: 10, windowMs: 15 * 60 * 1000 }
};
const hits = new Map();
const KEEP_MS = 60 * 60 * 1000;
export function limitAllow(route, key, now) {
  const rule = LIMITS[route];
  if (!rule || !key) return false;
  const k = route + ':' + key;
  const cutoff = now - rule.windowMs;
  const list = (hits.get(k) || []).filter(t => t > cutoff);
  const allowed = list.length < rule.max;
  if (allowed) list.push(now);
  hits.set(k, list);
  if (hits.size > 5000) {
    for (const [kk, v] of hits) { if (!v.length || v[v.length - 1] < now - KEEP_MS) hits.delete(kk); }
  }
  return allowed;
}
export function limitReset() { hits.clear(); }

async function placeOrder(request, env) {
  const off = refuseWithoutBotCheck(env);
  if (off) return off;
  let body;
  try { body = await request.json(); } catch (e) { body = null; }
  if (!body || typeof body !== 'object') return json(400, { ok: false, error: 'Please check the details and try again.' });

  const token = typeof body.turnstile_token === 'string' ? body.turnstile_token : '';
  const gate = await botGate(request, env, token);
  if (gate) return gate;

  const visitor = await visitorKeyOr503(request);
  if (visitor.reply) return visitor.reply;
  if (!limitAllow('order', visitor.key, Date.now())) {
    return json(400, { ok: false, error: 'Too many orders from you for now. Please wait a while, or call the shop.' });
  }
  const args = {
    p_slug: txt(body.shop), p_name: txt(body.name), p_phone: txt(body.phone), p_note: txt(body.note),
    p_items: Array.isArray(body.items) ? body.items : []
  };
  let r;
  try {
    r = await callRpc(env, 'place_store_order_for_client', Object.assign({}, args, { p_client_key: visitor.key }));
  } catch (e) {
    return json(503, { ok: false, error: GENERIC_ERROR });
  }
  // No fallback to the older function: it has no per-connection limit. If the newer one is missing, refuse.
  if (missingFunction(r)) {
    console.error('place_store_order_for_client is missing: run supabase/run-all-pending.sql');
    return json(503, { ok: false, code: 'unavailable', error: PAUSED });
  }
  if (!r.res.ok) return json(400, { ok: false, error: dbError(r) });
  return json(200, r.data || { ok: false, error: GENERIC_ERROR });
}

async function trackOrder(request, env) {
  const off = refuseWithoutBotCheck(env);
  if (off) return off;
  let body;
  try { body = await request.json(); } catch (e) { body = null; }
  if (!body || typeof body !== 'object') return json(400, { ok: false, error: 'Please check the details and try again.' });

  const token = typeof body.turnstile_token === 'string' ? body.turnstile_token : '';
  const gate = await botGate(request, env, token);
  if (gate) return gate;

  const visitor = await visitorKeyOr503(request);
  if (visitor.reply) return visitor.reply;
  if (!limitAllow('track', visitor.key, Date.now())) {
    return json(200, { ok: false, limited: true, error: 'Too many tries for now. Please wait a few minutes and try again, or call the shop.' });
  }
  const args = { p_slug: txt(body.shop), p_ref: txt(body.ref), p_phone: txt(body.phone) };
  let r;
  try {
    r = await callRpc(env, 'track_store_order_for_client', Object.assign({}, args, { p_client_key: visitor.key }));
  } catch (e) {
    return json(503, { ok: false, error: GENERIC_ERROR });
  }
  // No fallback to the older function: it has no per-connection limit. If the newer one is missing, refuse.
  if (missingFunction(r)) {
    console.error('track_store_order_for_client is missing: run supabase/run-all-pending.sql');
    return json(503, { ok: false, code: 'unavailable', error: PAUSED });
  }
  if (!r.res.ok) return json(400, { ok: false, error: dbError(r) });
  return json(200, r.data || { ok: false, error: GENERIC_ERROR });
}

function voiceKeyOn(env) {
  return typeof env.SARVAM_API_KEY === 'string' && env.SARVAM_API_KEY.trim() !== '';
}

// Counts voice tries per signed-in user in the database, so every Worker instance shares one count (patch-18).
// The call runs with the user's own session token (not the server key), so the database sees that user only.
// Returns 'ok', 'limited', or 'down' when the count cannot be checked (the call is then refused: fail closed).
async function voiceRateOk(env, token) {
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  let r = null;
  try {
    const res = await fetch(base + '/rest/v1/rpc/voice_take', {
      method: 'POST',
      headers: {
        apikey: String(env.SUPABASE_ANON_KEY || '').trim(),
        authorization: 'Bearer ' + token,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ p_max: VOICE_RATE_MAX, p_window_seconds: Math.round(VOICE_RATE_WINDOW_MS / 1000) })
    });
    const data = await res.json().catch(() => null);
    r = { res, data };
  } catch (e) { r = null; }
  if (!r || r.res.status >= 400 || !r.data || typeof r.data !== 'object') return 'down';
  return r.data.ok === true ? 'ok' : 'limited';
}

function bearerToken(request) {
  return (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
}

// Reads the whole body but stops as soon as it passes the limit, so a request with no length header cannot fill memory.
// Returns null when the limit is passed.
async function readBodyCapped(request, limit) {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const parts = [];
  let total = 0;
  for (;;) {
    const got = await reader.read();
    if (got.done) break;
    total += got.value.byteLength;
    if (total > limit) { await reader.cancel().catch(() => {}); return null; }
    parts.push(got.value);
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.byteLength; }
  return all;
}

// Product-name hints only: plain text, up to 50 terms of up to 64 characters each.
function voiceTerms(v) {
  if (typeof v !== 'string' || !v) return [];
  let arr;
  try { arr = JSON.parse(v); } catch (e) { return []; }
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const t of arr) {
    if (typeof t !== 'string') continue;
    const s = t.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 64);
    if (s && out.indexOf(s) < 0) out.push(s);
    if (out.length >= 50) break;
  }
  return out;
}

async function transcribeVoice(request, env) {
  if (!voiceKeyOn(env)) return json(503, { ok: false, code: 'voice_off', error: VOICE_FAILED });
  // Only a signed-in user may use the speech service. This is checked before the body is read.
  const userId = await signedInUser(request, env);
  if (!userId) return json(401, { ok: false, code: 'login', error: 'Please log in again and try again.' });
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > VOICE_BODY_MAX) {
    return json(413, { ok: false, code: 'too_big', error: 'That recording is too long. Please try a shorter one.' });
  }
  const rate = await voiceRateOk(env, bearerToken(request));
  if (rate === 'down') return json(503, { ok: false, code: 'failed', error: VOICE_FAILED });
  if (rate === 'limited') {
    return json(429, { ok: false, code: 'rate_limited', error: 'Too many voice tries. Wait a minute and try again.' });
  }

  // Counted while reading, so a missing or false length header cannot get past the limit.
  let bytes;
  try { bytes = await readBodyCapped(request, VOICE_BODY_MAX); } catch (e) { bytes = undefined; }
  if (bytes === null) {
    return json(413, { ok: false, code: 'too_big', error: 'That recording is too long. Please try a shorter one.' });
  }
  if (!bytes) return json(400, { ok: false, code: 'bad_request', error: 'Please try again.' });
  let form;
  try {
    form = await new Response(bytes, { headers: { 'content-type': request.headers.get('content-type') || '' } }).formData();
  } catch (e) { form = null; }
  if (!form) return json(400, { ok: false, code: 'bad_request', error: 'Please try again.' });
  const audio = form.get('audio');
  if (!audio || typeof audio === 'string' || !(audio.size > 0)) {
    return json(400, { ok: false, code: 'no_audio', error: 'No sound was recorded. Please try again.' });
  }
  if (audio.size > VOICE_MAX_BYTES) {
    return json(413, { ok: false, code: 'too_big', error: 'That recording is too long. Please try a shorter one.' });
  }
  const lang = typeof form.get('language') === 'string' ? form.get('language') : 'unknown';
  if (VOICE_LANGS.indexOf(lang) < 0) return json(400, { ok: false, code: 'bad_language', error: 'Please try again.' });

  const out = new FormData();
  const name = typeof audio.name === 'string' && audio.name ? audio.name : 'speech.webm';
  out.append('file', audio, name);
  out.append('model', SARVAM_MODEL);
  out.append('mode', 'transcribe');
  out.append('language_code', lang);
  const terms = voiceTerms(form.get('keyterms'));
  if (terms.length) out.append('keyterms', JSON.stringify(terms));

  let res;
  try {
    res = await fetch(SARVAM_URL, {
      method: 'POST',
      headers: { 'api-subscription-key': env.SARVAM_API_KEY.trim() },
      body: out,
      signal: AbortSignal.timeout(VOICE_TIMEOUT_MS)
    });
  } catch (e) {
    return json(503, { ok: false, code: 'failed', error: VOICE_FAILED });
  }
  if (!res.ok) return json(503, { ok: false, code: 'failed', error: VOICE_FAILED });
  const data = await res.json().catch(() => null);
  const transcript = data && typeof data.transcript === 'string' ? data.transcript.trim().slice(0, 500) : '';
  if (!transcript) return json(200, { ok: false, code: 'empty', error: 'I did not hear anything. Please try again.' });
  const got = data && typeof data.language_code === 'string' ? data.language_code.slice(0, 12) : lang;
  return json(200, { ok: true, transcript, language_code: got });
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/voice/config') {
      if (request.method !== 'GET') return json(405, { error: 'Use GET' });
      return json(200, { enabled: voiceKeyOn(env), maxSeconds: VOICE_MAX_SECONDS });
    }
    if (url.pathname === '/api/voice/transcribe') {
      if (request.method !== 'POST') return json(405, { ok: false, error: 'Use POST' });
      return transcribeVoice(request, env);
    }
    if (url.pathname === '/api/public/bot-check') {
      if (request.method !== 'GET') return json(405, { error: 'Use GET' });
      return json(200, botCheckInfo(env));
    }
    if (url.pathname === '/api/public/order') {
      if (request.method !== 'POST') return json(405, { ok: false, error: 'Use POST' });
      return placeOrder(request, env);
    }
    if (url.pathname === '/api/public/track') {
      if (request.method !== 'POST') return json(405, { ok: false, error: 'Use POST' });
      return trackOrder(request, env);
    }
    if (url.pathname.indexOf('/api/billing/') === 0) {
      const billed = await handleBilling(request, env, url.pathname);
      if (billed) return billed;
    }
    if (url.pathname.indexOf('/api/') === 0) return json(404, { error: 'Not found' });
    return serveStatic(request, env, url);
  }
};
