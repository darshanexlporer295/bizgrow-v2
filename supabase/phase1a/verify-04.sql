-- verify-04: the five store functions are service_role only (no anon, authenticated or PUBLIC EXECUTE). Raises on failure.
do $$
declare
  f text;
  n int;
begin
  foreach f in array array[
    'public.place_store_order(text,text,text,text,jsonb)',
    'public.place_store_order_for_client(text,text,text,text,jsonb,text)',
    'public.track_store_order(text,text,text)',
    'public.track_store_order_for_client(text,text,text,text)',
    'public.public_store_catalogue(text)'
  ] loop
    if has_function_privilege('anon', f, 'EXECUTE') then
      raise exception 'verify-04: anon can still execute %', f;
    end if;
    if has_function_privilege('authenticated', f, 'EXECUTE') then
      raise exception 'verify-04: authenticated can still execute %', f;
    end if;
    select count(*) into n
      from pg_proc p, aclexplode(p.proacl) x
     where p.oid = f::regprocedure and x.grantee = 0 and x.privilege_type = 'EXECUTE';
    if n > 0 then
      raise exception 'verify-04: PUBLIC can still execute %', f;
    end if;
    if not has_function_privilege('service_role', f, 'EXECUTE') then
      raise exception 'verify-04: service_role lost EXECUTE on %', f;
    end if;
  end loop;
end
$$;
