-- remove-plan-voice-promo-data.sql
-- BizGrow, 2026-12-12: back up, then remove, the plan, promo and voice data.
--
-- WHERE TO RUN: Supabase dashboard of the BizGrow project, SQL Editor, New query.
-- Paste this whole file and press Run ONCE.
--
-- HOW IT IS SAFE: the whole file is one transaction. Each step checks its work.
-- If any check fails, everything is undone and nothing is removed.
--
-- 1. BACKUP: copies the plan, payment, promo and voice tables, and the six plan
--    settings on shops, into the private schema bizgrow_backup. Names end in _2026_12_12.
--    Each copy is checked against the row count of the original.
-- 2. REMOVE: drops the plan, promo and voice functions, triggers, tables, and the
--    six plan columns on shops. Only after every backup check has passed.
-- 3. KEPT: platform_admins (and is_platform_admin, the check that reads it), shops and
--    all other data, the store order and tracking functions, _ist_today and _audit.

begin;

-- ---------------------------------------------------------------
-- STEP 1. BACKUP
-- ---------------------------------------------------------------
create schema if not exists bizgrow_backup;

-- Expected row counts, recorded from the originals before each copy.
create temp table plan_cleanup_expected (
  src text primary key,
  bak text not null,
  n   bigint not null
) on commit drop;

do $$
declare
  v_suffix constant text := '_2026_12_12';
  v_tables text[] := array['plans', 'plan_requests', 'plan_payments', 'promo_codes',
                           'promo_redemptions', 'promo_attempts', 'voice_attempts'];
  t  text;
  n  bigint;
begin
  foreach t in array v_tables loop
    if to_regclass('public.' || t) is null then
      raise notice 'Not in this project, skipped: %', t;
    else
      if to_regclass('bizgrow_backup.' || t || v_suffix) is not null then
        raise exception 'A backup named % already exists. Nothing was changed.', t || v_suffix;
      end if;
      execute format('select count(*) from public.%I', t) into n;
      insert into plan_cleanup_expected (src, bak, n) values (t, t || v_suffix, n);
      execute format('create table bizgrow_backup.%I as select * from public.%I', t || v_suffix, t);
    end if;
  end loop;

  -- The six plan settings on shops, one row per shop. The shop data itself stays in place.
  if to_regclass('public.shops') is null then
    raise exception 'The shops table is missing. Nothing was changed.';
  end if;
  if to_regclass('bizgrow_backup.shops_plan' || v_suffix) is not null then
    raise exception 'A backup named % already exists. Nothing was changed.', 'shops_plan' || v_suffix;
  end if;
  select count(*) into n from public.shops;
  insert into plan_cleanup_expected (src, bak, n) values ('shops', 'shops_plan' || v_suffix, n);
  create table bizgrow_backup.shops_plan_2026_12_12 as
    select s.id,
           jsonb_build_object(
             'plan',              to_jsonb(s) -> 'plan',
             'plan_until',        to_jsonb(s) -> 'plan_until',
             'plan_base',         to_jsonb(s) -> 'plan_base',
             'plan_source',       to_jsonb(s) -> 'plan_source',
             'plan_base_source',  to_jsonb(s) -> 'plan_base_source',
             'billing_notice_plan', to_jsonb(s) -> 'billing_notice_plan'
           ) as plan_settings
      from public.shops s;
end $$;

-- Keep the backups private: the app and the public API cannot read them.
revoke all on schema bizgrow_backup from public, anon, authenticated;
revoke all on all tables in schema bizgrow_backup from public, anon, authenticated;

-- Check each backup exists and has the expected number of rows. Stops here if not.
do $$
declare
  r     record;
  v_got bigint;
begin
  for r in select src, bak, n from plan_cleanup_expected order by src loop
    if to_regclass('bizgrow_backup.' || r.bak) is null then
      raise exception 'The backup % is missing. Nothing was removed.', r.bak;
    end if;
    execute format('select count(*) from bizgrow_backup.%I', r.bak) into v_got;
    if v_got <> r.n then
      raise exception 'The backup % has % rows, but % were expected. Nothing was removed.', r.bak, v_got, r.n;
    end if;
    raise notice 'Backup OK: % (% rows)', r.bak, v_got;
  end loop;
end $$;

-- ---------------------------------------------------------------
-- STEP 2. REMOVE (runs only if every backup check above passed)
-- ---------------------------------------------------------------

-- 2a. Plan limit triggers on the tables (they call the plan functions, so they go first).
drop trigger if exists plan_guard_shop on public.shops;
drop trigger if exists plan_guard_bill on public.bills;
drop trigger if exists plan_guard_product on public.products;
drop trigger if exists plan_guard_supplier on public.suppliers;
drop trigger if exists plan_guard_people on public.staff_invites;

-- 2b. Plan, promo, voice and billing functions, found by name whatever their arguments.
-- The store functions, _ist_today, _audit and is_platform_admin are not on this list.
do $$
declare
  v_names text[] := array[
    '_plan_guard_shop', '_plan_guard_bill', '_plan_guard_product', '_plan_guard_supplier', '_plan_guard_people',
    '_plan_of', '_sync_shop_plan', '_plan_json', '_bills_in_month', '_items_count', '_people_count',
    '_day_text', '_days_left', '_norm_code', '_fallback_code', '_fallback_source',
    'get_plans', 'get_my_plan', 'request_plan_upgrade',
    'redeem_promo_code', 'admin_create_promo', 'admin_list_promos', 'admin_promo_usage',
    'admin_set_promo_active', 'admin_shop_plan', 'admin_set_plan_source',
    'billing_begin_order', 'billing_attach_order', 'billing_mark_paid',
    'voice_take'];
  v_fns text[];
  f     text;
begin
  select coalesce(array_agg(p.oid::regprocedure::text), '{}')
    into v_fns
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any(v_names);
  foreach f in array v_fns loop
    execute 'drop function ' || f;
    raise notice 'Removed the function %', f;
  end loop;
end $$;

-- 2c. The six plan settings on shops.
alter table public.shops
  drop column if exists plan,
  drop column if exists plan_until,
  drop column if exists plan_base,
  drop column if exists plan_source,
  drop column if exists plan_base_source,
  drop column if exists billing_notice_plan;

-- 2d. Plan, payment, promo and voice tables. Children first. No CASCADE:
-- if anything unexpected still depends on one of these, the whole script stops and is undone.
drop table if exists public.plan_payments;
drop table if exists public.plan_requests;
drop table if exists public.promo_redemptions;
drop table if exists public.promo_attempts;
drop table if exists public.promo_codes;
drop table if exists public.voice_attempts;
drop table if exists public.plans;

-- ---------------------------------------------------------------
-- STEP 3. FINAL CHECKS (any failure undoes the whole script)
-- ---------------------------------------------------------------
do $$
declare
  v_names text[] := array[
    '_plan_guard_shop', '_plan_guard_bill', '_plan_guard_product', '_plan_guard_supplier', '_plan_guard_people',
    '_plan_of', '_sync_shop_plan', '_plan_json', '_bills_in_month', '_items_count', '_people_count',
    '_day_text', '_days_left', '_norm_code', '_fallback_code', '_fallback_source',
    'get_plans', 'get_my_plan', 'request_plan_upgrade',
    'redeem_promo_code', 'admin_create_promo', 'admin_list_promos', 'admin_promo_usage',
    'admin_set_promo_active', 'admin_shop_plan', 'admin_set_plan_source',
    'billing_begin_order', 'billing_attach_order', 'billing_mark_paid',
    'voice_take'];
begin
  if to_regclass('public.plans') is not null
     or to_regclass('public.plan_requests') is not null
     or to_regclass('public.plan_payments') is not null
     or to_regclass('public.promo_codes') is not null
     or to_regclass('public.promo_redemptions') is not null
     or to_regclass('public.promo_attempts') is not null
     or to_regclass('public.voice_attempts') is not null then
    raise exception 'Some plan, promo or voice tables are still there. Nothing was removed.';
  end if;

  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'shops'
                and column_name in ('plan', 'plan_until', 'plan_base', 'plan_source',
                                    'plan_base_source', 'billing_notice_plan')) then
    raise exception 'Some plan settings are still on shops. Nothing was removed.';
  end if;

  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname = any(v_names)) then
    raise exception 'Some plan, promo or voice functions are still there. Nothing was removed.';
  end if;

  if exists (select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
              where not t.tgisinternal and p.proname like '\_plan\_guard%') then
    raise exception 'Some plan limit triggers are still there. Nothing was removed.';
  end if;

  -- Kept: platform_admins, and the store, date and audit functions.
  if to_regclass('public.platform_admins') is null then
    raise exception 'platform_admins is missing. Nothing was removed.';
  end if;
  if to_regprocedure('public._store_take(uuid)') is null
     or to_regprocedure('public.place_store_order(text,text,text,text,jsonb)') is null
     or to_regprocedure('public.track_store_order(text,text,text)') is null
     or to_regprocedure('public._ist_today()') is null
     or to_regprocedure('public._audit(uuid,text,text,uuid,text)') is null then
    raise exception 'A kept store or audit function is missing. Nothing was removed.';
  end if;
end $$;

commit;

-- ---------------------------------------------------------------
-- RESULT: read-only. Shows "done" and the rows in each backup.
-- ---------------------------------------------------------------
with b as (
  select table_name,
         (xpath('/row/c/text()',
                query_to_xml(format('select count(*) as c from bizgrow_backup.%I', table_name),
                             false, true, '')))[1]::text::bigint as rows_in_backup
    from information_schema.tables
   where table_schema = 'bizgrow_backup'
     and right(table_name, 11) = '_2026_12_12'
)
select 1 as sort_order, 'done' as result,
       'Plan, promo and voice data removed. Backup is in schema bizgrow_backup.' as backup_table,
       null::bigint as rows_in_backup
union all
select 2, 'backup', table_name, rows_in_backup from b
order by sort_order, backup_table;
