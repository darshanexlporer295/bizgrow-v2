-- verify-07: rls_auto_enable() is not executable by anon or authenticated (when the helper exists). Raises on failure.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    if has_function_privilege('anon', 'public.rls_auto_enable()', 'EXECUTE') then
      raise exception 'verify-07: anon can still execute rls_auto_enable';
    end if;
    if has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE') then
      raise exception 'verify-07: authenticated can still execute rls_auto_enable';
    end if;
  end if;
end
$$;
