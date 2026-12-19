# Phase 1A integrated test (local)

Run: `node tests/integration/run.mjs`. Exit 0 means every check passed. Exit 1 means at least one failed. Nothing is pushed and nothing touches a live or network database.

## What it is

A chain of real parts, all on this machine:

1. A headless Chromium page loads the store page (`v2/`) through the Worker in `worker/index.mjs`.
2. The Worker talks to `shim.mjs`, a local shim that serves a small part of the PostgREST HTTP surface.
3. The shim runs each request as a database role on PGlite (Postgres 17). The database has the Phase 1A migration chain applied (01 to 07, including 5b), with the fixture and the checks from the database branch.

Synthetic data only. Every key and secret is generated fresh for each run and is never printed. Keys in output are redacted.

## What it is NOT

- NOT real PostgREST. `shim.mjs` serves only `POST /rest/v1/rpc/<function>` and `GET /rest/v1/<table>?select=...&col=eq.value`. Anything else returns 404 or 405.
- NOT real Supabase auth. The shim checks an HS256 test token signed with a generated secret. It does not check the issuer, key rotation, expiry policy, or the real Supabase auth service.
- NOT real Turnstile. `browser.mjs` answers the Turnstile script with a test double that hands out `TEST-TS-` tokens. The Worker's siteverify call is answered by a local double that accepts each `TEST-TS-` token once.
- NOT real Cloudflare. The edge address header is set by the harness, not by the edge.
- NOT a real two-session test. Requests run one after another through one connection.
- NOT CSP enforcement. The Worker runs the CSP in report-only mode here.

## What it checks

- The database chain applies in order, and each verify step passes.
- The five store functions are denied to anon and to authenticated, and allowed to the service role.
- `create_sale` as an authenticated owner uses the database sell price, not the price the client sent.
- Non-owner staff (cashier, manager, stock-keeper, accountant) cannot read `products.buy_price` or `bill_items.cost`, by `select=*` or by explicit column, and cannot export cost. The owner can.
- In the browser: the catalogue has no cost, buy price or profit fields. An order is placed through the page with tampered prices in the request, and the database stores the server price. The order is tracked by reference and phone.
- Order limit: the 6th order from the same shop and phone within an hour is refused with a limited reply. Changing the client-key header or the user agent does not bypass it.
- Tracking limit: the 11th tracking check for one phone is refused with a limited reply.
- A failed or missing Turnstile check gets a 403 bot_check reply and makes zero database calls.
- The service key, the JWT secret, the Turnstile secret and the visitor-key secret appear in none of the Worker replies (headers or bodies) and not in the page source.

## Limits of the test

- The first order goes through the browser. The 6th-order and 11th-track refusals are sent over HTTP to the Worker, because each browser send gets a fresh Turnstile token and the test does not want to depend on the page's timing for the count.
- The 11th tracking refusal can come from either the per-phone limit or the per-shop-and-address limit. Both return the same reply, so this run does not show which one fired.
- The Worker's first-line limits are in memory. Each test run starts fresh. The database's own limit (per shop and phone, per hour, with keys derived from the secret) is the authority, and this test checks it through the same path.

## Reading the output

Each check prints PASS or FAIL with a short detail. The last line gives the counts. A FAIL is never converted into a pass.
