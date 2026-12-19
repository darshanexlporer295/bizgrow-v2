// Minimal Chromium driver over the DevTools protocol (no npm packages). Used by run.mjs for the store page flow.
// Every request the page makes is paused: the local site is continued, the Turnstile script is answered by the test
// double, and any other address is refused. A hook can rewrite a request body (used to try tampered prices).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loopbackFetch } from '../browser/loopback-fetch.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launchPage({ chrome, port, siteBase, turnstileStub, onRequest }) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'phase1a-int-'));
  const proc = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run',
    '--disable-background-networking', '--no-proxy-server', '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 80 && !targets; i++) {
    try { targets = await (await loopbackFetch('http://127.0.0.1:' + port + '/json/list')).json(); } catch (e) { await sleep(250); }
  }
  const pageTarget = targets && targets.find((t) => t.type === 'page');
  if (!pageTarget) { proc.kill(); throw new Error('no browser page'); }

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let seq = 0;
  const pending = new Map();
  const reply = (id, obj) => ws.send(JSON.stringify(Object.assign({ id }, obj)));

  ws.addEventListener('message', async (ev) => {
    const m = JSON.parse(String(ev.data));
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method !== 'Fetch.requestPaused') return;
    const p = m.params;
    const url = p.request.url;
    const rid = p.requestId;
    const id = ++seq;
    if (url.indexOf(siteBase) === 0) {
      const hook = onRequest ? await onRequest({ url, method: p.request.method, postData: p.request.postData || null }) : null;
      if (hook && hook.fulfill) {
        reply(id, { method: 'Fetch.fulfillRequest', params: { requestId: rid, responseCode: hook.fulfill.status || 200,
          responseHeaders: hook.fulfill.headers || [], body: Buffer.from(hook.fulfill.body || '').toString('base64') } });
      } else if (hook && hook.postData != null) {
        reply(id, { method: 'Fetch.continueRequest', params: { requestId: rid, postData: Buffer.from(hook.postData).toString('base64') } });
      } else {
        reply(id, { method: 'Fetch.continueRequest', params: { requestId: rid } });
      }
    } else if (url === 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit' || url.indexOf('https://challenges.cloudflare.com/turnstile/v0/api.js') === 0) {
      reply(id, { method: 'Fetch.fulfillRequest', params: { requestId: rid, responseCode: 200,
        responseHeaders: [{ name: 'content-type', value: 'text/javascript' }], body: Buffer.from(turnstileStub).toString('base64') } });
    } else {
      reply(id, { method: 'Fetch.failRequest', params: { requestId: rid, errorReason: 'BlockedByClient' } });
    }
  });

  const send = (method, params = {}) => new Promise((resolve) => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });

  return {
    send,
    async open(urlPath, waitMs = 2000) {
      await send('Page.navigate', { url: siteBase + urlPath });
      await sleep(waitMs);
    },
    async evalJs(expression) {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.result.exceptionDetails) return { error: 'page exception' };
      return r.result.result.value;
    },
    async close() {
      try { ws.close(); } catch (e) { /* closed */ }
      proc.kill();
      await sleep(500);
      try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* temp profile */ }
    },
  };
}
