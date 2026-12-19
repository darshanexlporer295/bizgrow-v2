# Phase 1A web: Worker interface

Branch phase1a-worker-headers (local only, not pushed). Code: worker/index.mjs, worker/headers.mjs, wrangler.jsonc.
This file is the interface record. Each mismatch with phase1a/db/INTERFACE.md is marked CONFLICT.


> Correction note (phase1a-integrated-test). Sections 2, 3 and 9 are stale. They predate Worker commit b6f7a21, so the limit texts and the CONFLICT numbers in them do not match the code. Current limits are in worker/index.mjs (RULES, ORDER_PHONE_RULE). The phone rule is 5 orders an hour per shop and phone, and 10 tracking checks a quarter per phone. Database branch phase1a-db-integrated (17e2310) adds migration 5b (one phone rule). Read sections 2, 3 and 9 against the code and the database branch before relying on them.

## 1. Routes

Static site: the Worker serves ./v2 through the ASSETS binding (run_worker_first is on). Other routes:

| Method | Path | Purpose | Limit (in memory, see 5) |
|---|---|---|---|
| GET | /api/public/store?shop=<slug> | Public catalogue | ip 600/hour |
| GET | /api/public/bot-check | Returns {enabled, siteKey} for the Turnstile widget | none |
| POST | /api/public/order | Place an order | ip 10/hour, phone 20/hour, shop 300/hour |
| POST | /api/public/track | Track an order by ref and phone | ip 10/15 min, phone 20/15 min, shop 300/15 min |
| POST | /api/csp-report | CSP report sink (counts only) | 10 KB body, max 20 items |
| any other /api/* | 404 JSON | | |

Static: cache rules as in worker/index.mjs; x-robots-tag noindex for ?shop, ?demo, /dist/ and 404.

## 2. Request and response shapes

- GET /api/public/store: response {found, shop:{name, phone, city, lang}, items:[{id, name, category, unit, price, max_qty}]}; unknown shop gives found:false.
- POST /api/public/order: body {shop, name, phone, note, items, turnstile_token}; items are {product_id, qty}. Only product_id and qty go to the database. Response ok with the order ref, or an error (below).
- POST /api/public/track: body {shop, ref, phone, turnstile_token}. Response {ok:true, ...order status} or {ok:false, limited:true, error:"Too many tries for now. Please wait a few minutes and try again, or call the shop."}.
- POST /api/csp-report: accepts the browser report, returns 204, logs counts only (event csp_report). No IP, no URL query.
- Body limit on order and track: 8 KB.

## 3. Error codes

| Status | Code or text | When |
|---|---|---|
| 503 | bot_check_off | Turnstile site or secret missing: fail closed, before any database call |
| 503 | "Service unavailable" | A store secret is missing (no detail given) |
| 405 | | Wrong method |
| 413 | CHECK_DETAILS | Body over 8 KB |
| 400 | CHECK_DETAILS | Shape check failed |
| 403 | bot_check | Turnstile refused |
| 503 | bot_check | Turnstile unreachable |
| 503 | bot_check (no connecting IP) | Cannot build the visitor code |
| 400 | "Too many orders from you for now..." | Order limit refused |
| 200 | limited:true | Track limit refused |
| 503 | PAUSED | Store function missing (404 or PGRST202). No fallback to the older function. |
| passthrough | P0001 or 22023 only | Database message is shown; every other database error gives the generic message |

## 4. Store functions (service role, via /rest/v1/rpc)

The Worker calls PostgREST at SUPABASE_URL + /rest/v1/rpc/<name> with the service role key. Five names exist in the database:

1. public_store_catalogue {p_slug}: used by the Worker.
2. place_store_order {...}: older name, not called by the Worker.
3. place_store_order_for_client {p_slug, p_name, p_phone, p_note, p_items, p_client_key}: used by the Worker.
4. track_store_order {p_slug, p_ref, p_phone}: older name, not called by the Worker.
5. track_store_order_for_client {p_slug, p_ref, p_phone, p_client_key}: used by the Worker.

The Worker never falls back from a *_for_client function to an older name.

## 5. Secrets and variables (names only)

Secrets: TURNSTILE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY, STORE_CLIENT_KEY_SECRET.
Variables: TURNSTILE_SITE_KEY, SUPABASE_URL, SECURITY_HEADERS_MODE (default off; only report-only adds headers), SUPABASE_ANON_KEY (not used by the Worker).
The site key and the publishable key are public by design. Never print any secret value.

## 6. Order of operations (order and track)

1. refuseWithoutBotCheck (503 bot_check_off)
2. refuseWithoutStoreSecrets (503 Service unavailable)
3. Method check (405)
4. readObject (8 KB max; 413)
5. Shape check (400)
6. botGate: Turnstile siteverify (403 or 503)
7. visitorOf: HMAC-SHA256 over the IP and a coarse UA hash, keyed with STORE_CLIENT_KEY_SECRET (503 with no IP)
8. limitCheck (ip, phone, shop)
9. callRpc (the *_for_client function)

The phone key is an HMAC over the shop and the phone digits. The IP limit uses a separate IP-only key.

## 7. Limits: storage and weakness

- Worker limits live in a module-level Map (hits) in each isolate. They reset on a cold start and are not shared between isolates or edge locations. They are a first brake, not the real limit.
- The database limits (migration 05) are the authoritative ones: they are stored in the database and shared by all callers. See section 9.
- Smallest improvement: move the Worker counters to a Durable Object (one object per shop or per IP-hash) or to KV with a short window. Do not enable it yet: it needs its own review and a cost check. Until then, the database limits carry the load.

## 8. Headers and CSP (report-only)

worker/headers.mjs adds, only when SECURITY_HEADERS_MODE is 'report-only': Content-Security-Policy-Report-Only, Reporting-Endpoints (csp-endpoint=/api/csp-report), Strict-Transport-Security (max-age 86400), X-Content-Type-Options nosniff, Referrer-Policy strict-origin-when-cross-origin, Permissions-Policy (camera self, others denied), X-Frame-Options DENY, Cross-Origin-Opener-Policy same-origin-allow-popups.

Policy text (report only, not enforced):

default-src 'self'; script-src 'self' https://challenges.cloudflare.com https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: <Supabase origin>; connect-src 'self' https://challenges.cloudflare.com <Supabase origin> wss://<Supabase host>; frame-src https://challenges.cloudflare.com; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; report-uri /api/csp-report; report-to csp-endpoint

Violation list (audit, tests/browser/csp-audit.mjs, Chromium): the static count in v2/dist/bizgrow-v2.html is 22 inline script blocks (no src). The browser run recorded 2 script-src-elem violations (inline) on that page before the page stalled on an outside address; the full 22 are expected but not confirmed in this run. Other pages: 0 violations. Inline event handlers (onclick, onchange) also break the policy in app.js (lines 190, 494, 700) and were removed in v2-store.js and v2-invoice.js by the current diff.

Path to enforce: (a) move the 22 inline blocks in dist into external files (preferred; then drop 'unsafe-inline' from script-src) or (b) have the Worker add a per-response nonce or hashes to those blocks. Remove inline handlers from app.js first. Then run the report-only policy in preview for a week, check the report counts, and only then switch the header name to Content-Security-Policy. Not done here.

## 9. CONFLICT list against phase1a/db/INTERFACE.md

- CONFLICT 1 (order phone limit): DB allows 5 orders per shop and phone per hour; the Worker allows 20 per hour. The Worker is looser. The DB still refuses the sixth, so the DB decides.
- CONFLICT 2 (track phone limit): DB 10 per 15 min; Worker 20 per 15 min. Same direction.
- CONFLICT 3 (track limited key): DB returns the text under "message"; the Worker returns it under "error". The front end checks data.limited, so the flow works, but the key names differ.
- CONFLICT 4 (phone normalisation): Worker hashes all digits; DB uses the last 10 digits. A +91 form and a bare 10-digit form land in different buckets in the Worker but the same one in the DB.
- CONFLICT 5 (order limit scope): DB 10 per hour keyed by IP plus UA hash; Worker 10 per hour keyed by IP only. The same number means a different scope.
- CONFLICT 6 (migration file): the DB store lockdown is supabase/phase1a/04 (apply order 03, 04, 05, 06, 07). The Worker repo has supabase/patch-10-lockdown.sql, a different file. The deploy step must name the 04 file explicitly.

## 10. Live deployment order (not run; for the main assistant)

1. Confirm migrations 03 and 04 from the DB stream are applied in the right order on the preview database first, not live.
2. Set Worker secrets by name on the preview Worker: TURNSTILE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY, STORE_CLIENT_KEY_SECRET. Set vars TURNSTILE_SITE_KEY, SUPABASE_URL. Do not paste values into chat or files.
3. Deploy the Worker to preview only (SECURITY_HEADERS_MODE=report-only there). Do not touch production.
4. Verify the store on preview: catalogue loads, a test order goes through, tracking works.
5. Only then run migration 04 (the DB stream's file, not patch-10) on the live database, with the owner's approval. Keep the rollback script ready first.
6. Verify a direct anon call to place_store_order_for_client and to the older functions fails, and that the Worker path still works.
7. Rollback: re-grant the previous function privileges from the saved script; set the Worker route back to the previous version with wrangler rollback; keep SECURITY_HEADERS_MODE off.

## 11. Preview test checklist

- Login and the owner screens load.
- Billing app: create a sale and a bill.
- Store catalogue loads for a test shop; items, prices and images show.
- Order: place an order, see it, and track it with the ref and phone.
- Invoice: opens and prints.
- Fonts and images load (no blocked requests in the console).
- Database calls go through the Worker for the store routes; no direct anon store calls.
- CSP report arrives: a deliberate test report reaches /api/csp-report and is counted.
- Headers present on preview with SECURITY_HEADERS_MODE=report-only.
- Production (mode off): none of the security headers are present.

## 12. Security audit results (this branch)

- Store and invoice (v2-store.js, v2-invoice.js): every user field is escaped. The inline handlers were replaced by listeners (fix). XSS test: tests/browser/xss-audit.mjs. Invoice: PASS with hostile payloads. Store and demo order list / khata pages: NOT EXERCISED. The audit loads the built page, which renders the store and the app only partly in headless mode (an outside-page block and a demo auth step). These checks are still open; the code review of v2-store.js found every field escaped.
- app.js (report only, not edited): line 700 (invite link) puts an unescaped link in an attribute: NEEDS DECISION (low, token from the server). Line 669 x.priority unescaped: OK (server enum), recommend esc. Lines 214 and 248 (REVO cards) unescaped r.tag/title/body: OK (static constants), recommend esc. Lines 439, 555, 718, 498: escaped: OK. Inline handlers at 190, 494, 700 break the CSP: NEEDS DECISION (part of the CSP path).
- Proposed app.js diff: at line 700 use esc(link) in the value attribute and replace the onclick with a listener; at line 669 use esc(x.priority); at 214 and 248 use esc(r.tag), esc(r.title), esc(r.body).
- supabase-api.js line 574 printPage: esc(title) and caller-built bodyHtml (tableHtml) to be checked by the owner: NEEDS DECISION.
