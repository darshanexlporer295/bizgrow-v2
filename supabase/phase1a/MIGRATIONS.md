# Phase 1A migrations (integrated DB branch phase1a-db-integrated)

Combined from phase1a-db-fixes (p1a-01, p1a-02) and phase1a-db-lockdown (p1a-03 to p1a-07), plus p1a-05b (patch-20 phone rule resolution).
Test database: PGlite on Postgres 17 (server_version_num checked in harness.mjs), synthetic data only. Not applied to live.
Forward files run in begin/commit; every verify file is select only and runs in a read-only transaction. Nothing is dropped.
Rollback files live in this folder (rollback-p1a-NN.sql). Roll back in reverse order.

## Migration table (apply in this order)

| Order | Migration | Verify (read only) | Rollback | Depends on | Expected result | Stop condition |
|---|---|---|---|---|---|---|
| 1 | p1a-01-create-sale-server-price.sql | verify-p1a-01.sql | rollback-p1a-01.sql | patch-03 (create_sale, edit_sale, _need, _audit) | 8 rows: 7 PASS, 1 INFO | any FAIL row; create_sale callable by anon |
| 2 | p1a-02-cost-owner-only.sql | verify-p1a-02.sql | rollback-p1a-02.sql | p1a-01; front end deployed first | 13 rows, all PASS | any FAIL row; front end still selects * on products |
| 3 | p1a-03-plan-guard-staged-disable.sql | verify-p1a-03.sql | rollback-p1a-03.sql (hand-written) | live plan_guard_* triggers | 5 triggers disabled; rows PASS | any FAIL; a trigger still disabled after rollback |
| 4 | p1a-04-store-lockdown.sql | verify-p1a-04.sql | rollback-p1a-04.sql (generated) | live patch-12, patch-20 | five store functions service_role only; rows PASS | any FAIL; anon or authenticated keeps EXECUTE |
| 5 | p1a-05-store-shop-phone-limits.sql | verify-p1a-05.sql | rollback-p1a-05.sql (generated) | p1a-04; patch-12 (store_client_log); patch-20 (store bodies) | phone_key column and index; HMAC matches RFC 4231 cases 1 and 2; secret closed to API roles; cleanup service_role only | any FAIL; failing rollback test |
| 5b | p1a-05b-place-order-one-phone-rule.sql | verify-p1a-05b.sql | rollback-p1a-05b.sql (exact patch-20 bodies) | p1a-05 (_store_phone_key) | place_store_order uses the one phone rule; track_store_order keys on HMAC phone key; rows PASS | any FAIL; a store order blocked by the old md5 key |
| 6 | p1a-06-grants-hygiene.sql | verify-p1a-06.sql | rollback-p1a-06.sql (generated) | p1a-04 | anon has no table, sequence or function rights; authenticated loses TRUNCATE, TRIGGER, REFERENCES, MAINTAIN; check-grants zero violations | any FAIL; check-grants violation |
| 7 | p1a-07-rls-auto-enable-revoke.sql | verify-p1a-07.sql | rollback-p1a-07.sql (generated) | none (last, independent) | rls_auto_enable not executable by PUBLIC, anon, authenticated; or 'not present' | verify FAIL: record it and take owner and ACL to the operator; do not change 03 to 06 for this |

## Conflicts resolved in the merge (phase1a-db-fixes into integrated, then phase1a-db-lockdown into integrated)

| File | Conflict | Resolution |
|---|---|---|
| tests/harness.mjs | Both branches wrote a harness with different exports | One harness. Exports from both: baseline({extra}), testDb(), asRole, expectError, migrate, rollback, verify, snapshot, FIXTURE and FIXTURE_LOCKDOWN. Version check 17 applied to both. PGlite path from env PGLITE_PATH, default scratch-tools/pg17 (0.3.16, PG 17). |
| tests/fixture.sql | Same slugs (test-shop-a, test-shop-b) with different data (fixes: store disabled; lockdown: store enabled, plan all) | Fixes keeps tests/fixture.sql. Lockdown moved to tests/fixture-lockdown.sql. Both suites keep their own data. |
| scripts/check-grants.mjs | Two different tools with the same name | Lockdown keeps scripts/check-grants.mjs (violation check: DENY_FN, STORE_FN). Fixes renamed to scripts/grant-snapshot.mjs (snapshot and diff tool). tests/rollback-test.mjs points to grant-snapshot.mjs. |
| MIGRATIONS.md | Two tables | This file: one table in order. |
| rollback-p1a-01.sql, rollback-p1a-02.sql | Fixes kept them in rollback/ | Moved to the folder root (git mv) so all rollbacks sit in one place. Paths updated in tests. |

## Rules that hold for all migrations

- Snapshot: an existing bill line keeps its name, rate and cost. A quantity change keeps rate and cost. New or replaced lines take the current sell and buy price.
- Stock: decrements under row locks; cashier cannot go below zero; only the owner can override.
- Store: the five store functions are service_role only after p1a-04. Client limits key on shop and phone, so changing p_client_key does not reset them.
- Known limits: no idempotency key on create_sale or edit_sale_lines. PGlite is one session, so real concurrency is not tested.

## Checks to run after any change

- `node supabase/phase1a/tests/run-all.mjs` (combined runner: chain, child suites, integration tests, rollback)
- `node supabase/phase1a/scripts/check-grants.mjs` (zero violations)
- `node supabase/phase1a/scripts/self-check-verify.mjs` (verify files: no write verbs, each runs read-only and PASSes)

## Deploy sequence

See PACKAGE/PACKAGE-INDEX.md. Frontend first, then p1a-02; the store and phone migrations are applied with the Worker change.
