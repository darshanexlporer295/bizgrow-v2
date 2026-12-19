-- verify-p1a-05: select only (run inside a read-only transaction by the harness). Returns check_name, result, evidence.
-- Expected: every row PASS. Secret value is never selected; only its length is reported.
select 'phone_key column exists' as check_name,
       case when exists (select 1 from information_schema.columns where table_schema = 'public'
                          and table_name = 'store_client_log' and column_name = 'phone_key') then 'PASS' else 'FAIL' end as result,
       'store_client_log.phone_key' as evidence
union all
select 'HMAC helper exists', case when to_regprocedure('private._hmac_sha256(bytea,bytea)') is not null then 'PASS' else 'FAIL' end,
       'private._hmac_sha256(bytea,bytea)'
union all
select 'HMAC matches RFC 4231 test case 1',
       case when encode(private._hmac_sha256(decode(repeat('0b', 20), 'hex'), convert_to('Hi There', 'UTF8')), 'hex')
                 = 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7' then 'PASS' else 'FAIL' end,
       'RFC 4231 case 1'
union all
select 'HMAC matches RFC 4231 test case 2',
       case when encode(private._hmac_sha256(convert_to('Jefe', 'UTF8'), convert_to('what do ya want for nothing?', 'UTF8')), 'hex')
                 = '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843' then 'PASS' else 'FAIL' end,
       'RFC 4231 case 2'
union all
select 'phone key secret present (length only)',
       case when (select length(s.value) from private.store_secret s where s.name = 'phone_key_hmac') = 64 then 'PASS' else 'FAIL' end,
       'hex length=' || coalesce((select length(s.value)::text from private.store_secret s where s.name = 'phone_key_hmac'), 'none')
union all
select 'secret table closed to PUBLIC, anon, authenticated, service_role',
       case when not has_table_privilege('anon', 'private.store_secret', 'SELECT')
             and not has_table_privilege('authenticated', 'private.store_secret', 'SELECT')
             and not has_table_privilege('service_role', 'private.store_secret', 'SELECT')
             and not exists (select 1 from pg_class c, aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) x
                              where c.oid = 'private.store_secret'::regclass and x.grantee = 0)
            then 'PASS' else 'FAIL' end,
       'SELECT denied for anon, authenticated, service_role; no PUBLIC entry'
union all
select 'phone key helper not executable by anon, authenticated, PUBLIC',
       case when not has_function_privilege('anon', 'public._store_phone_key(text)', 'EXECUTE')
             and not has_function_privilege('authenticated', 'public._store_phone_key(text)', 'EXECUTE')
             and not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                              where p.oid = 'public._store_phone_key(text)'::regprocedure and x.grantee = 0 and x.privilege_type = 'EXECUTE')
            then 'PASS' else 'FAIL' end,
       'public._store_phone_key(text)'
union all
select 'both client-key wrappers use the phone key',
       case when position('_store_phone_key' in pg_get_functiondef('public.place_store_order_for_client(text,text,text,text,jsonb,text)'::regprocedure)) > 0
             and position('_store_phone_key' in pg_get_functiondef('public.track_store_order_for_client(text,text,text,text)'::regprocedure)) > 0
            then 'PASS' else 'FAIL' end,
       'both wrappers'
union all
select 'cleanup function exists and is service_role only',
       case when to_regprocedure('public.store_client_log_cleanup()') is not null
             and has_function_privilege('service_role', 'public.store_client_log_cleanup()', 'EXECUTE')
             and not has_function_privilege('anon', 'public.store_client_log_cleanup()', 'EXECUTE')
             and not has_function_privilege('authenticated', 'public.store_client_log_cleanup()', 'EXECUTE')
            then 'PASS' else 'FAIL' end,
       'public.store_client_log_cleanup()'
union all
select 'phone index exists',
       case when to_regclass('public.store_client_log_phone_idx') is not null then 'PASS' else 'FAIL' end,
       'store_client_log_phone_idx';
