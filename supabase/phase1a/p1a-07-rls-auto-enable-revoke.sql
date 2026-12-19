-- Phase 1A migration p1a-07: rls_auto_enable() EXECUTE revoke. LAST in the chain. NON-BLOCKING.
-- Purpose: revoke EXECUTE on public.rls_auto_enable() from PUBLIC, anon and authenticated (explicit, survives a later change to p1a-06).
-- Live: anon can run it (phase0 CSV). It is a helper, not a store or plan function.
-- Non-blocking: the revoke runs in its own block. If it fails (for example the owner or ACL is not what we expect),
--   a WARNING is raised, nothing else in this file or in p1a-03..06 is undone, and the run continues.
-- Read-only check first: the owner and ACL are shown in a NOTICE so the operator can see what was there.
-- Depends on: none in this chain (p1a-06 already removes anon's blanket function rights).
-- Verify: verify-p1a-07.sql (select only). Rollback: rollback-p1a-07.sql (generated).
-- Expected result: verify-p1a-07 PASS, or 'not present' when the helper does not exist (the test copy has a stand-in).
-- Stop condition: verify-p1a-07 FAIL. Record it in the run log and take the owner/ACL to the operator. Do not change p1a-03..06 for this.
begin;

do $$
declare
  v_owner text;
  v_acl   text;
begin
  if to_regprocedure('public.rls_auto_enable()') is null then
    raise notice 'p1a-07: public.rls_auto_enable() not present, nothing to revoke';
    return;
  end if;
  select pg_get_userbyid(p.proowner), coalesce(p.proacl::text, 'default')
    into v_owner, v_acl
    from pg_proc p
   where p.oid = 'public.rls_auto_enable()'::regprocedure;
  raise notice 'p1a-07: before revoke owner=% acl=%', v_owner, v_acl;
  begin
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  exception when others then
    raise warning 'p1a-07: revoke on rls_auto_enable failed (%). Non-blocking: the rest of the chain stands. Stop and report.', sqlerrm;
  end;
end
$$;

commit;
