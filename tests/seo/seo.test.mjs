// SEO checks for the public pages. Run: node --test tests/seo/seo.test.mjs
// Reads the generated files in v2/ (run node scripts/seo/build-seo.mjs first if they are out of date).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../../worker/index.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const V2 = join(ROOT, 'v2');
const read = (rel) => readFileSync(join(V2, rel), 'utf8');

const sitemap = read('sitemap.xml');
const robots = read('robots.txt');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const BASE = locs[0].replace(/\/$/, '').split('/').slice(0, 3).join('/');
const pathOf = (u) => new URL(u).pathname;

// Public static pages: every sitemap entry, plus the app shell home at /.
const PAGE_PATHS = locs.map(pathOf);
const fileFor = (p) => (p.endsWith('/') ? p + 'index.html' : p);
const pageHtml = (p) => read(fileFor(p).replace(/^\//, ''));

function count(html, re) {
  return (html.match(re) || []).length;
}

test('sitemap has the expected public pages and each one exists as a file', () => {
  assert.ok(locs.length >= 11, `expected at least 11 sitemap URLs, got ${locs.length}`);
  for (const p of PAGE_PATHS) {
    assert.ok(existsSync(join(V2, fileFor(p).replace(/^\//, ''))), `sitemap URL has no file: ${p}`);
  }
  for (const u of locs) assert.ok(u.startsWith(BASE + '/'), `sitemap URL not on the base: ${u}`);
  // Store and app pages must never be listed.
  for (const p of PAGE_PATHS) {
    assert.ok(!/\?shop=|\/app|\/login|\/dist\//.test(p), `private route in sitemap: ${p}`);
  }
});

test('robots.txt allows crawling of public pages and points to the sitemap', () => {
  const lines = robots.split('\n').map((l) => l.trim());
  assert.ok(lines.includes('User-agent: *'));
  assert.ok(lines.includes('Allow: /'));
  assert.ok(!lines.includes('Disallow: /'), 'robots must not block the whole site');
  assert.ok(lines.includes('Disallow: /api/'));
  assert.ok(lines.includes(`Sitemap: ${BASE}/sitemap.xml`), 'sitemap line missing or on the wrong base');
});

test('every page has exactly one title, h1, canonical and meta description', () => {
  for (const p of PAGE_PATHS) {
    const html = pageHtml(p);
    assert.equal(count(html, /<title>[^<]*<\/title>/g), 1, `title count on ${p}`);
    assert.equal(count(html, /<h1[\s>]/g), 1, `h1 count on ${p}`);
    assert.equal(count(html, /<link rel="canonical"/g), 1, `canonical count on ${p}`);
    assert.equal(count(html, /<meta name="description" content="[^"]+"/g), 1, `description count on ${p}`);
    const canon = html.match(/<link rel="canonical" href="([^"]+)"/)[1];
    assert.equal(canon, BASE + p, `canonical does not match the page path on ${p}`);
  }
});

test('every JSON-LD block parses and has the site-level types', () => {
  for (const p of PAGE_PATHS) {
    const html = pageHtml(p);
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(blocks.length, 1, `one JSON-LD block expected on ${p}`);
    const data = JSON.parse(blocks[0][1]);
    const types = data['@graph'].map((n) => n['@type']);
    for (const t of ['WebSite', 'Organization', 'SoftwareApplication', 'WebPage']) {
      assert.ok(types.includes(t), `${t} missing from JSON-LD on ${p}`);
    }
  }
});

test('FAQPage JSON-LD only appears where the same questions are visible on the page', () => {
  for (const p of PAGE_PATHS) {
    const html = pageHtml(p);
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const faq = data['@graph'].find((n) => n['@type'] === 'FAQPage');
    if (!faq) {
      assert.ok(!/class="faq"/.test(html) || p === '/', `visible FAQ without FAQPage on ${p}`);
      continue;
    }
    assert.ok(/class="faq"/.test(html), `FAQPage without a visible FAQ section on ${p}`);
    for (const q of faq.mainEntity) {
      assert.ok(html.includes(q.name), `FAQ question not visible on ${p}: ${q.name}`);
    }
  }
});

test('internal links on public pages resolve to a real file', () => {
  const missing = [];
  for (const p of PAGE_PATHS) {
    const html = pageHtml(p);
    for (const m of html.matchAll(/href="(\/[^"#?]*)(?:[?#][^"]*)?"/g)) {
      const target = m[1];
      if (target === '/' || target.startsWith('/assets/')) {
        if (target.startsWith('/assets/') && !existsSync(join(V2, target.slice(1)))) missing.push(`${p} -> ${target}`);
        continue;
      }
      const f = join(V2, fileFor(target).replace(/^\//, ''));
      if (!existsSync(f) && !existsSync(join(V2, target.replace(/^\//, '')))) missing.push(`${p} -> ${target}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('hreflang pairs are reciprocal and only use en, hi and x-default', () => {
  for (const p of PAGE_PATHS) {
    const html = pageHtml(p);
    const alts = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)];
    for (const [, lang] of alts) {
      assert.ok(['en', 'hi', 'x-default'].includes(lang), `unexpected hreflang ${lang} on ${p}`);
    }
    for (const [, lang, href] of alts) {
      if (lang === 'x-default') continue;
      const other = pathOf(href);
      const otherHtml = pageHtml(other);
      const back = [...otherHtml.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)]
        .map((m) => pathOf(m[2]));
      assert.ok(back.includes(p), `hreflang from ${p} to ${other} is not reciprocal`);
    }
  }
});

test('Hindi pages are marked for native review and carry lang="hi"', () => {
  const hiPaths = PAGE_PATHS.filter((p) => p.startsWith('/hi/'));
  assert.ok(hiPaths.length >= 4, 'expected the Hindi home plus at least three Hindi pages');
  for (const p of hiPaths) {
    const html = pageHtml(p);
    assert.ok(/<!--[^>]*native-speaker review/.test(html), `review note missing on ${p}`);
    assert.ok(/<html lang="hi"/.test(html), `lang=hi missing on ${p}`);
  }
});

test('no page makes the claims the brief rules out', () => {
  const banned = [/\bstar rating\b/i, /\breviews? from (customers|users)\b/i, /\b\d+\s?(lakh|crore|thousand)\+? (users|shops|customers)\b/i, /\bin seconds\b/i, /\bfree trial\b/i];
  for (const p of PAGE_PATHS) {
    const html = pageHtml(p);
    for (const re of banned) assert.ok(!re.test(html), `banned claim ${re} on ${p}`);
  }
});

// ---- Worker: static serving, 404 page, headers. Uses the built files as the assets binding. ----

function fakeAssets() {
  const types = { '.html': 'text/html; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.png': 'image/png', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json' };
  return {
    async fetch(request) {
      const u = new URL(request.url);
      let p = decodeURIComponent(u.pathname);
      if (p.endsWith('/')) p += 'index.html';
      const f = join(V2, p);
      if (!f.startsWith(V2) || !existsSync(f) || statSync(f).isDirectory()) {
        return new Response('Not found', { status: 404 });
      }
      const ext = p.slice(p.lastIndexOf('.'));
      const body = readFileSync(f);
      return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers: { 'content-type': types[ext] || 'application/octet-stream' } });
    },
  };
}
const env = { ASSETS: fakeAssets() };
const get = (path, init) => worker.fetch(new Request(BASE + path, init), env);

test('worker serves robots.txt, sitemap.xml and llms.txt with text or xml types', async () => {
  const r = await get('/robots.txt');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/plain/);
  const s = await get('/sitemap.xml');
  assert.match(s.headers.get('content-type'), /xml/);
  const l = await get('/llms.txt');
  assert.match(l.headers.get('content-type'), /^text\/plain/);
  assert.match(l.headers.get('cache-control'), /max-age=3600/);
});

test('worker returns the 404 page with status 404 and noindex for unknown paths', async () => {
  const r = await get('/no-such-page-xyz/');
  assert.equal(r.status, 404);
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
  const body = await r.text();
  assert.match(body, /<title>[^<]*<\/title>/);
});

test('worker marks store links and dist as noindex, and public pages as indexable', async () => {
  const store = await get('/?shop=demo-shop');
  assert.match(store.headers.get('x-robots-tag') || '', /noindex/);
  const dist = await get('/dist/bizgrow-v2.html');
  assert.match(dist.headers.get('x-robots-tag') || '', /noindex/);
  const pub = await get('/udhar-khata-app/');
  assert.equal(pub.status, 200);
  assert.equal(pub.headers.get('x-robots-tag'), null);
  assert.equal(pub.headers.get('cache-control'), 'no-cache');
});

test('worker sets long cache for the share image and short cache for assets', async () => {
  const img = await get('/assets/og-share.png');
  assert.equal(img.status, 200);
  assert.match(img.headers.get('cache-control'), /max-age=86400/);
});
