# BizGrow search guide

This guide is for the person who runs BizGrow. It covers getting the public pages found by Google, Bing and AI answer tools. Nothing here promises a ranking. New sites usually take weeks to months to show up.

The design notes are in `docs/specs/seo.md`.

## 1. Google Search Console

1. Open https://search.google.com/search-console and add a property. Use the address that is live now: `https://bizgrow.buildsit.workers.dev` (or the custom domain once it is set up, see step 3).
2. Pick the verification method "HTML tag". Google shows a line with a code in it. Send that code to the assistant when you are ready. The assistant adds it as a meta tag to the home page and deploys. Do not paste it anywhere else. The code is not a password, but it is only for your Search Console account.
3. After Google says the property is verified, open Sitemaps, enter `sitemap.xml`, and submit it.
4. Use URL Inspection on the home page and ask for indexing. Do this once for `/` and once for `/udhar-khata-app/`. Do not ask for many URLs at once.

Check each month: indexed pages, search queries, clicks, and any errors in the sitemap report.

## 2. Bing Webmaster Tools

1. Open https://www.bing.com/webmasters and sign in.
2. The easiest route is "Import from Google Search Console", which copies the verified site. Otherwise pick the HTML tag method, as in step 1.
3. Submit `sitemap.xml` under Sitemaps.

Bing data also feeds some AI answer tools, so this is worth doing even if Google is slow.

## 3. Custom domain (strongly recommended)

A short address you own (for example `bizgrow.in` or a shop-name domain) reads better to customers and to search engines than the workers.dev address. It is also the one change that makes the links from other sites stay with you.

Steps in Cloudflare:

1. Buy the domain, or move an existing domain to Cloudflare DNS.
2. In Cloudflare, go to Workers & Pages, open the `bizgrow-v2` worker, then Settings, then Domains & Routes, and add the custom domain. Cloudflare creates the DNS record and the HTTPS certificate.
3. Tell the assistant the new address. The change is one line: `BASE_URL` in `scripts/seo/site.mjs`. The assistant then regenerates the sitemap, robots file, llms.txt and facts page, rebuilds the bundle, runs the tests and deploys.
4. In Search Console and Bing, add the new address as a new property, verify it, and submit the new sitemap. Keep the workers.dev property too until the new one is showing pages.

The workers.dev address keeps working after the change, but the search engines will treat the custom domain as the main address because the page links point there.

## 4. Google Business Profile (only for a real shop)

If the shop has a public street address and customers visit it, create a profile at https://www.google.com/business. Use the real shop name, address, phone and hours. Link the BizGrow address as the website. Ask customers for reviews in the normal way, and never offer payment or gifts for a review.

If the business is online only or works from home, skip this step. A profile with a fake address breaks Google's rules.

## 5. Honest ways to get links

These help a site get found. Each takes time.

- The shop's own listings: Justdial, IndiaMART or local directories, if the shop already has a listing there. Use the same name and address everywhere.
- Local trade groups, shop owners' WhatsApp or Facebook groups, and local business events where the owner already takes part. Share the app and the udhar khata page when it helps someone.
- Write a short, true how-to post on a platform where the owner already writes (a blog, a YouTube or Instagram account) and link to the matching BizGrow page.
- Ask partners and friends who already use BizGrow to link to the site from their own site or profile, if they want to.

Do not buy links, join link exchanges, post the same text on many sites, or ask for fake reviews. These can get the site removed from search.

## 6. Answer tools and AI

The site gives these tools clear, true text:

- `/llms.txt` is a short map of the site.
- `/facts.txt` is a plain-text summary of what the app does and its plans.
- Each topic page answers one question in plain words.

Nothing else is needed. Keep the facts up to date when the app changes. Do not invent claims to make the answers look better.

## 7. Measurement checklist

Once a month:

- Search Console: indexed pages, top queries, clicks, sitemap status, any coverage errors.
- Bing Webmaster: same checks.
- Cloudflare analytics for the worker: visits to `/`, the topic pages and `/hi/`.
- Count sign-ups that came from a topic page, if the sign-up form records where the visitor came from. If it does not, ask the assistant to add that.
- Lighthouse (in Chrome DevTools) on the home page and one topic page: check the performance and SEO scores. Note any drop.
- Check that `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/facts.txt` and a missing page (for example `/no-such-page/`, which should show a 404 page) still work after each deploy.

## 8. What to avoid

- Store pages (links with `?shop=`) are set to noindex on purpose. Do not add them to the sitemap.
- Do not add prices, user counts or ratings to the public pages unless they are true and can be checked.
- Hindi pages are marked for review until a native speaker has read them. Remove the review note only after that review.
- No ranking promises to customers. Say "helps people find the app" instead.
