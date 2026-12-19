-- Phase 1A migration 05: shop + phone limits in the client-key wrappers (COMMON.md decision 5).
-- Changing p_client_key must not reset a limit. The phone limit is keyed on md5(shop id : last 10 digits),
-- so it holds for any key. The store_client_log table keeps only the hash, never the phone number.
-- Bodies are the live bodies plus the phone check. Nothing is dropped; the new column is nullable.
begin;

alter table public.store_client_log add column if not exists phone_key text;
create index if not exists store_client_log_phone_idx on public.store_client_log (shop_id, phone_key, kind, tried_at);

create or replace function public._store_phone_key(p_shop uuid, p_phone text)
returns text
language sql
immutable
as $$
  select md5(p_shop::text || ':' || right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10))
$$;

revoke all on function public._store_phone_key(uuid, text) from public, anon, authenticated, service_role;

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
  v_recent int;
begin
  if v_key is null or length(v_key) > 200 then
    raise exception 'Please try again in a moment.';
  end if;
  select id into v_shop
    from public.shops
   where store_slug = nullif(trim(coalesce(p_slug, '')), '') and store_enabled;
  if found then
    delete from public.store_client_log where shop_id = v_shop and tried_at < now() - interval '2 hours';
    select count(*) into v_recent
      from public.store_client_log
     where shop_id = v_shop and client_key = v_key and kind = 'order' and tried_at > now() - interval '1 hour';
    if v_recent >= 10 then
      raise exception 'Too many orders from you for now. Please wait a while, or call the shop.';
    end if;
    -- Shop + phone hash: a new client key does not reset this count.
    v_pkey := public._store_phone_key(v_shop, p_phone);
    select count(*) into v_recent
      from public.store_client_log
     where shop_id = v_shop and phone_key = v_pkey and kind = 'order' and tried_at > now() - interval '1 hour';
    if v_recent >= 5 then
      raise exception 'Too many orders from this number for now. Please wait a while or call the shop.';
    end if;
    -- Counted only when the order is saved: if place_store_order refuses, this line is rolled back too.
    insert into public.store_client_log (shop_id, client_key, kind, phone_key)
    values (v_shop, v_key, 'order', v_pkey);
  end if;
  return public.place_store_order(p_slug, p_name, p_phone, p_note, p_items);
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
  v_shop   uuid;
  v_key    text := nullif(trim(coalesce(p_client_key, '')), '');
  v_pkey   text;
  v_recent int;
  v_by_phone int;
begin
  if v_key is null or length(v_key) > 200 then
    raise exception 'Please try again in a moment.';
  end if;
  select id into v_shop
    from public.shops
   where store_slug = nullif(trim(coalesce(p_slug, '')), '') and store_enabled;
  if found then
    delete from public.store_client_log where shop_id = v_shop and tried_at < now() - interval '2 hours';
    select count(*) into v_recent
      from public.store_client_log
     where shop_id = v_shop and client_key = v_key and kind = 'track' and tried_at > now() - interval '15 minutes';
    v_pkey := public._store_phone_key(v_shop, p_phone);
    -- Every try is counted, refused or not, so a fast guessing run cannot skip the count.
    insert into public.store_client_log (shop_id, client_key, kind, phone_key)
    values (v_shop, v_key, 'track', v_pkey);
    select count(*) into v_by_phone
      from public.store_client_log
     where shop_id = v_shop and phone_key = v_pkey and kind = 'track' and tried_at > now() - interval '15 minutes';
    if v_recent >= 10 or v_by_phone > 10 then
      return jsonb_build_object('ok', false, 'limited', true,
        'message', 'Too many tries for now. Please wait a few minutes and try again, or call the shop.');
    end if;
  end if;
  return public.track_store_order(p_slug, p_ref, p_phone);
end
$$;

commit;
