-- verify-p1a-03: select only (run inside a read-only transaction by the harness). Returns check_name, result, evidence.
-- Expected: every row PASS. Stop condition: any FAIL.
with t as (
  select count(*) as disabled
    from pg_trigger tg
   where not tg.tgisinternal
     and tg.tgname in ('plan_guard_shop', 'plan_guard_bill', 'plan_guard_people', 'plan_guard_product', 'plan_guard_supplier')
     and tg.tgenabled = 'D'
)
select 'five plan_guard triggers exist and are disabled' as check_name,
       case when disabled = 5 then 'PASS' else 'FAIL' end as result,
       'disabled=' || disabled as evidence
  from t;
