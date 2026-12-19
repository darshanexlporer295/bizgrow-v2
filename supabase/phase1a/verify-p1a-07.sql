-- verify-p1a-07: select only (run inside a read-only transaction by the harness). Returns check_name, result, evidence.
-- Expected: PASS, or 'not present' when the helper does not exist. Stop condition: FAIL (report; not blocking).
select 'rls_auto_enable not executable by anon, authenticated or PUBLIC' as check_name,
       case when to_regprocedure('public.rls_auto_enable()') is null then 'PASS'
            when has_function_privilege('anon', 'public.rls_auto_enable()', 'EXECUTE')
              or has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE')
              or exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                          where p.oid = 'public.rls_auto_enable()'::regprocedure and x.grantee = 0 and x.privilege_type = 'EXECUTE')
            then 'FAIL' else 'PASS' end as result,
       case when to_regprocedure('public.rls_auto_enable()') is null then 'not present' else 'present' end as evidence;
