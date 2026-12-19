-- Phase 1A migration p1a-03: staged plan-guard disable (COMMON.md decision 3).
-- Purpose: plans were removed from the app (commits a4aee42, fadc0db). The plan-guard triggers still block
--   shop creation and store use. Stage 1 (first, because it guards shop creation and the online store): shops.
--   Stage 2: bills, staff_invites (people), products, suppliers.
-- Reversible: triggers are DISABLED, not dropped. Functions and tables stay (no drops).
-- Depends on: live schema and patch-01..07 (triggers exist). No dependency on other p1a files.
-- Verify: verify-p1a-03.sql (select only). Rollback: rollback-p1a-03.sql (hand-written, re-enables the five triggers).
-- Expected result: verify-p1a-03 every row PASS (the five triggers are disabled, nothing is dropped).
-- Stop condition: any FAIL in verify-p1a-03, or rollback-p1a-03 does not restore the pre-migration trigger state.
begin;

alter table public.shops disable trigger plan_guard_shop;

alter table public.bills disable trigger plan_guard_bill;
alter table public.staff_invites disable trigger plan_guard_people;
alter table public.products disable trigger plan_guard_product;
alter table public.suppliers disable trigger plan_guard_supplier;

commit;
