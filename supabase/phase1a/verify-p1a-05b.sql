-- verify-p1a-05b: select only (run inside a read-only transaction by the harness). Returns check_name, result, evidence.
-- Expected: every row PASS. Stop condition: any FAIL. Structure only; behaviour is tested in run-all.mjs.
with f as (
  select p.oid, p.proname, pg_get_functiondef(p.oid) as def, p.proacl, p.proowner
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('place_store_order', 'track_store_order')
)
select 'both store functions found once each' as check_name,
       case when count(*) = 2 then 'PASS' else 'FAIL' end as result,
       'found=' || count(*) as evidence
  from f
union all
select 'place_store_order has the single 5 per hour phone rule',
       case when bool_and(position('if v_recent >= 5 then' in def) > 0 and position('interval ''60 minutes''' in def) > 0)
             and bool_or(proname = 'place_store_order') then 'PASS' else 'FAIL' end,
       'checked=' || count(*)
  from f where proname = 'place_store_order'
union all
select 'place_store_order no longer has the seen or unseen 10 minute rule',
       case when bool_and(position('v_seen' in def) = 0 and position('interval ''10 minutes''' in def) = 0) then 'PASS' else 'FAIL' end,
       'checked=' || count(*)
  from f where proname = 'place_store_order'
union all
select 'track_store_order keys the phone with the HMAC helper',
       case when bool_and(position('public._store_phone_key(p_phone)' in def) > 0 and position('md5(v_shop' in def) = 0)
            then 'PASS' else 'FAIL' end,
       'checked=' || count(*)
  from f where proname = 'track_store_order'
union all
select 'HMAC phone key helper exists',
       case when exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '_store_phone_key')
            then 'PASS' else 'FAIL' end,
       'helper present'
union all
select 'phone key secret row exists (value not shown)',
       case when exists (select 1 from private.store_secret s where s.name = 'phone_key_hmac') then 'PASS' else 'FAIL' end,
       'row present'
union all
select 'anon and authenticated have no EXECUTE on the two functions',
       case when bool_or(has_function_privilege('anon', f.oid, 'EXECUTE') or has_function_privilege('authenticated', f.oid, 'EXECUTE'))
            then 'FAIL' else 'PASS' end,
       'checked=' || count(*)
  from f;
