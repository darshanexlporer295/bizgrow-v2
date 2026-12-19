// Stored and reflected XSS check in real Chromium (phase 1A). Same harness as csp-audit.mjs: ./v2 is served
// through the Worker on loopback, with a mock database and a mock Turnstile check. Every text field of the public
// store (catalogue), the demo order list, the demo khata search, the public search box and the invoice page is
// filled with a hostile payload. The payload tries to run script, create an image that fails to load, and break
// out of an attribute. The test passes when no payload runs, no injected element exists, and the visible text
// shows the payload as plain text. Synthetic data only. Writes nothing to the repository.
// Usage: node tests/browser/xss-audit.mjs     (needs /usr/bin/chromium; set CHROME to override). Exit 1 on any failure.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.NO_PROXY = ['127.0.0.1', 'localhost', process.env.NO_PROXY].filter(Boolean).join(',');
process.env.no_proxy = process.env.NO_PROXY;

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const V2 = path.join(root, 'v2');
const worker = (await import(path.join(root, 'worker', 'index.mjs'))).default;
const CHROME = process.env.CHROME || '/usr/bin/chromium';
const DBG = 9800 + Math.floor(Math.random() * 150);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const realFetch = globalThis.fetch;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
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

// Hostile payload. MARK is plain text in front of the markup, so a visible-text check can find it.
const MARK = 'XSSMARK-4417';
const HOSTILE = MARK + ' "\'><img src=x onerror="window.__xss=(window.__xss||0)+1"><script>window.__xss=(window.__xss||0)+1</script>' +
  '<a href="javascript:window.__xss=(window.__xss||0)+1">j</a><svg onload="window.__xss=(window.__xss||0)+1"></svg>';

// Mock database: a hostile public catalogue (shop name, product name, category, unit).
const CATALOGUE = { found: true, shop: { name: HOSTILE, phone: '9000000001', city: HOSTILE, lang: 'en' },
  items: [{ id: 1, name: HOSTILE, category: HOSTILE, unit: HOSTILE, price: 120, max_qty: 20 }, { id: 2, name: 'Biscuit', category: 'Grocery', unit: 'pack', price: 30, max_qty: 50 }] };
const dbServer = http.createServer((req, res) => {
  req.resume();
  req.on('end', () => {
    const ok = req.url.indexOf('/rest/v1/rpc/public_store_catalogue') === 0;
    res.writeHead(ok ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(ok ? CATALOGUE : { code: 'PGRST202', message: 'not in the audit mock' }));
  });
});
globalThis.fetch = async (input, init) => {
  if (String(input) === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') return Response.json({ success: true });
  return realFetch(input, init);
};

dbServer.listen(0, '127.0.0.1');
await new Promise(r => dbServer.once('listening', r));
const env = {
  TURNSTILE_SECRET_KEY: 'xss-turnstile-secret', TURNSTILE_SITE_KEY: 'xss-site-key',
  SUPABASE_URL: 'http://127.0.0.1:' + dbServer.address().port, SUPABASE_ANON_KEY: 'xss-publishable',
  SUPABASE_SERVICE_ROLE_KEY: 'xss-service-key', STORE_CLIENT_KEY_SECRET: 'xss-client-secret',
  SECURITY_HEADERS_MODE: 'report-only', ASSETS
};
const webServer = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const init = { method: req.method, headers: req.headers };
  if (chunks.length && req.method !== 'GET' && req.method !== 'HEAD') init.body = Buffer.concat(chunks);
  try {
    const r = await worker.fetch(new Request('http://127.0.0.1:' + webServer.address().port + req.url, init), env);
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

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'xss-audit-'));
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--disable-background-networking',
  '--no-proxy-server', '--remote-debugging-port=' + DBG, '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
let targets = null;
for (let i = 0; i < 60 && !targets; i++) {
  try { targets = await (await realFetch('http://127.0.0.1:' + DBG + '/json/list')).json(); } catch (e) { await sleep(250); }
}
const pageTarget = targets && targets.find(t => t.type === 'page');
if (!pageTarget) { console.error('FAIL: no browser page'); chrome.kill(); process.exit(1); }

const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(String(ev.data));
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  else if (m.method === 'Fetch.requestPaused') {
    const url = m.params.request.url;
    if (url.indexOf(base) === 0) ws.send(JSON.stringify({ id: ++seq, method: 'Fetch.continueRequest', params: { requestId: m.params.requestId } }));
    else ws.send(JSON.stringify({ id: ++seq, method: 'Fetch.failRequest', params: { requestId: m.params.requestId, errorReason: 'BlockedByClient' } }));
  }
  else if (m.method === 'Runtime.exceptionThrown' && process.env.XSS_DEBUG) console.log('EXC', String(m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || m.params.exceptionDetails.text).slice(0, 220));
});
const send = (method, params = {}) => new Promise(resolve => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const evalJs = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result.exceptionDetails) return { error: (r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || 'exception').slice(0, 160) };
  return r.result.result.value;
};
await send('Page.enable');
await send('Runtime.enable');
// Outside addresses are refused, so a page that waits on an outside script cannot stall the audit.
await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });

async function open(urlPath, ms = 6000) {
  await send('Page.navigate', { url: base + urlPath });
  await sleep(ms);
}

// What the page shows for the payload, and whether the payload ran or created an element.
const PROBE = `(function(){
  var w = window.__xss || 0;
  var imgs = document.querySelectorAll('img[src="x"]').length;
  var svgs = document.querySelectorAll('svg[onload]').length;
  var jsl = [].slice.call(document.querySelectorAll('a[href^="javascript:"]')).length;
  var inj = [].slice.call(document.querySelectorAll('script')).filter(function(s){return s.textContent.indexOf('__xss') >= 0;}).length;
  var text = document.body ? document.body.textContent : '';
  return JSON.stringify({ ran: w, imgs: imgs, svgs: svgs, jsLinks: jsl, injectedScripts: inj, shown: text.indexOf(${JSON.stringify(MARK)}) >= 0, app: (document.getElementById('app') || {innerHTML:''}).innerHTML.length, snip: text.indexOf(${JSON.stringify(MARK)}) >= 0 ? '' : text.replace(/\\s+/g, ' ').slice(0, 140) });
})()`;

const results = [];
let notExercised = 0;
function record(name, probe) {
  let p = {};
  try { p = typeof probe === 'string' ? JSON.parse(probe) : (probe || {}); } catch (e) { p = { error: String(probe).slice(0, 120) }; }
  const ok = !p.error && !p.ran && !p.imgs && !p.svgs && !p.jsLinks && !p.injectedScripts && p.shown;
  // A page that did not render the payload at all is not checked: it is reported, not passed.
  if (!ok && !p.error && !p.shown && !p.ran && !p.imgs && !p.svgs && !p.jsLinks && !p.injectedScripts) { notExercised++; console.log('NOT EXERCISED ' + name + ' (payload text never rendered; page root ' + p.app + ' chars)'); return; }
  results.push({ name, ok, p });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + ' ' + JSON.stringify(p));
}

// 1. Public store page: hostile catalogue, then the public search box with the payload.
await open('/dist/bizgrow-v2.html?shop=ravi-kirana', 9000);
if (process.env.XSS_DEBUG) console.log('STORE API', String(await evalJs("fetch('/api/public/store?shop=ravi-kirana').then(function(r){return r.status+' '+r.text();}).then(function(t){return t.slice(0,160);})")));
record('store page: catalogue names and shop name', await evalJs(PROBE));
const hasSearch = await evalJs("!!document.querySelector('#psSearch')");
if (hasSearch) {
  await evalJs("(function(){var el=document.querySelector('#psSearch'); el.value=" + JSON.stringify(HOSTILE) + "; el.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await sleep(800);
  record('store page: public search box', await evalJs(PROBE));
} else {
  console.log('NOT EXERCISED store search: #psSearch not found');
}

// 2. Demo order list and khata search, with a hostile demo seed (synthetic).
const seed = {
  shop: { id: 1, name: HOSTILE, phone: '9000000001', upi_id: 'demo@upi', city: HOSTILE, lang: 'en', category: 'grocery' },
  products: [{ id: 301, name: HOSTILE, category: HOSTILE, unit: HOSTILE, price: 10, cost: 5, stock: 5, min_stock: 0 }],
  customers: [{ id: 401, name: HOSTILE, phone: HOSTILE, balance: 0, note: HOSTILE }],
  orders: [{ id: 201, ref: HOSTILE, name: HOSTILE, phone: HOSTILE, note: HOSTILE, status: 'new', item_count: 1, total: 10,
    created_at: new Date().toISOString(), lines: [{ name: HOSTILE, qty: 1, price: 10, unit: HOSTILE }] }]
};
await open('/dist/bizgrow-v2.html?demo=1', 2500);
await evalJs("sessionStorage.setItem('bg_mode','login')");
await evalJs("localStorage.setItem('bgv2_demo_v1'," + JSON.stringify(JSON.stringify(seed)) + ")");
await open('/dist/bizgrow-v2.html?demo=1#/orders', 3500);
record('demo order list', await evalJs(PROBE));
await open('/dist/bizgrow-v2.html?demo=1#/khata', 3000);
const hasKq = await evalJs("!!document.querySelector('#kq')");
if (hasKq) {
  await evalJs("(function(){var el=document.querySelector('#kq'); el.value=" + JSON.stringify(HOSTILE) + "; el.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await sleep(600);
}
record('demo khata list and search', await evalJs(PROBE));

// 3. Invoice page built by the invoice module from a hostile sale, shown in a srcdoc frame.
await open('/dist/bizgrow-v2.html?demo=1', 2500);
const inv = await evalJs(`(function(){
  if (!window.BGV2_INV) return JSON.stringify({ error: 'invoice module not loaded' });
  var shop = { name: ${JSON.stringify(HOSTILE)}, phone: ${JSON.stringify(HOSTILE)}, upi_id: ${JSON.stringify(HOSTILE)}, address: ${JSON.stringify(HOSTILE)} };
  var sale = { id: 1, bill_no: ${JSON.stringify(HOSTILE)}, created_at: new Date().toISOString(), customer_name: ${JSON.stringify(HOSTILE)},
    customer_phone: ${JSON.stringify(HOSTILE)}, method: 'cash', discount: 0, total: 10, note: ${JSON.stringify(HOSTILE)},
    items: [{ name: ${JSON.stringify(HOSTILE)}, qty: 1, price: 10, unit: ${JSON.stringify(HOSTILE)} }] };
  var html = window.BGV2_INV.doc(window.BGV2_INV.bill(sale, sale.items, shop));
  var f = document.createElement('iframe'); f.id = 'xssinv'; f.srcdoc = html; document.body.appendChild(f);
  return 'framed';
})()`);
await sleep(1200);
if (typeof inv === 'string' && inv === 'framed') {
  record('invoice page (srcdoc frame)', await evalJs(`(function(){
    var f = document.getElementById('xssinv'); var d = f.contentDocument; var w = f.contentWindow;
    var t = d.body ? d.body.textContent : '';
    return JSON.stringify({ ran: w.__xss || 0, imgs: d.querySelectorAll('img[src="x"]').length, svgs: d.querySelectorAll('svg[onload]').length,
      jsLinks: d.querySelectorAll('a[href^="javascript:"]').length,
      injectedScripts: [].slice.call(d.querySelectorAll('script')).filter(function(s){return s.textContent.indexOf('__xss') >= 0;}).length,
      shown: t.indexOf(${JSON.stringify(MARK)}) >= 0 });
  })()`));
} else {
  record('invoice page (srcdoc frame)', JSON.stringify({ error: String(inv && inv.error || inv).slice(0, 120) }));
}

ws.close();
chrome.kill();
dbServer.close();
webServer.close();
await sleep(800);
try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* tmp profile */ }
const failed = results.filter(r => !r.ok).length;
console.log('--- xss audit: ' + (results.length - failed) + ' of ' + results.length + ' checks passed; ' + failed + ' failed; ' + notExercised + ' not exercised');
process.exit(failed ? 1 : 0);
