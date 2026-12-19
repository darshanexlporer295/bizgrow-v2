-- verify-p1a-04: select only (run inside a read-only transaction by the harness). Returns check_name, result, evidence.
-- Expected: every row PASS. Stop condition: any FAIL. Checks the five store functions (signatures as in the live database).
with f as (
  select p.oid, p.proowner, p.proacl
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('place_store_order', 'place_store_order_for_client', 'track_store_order',
                       'track_store_order_for_client', 'public_store_catalogue')
)
select 'all five store functions found' as check_name,
       case when count(*) = 5 then 'PASS' else 'FAIL' end as result,
       'found=' || count(*) as evidence
  from f
union all
select 'anon and authenticated have no EXECUTE on store functions',
       case when bool_or(has_function_privilege('anon', f.oid, 'EXECUTE') or has_function_privilege('authenticated', f.oid, 'EXECUTE'))
            then 'FAIL' else 'PASS' end,
       'functions checked=' || count(*)
  from f
union all
select 'PUBLIC has no EXECUTE on store functions',
       case when exists (select 1 from f, aclexplode(coalesce(f.proacl, acldefault('f', f.proowner))) x
                          where x.grantee = 0 and x.privilege_type = 'EXECUTE') then 'FAIL' else 'PASS' end,
       'functions checked=' || (select count(*) from f)
union all
select 'service_role has EXECUTE on every store function',
       case when bool_and(has_function_privilege('service_role', f.oid, 'EXECUTE')) then 'PASS' else 'FAIL' end,
       'functions checked=' || count(*)
  from f;
