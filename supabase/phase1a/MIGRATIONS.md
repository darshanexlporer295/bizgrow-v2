# Phase 1A migrations (branch phase1a-db-fixes)

Numbering: p1a-01 and p2a-02 only in this branch. p1a-03 to p1a-07 are reserved for the lockdown branch, so no collision.
Every row is tested on PGlite (Postgres 17) with the live-equivalent baseline. Tests are SQL role simulation, not real PostgREST.

## Migration table

| Migration | Purpose | Dependencies | Verify (read only) | Rollback | Expected result | Stop condition |
|---|---|---|---|---|---|---|
| p1a-01-create-sale-server-price.sql | Bill prices and cost come from the products table, not the browser. Adds edit_sale_lines (owner or manager) with the sale-time snapshot rule. Adds bills.note. | patch-03 (create_sale, edit_sale, _need, _audit) | verify-p1a-01.sql | rollback/rollback-p1a-01.sql (drops edit_sale_lines, restores patch-03 create_sale; bills.note stays) | 8 rows: 7 PASS, 1 INFO | Any FAIL row, or create_sale callable by anon |
| p1a-02-cost-owner-only.sql | Cost columns (products.buy_price, bill_items.cost) are not readable or writable by API roles. Owner reads cost through owner_product_costs and owner_bill_item_costs. Stock-keeper and owner write cost. Adds owner_export_json (cost keys owner only). | p1a-01 applied; front end deployed first | verify-p1a-02.sql | rollback/rollback-p1a-02.sql (restores table-wide grants, patch-03 day_summary and upsert_product, drops owner functions) | 13 rows, all PASS | Any FAIL row; front end still selects * on products |

## Rules that hold for both

- Snapshot: an existing bill line keeps its name, rate and cost. A quantity change keeps rate and cost. New or replaced lines take the current sell and buy price.
- Stock: decrements under row locks; cashier cannot go below zero; only the owner can override.
- Known limits: no idempotency key on create_sale or edit_sale_lines (a double submit creates a second bill). PGlite is one session, so real concurrency is not tested.

## Deploy sequence

1. Before: full runner (185 PASS, 0 FAIL), and frontend-queries-test with PHASE=pre02 (16 PASS, 6 expected FAIL because the owner functions do not exist yet).
2. Apply p1a-01 to the live database. Run verify-p1a-01.sql (read only). Stop if any FAIL.
3. Deploy the rebuilt front end (v2/dist/bizgrow-v2.html). It no longer relies on cost columns.
4. Apply p1a-02 immediately after step 3 (keep this window short). Run verify-p1a-02.sql. Run frontend-queries-test (post-02): 22 PASS expected.
5. After: re-run the full runner and the front-end test on the same commit.

## Risk table

| Risk | Effect | Likelihood | Prevention or mitigation |
|---|---|---|---|
| Old front end runs select * on products after 02 | Product list fails for every user | Certain if 02 goes first | Front end deploys first (step 3 before step 4) |
| New front end before 02: manager or cashier saves an item with no cost | Save fails with "Cost must be 0 or more" until 02 | Likely during the window | Keep the window short; run 02 right after the front end |
| Double submit on create_sale or edit | Two bills | Possible on slow networks | Decision: add an idempotency key (not in this branch) |
| Concurrency not really tested | Race on stock not proven under real parallel sessions | Unknown | Sequential simulation only; run a two-session test on a staging copy before go-live |
| Permissions parked (front end owner=true) | Staff see owner screens; database refuses cost and export | Certain now | Decision: role gating in the UI, or hide staff screens |
| Rollback | Grants go back to table-wide; bills.note left in place | Low | rollback-test (4 PASS) checks grants and function text |
| Server price replaces browser price | A stale screen bills at the current price | Low | Expected behaviour; tell staff to refresh before billing |

## Files in this folder

- verify-p1a-01.sql, verify-p1a-02.sql: read only; output check_name, result, evidence. scripts/verify-readonly-check.mjs must pass (no write or DDL keyword).
- rollback/: rollback-p1a-01.sql, rollback-p1a-02.sql.
- ROLE-MATRIX.csv: role by action (SQL role simulation).
- GREP-PROOF.tsv: where each cost surface sits, who can read it, and which test covers it.
