-- verify-05: shop + phone helper exists, the phone column exists, and both client-key wrappers use the helper.
do $$
begin
  if to_regprocedure('public._store_phone_key(uuid,text)') is null then
    raise exception 'verify-05: helper _store_phone_key missing';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'store_client_log' and column_name = 'phone_key') then
    raise exception 'verify-05: store_client_log.phone_key missing';
  end if;
  if position('_store_phone_key' in pg_get_functiondef('public.place_store_order_for_client(text,text,text,text,jsonb,text)'::regprocedure)) = 0 then
    raise exception 'verify-05: place_store_order_for_client does not use the phone key';
  end if;
  if position('_store_phone_key' in pg_get_functiondef('public.track_store_order_for_client(text,text,text,text)'::regprocedure)) = 0 then
    raise exception 'verify-05: track_store_order_for_client does not use the phone key';
  end if;
end
$$;
