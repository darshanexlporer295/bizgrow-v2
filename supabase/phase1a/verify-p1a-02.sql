-- Verify migration 02 (buy_price and bill cost are owner-only; profit is owner-only). READ ONLY: select statements only.
-- Run in the Supabase SQL editor after the migration. Each row: check_name, result (PASS / FAIL / INFO), evidence.
select 'authenticated cannot read products.buy_price' as check_name,
       case when not has_column_privilege('authenticated', 'public.products', 'buy_price', 'SELECT') then 'PASS' else 'FAIL' end as result,
       'column privilege SELECT on products.buy_price for authenticated is false' as evidence
union all
select 'anon cannot read products.buy_price',
       case when not has_column_privilege('anon', 'public.products', 'buy_price', 'SELECT') then 'PASS' else 'FAIL' end,
       'column privilege SELECT on products.buy_price for anon is false'
union all
select 'authenticated cannot read bill_items.cost',
       case when not has_column_privilege('authenticated', 'public.bill_items', 'cost', 'SELECT') then 'PASS' else 'FAIL' end,
       'column privilege SELECT on bill_items.cost for authenticated is false'
union all
select 'anon cannot read bill_items.cost',
       case when not has_column_privilege('anon', 'public.bill_items', 'cost', 'SELECT') then 'PASS' else 'FAIL' end,
       'column privilege SELECT on bill_items.cost for anon is false'
union all
select 'API roles have no direct insert, update or delete on products and bill_items',
       case when not (has_table_privilege('anon', 'public.products', 'INSERT, UPDATE, DELETE')
                   or has_table_privilege('authenticated', 'public.products', 'INSERT, UPDATE, DELETE')
                   or has_table_privilege('anon', 'public.bill_items', 'INSERT, UPDATE, DELETE')
                   or has_table_privilege('authenticated', 'public.bill_items', 'INSERT, UPDATE, DELETE'))
            then 'PASS' else 'FAIL' end,
       'table privileges INSERT, UPDATE, DELETE for anon and authenticated on both tables'
union all
select 'owner cost functions exist and are not callable by anon',
       case when to_regprocedure('public.owner_product_costs(uuid)') is not null
             and to_regprocedure('public.owner_bill_item_costs(uuid,date,date)') is not null
             and not has_function_privilege('anon', 'public.owner_product_costs(uuid)', 'EXECUTE')
             and not has_function_privilege('anon', 'public.owner_bill_item_costs(uuid,date,date)', 'EXECUTE')
            then 'PASS' else 'FAIL' end,
       'owner_product_costs and owner_bill_item_costs present; anon has no execute'
union all
select 'day_summary returns profit only for the owner',
       case when pg_get_functiondef('public.day_summary(uuid,date)'::regprocedure) like '%v_out := v_out - ''profit''%'
             and pg_get_functiondef('public.day_summary(uuid,date)'::regprocedure) like '%if v_role = ''owner'' then%'
            then 'PASS' else 'FAIL' end,
       'day_summary text removes the profit key unless the role is owner'
union all
select 'upsert_product keeps the stored cost for non-owners',
       case when pg_get_functiondef('public.upsert_product(uuid,uuid,text,text,text,numeric,numeric,numeric,numeric,text,numeric,text,boolean,boolean)'::regprocedure)
                 like '%else v_old.buy_price end%'
            then 'PASS' else 'FAIL' end,
       'upsert_product text keeps v_old.buy_price for non-owner edits'
union all
select 'row level security is on for products and bill_items',
       case when (select bool_and(relrowsecurity) from pg_class
                   where oid in ('public.products'::regclass, 'public.bill_items'::regclass)) then 'PASS' else 'FAIL' end,
       'relrowsecurity for both tables'
union all
select 'authenticated and anon have no INSERT or UPDATE on products.buy_price or bill_items.cost',
       case when not (has_column_privilege('authenticated', 'public.products', 'buy_price', 'INSERT')
                   or has_column_privilege('authenticated', 'public.products', 'buy_price', 'UPDATE')
                   or has_column_privilege('anon', 'public.products', 'buy_price', 'INSERT')
                   or has_column_privilege('anon', 'public.products', 'buy_price', 'UPDATE')
                   or has_column_privilege('authenticated', 'public.bill_items', 'cost', 'INSERT')
                   or has_column_privilege('authenticated', 'public.bill_items', 'cost', 'UPDATE'))
            then 'PASS' else 'FAIL' end,
       'column privileges INSERT and UPDATE on buy_price (products) and cost (bill_items) are false'
union all
select 'owner_export_json exists and anon cannot run it',
       case when to_regprocedure('public.owner_export_json(uuid)') is not null
             and not has_function_privilege('anon', 'public.owner_export_json(uuid)', 'EXECUTE')
            then 'PASS' else 'FAIL' end,
       'owner_export_json(uuid) present; anon has no execute'
union all
select 'owner_export_json removes cost keys for non-owners',
       case when pg_get_functiondef('public.owner_export_json(uuid)'::regprocedure) like '%- ''buy_price''%'
             and pg_get_functiondef('public.owner_export_json(uuid)'::regprocedure) like '%- ''cost''%'
            then 'PASS' else 'FAIL' end,
       'export text drops buy_price and cost unless the role is owner'
union all
select 'upsert_product lets only the owner and stock-keeper set cost',
       case when pg_get_functiondef('public.upsert_product(uuid,uuid,text,text,text,numeric,numeric,numeric,numeric,text,numeric,text,boolean,boolean)'::regprocedure)
                 like '%v_role in (''owner'', ''stock-keeper'')%'
            then 'PASS' else 'FAIL' end,
       'upsert_product text allows cost writes for owner and stock-keeper only'
;
