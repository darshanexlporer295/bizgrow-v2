// CSP audit in real Chromium (phase 1A). Serves ./v2 through the Worker (worker/index.mjs) on a local port,
// with a mock database and a mock Turnstile check. No internet: outside sites cannot load, but the browser still
// checks the policy against each address, so a blocked-by-policy address is still reported.
// Collects every securitypolicyviolation event per page, and counts the reports the Worker receives.
// Prints one line per (page, directive, blocked origin). Writes nothing to the repository.
// Usage: node tests/browser/csp-audit.mjs            (needs /usr/bin/chromium; set CHROME to override)
// Exit 0 when the harness ran; violations are findings, not test failures.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loopbackFetch } from './loopback-fetch.mjs';

// Loopback only: the DevTools socket and the local calls must not go through a sandbox proxy.
process.env.NO_PROXY = ['127.0.0.1', 'localhost', process.env.NO_PROXY].filter(Boolean).join(',');
process.env.no_proxy = process.env.NO_PROXY;

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const V2 = path.join(root, 'v2');
const worker = (await import(path.join(root, 'worker', 'index.mjs'))).default;
const CHROME = process.env.CHROME || '/usr/bin/chromium';
const DBG = 9333 + Math.floor(Math.random() * 500);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };

// Static files from ./v2 (the ASSETS binding in production).
const ASSETS = {
  fetch: async (req) => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    let f = path.join(V2, p);
    if (!f.startsWith(V2)) return new Response('bad', { status: 400 });
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return new Response('not found', { status: 404 });
    return new Response(fs.readFileSync(f), { status: 200, headers: { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' } });
  }
};

// Mock database: the public catalogue for one shop, and everything else empty.
const CATALOGUE = { found: true, shop: { name: 'Ravi Kirana', phone: '9000000001', city: 'Kolkata', lang: 'en' },
  items: [{ id: 1, name: 'Tea 250g', category: 'Grocery', unit: 'pack', price: 120, max_qty: 20 }, { id: 2, name: 'Biscuit', category: 'Grocery', unit: 'pack', price: 30, max_qty: 50 }] };
const dbServer = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    const ok = req.url.indexOf('/rest/v1/rpc/public_store_catalogue') === 0;
    res.writeHead(ok ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(ok ? CATALOGUE : { code: 'PGRST202', message: 'not in the audit mock' }));
  });
});

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const u = String(input);
  if (u === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') return Response.json({ success: true });
  if (u.indexOf('http://127.0.0.1:') === 0) return loopbackFetch(u, init);
  return realFetch(input, init);
};

let reportsReceived = 0;
const reportKinds = {};
const origLog = console.log;
console.log = (...a) => {
  const line = a.join(' ');
  if (line.indexOf('"event":"csp_report"') >= 0) {
    try { const o = JSON.parse(line); reportsReceived += o.reports || 0; for (const [k, v] of Object.entries(o.directives || {})) reportKinds[k] = (reportKinds[k] || 0) + v; } catch (e) { /* ignore */ }
    return;
  }
  origLog.apply(console, a);
};

dbServer.listen(0, '127.0.0.1');
await new Promise(r => dbServer.once('listening', r));
const dbPort = dbServer.address().port;
const env = {
  TURNSTILE_SECRET_KEY: 'audit-turnstile-secret', TURNSTILE_SITE_KEY: 'audit-site-key',
  SUPABASE_URL: 'http://127.0.0.1:' + dbPort, SUPABASE_ANON_KEY: 'audit-publishable',
  SUPABASE_SERVICE_ROLE_KEY: 'audit-service-key', STORE_CLIENT_KEY_SECRET: 'audit-client-secret',
  SECURITY_HEADERS_MODE: process.env.SECURITY_HEADERS_MODE || 'report-only', ASSETS
};

let cspPosts = 0;
const webServer = http.createServer(async (req, res) => {
  if (req.url === '/api/csp-report') cspPosts++;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  // Cloudflare sets the visitor address header in production; this local harness supplies a test address (documentation range).
  const init = { method: req.method, headers: Object.assign({}, req.headers, { 'cf-connecting-ip': req.headers['cf-connecting-ip'] || '198.51.100.7' }) };
  if (chunks.length && req.method !== 'GET' && req.method !== 'HEAD') init.body = Buffer.concat(chunks);
  const origin = 'http://127.0.0.1:' + webServer.address().port;
  try {
    const r = await worker.fetch(new Request(origin + req.url, init), env);
    const headers = {};
    r.headers.forEach((v, k) => { headers[k] = v; });
    res.writeHead(r.status, headers);
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    res.writeHead(500, { 'content-type': 'text/plain' });
    res.end('audit harness error');
  }
});
webServer.listen(0, '127.0.0.1');
await new Promise(r => webServer.once('listening', r));
const base = 'http://127.0.0.1:' + webServer.address().port;

// Chromium with the DevTools protocol.
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'csp-audit-'));
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--disable-background-networking',
  '--no-proxy-server', '--remote-debugging-port=' + DBG, '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
let targets = null;
for (let i = 0; i < 60 && !targets; i++) {
  try { targets = await (await loopbackFetch('http://127.0.0.1:' + DBG + '/json/list')).json(); } catch (e) { await sleep(250); }
}
const pageTarget = targets && targets.find(t => t.type === 'page');
if (!pageTarget) { console.error('no browser page'); chrome.kill(); process.exit(0); }

const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let seq = 0;
const pending = new Map();
const listeners = new Set();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(String(ev.data));
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  else if (m.method) for (const l of listeners) l(m);
});
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });

// Records each violation into window.__csp for the page that is loaded.
const RECORD = `window.__csp = [];
document.addEventListener('securitypolicyviolation', function (e) {
  window.__csp.push({ directive: e.effectiveDirective, violated: e.violatedDirective, blocked: e.blockedURI, disposition: e.disposition, source: e.sourceFile, line: e.lineNumber });
});`;
await send('Page.enable');
await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: RECORD });

function loaded(ms) {
  return new Promise(resolve => {
    const t = setTimeout(() => { listeners.delete(h); resolve(false); }, ms);
    const h = (m) => { if (m.method === 'Page.loadEventFired') { clearTimeout(t); listeners.delete(h); resolve(true); } };
    listeners.add(h);
  });
}

// Shows an address without its query or fragment, and an origin only for the blocked address.
function show(u) {
  if (!u) return '(none)';
  if (u === 'inline' || u === 'eval' || u === 'self') return u;
  try { const x = new URL(u); return x.protocol + '//' + x.host + x.pathname.slice(0, 60); } catch (e) { return String(u).slice(0, 40); }
}

const PAGES = [
  '/',
  '/?demo=1',
  '/?shop=ravi-kirana',
  '/billing-app-for-kirana-shop/',
  '/gst-simple-billing/',
  '/hi/',
  '/dist/bizgrow-v2.html',
  '/no-such-page'
];

const all = [];
const titles = {};
for (const p of PAGES) {
  await send('Page.navigate', { url: base + p });
  await loaded(20000);
  await sleep(Number(process.env.CSP_WAIT_MS || 8000));
  const t = await send('Runtime.evaluate', { expression: 'document.title + " | scripts run: " + document.scripts.length + " | ready: " + document.readyState', returnByValue: true });
  titles[p] = t.result.result.value;
  const r = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.__csp || [])', returnByValue: true });
  let list = [];
  try { list = JSON.parse(r.result.result.value); } catch (e) { list = []; }
  for (const v of list) all.push(Object.assign({ page: p }, v));
  console.log('page ' + p + ': ' + list.length + ' violation(s); report posts so far: ' + cspPosts);
  if (process.env.CSP_DEBUG) console.log(JSON.stringify(list).slice(0, 1500));
}

const table = {};
for (const v of all) {
  const key = v.page + ' | ' + v.violated + ' | ' + show(v.blocked) + ' | ' + (v.source ? path.basename(String(v.source)).slice(0, 40) : '');
  table[key] = (table[key] || 0) + 1;
}
// Reports are batched by the browser before upload, so wait for a flush before counting them.
await sleep(Number(process.env.CSP_FLUSH_MS || 70000));
for (const [p, v] of Object.entries(titles)) console.log('loaded ' + p + ': ' + v);
console.log('--- violations (page | violated directive | blocked | source file, counts) ---');
for (const [k, n] of Object.entries(table)) console.log(n + 'x ' + k);
console.log('--- total violations: ' + all.length + ' ; report posts from the browser: ' + cspPosts + ' ; reports counted by the Worker: ' + reportsReceived);
console.log('--- reports by directive: ' + JSON.stringify(reportKinds));

ws.close();
chrome.kill();
dbServer.close();
webServer.close();
await sleep(1000);
try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* profile left in tmp; harmless */ }
console.log(JSON.stringify({ total: all.length, reports: reportsReceived }));
process.exit(0);
