-- Phase 1A migration 07: rls_auto_enable() (optional, explicit).
-- Live: anon can run it (phase0 CSV). It is a helper, not a store or plan function, so it is not in the store lockdown.
-- Migration 06 already removes anon's blanket function rights; this makes the intent explicit for this one helper
-- and survives a later change to 06. Guarded: does nothing where the helper does not exist (the test copy has a stand-in).
begin;

do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end
$$;

commit;
