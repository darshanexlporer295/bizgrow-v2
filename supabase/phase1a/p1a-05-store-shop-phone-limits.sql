-- Phase 1A migration p1a-05: shop, phone and client-key limits in the store wrappers (COMMON.md decision 5).
-- Purpose:
--   Client key (per shop + key): 30 created orders per hour; 60 tries per 15 minutes (track).
--   Phone (per shop + phone): 5 created orders per hour; 10 tries per 15 minutes (track).
--   A new client key does not reset the phone limit. Changing the key never widens the shop scope (keys are per shop).
--   Failed order attempts are NOT counted: the order row is written only after place_store_order succeeds.
--   Track tries are counted whether or not they are refused (the try row is written first).
--   phone_key = HMAC-SHA256 over the normalised phone (last 10 digits), computed by private._hmac_sha256.
--   Secret: row 'phone_key_hmac' in private.store_secret, generated inside the database (sha256 of two random uuids).
--   The secret is never in the repo, the Worker, a message or a log. private has no grants to PUBLIC, anon,
--   authenticated or service_role. Rotating it only resets the phone limit window (at most 2 hours).
--   Retention: store_client_log rows older than 2 hours are removed by public.store_client_log_cleanup()
--   (service_role only). The longest window is 1 hour, so 2 hours keeps every row a limit needs.
--   Concurrency: per (shop, key) and per (shop, phone_key) transaction advisory locks, taken in that order.
-- Depends on: p1a-04 (service_role-only store functions); live patch-12 (store_client_log), patch-20 (store bodies).
-- Nothing is dropped. The phone_key column and its index stay on rollback (nullable, no data loss).
-- Verify: verify-p1a-05.sql (select only, read-only transaction). Rollback: rollback-p1a-05.sql (generated).
-- Expected result: every verify row PASS.
-- Stop condition: any FAIL in verify-p1a-05, or a failing rollback test. Do not apply p1a-06 until fixed.
-- CONFLICT (not changed here): live patch-20 place_store_order still applies its own phone rule inside the wrapper
--   (3 orders per 10 minutes for a seen phone, 2 per hour for an unseen one). Both rules apply. See db/INTERFACE.md.
begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;

alter table public.store_client_log add column if not exists phone_key text;
create index if not exists store_client_log_phone_idx on public.store_client_log (shop_id, phone_key, kind, tried_at);

create table if not exists private.store_secret (
  name       text primary key,
  value      text not null,
  created_at timestamptz not null default now()
);
revoke all on table private.store_secret from public, anon, authenticated, service_role;

insert into private.store_secret (name, value)
values ('phone_key_hmac',
        encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex'))
on conflict (name) do nothing;

-- HMAC-SHA256 (RFC 2104) on core sha256(bytea). Block size 64 bytes. Keys longer than 64 bytes are hashed first.
create or replace function private._hmac_sha256(p_key bytea, p_msg bytea)
returns bytea
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  k  bytea;
  ip bytea := ''::bytea;
  op bytea := ''::bytea;
  i  int;
begin
  k := case when octet_length(p_key) > 64 then sha256(p_key) else p_key end;
  k := k || decode(repeat('00', 64 - octet_length(k)), 'hex');
  for i in 0..63 loop
    ip := ip || decode(lpad(to_hex(get_byte(k, i) # 54), 2, '0'), 'hex');
    op := op || decode(lpad(to_hex(get_byte(k, i) # 92), 2, '0'), 'hex');
  end loop;
  return sha256(op || sha256(ip || p_msg));
end
$$;

-- Phone key: HMAC over the normalised phone (digits only, last 10). Fails closed if the secret is missing.
create or replace function public._store_phone_key(p_phone text)
returns text
language plpgsql
stable
security definer
set search_path = pg_catalog, private
as $$
declare
  v_secret text;
begin
  select s.value into v_secret from private.store_secret s where s.name = 'phone_key_hmac';
  if v_secret is null then
    raise exception 'Store limits are not set up. Please call the shop.';
  end if;
  return encode(private._hmac_sha256(decode(v_secret, 'hex'),
           convert_to(right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10), 'UTF8')), 'hex');
end
$$;

-- Retention: removes store_client_log and store_track_log rows older than 2 hours. Returns the number removed.
create or replace function public.store_client_log_cleanup()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_n integer := 0;
  v_m integer := 0;
begin
  delete from public.store_client_log where tried_at < now() - interval '2 hours';
  get diagnostics v_n = row_count;
  delete from public.store_track_log where tried_at < now() - interval '2 hours';
  get diagnostics v_m = row_count;
  return v_n + v_m;
end
$$;

create or replace function public.place_store_order_for_client(
  p_slug text, p_name text, p_phone text, p_note text, p_items jsonb, p_client_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shop   uuid;
  v_key    text := nullif(trim(coalesce(p_client_key, '')), '');
  v_pkey   text;
  v_n      int;
  v_result jsonb;
begin
  if v_key is null or length(v_key) > 200 then
    raise exception 'Please try again in a moment.';
  end if;
  select id into v_shop
    from public.shops
   where store_slug = nullif(trim(coalesce(p_slug, '')), '') and store_enabled;
  if not found then
    -- Unknown or closed shop: place_store_order raises 'This store is not open right now'.
    return public.place_store_order(p_slug, p_name, p_phone, p_note, p_items);
  end if;

  v_pkey := public._store_phone_key(p_phone);
  perform pg_advisory_xact_lock(hashtextextended('store-order-client:' || v_shop::text || ':' || v_key, 0));
  perform pg_advisory_xact_lock(hashtextextended('store-order-phone:' || v_shop::text || ':' || v_pkey, 0));
  delete from public.store_client_log where shop_id = v_shop and tried_at < now() - interval '2 hours';

  select count(*) into v_n
    from public.store_client_log
   where shop_id = v_shop and client_key = v_key and kind = 'order' and tried_at > now() - interval '1 hour';
  if v_n >= 30 then
    raise exception 'Too many orders from you for now. Please wait a while, or call the shop.';
  end if;

  select count(*) into v_n
    from public.store_client_log
   where shop_id = v_shop and phone_key = v_pkey and kind = 'order' and tried_at > now() - interval '1 hour';
  if v_n >= 5 then
    raise exception 'Too many orders from this number for now. Please wait a while or call the shop.';
  end if;

  v_result := public.place_store_order(p_slug, p_name, p_phone, p_note, p_items);

  -- Written only after the order is saved. A refused order raises above, so it never uses up the quota.
  insert into public.store_client_log (shop_id, client_key, kind, phone_key)
  values (v_shop, v_key, 'order', v_pkey);
  return v_result;
end
$$;

create or replace function public.track_store_order_for_client(
  p_slug text, p_ref text, p_phone text, p_client_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shop uuid;
  v_key  text := nullif(trim(coalesce(p_client_key, '')), '');
  v_pkey text;
  v_n    int;
begin
  if v_key is null or length(v_key) > 200 then
    raise exception 'Please try again in a moment.';
  end if;
  select id into v_shop
    from public.shops
   where store_slug = nullif(trim(coalesce(p_slug, '')), '') and store_enabled;
  if not found then
    return public.track_store_order(p_slug, p_ref, p_phone);
  end if;

  v_pkey := public._store_phone_key(p_phone);
  perform pg_advisory_xact_lock(hashtextextended('store-track-client:' || v_shop::text || ':' || v_key, 0));
  perform pg_advisory_xact_lock(hashtextextended('store-track-phone:' || v_shop::text || ':' || v_pkey, 0));
  delete from public.store_client_log where shop_id = v_shop and tried_at < now() - interval '2 hours';

  -- Every try is counted, refused or not, so a fast guessing run cannot skip the count.
  insert into public.store_client_log (shop_id, client_key, kind, phone_key)
  values (v_shop, v_key, 'track', v_pkey);

  select count(*) into v_n
    from public.store_client_log
   where shop_id = v_shop and client_key = v_key and kind = 'track' and tried_at > now() - interval '15 minutes';
  if v_n > 60 then
    return jsonb_build_object('ok', false, 'limited', true,
      'message', 'Too many tries for now. Please wait a few minutes and try again, or call the shop.');
  end if;

  select count(*) into v_n
    from public.store_client_log
   where shop_id = v_shop and phone_key = v_pkey and kind = 'track' and tried_at > now() - interval '15 minutes';
  if v_n > 10 then
    return jsonb_build_object('ok', false, 'limited', true,
      'message', 'Too many tries for this number for now. Please wait a few minutes, or call the shop.');
  end if;

  return public.track_store_order(p_slug, p_ref, p_phone);
end
$$;

revoke all on function public._store_phone_key(text) from public, anon, authenticated, service_role;
revoke all on function private._hmac_sha256(bytea, bytea) from public, anon, authenticated, service_role;
revoke all on function public.store_client_log_cleanup() from public, anon, authenticated;
grant execute on function public.store_client_log_cleanup() to service_role;

commit;
