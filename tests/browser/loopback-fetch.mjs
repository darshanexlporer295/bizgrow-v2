// Loopback requests for the browser audit scripts (phase 1A). The Worker's call to the local mock database must not
// go through a sandbox HTTP proxy: a proxied loopback call came back 400, and the store page showed a generic error.
// Global fetch reads the proxy settings, so loopback calls use node:http directly, which does not.
import http from 'node:http';

export function loopbackFetch(input, init = {}) {
  const u = new URL(String(input));
  const headers = {};
  new Headers(init.headers || {}).forEach((v, k) => { headers[k] = v; });
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search,
      method: init.method || 'GET', headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const h = new Headers();
        for (const [k, v] of Object.entries(res.headers)) if (v != null) h.set(k, Array.isArray(v) ? v.join(', ') : String(v));
        const status = res.statusCode;
        resolve(new Response(status === 204 || status === 304 ? null : Buffer.concat(chunks), { status, headers: h }));
      });
    });
    req.on('error', reject);
    if (init.body != null) req.write(init.body);
    req.end();
  });
}
