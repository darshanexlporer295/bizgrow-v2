# Phase 1A database package index (branch phase1a-db-integrated)

Status: tested on PGlite (Postgres 17) with synthetic data only. Not applied to live. Nothing has been pushed or deployed.
Combined runner: `node supabase/phase1a/tests/run-all.mjs` (chain, child suites, integration tests, rollback diff).

## 1. Migrations in order

Each forward file runs in begin/commit. Each verify file is select only and runs in a read-only transaction; every row must be PASS (INFO allowed). Stop at the first FAIL.

| Order | Migration file | Verify (read only) | Rollback | Purpose | Depends on | Expected result | Stop condition |
|---|---|---|---|---|---|---|---|
| 1 | p1a-01-create-sale-server-price.sql | verify-p1a-01.sql | rollback-p1a-01.sql | Sale lines take the server sell price; create_sale not anon-executable | patch-03 | 8 rows: 7 PASS, 1 INFO (by design) | any FAIL; create_sale callable by anon |
| 2 | p1a-02-cost-owner-only.sql | verify-p1a-02.sql | rollback-p1a-02.sql | buy_price, cost and profit owner only | p1a-01; new front end deployed first | 13 rows, all PASS | any FAIL; front end still selects * on products |
| 3 | p1a-03-plan-guard-staged-disable.sql | verify-p1a-03.sql | rollback-p1a-03.sql | Staged disable of the five plan_guard triggers, plan_guard_shop first | live plan_guard_* triggers | 1 row PASS (5 triggers disabled) | any FAIL; a trigger still enabled after the step |
| 4 | p1a-04-store-lockdown.sql | verify-p1a-04.sql | rollback-p1a-04.sql | Five store functions: service_role only | patch-12, patch-20; Worker deployed | 4 rows PASS | any FAIL; anon or authenticated keeps EXECUTE |
| 5 | p1a-05-store-shop-phone-limits.sql | verify-p1a-05.sql | rollback-p1a-05.sql | Shop and phone limits; HMAC phone key helper; secret closed to API roles | p1a-04 | 10 rows PASS | any FAIL; failing rollback test |
| 5b | p1a-05b-place-order-one-phone-rule.sql | verify-p1a-05b.sql | rollback-p1a-05b.sql | Resolves the patch-20 phone-rule conflict: one rule (5 created orders an hour per shop and phone); track key uses the HMAC helper | p1a-05 | 7 rows PASS | any FAIL |
| 6 | p1a-06-grants-hygiene.sql | verify-p1a-06.sql | rollback-p1a-06.sql | anon has no table, sequence or function rights; authenticated loses TRUNCATE, TRIGGER, REFERENCES, MAINTAIN | p1a-04 | 6 rows PASS; check-grants zero violations | any FAIL; check-grants violation |
| 7 | p1a-07-rls-auto-enable-revoke.sql | verify-p1a-07.sql | rollback-p1a-07.sql | rls_auto_enable not executable by PUBLIC, anon or authenticated | none (independent) | 1 row PASS (or 'not present') | verify FAIL: take owner and ACL to the operator; do not change 03 to 06 for this |

Not in the chain: patch-10-lockdown (not live; superseded by p1a-04). Excluded on purpose.

## 2. SQL editor apply order (live)

1. p1a-01, verify-p1a-01
2. p1a-02, verify-p1a-02 (only after the new front end is live)
3. p1a-03, verify-p1a-03
4. p1a-04, verify-p1a-04 (only after the new Worker is live)
5. p1a-05, verify-p1a-05
6. p1a-05b, verify-p1a-05b
7. p1a-06, verify-p1a-06
8. p1a-07, verify-p1a-07 (last; independent of the others, so it can also be run on its own)

## 3. Deploy sequence

1. Frontend first (the change that stops reading cost fields from products and bill lines).
2. Worker second (store calls through service role, catalogue route, Turnstile, Worker-side limits, HMAC client key).
3. Database third: p1a-01, p1a-02, p1a-03, p1a-06 and p1a-07 once the frontend is live; p1a-04, p1a-05 and p1a-05b only once the Worker is live (they close the store RPCs that the old front end calls directly).
4. Verify after each file; run `run-all.mjs` against a test copy before any live step; run check-grants and self-check-verify.

## 4. Rollback

Roll back in reverse order: 7, 6, 5b, 5, 4, 3, 2, 1. The combined runner rolls back 7 to 1 on a fresh database and diffs the public-schema snapshot against the pre-chain state.
Covered by the snapshot: functions (definition hash and ACL), relations (ACL and RLS flag), triggers, policies, default privileges.
Not covered by the snapshot: private schema objects and the phone_key column. These stay on rollback because the no-drop rule applies (no table or column drops). Documented as a known gap.

## 5. Risk table

| Risk | Effect | Prevention |
|---|---|---|
| Old front end selects * from products after p1a-02 | Product screens fail; cost fields missing | Deploy the frontend first; p1a-02 only after it is live |
| Old front end calls store RPCs directly after p1a-04 | Public store and tracking fail | Apply p1a-04 and p1a-05 only with the Worker change |
| p1a-05b changes the phone key from md5 to HMAC | Tracking rows written before 5b keyed with md5 expire within 2 hours | Accept; run-all covers the new key |
| Repo tests store-checks.sql (about line 526) and patch-20-checks.sql (about lines 51, 81) expect 32-character md5 keys | Those files fail if run | Not run by run-all; update or retire them before using them as gates |
| Per-phone quota shared across visitors | A visitor's successful order uses the quota of the phone number | Residual risk; see decision 2 |
| rls_auto_enable verify fails (owner or ACL differs on live) | p1a-07 not effective | Take owner and ACL to the operator; do not change 03 to 06 |
| Concurrency | PGlite is one session; real concurrency is not tested | Load test on a test project before go-live |
| No idempotency key on create_sale or edit_sale_lines | Double submit can create two sales | Known limit; not changed in Phase 1A |

## 6. Decisions needed

1. Phone rule: keep the single rule in p1a-05b (5 created orders an hour per shop and phone), or remove it entirely (the Worker limits would then be the only phone control).
2. Victim quota: a successful order from a shared number uses that number's hourly quota. Accept, or change the key to include the client signal.
3. patch-10-lockdown: keep it excluded (current recommendation).
4. Repo store tests that expect md5 keys: update them to the HMAC key, or retire them.
5. rls_auto_enable: if the verify does not PASS on live, the owner needs to decide the next step.

## 7. Files

Forward: p1a-01 to p1a-07 (with p1a-05b). Verify: verify-p1a-01 to verify-p1a-07 (with 05b). Rollback: rollback-p1a-01 to rollback-p1a-07 (with 05b). Tests: tests/run-all.mjs, run-tests.mjs, run-phase1a.mjs, frontend-queries-test.mjs, rollback-test.mjs, harness.mjs, fixture files, stub-live-only.sql. Scripts: scripts/check-grants.mjs, scripts/grant-snapshot.mjs, scripts/self-check-verify.mjs, scripts/verify-readonly-check.mjs.
Run order documentation: MIGRATIONS.md.
