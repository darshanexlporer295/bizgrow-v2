// Security headers and the CSP report endpoint (phase 1A). No network.
// Run: node --test tests/worker/headers.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const mod = await import(path.join(here, '..', '..', 'worker', 'index.mjs'));
const hdr = await import(path.join(here, '..', '..', 'worker', 'headers.mjs'));
const worker = mod.default;
const SB = 'https://db.example.test';

const assets = (html = '<!doctype html><title>x</title>') => ({
  fetch: async (req) => {
    const p = new URL(req.url).pathname;
    if (p === '/nope') return new Response('missing', { status: 404 });
    if (p === '/404.html') return new Response('<h1>Page not found</h1>', { status: 200, headers: { 'content-type': 'text/html' } });
    return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
});
const base = (mode) => {
  const env = { TURNSTILE_SECRET_KEY: 'ts-secret-test-3c91', TURNSTILE_SITE_KEY: 'site-public-1', SUPABASE_URL: SB,
    SUPABASE_SERVICE_ROLE_KEY: 'svc-test-key-7d41', STORE_CLIENT_KEY_SECRET: 'store-secret-test-5e02', ASSETS: assets() };
  if (mode !== undefined) env.SECURITY_HEADERS_MODE = mode;
  return env;
};
const get = (p, env) => worker.fetch(new Request('https://bizgrow.example' + p), env);

const SEC = ['content-security-policy-report-only', 'reporting-endpoints', 'strict-transport-security', 'x-content-type-options',
  'referrer-policy', 'permissions-policy', 'x-frame-options', 'cross-origin-opener-policy'];

test('off (default): no security headers are added', async () => {
  const r = await get('/', base());
  for (const h of SEC) assert.equal(r.headers.get(h), null, h);
  assert.equal(r.headers.get('content-security-policy'), null);
});

test('off (explicit): same as default', async () => {
  const r = await get('/', base('off'));
  for (const h of SEC) assert.equal(r.headers.get(h), null, h);
});

test('unknown mode value is treated as off', async () => {
  const r = await get('/', base('enforce'));
  for (const h of SEC) assert.equal(r.headers.get(h), null, h);
});

test('report-only: every security header is on a static page', async () => {
  const r = await get('/', base('report-only'));
  assert.equal(r.status, 200);
  for (const h of SEC) assert.notEqual(r.headers.get(h), null, h);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
});

test('report-only: the policy is report-only and never an enforcing policy', async () => {
  const r = await get('/', base('report-only'));
  assert.equal(r.headers.get('content-security-policy'), null);
  const csp = r.headers.get('content-security-policy-report-only');
  assert.match(csp, /report-uri \/api\/csp-report/);
  assert.match(csp, /report-to csp-endpoint/);
  assert.equal(r.headers.get('reporting-endpoints'), 'csp-endpoint="/api/csp-report"');
});

test('report-only: no unsafe-eval and no unsafe-inline for scripts', async () => {
  const csp = (await get('/', base('report-only'))).headers.get('content-security-policy-report-only');
  const script = csp.split(';').map(s => s.trim()).find(s => s.indexOf('script-src') === 0);
  assert.ok(script);
  assert.equal(/unsafe-eval|unsafe-inline/.test(script), false, script);
  assert.equal(/unsafe-eval/.test(csp), false);
});

test('report-only: the policy allows the Supabase project and Turnstile only (plus the barcode library script)', async () => {
  const csp = (await get('/', base('report-only'))).headers.get('content-security-policy-report-only');
  const connect = csp.split(';').map(s => s.trim()).find(s => s.indexOf('connect-src') === 0);
  assert.ok(connect.includes(SB));
  assert.ok(connect.includes('wss://db.example.test'));
  assert.ok(connect.includes('https://challenges.cloudflare.com'));
  assert.equal(/\*/.test(csp), false, 'no wildcard source');
  const frame = csp.split(';').map(s => s.trim()).find(s => s.indexOf('frame-src') === 0);
  assert.equal(frame, 'frame-src https://challenges.cloudflare.com');
  const script = csp.split(';').map(s => s.trim()).find(s => s.indexOf('script-src') === 0);
  assert.ok(script.includes('https://cdn.jsdelivr.net'));
});

test('report-only: HSTS is conservative (one day, no subdomains, no preload)', async () => {
  const hsts = (await get('/', base('report-only'))).headers.get('strict-transport-security');
  assert.equal(hsts, 'max-age=86400');
});

test('report-only: camera is allowed for this site only, the rest is denied', async () => {
  const pp = (await get('/', base('report-only'))).headers.get('permissions-policy');
  assert.match(pp, /camera=\(self\)/);
  for (const f of ['microphone=()', 'geolocation=()', 'payment=()', 'usb=()']) assert.ok(pp.includes(f), f);
});

test('report-only: headers are added to API replies too', async () => {
  const r = await worker.fetch(new Request('https://bizgrow.example/api/public/bot-check'), base('report-only'));
  assert.equal(r.status, 200);
  assert.notEqual(r.headers.get('content-security-policy-report-only'), null);
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('report-only: headers are added to a 503 reply (fail closed reply keeps them)', async () => {
  const env = base('report-only');
  env.SUPABASE_SERVICE_ROLE_KEY = '';
  const r = await worker.fetch(new Request('https://bizgrow.example/api/public/store?shop=x', { headers: { 'CF-Connecting-IP': '203.0.113.9' } }), env);
  assert.equal(r.status, 503);
  assert.notEqual(r.headers.get('x-content-type-options'), null);
});

test('X-Robots-Tag noindex on store (?shop=), demo (?demo=) and missing pages, in every mode', async () => {
  for (const mode of [undefined, 'report-only']) {
    const shop = await get('/?shop=ravi-kirana', base(mode));
    assert.equal(shop.headers.get('x-robots-tag'), 'noindex, nofollow', 'shop ' + mode);
    const demo = await get('/?demo=1', base(mode));
    assert.equal(demo.headers.get('x-robots-tag'), 'noindex, nofollow', 'demo ' + mode);
    const plain = await get('/', base(mode));
    assert.equal(plain.headers.get('x-robots-tag'), null, 'plain home has no noindex ' + mode);
    const missing = await get('/nope', base(mode));
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get('x-robots-tag'), 'noindex, nofollow', 'missing ' + mode);
  }
});

test('report-only keeps the cache header rules for assets', async () => {
  const env = base('report-only');
  env.ASSETS = { fetch: async () => new Response('x', { status: 200 }) };
  const r = await worker.fetch(new Request('https://bizgrow.example/assets/app.js'), env);
  assert.equal(r.headers.get('cache-control'), 'public, max-age=3600, must-revalidate');
  assert.notEqual(r.headers.get('content-security-policy-report-only'), null);
});

// ---------- CSP report endpoint ----------

const report = (body, type = 'application/csp-report') => new Request('https://bizgrow.example/api/csp-report', {
  method: 'POST', headers: { 'content-type': type }, body });

test('csp-report: GET is refused (405)', async () => {
  const r = await worker.fetch(new Request('https://bizgrow.example/api/csp-report'), base());
  assert.equal(r.status, 405);
});

test('csp-report: wrong content type is refused (415)', async () => {
  const r = await worker.fetch(report('{}', 'text/plain'), base());
  assert.equal(r.status, 415);
});

test('csp-report: declared size over 10 KB is refused (413)', async () => {
  const req = new Request('https://bizgrow.example/api/csp-report', { method: 'POST', headers: { 'content-type': 'application/csp-report', 'content-length': '20000' }, body: '{}' });
  const r = await worker.fetch(req, base());
  assert.equal(r.status, 413);
});

test('csp-report: real body over 10 KB is refused (413)', async () => {
  const big = JSON.stringify({ 'csp-report': { 'effective-directive': 'img-src', 'blocked-uri': 'x'.repeat(11000) } });
  const r = await hdr.cspReport(report(big));
  assert.equal(r.status, 413);
});

test('csp-report: unreadable body is refused (400)', async () => {
  const r = await worker.fetch(report('{not json'), base());
  assert.equal(r.status, 400);
});

test('csp-report: a valid report is accepted with 204 and counts only are logged', async () => {
  const logged = [];
  const orig = console.log;
  console.log = (...a) => logged.push(a.join(' '));
  try {
    const body = JSON.stringify({ 'csp-report': {
      'document-uri': 'https://bizgrow.example/?shop=secret-shop-name',
      'blocked-uri': 'https://evil.example/x.js?token=abc123',
      'effective-directive': 'script-src-elem',
      'source-file': 'https://bizgrow.example/assets/app.js',
      'original-policy': 'default-src self'
    } });
    const r = await worker.fetch(report(body), base('report-only'));
    assert.equal(r.status, 204);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.notEqual(r.headers.get('content-security-policy-report-only'), null);
  } finally { console.log = orig; }
  assert.equal(logged.length, 1);
  const line = JSON.parse(logged[0]);
  assert.equal(line.event, 'csp_report');
  assert.equal(line.reports, 1);
  assert.deepEqual(line.directives, { 'script-src-elem': 1 });
  for (const leak of ['secret-shop-name', 'evil.example', 'abc123', 'source-file', 'app.js', 'original-policy']) {
    assert.equal(logged[0].indexOf(leak), -1, 'logged ' + leak);
  }
});

test('csp-report: a list of reports is counted by directive', async () => {
  const logged = [];
  const orig = console.log;
  console.log = (...a) => logged.push(a.join(' '));
  try {
    const list = [
      { type: 'csp-violation', body: { effectiveDirective: 'img-src', blockedURL: 'https://a.example/p.png' } },
      { type: 'csp-violation', body: { effectiveDirective: 'img-src', blockedURL: 'https://b.example/q.png' } },
      { type: 'csp-violation', body: { effectiveDirective: 'connect-src' } }
    ];
    const r = await worker.fetch(report(JSON.stringify(list), 'application/reports+json'), base('report-only'));
    assert.equal(r.status, 204);
  } finally { console.log = orig; }
  const line = JSON.parse(logged[0]);
  assert.equal(line.reports, 3);
  assert.deepEqual(line.directives, { 'img-src': 2, 'connect-src': 1 });
  assert.equal(logged[0].indexOf('a.example'), -1);
});

test('csp-report: the endpoint works even in off mode (it only receives reports, no headers are added)', async () => {
  const orig = console.log; console.log = () => {};
  try {
    const r = await worker.fetch(report('{"csp-report":{"effective-directive":"img-src"}}'), base());
    assert.equal(r.status, 204);
    assert.equal(r.headers.get('content-security-policy-report-only'), null);
  } finally { console.log = orig; }
});

test('header module: the CSP text is built from the configured Supabase origin', () => {
  const csp = hdr.cspReportOnly({ SUPABASE_URL: 'https://abc.example.test/x' });
  assert.ok(csp.includes('https://abc.example.test'));
  assert.equal(csp.includes('db.example.test'), false);
});
