# SEO, AEO and GEO for BizGrow

Status: built for the workers.dev address. Public pages are generated from one content file.

## Goals

- SEO: people searching for udhar khata, kirana billing, stock and similar terms can find a real page that explains the app.
- AEO (answer engines): short, plain answers in visible text, with FAQ JSON-LD only where the same questions are visible on the page.
- GEO (generative engines): clear facts in plain text (facts.txt, llms.txt) and stable URLs, so AI tools can quote BizGrow accurately.

Rules that apply to every page:

- Only true claims. No fake reviews, no invented user or shop counts, no fake prices, no trial claims, no "in seconds" speed claims.
- Prices are not listed on the site. The site says the current price is available by writing to the contact address.
- Plan limits on the site come from the plan seed in the database (Free, Growth, All Features). Change the site text when the seed changes.
- Hindi text is flagged for native-speaker review in each Hindi page (an HTML comment) until a reviewer confirms it.
- Login, billing and payment code are not touched by SEO work.

## Where things live

| Thing | File |
| --- | --- |
| Base web address (one line) | `scripts/seo/site.mjs` (`BASE_URL`) |
| Page text, FAQs, hreflang pairs | `scripts/seo/content.mjs` |
| Page generator, sitemap, robots, llms.txt, facts, 404 | `scripts/seo/build-seo.mjs` |
| Share image (1200x630 PNG) | `scripts/seo/make-share-image.py`, output `v2/assets/og-share.png` |
| Generated public pages | `v2/<topic>/index.html`, `v2/hi/...` |
| Pre-rendered home inside the app shell | `v2/index.html` (replaced by the app on load) |
| Plain-link nav on the app landing | `v2/assets/app.js` (`landingHTML`) |
| Static serving, 404, headers, noindex | `worker/index.mjs` (`serveStatic`, `cacheFor`) |
| Tests | `tests/seo/seo.test.mjs` |

## Page set

English: home `/`, `/udhar-khata-app/`, `/billing-app-for-kirana-shop/`, `/stock-inventory-app/`, `/online-store-for-shop/`, `/voice-billing-hindi/`, `/gst-simple-billing/`, `/plans/`, `/about/`.

Hindi: `/hi/`, `/hi/udhar-khata-app/`, `/hi/billing-app-for-kirana-shop/`, `/hi/voice-billing-hindi/`. Each is flagged for review.

Not indexed: `/?shop=...` (store catalogue links), `/dist/...` (single-file bundle), `/404.html`, the app and login routes. Store and dist responses carry `X-Robots-Tag: noindex, nofollow`. Private routes are left out of the sitemap.

hreflang: only real pairs (udhar, billing, voice, home) with `x-default` pointing to English. No `mr` or `gu` alternates exist because no Marathi or Gujarati pages exist.

## Structured data

Every public page has one JSON-LD `@graph` with WebSite, Organization, SoftwareApplication (Free plan, price 0 INR) and WebPage. FAQPage is added only when the page has a visible FAQ with the same questions.

## Meta and social

Each page has exactly one title, meta description, canonical link, h1, Open Graph block (`og:image` is the 1200x630 share image) and Twitter `summary_large_image` card.

## Crawl files

- `robots.txt`: allow all public paths, block `/api/` and `/dist/`, point to `sitemap.xml`.
- `sitemap.xml`: public pages only, with hreflang alternates.
- `llms.txt`: short map of the site for AI tools, links to facts.txt.
- `facts.txt`: plain-text facts (who, what, plans without prices, how to start, privacy, pages).
- `manifest.json` already exists for the app.
- `404.html`: real 404 page with noindex, served with HTTP status 404.

## Worker headers

- HTML and app shell: `cache-control: no-cache`.
- `/assets/*`: `public, max-age=3600, must-revalidate`.
- Images and fonts: `public, max-age=86400`.
- `.txt` and `.xml`: `public, max-age=3600`.
- Text types: robots.txt and llms.txt and facts.txt are `text/plain`, sitemap.xml is `application/xml`.

## Rebuild steps

1. Edit content in `scripts/seo/content.mjs`.
2. `node scripts/seo/build-seo.mjs` (regenerates pages, sitemap, robots, llms.txt, facts.txt, 404).
3. `python3 -I scripts/seo/make-share-image.py` only if the share image text changes.
4. Rebuild the single-file bundle: `node /workspace/agent/bizgrow-v2-build/build.js v2 v2/dist/bizgrow-v2.html` (the build keeps the app; the SEO head and static home are not carried into dist, which is intended).
5. `node --test tests/seo/seo.test.mjs`, then the existing smokes (landing, plan-logout, stage8).

## Custom domain

1. Buy the domain and add it to Cloudflare DNS.
2. In Cloudflare, open Workers & Pages, the bizgrow worker, Settings, Domains & Routes, and add the custom domain.
3. Change `BASE_URL` in `scripts/seo/site.mjs` to the new `https://` address (no trailing slash), then run `node scripts/seo/build-seo.mjs`. The share image needs no change because no URL is drawn on it.
4. Rebuild the bundle, run the tests, commit and push.
5. Add the new domain as a property in Search Console and submit the new sitemap. Keep the workers.dev address working; it still serves the same pages.

## Verification and tools (no secrets in the repo)

Search Console verification code is provided by the member when they are ready. It is added as a meta tag to `v2/index.html` only. No passwords, tokens or API keys are written in the repo or in messages.

## Honest limits

- No ranking promises. New sites usually take weeks to months to show in search, and the result depends on competition and on the content of the page.
- Backlinks should come from real places: the shop's own listings, a local business directory with a real listing, community groups where the member already takes part. No paid link schemes and no fake reviews.
- Google Business Profile only makes sense for a real physical shop with a public address. It is optional.

## Measurement checklist

- Search Console: indexed page count, queries, clicks, sitemap status (check monthly).
- Bing Webmaster Tools: same checks for Bing and for AI answer sources that use Bing data.
- Server logs or Cloudflare analytics: visits to each public page, sign-ups that come from them.
- Lighthouse on the home and one topic page (performance, SEO, accessibility) once a month.
- Re-run `node --test tests/seo/seo.test.mjs` after any content change.
