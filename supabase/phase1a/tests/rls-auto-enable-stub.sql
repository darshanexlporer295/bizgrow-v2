-- Test only: stands in for the Supabase-managed rls_auto_enable() function, which is not in the
-- schema files. Only its existence and its EXECUTE rights matter to the tests.
-- Never run this on the live project.
create or replace function public.rls_auto_enable() returns void
language plpgsql security definer set search_path = public
as $$ begin null; end $$;
grant execute on function public.rls_auto_enable() to anon, authenticated, service_role;
