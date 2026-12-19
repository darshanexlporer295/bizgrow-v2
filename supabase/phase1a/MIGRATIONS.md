# Phase 1A migrations (DB stream)

Branch phase1a-db-lockdown. Test database: PGlite on Postgres 17.4, synthetic data only. Not applied to live.
Apply in order 03 to 07. Roll back in reverse. Every forward file runs in begin/commit; every verify file is select only and runs in a read-only transaction. Nothing is dropped.

| Migration | Forward file | Verify | Rollback | Depends on | Expected result | Stop condition |
|---|---|---|---|---|---|---|
| p1a-03 | p1a-03-plan-guard-staged-disable.sql | verify-p1a-03.sql | rollback-p1a-03.sql (hand-written) | live triggers plan_guard_* | 5 triggers disabled; rows PASS | any FAIL; any trigger still disabled after rollback |
| p1a-04 | p1a-04-store-lockdown.sql | verify-p1a-04.sql | rollback-p1a-04.sql (generated) | live patch-12, patch-20 | five store functions service_role only; rows PASS | any FAIL; anon or authenticated keeps EXECUTE |
| p1a-05 | p1a-05-store-shop-phone-limits.sql | verify-p1a-05.sql | rollback-p1a-05.sql (generated) | p1a-04; live patch-12 (store_client_log), patch-20 (store bodies) | phone_key column and index; HMAC matches RFC 4231 cases 1 and 2; secret closed to API roles; cleanup service_role only; rows PASS | any FAIL; a failing rollback-05 test |
| p1a-06 | p1a-06-grants-hygiene.sql | verify-p1a-06.sql | rollback-p1a-06.sql (generated) | p1a-04 | anon has no table, sequence or function rights; authenticated loses TRUNCATE, TRIGGER, REFERENCES, MAINTAIN; rows PASS; check-grants zero violations | any FAIL; check-grants violation |
| p1a-07 | p1a-07-rls-auto-enable-revoke.sql | verify-p1a-07.sql | rollback-p1a-07.sql (generated) | none (last, non-blocking) | rls_auto_enable not executable by PUBLIC, anon, authenticated; or 'not present' if the helper does not exist | verify FAIL: record it and take the owner and ACL to the operator; do not change 03 to 06 for this |

Full chain check: applied 03 to 07, each verify PASS; rollback 07 to 03 restores the pre-migration state.

Checks to run after any change:

- `node supabase/phase1a/tests/run-phase1a.mjs` (46 tests: before, after, rollback)
- `node supabase/phase1a/scripts/check-grants.mjs`
- `node supabase/phase1a/scripts/self-check-verify.mjs` (verify files: no write verbs, each runs read-only and PASSes)

Note: the verify and rollback checks for p1a-05 cover the phone rule as it works together with the live patch-20 phone rule (see db/INTERFACE.md, CONFLICT list).
