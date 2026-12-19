-- verify-06: grants hygiene. Raises on failure.
do $$
declare
  n int;
begin
  select count(*) into n
    from pg_class c, unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) p(priv)
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege('anon', c.oid, p.priv);
  if n > 0 then raise exception 'verify-06: anon still has % table privilege(s)', n; end if;

  select count(*) into n
    from pg_class c, unnest(array['USAGE','SELECT','UPDATE']) p(priv)
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'S' and has_sequence_privilege('anon', c.oid, p.priv);
  if n > 0 then raise exception 'verify-06: anon still has % sequence privilege(s)', n; end if;

  select count(*) into n
    from pg_class c, unnest(array['TRUNCATE','TRIGGER','REFERENCES','MAINTAIN']) p(priv)
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege('authenticated', c.oid, p.priv);
  if n > 0 then raise exception 'verify-06: authenticated still has % of TRUNCATE/TRIGGER/REFERENCES/MAINTAIN', n; end if;

  select count(*) into n
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and (has_function_privilege('anon', p.oid, 'EXECUTE')
          or exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE'));
  if n > 0 then raise exception 'verify-06: % public function(s) executable by anon or PUBLIC', n; end if;

  select count(*) into n
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname ~ '^(admin_|billing_|promo|redeem_promo_code|request_plan_upgrade|get_my_plan$|get_plans$|is_platform_admin$|voice_|_sync_shop_plan$|_plan_)'
     and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE')
          or exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE'));
  if n > 0 then raise exception 'verify-06: % plan/billing/promo/admin/voice function(s) still open to anon or signed-in users', n; end if;

  select count(*) into n
    from pg_default_acl d cross join lateral aclexplode(d.defaclacl) x
   where x.grantee = (select oid from pg_roles where rolname = 'anon');
  if n > 0 then raise exception 'verify-06: default privileges still give anon rights'; end if;
end
$$;
