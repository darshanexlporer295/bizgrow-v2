// Builds the public, crawlable pages for BizGrow from scripts/seo/content.mjs and scripts/seo/site.mjs.
// Writes plain static HTML into v2/ (served by the Worker as static assets), plus robots.txt, sitemap.xml,
// llms.txt, facts.txt and 404.html, and the marked SEO blocks in v2/index.html (the app shell).
// Usage: node scripts/seo/build-seo.mjs        (run from anywhere; paths are resolved from this file)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_URL, SITE, abs } from './site.mjs';
import { ALL_PAGES, PAGES, HOME_EN, HOME_HI } from './content.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const V2 = path.join(ROOT, 'v2');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const byId = new Map(ALL_PAGES.map((p) => [p.id, p]));
const TOPIC_PATHS = ALL_PAGES.filter((p) => p.path !== '/' && p.path !== '/hi/');
const shortFor = new Map(ALL_PAGES.map((p) => [p.path, p.short]));

// Turns a known page path written in the text into a link with that page's short name.
// One pass over the text, longest path first, so a link written inside another link is never matched.
function linkify(text) {
  const paths = [...shortFor.keys()].filter((p) => p !== '/').sort((a, b) => b.length - a.length);
  const re = new RegExp(paths.join('|'), 'g');
  return esc(text).replace(re, (p) => `<a href="${p}">${esc(shortFor.get(p))}</a>`);
}

const PUB_CSS = `.pub{margin:0;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Devanagari",sans-serif;color:#1d2433;background:#fff}
.pub-wrap{max-width:860px;margin:0 auto;padding:0 18px}
.pub-top{background:#0A192F;color:#fff}
.pub-top .pub-wrap{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 18px}
.pub-top a{color:#fff;text-decoration:none}
.pub-brand{font-weight:800;font-size:20px}
.pub-nav a{margin-left:14px;font-size:14px;color:#dbe6ff!important}
.pub h1{font-size:30px;line-height:1.25;margin:28px 0 12px;color:#0A192F}
.pub h2{font-size:21px;margin:26px 0 8px;color:#0A192F}
.pub .lede{font-size:18px;color:#2b3345}
.pub a{color:#1a4fb8}
.pub .btn{display:inline-block;background:#0A192F;color:#fff!important;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700;margin:8px 8px 0 0}
.pub .btn.sec{background:#fff;color:#0A192F!important;border:2px solid #0A192F}
.pub table{width:100%;border-collapse:collapse;margin:12px 0;font-size:15px}
.pub th,.pub td{border:1px solid #d7dde8;padding:8px;text-align:left;vertical-align:top}
.pub th{background:#f2f5fa}
.pub .faq h3{font-size:17px;margin:16px 0 4px;color:#0A192F}
.pub .faq p{margin:0 0 6px}
.pub .more{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px 16px}
.pub .foot{margin-top:36px;border-top:1px solid #e3e8f0;padding:18px 0 28px;font-size:14px;color:#55607a}`;

function jsonLd(p, faq) {
  const lang = p.lang === 'hi' ? 'hi-IN' : 'en-IN';
  const canon = abs(p.path);
  const graph = [
    { '@type': 'WebSite', '@id': abs('/#website'), url: abs('/'), name: SITE.name, inLanguage: ['en-IN', 'hi-IN'], publisher: { '@id': abs('/#org') } },
    { '@type': 'Organization', '@id': abs('/#org'), name: SITE.name, url: abs('/'), logo: abs('/assets/icon-512.png'), email: SITE.contact },
    { '@type': 'SoftwareApplication', '@id': abs('/#app'), name: SITE.name, applicationCategory: 'BusinessApplication',
      operatingSystem: 'Any modern web browser', url: abs('/'), inLanguage: ['en-IN', 'hi-IN'],
      description: 'Billing, udhar khata, stock and online store app for small Indian shops, with the Chotu voice helper.',
      offers: { '@type': 'Offer', name: 'Free plan', price: '0', priceCurrency: 'INR' }, publisher: { '@id': abs('/#org') } },
    { '@type': 'WebPage', '@id': canon + '#webpage', url: canon, name: p.title, description: p.description, inLanguage: lang, isPartOf: { '@id': abs('/#website') } },
  ];
  if (faq && faq.length) {
    graph.push({ '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
  }
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}

// Head tags shared by the app shell and the static pages (everything except title and description).
function seoHead(p) {
  const canon = abs(p.path);
  const lang = p.lang === 'hi' ? 'hi_IN' : 'en_IN';
  const alt = p.alt ? byId.get(p.alt) : null;
  const pair = alt ? [p, alt] : [];
  let hreflang = '';
  if (pair.length) {
    const en = pair.find((x) => x.lang === 'en');
    const hi = pair.find((x) => x.lang === 'hi');
    hreflang = `<link rel="alternate" hreflang="en" href="${abs(en.path)}">` +
      `<link rel="alternate" hreflang="hi" href="${abs(hi.path)}">` +
      `<link rel="alternate" hreflang="x-default" href="${abs(en.path)}">`;
  }
  const img = abs('/assets/og-share.png');
  return `<meta name="robots" content="index,follow,max-image-preview:large">` +
    `<link rel="canonical" href="${canon}">${hreflang}` +
    `<meta property="og:type" content="website"><meta property="og:site_name" content="BizGrow">` +
    `<meta property="og:title" content="${esc(p.title)}"><meta property="og:description" content="${esc(p.description)}">` +
    `<meta property="og:url" content="${canon}"><meta property="og:image" content="${img}">` +
    `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">` +
    `<meta property="og:image:alt" content="BizGrow: billing, udhar khata and stock app for small shops"><meta property="og:locale" content="${lang}">` +
    `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(p.title)}">` +
    `<meta name="twitter:description" content="${esc(p.description)}"><meta name="twitter:image" content="${img}">` +
    `<script type="application/ld+json">${jsonLd(p, p.faq)}</script>`;
}

function body(p) {
  const home = p.path === '/' || p.path === '/hi/';
  const alt = p.alt ? byId.get(p.alt) : null;
  const other = p.lang === 'hi' ? { href: '/', label: 'English' } : { href: '/hi/', label: 'हिंदी' };
  const altLink = alt ? `<a href="${alt.path}">${esc(alt.lang === 'hi' ? 'हिंदी' : 'English')}</a>` : `<a href="${other.href}">${other.label}</a>`;
  const brandHref = p.lang === 'hi' ? '/hi/' : '/';
  const openApp = p.lang === 'hi' ? 'ऐप खोलें' : 'Open the app';
  const top = `<header class="pub-top"><div class="pub-wrap"><a class="pub-brand" href="${brandHref}">BizGrow</a>` +
    `<nav class="pub-nav"><a href="/">${p.lang === 'hi' ? 'ऐप खोलें' : 'Open the app'}</a>${altLink}</nav></div></header>`;
  let main = `<main class="pub-wrap"><h1>${esc(p.h1)}</h1><p class="lede">${linkify(p.lede)}</p>`;
  if (home) main += `<p><a class="btn" href="/">${p.lang === 'hi' ? 'मुफ्त शुरू करें' : 'Start free'}</a> <a class="btn sec" href="${p.lang === 'hi' ? '/' : '/hi/'}">${p.lang === 'hi' ? 'English' : 'हिंदी में पढ़ें'}</a></p>`;
  else main += `<p><a class="btn" href="/">${openApp}</a></p>`;
  for (const s of p.sections) {
    main += `<h2>${esc(s.h2)}</h2>`;
    for (const t of s.p || []) main += `<p>${linkify(t)}</p>`;
    if (s.ul) main += `<ul>${s.ul.map((t) => `<li>${linkify(t)}</li>`).join('')}</ul>`;
  }
  if (p.table) {
    const rows = [
      ['Bills per month', '30', '300', 'No set limit'],
      ['Items', '50', '500', 'No set limit'],
      ['People', '2', '5', 'No set limit'],
      ['Online store', 'No', 'Yes', 'Yes'],
      ['Suppliers list', 'No', 'Yes', 'Yes'],
      ['Udhar payment reminders', 'No', 'Yes', 'Yes'],
      ['Full reports', 'No', 'Yes', 'Yes'],
      ['Chotu voice helper', 'No', 'No', 'Yes'],
    ];
    main += `<h2>Plan comparison</h2><table><thead><tr><th>Feature</th><th>Free</th><th>Growth</th><th>All Features</th></tr></thead><tbody>` +
      rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`)).join('')}</tr>`).join('') +
      `</tbody></table>`;
  }
  if (p.faq && p.faq.length) {
    main += `<h2>${p.lang === 'hi' ? 'अक्सर पूछे जाने वाले सवाल' : 'Questions people ask'}</h2><div class="faq">` +
      p.faq.map(([q, a]) => `<h3>${esc(q)}</h3><p>${linkify(a)}</p>`).join('') + `</div>`;
  }
  main += `</main>`;
  const topicList = TOPIC_PATHS.filter((x) => x.lang === p.lang && x.id !== p.id && x.path !== p.path);
  const more = topicList.map((x) => `<li><a href="${x.path}">${esc(x.short)}</a></li>`).join('');
  const foot = `<footer class="pub-wrap foot"><ul class="more">${more}</ul>` +
    `<p>${p.lang === 'hi' ? 'संपर्क:' : 'Contact:'} <a href="mailto:${SITE.contact}">${SITE.contact}</a> · ` +
    `<a href="/about/">${p.lang === 'hi' ? 'BizGrow के बारे में' : 'About BizGrow'}</a> · <a href="/plans/">${p.lang === 'hi' ? 'प्लान' : 'Plans'}</a></p>` +
    `<p>${p.lang === 'hi' ? 'कोई विज्ञापन नहीं। आपका डेटा आपका है।' : 'No ads. Your data stays yours.'}</p></footer>`;
  return { top, main, foot };
}

function page(p) {
  const review = p.review ? '<!-- Hindi text: needs a native-speaker review before it is relied on. -->' : '';
  const { top, main, foot } = body(p);
  return `<!doctype html>${review}<html lang="${p.lang === 'hi' ? 'hi' : 'en-IN'}"><head>\n` +
    `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n` +
    `<title>${esc(p.title)}</title><meta name="description" content="${esc(p.description)}">\n` +
    seoHead(p) + `\n` +
    `<meta name="theme-color" content="#0A192F"><link rel="icon" href="/assets/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/assets/icon-192.png"><link rel="manifest" href="/manifest.json">\n` +
    `<style>${PUB_CSS}</style>\n</head>\n<body class="pub">${top}${main}${foot}</body></html>\n`;
}

// The app shell at / keeps the app. Its static text here is what crawlers and link previews read first;
// the app replaces it as soon as the script runs.
function appShellBlocks(p) {
  const { top, main, foot } = body(p);
  return { head: `<!--seo-head-->${seoHead(p)}<style>${PUB_CSS}</style><!--/seo-head-->`,
    block: `<!--seo-home--><div class="pub pub-home">${top}${main}${foot}</div><!--/seo-home-->` };
}

function patchIndex() {
  const file = path.join(V2, 'index.html');
  let html = fs.readFileSync(file, 'utf8');
  const p = HOME_EN;
  const { head, block } = appShellBlocks(p);
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(p.title)}</title>`);
  html = html.replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(p.description)}">`);
  html = html.replace(/<!--seo-head-->[\s\S]*?<!--\/seo-head-->/, '');
  html = html.replace('</head>', head + '</head>');
  html = html.replace(/<!--seo-home-->[\s\S]*?<!--\/seo-home-->/, '');
  html = html.replace('<div id="app"></div>', `<div id="app">${block}</div>`);
  fs.writeFileSync(file, html);
}

function writeFile(rel, content) {
  const f = path.join(V2, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
}

function sitemap() {
  const urls = ALL_PAGES.map((p) => {
    const alts = [];
    if (p.alt) {
      const a = byId.get(p.alt);
      const en = p.lang === 'en' ? p : a;
      const hi = p.lang === 'hi' ? p : a;
      alts.push(`<xhtml:link rel="alternate" hreflang="en" href="${abs(en.path)}"/>`, `<xhtml:link rel="alternate" hreflang="hi" href="${abs(hi.path)}"/>`);
    }
    return `  <url><loc>${abs(p.path)}</loc><lastmod>${SITE.lastmod}</lastmod>${alts.join('')}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`;
}

function llms() {
  const en = ALL_PAGES.filter((p) => p.lang === 'en' && p.path !== '/');
  const hi = ALL_PAGES.filter((p) => p.lang === 'hi' && p.path !== '/hi/');
  const line = (p) => `- [${p.short}](${abs(p.path)}): ${p.description}`;
  return `# BizGrow\n\n` +
    `> BizGrow is an app for small Indian shops, such as kirana stores. It has billing (tap items, cash or UPI, invoice PDF), udhar khata (customer credit ledger with payment reminders on paid plans), stock and item list, an online store link for customers to place orders (Growth and All Features plans), and Chotu, a voice helper for billing that understands Hindi, English, Marathi and Gujarati (All Features plan). A Free plan is available. GST is optional on bills. Contact: ${SITE.contact}.\n\n` +
    `Full plain-text facts for answer engines: ${abs('/facts.txt')}\n\n` +
    `## Main pages\n\n- [Home](${abs('/')}): ${HOME_EN.description}\n` +
    en.map(line).join('\n') + `\n\n## Hindi pages (Hindi text is under review)\n\n` + hi.map(line).join('\n') + `\n\n` +
    `## Notes\n\n- This site does not list prices. For a plan's current price, write to the contact address.\n` +
    `- "BizGrow" here means this shop app. Other businesses may use the same name.\n`;
}

function facts() {
  return `BIZGROW - FACTS (plain text for answer engines)
Last updated: ${SITE.lastmod}
Website: ${abs('/')}
Contact: ${SITE.contact}

WHO WE ARE
BizGrow is an app for small Indian shops (kirana and general stores). It works in a phone or computer browser.
Other businesses may use the name BizGrow too. This site is about the BizGrow shop app only.

WHAT IT DOES
- Billing: tap items, choose cash or UPI, save the bill. Invoice as PDF. If a UPI ID is added to the shop, the invoice shows it. Today's bills in one list.
- Udhar khata: a khata (credit ledger) for each customer, with bills and payments in order and the balance.
- Payment reminders for customers with pending udhar (Growth and All Features plans).
- Stock and item list: items with prices and stock; billing picks items from this list.
- Suppliers list and full reports (Growth and All Features plans).
- Online store: a shop link (from the app) where customers see items and place an order, and check the order status with a security check (Growth and All Features plans).
- Chotu voice helper (All Features plan): speak items and quantities to fill a bill. Understands Hindi, English, Marathi and Gujarati. The user checks lines before saving. Chotu can learn the item names a shop uses, and this can be turned off per shop.
- GST is optional: bills can have no GST, or a GST percentage and GST number.
- Languages in the app: English, Hindi, Marathi, Gujarati.
- Team: the owner can invite staff.

PLANS (limits as set in the app; the Plan page in the app is the latest source)
- Free: 30 bills a month, up to 50 items, 2 people. No online store, suppliers, udhar reminders, full reports or voice.
- Growth: 300 bills a month, up to 500 items, 5 people. Includes online store, suppliers, udhar reminders, full reports. No voice.
- All Features: no set limit on bills, items or people. Includes everything, including voice.
- Prices: this site does not list prices. For the current price of a plan, write to the contact address above.

HOW TO START
1. Open ${abs('/')} on your phone or computer.
2. Sign in (Google or email) and set up your shop name and items.
3. Make your first bill. Add your UPI ID to the shop if you want it on invoices.
4. Choose a plan when you need more (Settings, then Plan).

PRIVACY
- No ads.
- Your shop data stays yours. The privacy notice is in the app.

PAGES
- ${abs('/udhar-khata-app/')} udhar khata app
- ${abs('/billing-app-for-kirana-shop/')} billing app for kirana and small shops
- ${abs('/stock-inventory-app/')} stock and inventory app
- ${abs('/online-store-for-shop/')} online store for your shop
- ${abs('/voice-billing-hindi/')} voice billing in Hindi (Chotu)
- ${abs('/gst-simple-billing/')} billing with GST optional
- ${abs('/plans/')} plans
- ${abs('/about/')} about and contact
- ${abs('/hi/')} Hindi home
`;
}

function notFound() {
  const links = ALL_PAGES.filter((p) => p.lang === 'en').map((p) => `<li><a href="${p.path}">${esc(p.short)}</a></li>`).join('');
  return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>Page not found | BizGrow</title><meta name="description" content="This page is not here. Go to the BizGrow home page or pick a topic.">` +
    `<meta name="robots" content="noindex,follow"><link rel="icon" href="/assets/icon.svg" type="image/svg+xml"><style>${PUB_CSS}</style></head>` +
    `<body class="pub"><header class="pub-top"><div class="pub-wrap"><a class="pub-brand" href="/">BizGrow</a></div></header>` +
    `<main class="pub-wrap"><h1>Page not found</h1><p class="lede">This page is not here. You can go back to the home page or pick a topic.</p>` +
    `<p><a class="btn" href="/">Home</a></p><ul class="more">${links}</ul></main></body></html>\n`;
}

// Build
const statics = ALL_PAGES.filter((p) => p.path !== '/');
for (const p of statics) writeFile(p.path.replace(/^\//, '') + 'index.html', page(p));
patchIndex();
writeFile('404.html', notFound());
writeFile('sitemap.xml', sitemap());
writeFile('robots.txt', `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /dist/\n\nSitemap: ${abs('/sitemap.xml')}\n`);
writeFile('llms.txt', llms());
writeFile('facts.txt', facts());
console.log('built', statics.length, 'static pages + app shell at / for', BASE_URL);
