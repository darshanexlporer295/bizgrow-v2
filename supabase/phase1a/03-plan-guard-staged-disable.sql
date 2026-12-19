-- Phase 1A migration 03: staged plan-guard disable. Plans were removed from the app (commits a4aee42, fadc0db).
-- Stage 1 (first, because it guards shop creation and the online store): shops.
-- Stage 2: bills, staff_invites (people), products, suppliers.
-- Reversible: triggers are DISABLED, not dropped. Functions and tables stay (no drops).
begin;

alter table public.shops disable trigger plan_guard_shop;

alter table public.bills disable trigger plan_guard_bill;
alter table public.staff_invites disable trigger plan_guard_people;
alter table public.products disable trigger plan_guard_product;
alter table public.suppliers disable trigger plan_guard_supplier;

commit;
