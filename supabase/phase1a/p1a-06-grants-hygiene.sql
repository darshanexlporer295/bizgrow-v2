-- Phase 1A migration p1a-06: grants hygiene (COMMON.md decision 6).
-- anon: no table, sequence or function rights at all (the app reads tables only when signed in).
-- authenticated: keeps SELECT/INSERT/UPDATE/DELETE on tables (RLS guards them); loses TRUNCATE, TRIGGER,
--   REFERENCES and MAINTAIN, which RLS cannot guard (TRUNCATE bypasses RLS).
-- Plan, billing, promo, admin and voice functions and _sync_shop_plan: closed to PUBLIC, anon and authenticated.
-- Default privileges for role postgres altered so new objects do not reopen anon.
-- Depends on: p1a-04 (store functions already service_role only). Does not touch p1a-05 functions.
-- Verify: verify-p1a-06.sql (select only). Rollback: rollback-p1a-06.sql (generated).
-- Expected result: verify-p1a-06 every row PASS; scripts/check-grants.mjs reports zero violations.
-- Stop condition: any FAIL in verify-p1a-06, or check-grants reports a violation. Do not apply p1a-07 until fixed.
begin;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke truncate, trigger, references, maintain on all tables in schema public from authenticated;

revoke execute on all functions in schema public from anon;

revoke execute on function public.admin_create_promo(text, text, integer, integer, timestamp with time zone) from public, anon, authenticated;
revoke execute on function public.admin_list_promos() from public, anon, authenticated;
revoke execute on function public.admin_promo_usage(uuid) from public, anon, authenticated;
revoke execute on function public.admin_set_plan_source(uuid, text) from public, anon, authenticated;
revoke execute on function public.admin_set_promo_active(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.admin_shop_plan(uuid) from public, anon, authenticated;
revoke execute on function public.billing_attach_order(uuid, text) from public, anon, authenticated;
revoke execute on function public.billing_begin_order(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.billing_mark_paid(text, text, integer, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.get_my_plan(uuid) from public, anon, authenticated;
revoke execute on function public.get_plans() from public, anon, authenticated;
revoke execute on function public.is_platform_admin() from public, anon, authenticated;
revoke execute on function public.redeem_promo_code(uuid, text) from public, anon, authenticated;
revoke execute on function public.request_plan_upgrade(uuid, text) from public, anon, authenticated;
revoke execute on function public.voice_take(integer, integer) from public, anon, authenticated;
revoke execute on function public._sync_shop_plan(uuid) from public, anon, authenticated;

-- Default privileges are per schema: each statement names "in schema public" (the global row is not the one that matters).
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon;
alter default privileges for role postgres in schema public revoke truncate, trigger, references, maintain on tables from authenticated;

commit;
