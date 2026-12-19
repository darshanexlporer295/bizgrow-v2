-- Rollback 03: re-enable the five plan-guard triggers (back to origin state 'O').
begin;

alter table public.shops enable trigger plan_guard_shop;

alter table public.bills enable trigger plan_guard_bill;
alter table public.staff_invites enable trigger plan_guard_people;
alter table public.products enable trigger plan_guard_product;
alter table public.suppliers enable trigger plan_guard_supplier;

commit;
