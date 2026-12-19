# BizGrow

BizGrow is a small billing, stock and credit (udhar) app for shops in India. It was built by one person, RÊVO, and tested with synthetic data only.

BizGrow was shut down as a business. It now lives on as a free portfolio demo. No ads. No loan spam.

This repo is the portfolio copy of the project: the app, its public pages, the Cloudflare Worker, the database files and the tests.

Live demo site: https://bizgrow.buildsit.workers.dev

## What it is

- A simple app for a shop owner: sell at the counter, keep bills, keep stock, track udhar (money owed by customers), expenses, suppliers and tasks.
- An online order page for each shop, with order tracking.
- Public pages for search (home, online store, billing app pages, Hindi page, about).
- A browser-only demo that needs no account and no password.

No real shop, user, customer or payment data is in this repo.

## Status

- Shut down as a business. No live customers are claimed.
- Free portfolio demo. No ads. No loan spam.
- No real users, revenue, testimonials or traction are claimed. The demo data is made up.
- Sign-in: Google sign-in only. Email sign-in is not offered in the live app.
- Permissions are parked. Every signed-in user currently has full access. Roles (owner, manager, cashier, stock-keeper, accountant) are named in the database design but are not enforced in the app yet.
- Security fixes for the public store functions and cost data are being made in Phase 1A (see Security notes).

## What is built (checked in the repo)

| Feature | Where to look |
|---|---|
| Home, sell, bills, khata (udhar), stock, expenses, reports, suppliers, tasks, store, team, privacy, settings | `v2/assets/app.js` (navigation list, around line 54) |
| Languages: English, Hindi, Marathi, Gujarati | `v2/assets/i18n.js` |
| Google sign-in through Supabase | `v2/assets/supabase-api.js` (around lines 759 and 775) |
| Six sign-up questions; Continue waits until the consent box is ticked | `v2/assets/v2-signup.js` (lines 2 and 136) |
| Udhar list with days late, and reminder drafts you edit before WhatsApp opens | `v2/assets/v2-udhar.js` (lines 2 and 70) |
| Bills and invoice page; print or save as PDF with the browser's print dialog | `v2/assets/v2-invoice.js` (lines 14 and 166) |
| GST rate per product, from a fixed list | `v2/assets/app.js` (line 602, field `gst_rate`) |
| GST number (GSTIN) setting for the shop, printed on the invoice | `v2/assets/app.js` (line 722), `v2/assets/v2-invoice.js` (line 174) |
| Audit log, with undo for owner or manager | `v2/assets/v2-audit.js`, `supabase/patch-03.sql` (function `undo_audit`, line 991) |
| Evening summary for owner and manager, shared on WhatsApp | `v2/assets/v2-summary.js` (line 1) |
| Online order and order tracking, with Turnstile check and per-connection limits (10 orders an hour, 10 tracking tries per 15 minutes) | `worker/index.mjs` (lines 1 to 13 and 125 to 130) |
| Browser-only demo (`?demo=1`) | `v2/assets/supabase-api.js` (lines 2 to 12), `v2/assets/mock-api.js` |
| Generated public pages, sitemap, robots.txt, llms.txt and facts.txt | `scripts/seo/build-seo.mjs` |

GST in plain words:
- Each product has a GST rate picked from a fixed list. The rate is set per item.
- Each shop has a GST number (GSTIN) setting. It is printed on the invoice.
- Bills do not calculate GST totals yet. The app does not file GST returns.
- A browser-only GST demo invoice is planned for a later phase. It is not built yet.

## What is parked

- Voice assistant (Chotu). It is not in the app and no voice billing is offered. The code was deleted from the main branch in commit fadc0db; it is still in git history.
- Plans, payments and promo codes. Removed from the app in commit a4aee42 and deleted in fadc0db. Still in git history.
- Role-based permissions. Parked in `parked/permissions/`. Every signed-in user has full access for now.
- Split payments, MRP fields and a tax-inclusive or tax-exclusive toggle. Not built.
- Case study and portfolio assets. Not in the repo yet.

## Stack

- Front end: plain HTML, CSS and vanilla JavaScript (`v2/`). No framework.
- Public pages: generated static HTML (`scripts/seo/`).
- Server: Cloudflare Worker (`worker/index.mjs`, `wrangler.jsonc`).
- Database and sign-in: Supabase (Postgres with row-level security, SQL files in `supabase/`).
- Bot check: Cloudflare Turnstile on the public order and tracking routes.
- Tests: Node's built-in test runner and plain Node scripts. No npm packages are needed.

## Run locally

You need Node.js 20 or newer. No account is needed for the demo.

1. Build the generated files and the single-file demo, and run the tests:

   ```
   npm run build
   ```

   This runs `scripts/build.sh`. It needs no network and deploys nothing. See the Tests section.

2. Open the demo in a browser, either:
   - open `v2/dist/bizgrow-v2.html` with `?demo=1` added to the address, or
   - serve the `v2/` folder with any static file server (for example, `python3 -m http.server 8000` run inside `v2/`) and open `http://localhost:8000/?demo=1`.

   Always add `?demo=1`. Without it, the app tries to reach the live Supabase project when the connection settings are present.

3. In the demo, the sign-in screen accepts any email address and any password of 8 or more characters. Nothing is checked, and the data stays in the browser. Clearing the browser's site data deletes the demo data.

Deploying the Worker needs a Cloudflare account and a Supabase project. Deploy steps are not in this README.

## Tests

`npm run build` runs these, in order:

1. `node scripts/seo/build-seo.mjs` regenerates the public pages, sitemap, robots.txt, llms.txt and facts.txt.
2. `node scripts/build-dist.cjs v2 v2/dist/bizgrow-v2.html` rebuilds the single-file demo.
3. `node --test tests/seo/seo.test.mjs` runs the SEO checks (13 tests).
4. `node tests/public-routes-smoke.mjs` runs the Worker route checks (39 checks). Turnstile and the database are mocked. No network.

`npm test` runs steps 3 and 4 only.

`tests/landing-smoke.js` needs a browser and a separate helper that is not in this repo, so it is not part of the build. `supabase/tests/run-checks.cjs` needs a scratch database address and must never point at the live database.

## Folder map

| Folder or file | What it is |
|---|---|
| `v2/` | The current app and public pages. `v2/dist/bizgrow-v2.html` is the single generated file. |
| `worker/` | The Cloudflare Worker: public order, tracking and bot-check routes, and static files. |
| `supabase/` | Database schema, numbered patch files and checks. Patches are not all run on every database. |
| `scripts/` | Build script (`build.sh`), dist builder (`build-dist.cjs`), SEO generator (`seo/`), post-keys check. |
| `tests/` | Offline tests (`seo/`, `public-routes-smoke.mjs`) and one browser smoke script. |
| `docs/` | Setup notes, key notes, SEO and payments guides, and feature specs (`docs/specs/`). |
| `original/` | An earlier copy of the app, kept for comparison. Not used by the live site. |
| `parked/` | Code for parked features (role permissions). Not used by the live site. Voice and plans code was deleted and is only in git history. |
| `google-sheet/` | An older Google Sheets and Apps Script version. Not used by the live site. |
| `CHANGES.md` | Change history of the app. |
| `README.txt` | A short pointer to this README and the demo. |
| `package.json` | npm scripts: `build` and `test`. No dependencies. |

## Security notes

Honest list. These are known limits. Phase 1A is fixing them, and some are not fixed yet.

- The public store functions (order, tracking, catalogue) can be called directly at the database level by anonymous callers. Lockdown to the Worker only is planned in Phase 1A and is not live yet.
- The database lets the cashier role read product cost (buy price). A fix to keep cost and profit for the owner only is planned in Phase 1A and is not live yet.
- The Worker does not send security headers yet (Content Security Policy, HSTS, frame and referrer rules). These are planned in Phase 1A as report-only first.
- The Worker uses the public (publishable) database key until a server-side key is set as a Worker secret.
- Permissions are parked. Every signed-in user has full access.
- The Worker limits are per connection and reset with each Worker instance. The database has its own limits.
- Older commits in git history contain old demo material. History was not rewritten. The current files do not contain any demo password.
- No secrets are in the repo. The only keys are the public project address and the publishable key, which are public by design. Service keys and tokens must never be committed.

To report a security problem, use the contact below.

## Contact

- Instagram: @revobuildsit (main)
- Email: revobuildsit@gmail.com (secondary)
