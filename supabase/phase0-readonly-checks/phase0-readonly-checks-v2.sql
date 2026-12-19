-- Phase 0 read-only checks, version 2 (phase0-readonly-checks-v2.sql).
--
-- What this file does: reads catalog and count information only. It is one
-- statement that begins with WITH and reads system catalogs, information_schema
-- and row counts. Nothing is created, changed, granted, revoked or deleted.
-- It has no personal data: no names, phone numbers, addresses or bill contents.
-- Run it in the Supabase SQL Editor (the postgres role there). Output is three
-- columns: check_name, result, evidence, in check order.
--
-- How to read a result: found, live, yes and present mean the object
-- or grant exists in this project. not found, not live, no and absent
-- mean it does not exist here. A cleanup branch may have removed plan, promo
-- and billing objects that patches 14 to 19 created, so a not live there does
-- not prove the patch was never applied. Read the backup rows with them.
--
-- Parts: 1 file note; 100 to 199 excluded names from the Phase 0 report
-- section 9; 200 to 299 create_sale and delete_sale; 300 to 399 object
-- signatures for patches 01 to 20; 400 to 499 handle_new_user and the auth.users
-- trigger; 500 to 699 row level security per public table; 700 to 899 store
-- functions and what anon can run; 900 to 929 products buy_price; 1000 to 1099
-- counts; 1200 to 1299 old plan, promo and voice objects and backup schemas;
-- 1400 to 1499 extensions and default privileges; 1500 server version.

-- Signature list: one row per object each patch creates (not DROP lines).
-- Kinds: fn (public function name), table, col (table, column), policy (table,
-- policy), trigger (table, trigger), index (table, index), constraint.
with sig(patch, kind, tbl, obj) as (
  values
('01', 'fn', '', 'create_my_shop'),
  ('01', 'fn', '', 'update_my_shop'),
  ('01', 'col', 'signup_answers', 'done'),
  ('02', 'fn', '', 'update_my_shop_profile'),
  ('02', 'col', 'shops', 'phone'),
  ('02', 'col', 'shops', 'upi_id'),
  ('02', 'col', 'shops', 'address'),
  ('02', 'col', 'shops', 'assistant_name'),
  ('03', 'fn', '', '_ist_today'),
  ('03', 'fn', '', '_num'),
  ('03', 'fn', '', '_bill_label'),
  ('03', 'fn', '', '_my_role'),
  ('03', 'fn', '', '_actor'),
  ('03', 'fn', '', '_need'),
  ('03', 'fn', '', '_audit'),
  ('03', 'fn', '', '_customer_balance'),
  ('03', 'fn', '', 'create_sale'),
  ('03', 'fn', '', 'edit_sale'),
  ('03', 'fn', '', 'delete_sale'),
  ('03', 'fn', '', 'record_udhar_payment'),
  ('03', 'fn', '', 'upsert_customer'),
  ('03', 'fn', '', 'delete_customer'),
  ('03', 'fn', '', 'shop_customers'),
  ('03', 'fn', '', 'customer_detail'),
  ('03', 'fn', '', 'shop_udhar'),
  ('03', 'fn', '', 'upsert_product'),
  ('03', 'fn', '', 'adjust_product_stock'),
  ('03', 'fn', '', 'delete_product'),
  ('03', 'fn', '', 'add_expense'),
  ('03', 'fn', '', 'delete_expense'),
  ('03', 'fn', '', 'invite_staff'),
  ('03', 'fn', '', 'claim_staff_invites'),
  ('03', 'fn', '', 'update_staff'),
  ('03', 'fn', '', 'remove_staff'),
  ('03', 'fn', '', 'undo_audit'),
  ('03', 'fn', '', 'day_summary'),
  ('03', 'fn', '', 'erase_shop'),
  ('03', 'table', '', 'tasks'),
  ('03', 'table', '', 'staff_invites'),
  ('03', 'col', 'shops', 'staff_discount_limit'),
  ('03', 'col', 'products', 'sku'),
  ('03', 'col', 'products', 'gst_rate'),
  ('03', 'col', 'products', 'hsn'),
  ('03', 'col', 'products', 'quick'),
  ('03', 'col', 'customers', 'note'),
  ('03', 'col', 'customers', 'advance'),
  ('03', 'col', 'bills', 'paid'),
  ('03', 'col', 'bills', 'due_date'),
  ('03', 'col', 'bills', 'sale_date'),
  ('03', 'col', 'bills', 'advance_used'),
  ('03', 'col', 'payments', 'bill_id'),
  ('03', 'col', 'bill_items', 'name'),
  ('03', 'col', 'bill_items', 'cost'),
  ('03', 'col', 'expenses', 'method'),
  ('03', 'col', 'staff', 'deleted_at'),
  ('03', 'col', 'audit_log', 'undone'),
  ('03', 'policy', 'tasks', 'shop read'),
  ('03', 'policy', 'tasks', 'shop add'),
  ('03', 'policy', 'tasks', 'shop change'),
  ('03', 'policy', 'tasks', 'shop remove'),
  ('03', 'policy', 'staff_invites', 'shop read'),
  ('04', 'fn', '', 'update_my_business_type'),
  ('04', 'col', 'shops', 'business_type'),
  ('04', 'constraint', '', 'shops_business_type_check'),
  ('05', 'fn', '', 'remove_staff_invite'),
  ('05', 'fn', '', 'update_staff_invite'),
  ('06', 'fn', '', '_store_slug'),
  ('06', 'fn', '', 'public_store_catalogue'),
  ('06', 'fn', '', 'place_store_order'),
  ('06', 'fn', '', 'list_store_orders'),
  ('06', 'fn', '', 'set_store_order_status'),
  ('06', 'fn', '', 'set_store_enabled'),
  ('06', 'table', '', 'store_orders'),
  ('06', 'table', '', 'store_order_items'),
  ('06', 'col', 'shops', 'store_enabled'),
  ('06', 'col', 'shops', 'store_slug'),
  ('06', 'index', 'shops', 'shops_store_slug_key'),
  ('06', 'index', 'store_orders', 'store_orders_shop_idx'),
  ('06', 'index', 'store_order_items', 'store_order_items_order_idx'),
  ('07', 'fn', '', 'public_store_catalogue'),
  ('07', 'fn', '', 'place_store_order'),
  ('07', 'fn', '', 'list_store_orders'),
  ('07', 'fn', '', 'set_store_order_status'),
  ('07', 'fn', '', 'cancel_new_store_orders'),
  ('08', 'fn', '', '_store_take'),
  ('08', 'fn', '', '_store_put_back'),
  ('08', 'fn', '', 'place_store_order'),
  ('08', 'fn', '', 'set_store_order_status'),
  ('08', 'fn', '', 'cancel_new_store_orders'),
  ('08', 'col', 'store_orders', 'stock_taken'),
  ('09', 'fn', '', 'track_store_order'),
  ('09', 'table', '', 'store_track_log'),
  ('09', 'index', 'store_track_log', 'store_track_log_shop_idx'),
  ('09', 'index', 'store_track_log', 'store_track_log_phone_idx'),
  ('11', 'fn', '', 'upsert_supplier'),
  ('11', 'fn', '', 'delete_supplier'),
  ('11', 'col', 'suppliers', 'items'),
  ('11', 'col', 'suppliers', 'note'),
  ('12', 'fn', '', 'place_store_order_for_client'),
  ('12', 'fn', '', 'track_store_order_for_client'),
  ('12', 'table', '', 'store_client_log'),
  ('12', 'index', 'store_client_log', 'store_client_log_idx'),
  ('13', 'fn', '', 'place_store_order_for_client'),
  ('13', 'fn', '', 'track_store_order_for_client'),
  ('14', 'fn', '', '_plan_guard_shop'),
  ('14', 'fn', '', '_plan_of'),
  ('14', 'fn', '', '_bills_in_month'),
  ('14', 'fn', '', '_items_count'),
  ('14', 'fn', '', '_people_count'),
  ('14', 'fn', '', '_plan_guard_bill'),
  ('14', 'fn', '', '_plan_guard_product'),
  ('14', 'fn', '', '_plan_guard_supplier'),
  ('14', 'fn', '', '_plan_guard_people'),
  ('14', 'fn', '', '_plan_json'),
  ('14', 'fn', '', 'get_plans'),
  ('14', 'fn', '', 'get_my_plan'),
  ('14', 'fn', '', 'request_plan_upgrade'),
  ('14', 'table', '', 'plans'),
  ('14', 'table', '', 'plan_requests'),
  ('14', 'col', 'shops', 'plan'),
  ('14', 'policy', 'plans', 'plans read'),
  ('14', 'policy', 'plan_requests', 'owner reads plan requests'),
  ('14', 'trigger', 'shops', 'plan_guard_shop'),
  ('14', 'trigger', 'bills', 'plan_guard_bill'),
  ('14', 'trigger', 'products', 'plan_guard_product'),
  ('14', 'trigger', 'suppliers', 'plan_guard_supplier'),
  ('14', 'trigger', 'staff_invites', 'plan_guard_people'),
  ('14', 'index', 'plan_requests', 'plan_requests_shop_idx'),
  ('15', 'fn', '', '_plan_guard_shop'),
  ('15', 'fn', '', '_plan_of'),
  ('15', 'fn', '', '_sync_shop_plan'),
  ('15', 'fn', '', 'is_platform_admin'),
  ('15', 'fn', '', 'redeem_promo_code'),
  ('15', 'fn', '', 'admin_create_promo'),
  ('15', 'fn', '', 'admin_list_promos'),
  ('15', 'fn', '', 'admin_set_promo_active'),
  ('15', 'fn', '', 'admin_promo_usage'),
  ('15', 'fn', '', 'billing_begin_order'),
  ('15', 'fn', '', 'billing_attach_order'),
  ('15', 'fn', '', 'billing_mark_paid'),
  ('15', 'table', '', 'platform_admins'),
  ('15', 'table', '', 'promo_codes'),
  ('15', 'table', '', 'promo_redemptions'),
  ('15', 'table', '', 'promo_attempts'),
  ('15', 'table', '', 'plan_payments'),
  ('15', 'col', 'plans', 'price_paise'),
  ('15', 'col', 'shops', 'plan_until'),
  ('15', 'col', 'shops', 'plan_base'),
  ('15', 'index', 'promo_codes', 'promo_codes_code_key'),
  ('15', 'index', 'promo_attempts', 'promo_attempts_user_idx'),
  ('16', 'fn', '', '_plan_guard_shop'),
  ('16', 'fn', '', '_day_text'),
  ('16', 'fn', '', '_sync_shop_plan'),
  ('16', 'fn', '', 'redeem_promo_code'),
  ('16', 'fn', '', 'billing_begin_order'),
  ('16', 'fn', '', 'billing_attach_order'),
  ('16', 'fn', '', 'billing_mark_paid'),
  ('16', 'fn', '', 'admin_shop_plan'),
  ('16', 'fn', '', 'admin_set_plan_source'),
  ('16', 'col', 'shops', 'plan_source'),
  ('16', 'col', 'shops', 'plan_base_source'),
  ('16', 'constraint', '', 'shops_plan_source_check'),
  ('16', 'constraint', '', 'shops_plan_base_source_check'),
  ('17', 'fn', '', '_norm_code'),
  ('17', 'fn', '', '_fallback_code'),
  ('17', 'fn', '', '_fallback_source'),
  ('17', 'fn', '', '_days_left'),
  ('17', 'fn', '', '_plan_of'),
  ('17', 'fn', '', '_sync_shop_plan'),
  ('17', 'fn', '', 'redeem_promo_code'),
  ('17', 'fn', '', 'admin_create_promo'),
  ('17', 'fn', '', 'get_my_plan'),
  ('17', 'fn', '', 'billing_mark_paid'),
  ('18', 'fn', '', 'redeem_promo_code'),
  ('18', 'fn', '', 'voice_take'),
  ('18', 'table', '', 'voice_attempts'),
  ('18', 'col', 'promo_attempts', 'code'),
  ('18', 'col', 'promo_attempts', 'failed'),
  ('18', 'index', 'promo_attempts', 'promo_attempts_code_idx'),
  ('18', 'index', 'promo_attempts', 'promo_attempts_failed_idx'),
  ('18', 'index', 'voice_attempts', 'voice_attempts_user_idx'),
  ('18', 'index', 'voice_attempts', 'voice_attempts_time_idx'),
  ('19', 'fn', '', 'billing_mark_paid'),
  ('19', 'fn', '', 'get_my_plan'),
  ('19', 'col', 'shops', 'billing_notice_plan'),
  ('20', 'fn', '', 'place_store_order'),
  ('20', 'fn', '', 'track_store_order')
),
-- Existence of each signature object in this project.
found as (
  select s.patch, s.kind, s.tbl, s.obj,
    case s.kind
      when 'fn' then exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                             where n.nspname = 'public' and p.proname = s.obj)
      when 'table' then to_regclass('public.' || s.obj) is not null
      when 'col' then exists (select 1 from information_schema.columns c
                              where c.table_schema = 'public' and c.table_name = s.tbl and c.column_name = s.obj)
      when 'policy' then exists (select 1 from pg_policies q
                                 where q.schemaname = 'public' and q.tablename = s.tbl and q.policyname = s.obj)
      when 'trigger' then exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
                                  where t.tgname = s.obj and c.relname = s.tbl and not t.tgisinternal)
      when 'index' then exists (select 1 from pg_indexes i where i.schemaname = 'public' and i.indexname = s.obj)
      when 'constraint' then exists (select 1 from pg_constraint k where k.conname = s.obj)
      else false
    end as ok,
    case when s.kind = 'col' then s.tbl || '.' || s.obj
         when s.kind = 'policy' then s.tbl || ' policy ' || s.obj
         when s.kind = 'trigger' then s.obj || ' on ' || s.tbl
         else s.obj end as label
  from sig s
)
select r.check_name, r.result, r.evidence
from (
  -- File note.
  select 1 as ord, 'file version' as check_name, 'v2' as result,
    'read only; one statement; SELECT or WITH only' as evidence
  union all
  -- Excluded names from section 9 of the Phase 0 report, each as a literal name.
  select 101 as ord, 'excluded name update_my_shop' as check_name,
    case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'update_my_shop') > 0 then 'found' else 'not found' end as result,
    'public functions with this name: ' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'update_my_shop')::text as evidence
  union all
  select 102 as ord, 'excluded name update_my_shop_profile' as check_name,
    case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'update_my_shop_profile') > 0 then 'found' else 'not found' end as result,
    'public functions with this name: ' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'update_my_shop_profile')::text as evidence
  union all
  select 103 as ord, 'excluded name create_sale' as check_name,
    case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'create_sale') > 0 then 'found' else 'not found' end as result,
    'public functions with this name: ' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'create_sale')::text as evidence
  union all
  select 104 as ord, 'excluded name delete_sale' as check_name,
    case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'delete_sale') > 0 then 'found' else 'not found' end as result,
    'public functions with this name: ' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'delete_sale')::text as evidence
  union all
  select 105 as ord, 'excluded name delete_customer' as check_name,
    case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'delete_customer') > 0 then 'found' else 'not found' end as result,
    'public functions with this name: ' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'delete_customer')::text as evidence
  union all
  select 106 as ord, 'excluded name delete_product' as check_name,
    case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'delete_product') > 0 then 'found' else 'not found' end as result,
    'public functions with this name: ' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'delete_product')::text as evidence
  union all
  select 107 as ord, 'excluded name delete_expense' as check_name,
    case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'delete_expense') > 0 then 'found' else 'not found' end as result,
    'public functions with this name: ' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'delete_expense')::text as evidence
  union all
  select 108 as ord, 'excluded name update_staff' as check_name,
    case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'update_staff') > 0 then 'found' else 'not found' end as result,
    'public functions with this name: ' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'update_staff')::text as evidence
  union all
  select 109 as ord, 'excluded name update_my_business_type' as check_name,
    case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'update_my_business_type') > 0 then 'found' else 'not found' end as result,
    'public functions with this name: ' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'update_my_business_type')::text as evidence
  union all
  select 110 as ord, 'excluded name update_staff_invite' as check_name,
    case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'update_staff_invite') > 0 then 'found' else 'not found' end as result,
    'public functions with this name: ' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'update_staff_invite')::text as evidence
  union all
  select 111 as ord, 'excluded name delete_supplier' as check_name,
    case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'delete_supplier') > 0 then 'found' else 'not found' end as result,
    'public functions with this name: ' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'delete_supplier')::text as evidence
  union all
  select 112 as ord, 'excluded name admin_create_promo' as check_name,
    case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'admin_create_promo') > 0 then 'found' else 'not found' end as result,
    'public functions with this name: ' || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and p.proname = 'admin_create_promo')::text as evidence
  union all
  -- staff.deleted_at, the one column section 9 excludes.
  select 120 as ord, 'excluded column staff.deleted_at' as check_name,
    case when exists (select 1 from information_schema.columns
                      where table_schema = 'public' and table_name = 'staff' and column_name = 'deleted_at')
         then 'found' else 'not found' end as result,
    'information_schema.columns, public.staff' as evidence
  union all
  -- create_sale existence.
  select 200 as ord, 'create_sale exists' as check_name,
    case when exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'public' and p.proname = 'create_sale') then 'yes' else 'no' end as result,
    'public functions named create_sale: '
      || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'create_sale')::text as evidence
  union all
  -- delete_sale existence.
  select 201 as ord, 'delete_sale exists' as check_name,
    case when exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'public' and p.proname = 'delete_sale') then 'yes' else 'no' end as result,
    'public functions named delete_sale: '
      || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'delete_sale')::text as evidence
  union all
  -- Argument signatures and execute rights for create_sale and delete_sale (one row per overload).
  select 210 + row_number() over (order by p.proname, pg_get_function_identity_arguments(p.oid)) as ord,
    'signature ' || p.proname as check_name,
    'found' as result,
    'args: ' || pg_get_function_identity_arguments(p.oid)
      || '; anon execute: ' || (case when has_function_privilege('anon', p.oid, 'EXECUTE') then 'yes' else 'no' end)
      || '; authenticated execute: ' || (case when has_function_privilege('authenticated', p.oid, 'EXECUTE') then 'yes' else 'no' end)
      || '; service_role execute: ' || (case when has_function_privilege('service_role', p.oid, 'EXECUTE') then 'yes' else 'no' end) as evidence
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('create_sale', 'delete_sale')
  union all
  -- Patches 01 to 20: one row per patch. live = every object found; not live = none; partly live = some.
  select 300 + f.patch::int as ord,
    'patch-' || f.patch || ' objects' as check_name,
    case when count(*) filter (where f.ok) = 0 then 'not live'
         when count(*) filter (where not f.ok) = 0 then 'live'
         else 'partly live' end as result,
    'found ' || (count(*) filter (where f.ok))::text || ' of ' || count(*)::text
      || '; found: ' || coalesce(string_agg(f.label, ', ' order by f.label) filter (where f.ok), 'none')
      || '; missing: ' || coalesce(string_agg(f.label, ', ' order by f.label) filter (where not f.ok), 'none') as evidence
  from found f
  group by f.patch
  union all
  -- Patch 10 is a lockdown (grants only, no new objects); its grants are checked in the store function rows.
  select 310 as ord, 'patch-10 lockdown' as check_name, 'grants only' as result,
    'no objects to find; see the store function and anon rows' as evidence
  union all
  -- Note for patches 14 to 19: the cleanup branch drops many of the same names.
  select 399 as ord, 'note on patches 14 to 19' as check_name, 'read with backup rows' as result,
    'cleanup removed plan, promo and billing objects with these names; not live here may mean removed, not never applied' as evidence
  union all
  -- handle_new_user function (pg_proc, any schema).
  select 400 as ord, 'handle_new_user function' as check_name,
    case when exists (select 1 from pg_proc p where p.proname = 'handle_new_user') then 'found' else 'not found' end as result,
    'pg_proc rows: ' || (select count(*) from pg_proc p where p.proname = 'handle_new_user')::text
      || '; schemas: ' || coalesce((select string_agg(n.nspname, ', ' order by n.nspname) from pg_proc p
                                    join pg_namespace n on n.oid = p.pronamespace
                                    where p.proname = 'handle_new_user'), 'none') as evidence
  union all
  -- Count of triggers on auth.users.
  select 405 as ord, 'auth.users trigger count' as check_name,
    (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'auth' and c.relname = 'users' and not t.tgisinternal)::text as result,
    'name, timing and events of each trigger follow' as evidence
  union all
  -- Each auth.users trigger: name, timing and events only (no function body).
  select 406 + row_number() over (order by t.tgname) as ord,
    'auth.users trigger ' || t.tgname as check_name,
    case when (t.tgtype & 2) = 2 then 'BEFORE' else 'AFTER' end as result,
    'events: ' || concat_ws(', ',
      case when (t.tgtype & 4) = 4 then 'INSERT' end,
      case when (t.tgtype & 8) = 8 then 'DELETE' end,
      case when (t.tgtype & 16) = 16 then 'UPDATE' end,
      case when (t.tgtype & 32) = 32 then 'TRUNCATE' end) as evidence
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'auth' and c.relname = 'users' and not t.tgisinternal
  union all
  -- RLS enabled, forced and policy count, one row per public table.
  select 500 + row_number() over (order by c.relname) as ord,
    'RLS table ' || c.relname as check_name,
    (case when c.relrowsecurity then 'RLS enabled' else 'RLS not enabled' end) || ', '
      || (case when c.relforcerowsecurity then 'forced' else 'not forced' end) as result,
    'policies: ' || (select count(*) from pg_policies q where q.schemaname = 'public' and q.tablename = c.relname)::text as evidence
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
  union all
  -- Tables with RLS on and no policy (such tables block every row for the API roles).
  select 600 as ord, 'tables with RLS and no policy' as check_name,
    count(*)::text as result,
    coalesce(string_agg(c.relname, ', ' order by c.relname), 'none') as evidence
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
    and not exists (select 1 from pg_policies q where q.schemaname = 'public' and q.tablename = c.relname)
  union all
  -- Tables with RLS off.
  select 601 as ord, 'tables with RLS not enabled' as check_name,
    count(*)::text as result,
    coalesce(string_agg(c.relname, ', ' order by c.relname), 'none') as evidence
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
  union all
  -- Total policies in public.
  select 602 as ord, 'policies in public' as check_name,
    count(*)::text as result, 'pg_policies rows with schemaname public' as evidence
  from pg_policies where schemaname = 'public'
  union all
  -- Store functions: anon and authenticated execute, and PUBLIC execute.
  select 700 + row_number() over (order by p.proname, pg_get_function_identity_arguments(p.oid)) as ord,
    'store function ' || p.proname as check_name,
    'anon: ' || (case when has_function_privilege('anon', p.oid, 'EXECUTE') then 'yes' else 'no' end)
      || '; authenticated: ' || (case when has_function_privilege('authenticated', p.oid, 'EXECUTE') then 'yes' else 'no' end) as result,
    'args: ' || pg_get_function_identity_arguments(p.oid) || '; PUBLIC execute: '
      || (case when p.proacl is null then 'yes (no explicit list, so the default applies)'
               when exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') then 'yes'
               else 'no' end) as evidence
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like '%store%'
  union all
  -- Non-store public functions that anon can run: total count, then one row each.
  select 780 as ord, 'public non-store functions anon can run' as check_name,
    count(*)::text as result,
    'count; each one is listed next as yes' as evidence
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname not like '%store%' and has_function_privilege('anon', p.oid, 'EXECUTE')
  union all
  select 800 + row_number() over (order by p.proname, pg_get_function_identity_arguments(p.oid)) as ord,
    'anon can run ' || p.proname as check_name,
    'yes' as result,
    'args: ' || pg_get_function_identity_arguments(p.oid) as evidence
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname not like '%store%' and has_function_privilege('anon', p.oid, 'EXECUTE')
  union all
  -- products.buy_price: column existence.
  select 900 as ord, 'products.buy_price column' as check_name,
    case when exists (select 1 from information_schema.columns
                      where table_schema = 'public' and table_name = 'products' and column_name = 'buy_price') then 'found' else 'not found' end as result,
    'information_schema.columns, public.products' as evidence
  union all
  -- products.buy_price: every policy on products (role, command and clause text).
  select 900 + row_number() over (order by q.policyname) as ord,
    'products policy ' || q.policyname as check_name,
    q.cmd as result,
    'roles: ' || array_to_string(q.roles, ', ') || '; using: ' || coalesce(q.qual, 'none')
      || '; with check: ' || coalesce(q.with_check, 'none') as evidence
  from pg_policies q where q.schemaname = 'public' and q.tablename = 'products'
  union all
  -- products.buy_price: column and table grants for anon, authenticated and PUBLIC.
  select 920 as ord, 'buy_price column SELECT for anon' as check_name,
    case when has_column_privilege('anon', 'public.products', 'buy_price', 'SELECT') then 'yes' else 'no' end as result,
    'has_column_privilege; also true when the whole table is granted' as evidence
  union all
  select 921 as ord, 'buy_price column SELECT for authenticated' as check_name,
    case when has_column_privilege('authenticated', 'public.products', 'buy_price', 'SELECT') then 'yes' else 'no' end as result,
    'has_column_privilege; also true when the whole table is granted' as evidence
  union all
  select 922 as ord, 'buy_price column SELECT for PUBLIC' as check_name,
    case when exists (select 1 from pg_attribute a join pg_class c on c.oid = a.attrelid
                      join pg_namespace n on n.oid = c.relnamespace
                      cross join aclexplode(a.attacl) x
                      where n.nspname = 'public' and c.relname = 'products' and a.attname = 'buy_price'
                        and x.grantee = 0 and x.privilege_type = 'SELECT') then 'yes' else 'no' end as result,
    'pg_attribute.attacl; grantee 0 means PUBLIC' as evidence
  union all
  select 923 as ord, 'products table SELECT for anon' as check_name,
    case when has_table_privilege('anon', 'public.products', 'SELECT') then 'yes' else 'no' end as result,
    'has_table_privilege' as evidence
  union all
  select 924 as ord, 'products table SELECT for authenticated' as check_name,
    case when has_table_privilege('authenticated', 'public.products', 'SELECT') then 'yes' else 'no' end as result,
    'has_table_privilege' as evidence
  union all
  select 925 as ord, 'products table SELECT for PUBLIC' as check_name,
    case when exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                      cross join aclexplode(c.relacl) x
                      where n.nspname = 'public' and c.relname = 'products'
                        and x.grantee = 0 and x.privilege_type = 'SELECT') then 'yes' else 'no' end as result,
    'pg_class.relacl; grantee 0 means PUBLIC' as evidence
  union all
  -- What this catalog check cannot prove.
  select 926 as ord, 'buy_price: what the catalog cannot prove' as check_name,
    'not provable from the catalog' as result,
    'Grants and policies only. The catalog does not show whether the app or a cashier screen reads buy_price, what a logged-in user gets back in practice, or whether any API response hides the field. A test as a cashier user in Phase 1 is needed.' as evidence
  union all
  -- Row counts, tolerant of a missing table. Counts only, no content.
  select 1000 as ord, 'count shops' as check_name, case when to_regclass('public.shops') is null then 'table missing'
         else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.shops', true, true, '')))[1]::text end as result,
    'rows in public.shops, counted only' as evidence
  union all
  select 1001 as ord, 'count staff' as check_name, case when to_regclass('public.staff') is null then 'table missing'
         else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.staff', true, true, '')))[1]::text end as result,
    'rows in public.staff, counted only' as evidence
  union all
  select 1002 as ord, 'count bills' as check_name, case when to_regclass('public.bills') is null then 'table missing'
         else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.bills', true, true, '')))[1]::text end as result,
    'rows in public.bills, counted only' as evidence
  union all
  select 1003 as ord, 'count customers' as check_name, case when to_regclass('public.customers') is null then 'table missing'
         else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.customers', true, true, '')))[1]::text end as result,
    'rows in public.customers, counted only' as evidence
  union all
  -- Newest bill date, date only.
  select 1004 as ord, 'newest bill date' as check_name,
    case when to_regclass('public.bills') is null then 'table missing'
         else coalesce((xpath('/row/n/text()', query_to_xml('select max(created_at)::date::text as n from public.bills', true, true, '')))[1]::text, 'no bills') end as result,
    'date only, from public.bills created_at' as evidence
  union all
  -- Old plan, promo and voice tables: present or missing, with row counts for those tables only.
  select 1200 as ord, 'old table plans' as check_name,
    case when to_regclass('public.plans') is null then 'missing' else 'exists' end as result,
    case when to_regclass('public.plans') is null then 'no rows counted'
         else 'rows: ' || (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.plans', true, true, '')))[1]::text end as evidence
  union all
  select 1201 as ord, 'old table plan_requests' as check_name,
    case when to_regclass('public.plan_requests') is null then 'missing' else 'exists' end as result,
    case when to_regclass('public.plan_requests') is null then 'no rows counted'
         else 'rows: ' || (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.plan_requests', true, true, '')))[1]::text end as evidence
  union all
  select 1202 as ord, 'old table plan_payments' as check_name,
    case when to_regclass('public.plan_payments') is null then 'missing' else 'exists' end as result,
    case when to_regclass('public.plan_payments') is null then 'no rows counted'
         else 'rows: ' || (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.plan_payments', true, true, '')))[1]::text end as evidence
  union all
  select 1203 as ord, 'old table promo_codes' as check_name,
    case when to_regclass('public.promo_codes') is null then 'missing' else 'exists' end as result,
    case when to_regclass('public.promo_codes') is null then 'no rows counted'
         else 'rows: ' || (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.promo_codes', true, true, '')))[1]::text end as evidence
  union all
  select 1204 as ord, 'old table promo_redemptions' as check_name,
    case when to_regclass('public.promo_redemptions') is null then 'missing' else 'exists' end as result,
    case when to_regclass('public.promo_redemptions') is null then 'no rows counted'
         else 'rows: ' || (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.promo_redemptions', true, true, '')))[1]::text end as evidence
  union all
  select 1205 as ord, 'old table promo_attempts' as check_name,
    case when to_regclass('public.promo_attempts') is null then 'missing' else 'exists' end as result,
    case when to_regclass('public.promo_attempts') is null then 'no rows counted'
         else 'rows: ' || (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.promo_attempts', true, true, '')))[1]::text end as evidence
  union all
  select 1206 as ord, 'old table voice_attempts' as check_name,
    case when to_regclass('public.voice_attempts') is null then 'missing' else 'exists' end as result,
    case when to_regclass('public.voice_attempts') is null then 'no rows counted'
         else 'rows: ' || (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.voice_attempts', true, true, '')))[1]::text end as evidence
  union all
  select 1207 as ord, 'old table platform_admins' as check_name,
    case when to_regclass('public.platform_admins') is null then 'missing' else 'exists' end as result,
    case when to_regclass('public.platform_admins') is null then 'no rows counted'
         else 'rows: ' || (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.platform_admins', true, true, '')))[1]::text end as evidence
  union all
  -- Old plan columns on shops.
  select 1230 as ord, 'old column shops.plan' as check_name,
    case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shops' and column_name = 'plan') then 'present' else 'absent' end as result,
    'information_schema, public.shops' as evidence
  union all
  select 1231 as ord, 'old column shops.plan_until' as check_name,
    case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shops' and column_name = 'plan_until') then 'present' else 'absent' end as result,
    'information_schema, public.shops' as evidence
  union all
  select 1232 as ord, 'old column shops.plan_base' as check_name,
    case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shops' and column_name = 'plan_base') then 'present' else 'absent' end as result,
    'information_schema, public.shops' as evidence
  union all
  select 1233 as ord, 'old column shops.plan_source' as check_name,
    case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shops' and column_name = 'plan_source') then 'present' else 'absent' end as result,
    'information_schema, public.shops' as evidence
  union all
  select 1234 as ord, 'old column shops.plan_base_source' as check_name,
    case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shops' and column_name = 'plan_base_source') then 'present' else 'absent' end as result,
    'information_schema, public.shops' as evidence
  union all
  select 1235 as ord, 'old column shops.billing_notice_plan' as check_name,
    case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shops' and column_name = 'billing_notice_plan') then 'present' else 'absent' end as result,
    'information_schema, public.shops' as evidence
  union all
  -- Plan guard triggers still present.
  select 1240 as ord, 'plan guard triggers' as check_name,
    count(*)::text as result,
    coalesce(string_agg(t.tgname || ' on ' || c.relname, ', ' order by t.tgname), 'none') as evidence
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and not t.tgisinternal and t.tgname like 'plan_guard%'
  union all
  -- Billing and plan functions still present (names only).
  select 1245 as ord, 'billing and plan functions present' as check_name,
    count(*)::text as result,
    coalesce(string_agg(p.proname, ', ' order by p.proname), 'none') as evidence
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('_plan_guard_shop', '_plan_guard_bill', '_plan_guard_product', '_plan_guard_supplier', '_plan_guard_people', '_plan_of', '_sync_shop_plan', '_plan_json', '_bills_in_month', '_items_count', '_people_count', '_day_text', '_days_left', '_norm_code', '_fallback_code', '_fallback_source', 'get_plans', 'get_my_plan', 'request_plan_upgrade', 'redeem_promo_code', 'admin_create_promo', 'admin_list_promos', 'admin_promo_usage', 'admin_set_promo_active', 'admin_shop_plan', 'admin_set_plan_source', 'billing_begin_order', 'billing_attach_order', 'billing_mark_paid', 'voice_take')
  union all
  -- Backup schema bizgrow_backup: existence and table count only.
  select 1299 as ord, 'schema bizgrow_backup' as check_name,
    case when exists (select 1 from pg_namespace where nspname = 'bizgrow_backup') then 'exists' else 'missing' end as result,
    'tables in it: ' || (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
                         where n.nspname = 'bizgrow_backup' and c.relkind in ('r', 'p'))::text as evidence
  union all
  -- Any other schema with backup in its name: name and table count only.
  select 1300 + row_number() over (order by n.nspname) as ord,
    'backup-like schema ' || n.nspname as check_name,
    'exists' as result,
    'tables: ' || (select count(*) from pg_class c where c.relnamespace = n.oid and c.relkind in ('r', 'p'))::text as evidence
  from pg_namespace n where n.nspname ilike '%backup%'
  union all
  -- Extensions: names only.
  select 1400 as ord, 'extensions installed' as check_name,
    count(*)::text as result,
    coalesce(string_agg(e.extname, ', ' order by e.extname), 'none') as evidence
  from pg_extension e
  union all
  -- Default privileges for new objects in public (who gets rights automatically).
  select 1450 as ord, 'default privileges for new objects in public' as check_name,
    count(*)::text as result,
    coalesce(string_agg(d.defaclobjtype::text || ': ' || (case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end)
      || ' ' || a.privilege_type, ', ' order by d.defaclobjtype), 'none') as evidence
  from pg_default_acl d cross join aclexplode(d.defaclacl) a
  where d.defaclnamespace = (select oid from pg_namespace where nspname = 'public')
  union all
  -- Server version.
  select 1500 as ord, 'server version' as check_name,
    current_setting('server_version') as result,
    'from current_setting' as evidence
) as r
order by r.ord, r.check_name;
