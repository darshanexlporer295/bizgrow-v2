-- Phase 1A migration 04: store lockdown (COMMON.md decision 4).
-- Five store functions: no EXECUTE for PUBLIC, anon or authenticated. service_role only (called by the Worker).
-- Signatures unchanged. Function bodies unchanged.
begin;

revoke execute on function public.place_store_order(text, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.place_store_order_for_client(text, text, text, text, jsonb, text) from public, anon, authenticated;
revoke execute on function public.track_store_order(text, text, text) from public, anon, authenticated;
revoke execute on function public.track_store_order_for_client(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.public_store_catalogue(text) from public, anon, authenticated;

grant execute on function public.place_store_order(text, text, text, text, jsonb) to service_role;
grant execute on function public.place_store_order_for_client(text, text, text, text, jsonb, text) to service_role;
grant execute on function public.track_store_order(text, text, text) to service_role;
grant execute on function public.track_store_order_for_client(text, text, text, text) to service_role;
grant execute on function public.public_store_catalogue(text) to service_role;

commit;
