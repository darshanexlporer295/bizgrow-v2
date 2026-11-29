// ONE PLACE for the public web address. Every absolute link, canonical tag, sitemap entry and llms.txt
// link is built from BASE_URL. When a custom domain is bought, change the one line below, then run:
//   node scripts/seo/build-seo.mjs
// and rebuild the single-file bundle (see docs/SEO-GUIDE.md, step 3).
export const BASE_URL = 'https://bizgrow.buildsit.workers.dev';

export const SITE = {
  name: 'BizGrow',
  contact: 'revobuildsit@gmail.com',
  lastmod: '2026-11-29',
  locale: { en: 'en_IN', hi: 'hi_IN' },
};

export function abs(p) {
  return BASE_URL.replace(/\/+$/, '') + p;
}
