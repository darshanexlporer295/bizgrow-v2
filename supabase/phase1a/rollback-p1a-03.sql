-- Rollback p1a-03: re-enable the five plan-guard triggers (back to the origin state).
-- Hand-written (not generated). Restores: shops, bills, staff_invites, products, suppliers triggers enabled.
-- Expected result: rollback test in tests/run-phase1a.mjs PASS (pre-migration state restored).
-- Stop condition: any trigger is still disabled after this file runs.
begin;

alter table public.shops enable trigger plan_guard_shop;

alter table public.bills enable trigger plan_guard_bill;
alter table public.staff_invites enable trigger plan_guard_people;
alter table public.products enable trigger plan_guard_product;
alter table public.suppliers enable trigger plan_guard_supplier;

commit;
