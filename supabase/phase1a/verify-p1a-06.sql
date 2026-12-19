-- verify-p1a-06: select only (run inside a read-only transaction by the harness). Returns check_name, result, evidence.
-- Expected: every row PASS. Stop condition: any FAIL.
select 'anon has no table rights in public' as check_name,
       case when count(*) = 0 then 'PASS' else 'FAIL' end as result,
       'rights=' || count(*) as evidence
  from pg_class c cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) p(priv)
 where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege('anon', c.oid, p.priv)
union all
select 'anon has no sequence rights in public',
       case when count(*) = 0 then 'PASS' else 'FAIL' end,
       'rights=' || count(*)
  from pg_class c cross join unnest(array['USAGE','SELECT','UPDATE']) p(priv)
 where c.relnamespace = 'public'::regnamespace and c.relkind = 'S' and has_sequence_privilege('anon', c.oid, p.priv)
union all
select 'authenticated lacks TRUNCATE, TRIGGER, REFERENCES, MAINTAIN on tables',
       case when count(*) = 0 then 'PASS' else 'FAIL' end,
       'rights=' || count(*)
  from pg_class c cross join unnest(array['TRUNCATE','TRIGGER','REFERENCES','MAINTAIN']) p(priv)
 where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege('authenticated', c.oid, p.priv)
union all
select 'no public function executable by anon or PUBLIC',
       case when count(*) = 0 then 'PASS' else 'FAIL' end,
       'functions=' || count(*)
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and (has_function_privilege('anon', p.oid, 'EXECUTE')
        or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                    where x.grantee = 0 and x.privilege_type = 'EXECUTE'))
union all
select 'plan, billing, promo, admin, voice and _sync_shop_plan closed to anon, authenticated, PUBLIC',
       case when count(*) = 0 then 'PASS' else 'FAIL' end,
       'functions=' || count(*)
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.proname ~ '^(admin_|billing_|promo|redeem_promo_code|request_plan_upgrade|get_my_plan$|get_plans$|is_platform_admin$|voice_|_sync_shop_plan$|_plan_)'
   and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE')
        or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                    where x.grantee = 0 and x.privilege_type = 'EXECUTE'))
union all
select 'default privileges give anon no rights',
       case when count(*) = 0 then 'PASS' else 'FAIL' end,
       'entries=' || count(*)
  from pg_default_acl d cross join lateral aclexplode(d.defaclacl) x
 where x.grantee = (select oid from pg_roles where rolname = 'anon');
