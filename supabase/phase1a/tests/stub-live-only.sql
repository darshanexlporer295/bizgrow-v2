-- Test-only stand-in for the live rls_auto_enable() helper (phase0 CSV: anon can run it). Not a migration.
create or replace function public.rls_auto_enable() returns void language sql as $$ select 1 $$;
