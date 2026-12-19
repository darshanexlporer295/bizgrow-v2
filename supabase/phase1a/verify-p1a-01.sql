-- Verify migration p1a-01 (bills take stock prices from the database; edit_sale_lines keeps the sale-time snapshot).
-- READ ONLY: select statements only. Run in the Supabase SQL editor after the migration.
-- Each row: check_name, result (PASS / FAIL), evidence.
select 'create_sale is not callable by anon' as check_name,
       case when not has_function_privilege('anon', 'public.create_sale(uuid,jsonb,numeric,text,uuid,numeric,date,date,boolean)', 'EXECUTE')
            then 'PASS' else 'FAIL' end as result,
       'anon has no EXECUTE on create_sale' as evidence
union all
select 'edit_sale_lines exists and is not callable by anon',
       case when to_regprocedure('public.edit_sale_lines(uuid,jsonb,numeric,text,text,uuid,date)') is not null
             and not has_function_privilege('anon', 'public.edit_sale_lines(uuid,jsonb,numeric,text,text,uuid,date)', 'EXECUTE')
            then 'PASS' else 'FAIL' end,
       'edit_sale_lines present; anon has no EXECUTE'
union all
select 'create_sale takes the stock price from products.sell_price',
       case when pg_get_functiondef('public.create_sale(uuid,jsonb,numeric,text,uuid,numeric,date,date,boolean)'::regprocedure)
                 like '%v_price := v_prod.sell_price;%'
            then 'PASS' else 'FAIL' end,
       'create_sale text sets the line price from v_prod.sell_price'
union all
select 'create_sale locks each stock product row (for update)',
       case when pg_get_functiondef('public.create_sale(uuid,jsonb,numeric,text,uuid,numeric,date,date,boolean)'::regprocedure)
                 like '%for update%'
            then 'PASS' else 'FAIL' end,
       'create_sale text contains for update'
union all
select 'edit_sale_lines keeps rate and cost on kept lines (only qty and amount change)',
       case when pg_get_functiondef('public.edit_sale_lines(uuid,jsonb,numeric,text,text,uuid,date)'::regprocedure)
                 like '%set qty = v_qty, amount = round(v_qty * rate, 2)%'
            then 'PASS' else 'FAIL' end,
       'kept-line update text does not touch rate or cost'
union all
select 'edit_sale_lines locks products in id order before changing stock',
       case when pg_get_functiondef('public.edit_sale_lines(uuid,jsonb,numeric,text,text,uuid,date)'::regprocedure)
                 like '%order by p.id for update%'
            then 'PASS' else 'FAIL' end,
       'edit_sale_lines text contains order by p.id for update'
union all
select 'bills.note column exists',
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'bills' and column_name = 'note')
            then 'PASS' else 'FAIL' end,
       'information_schema.columns has bills.note'
union all
select 'count of bill lines linked to a product (info only)',
       'INFO',
       'count of bill lines with product_id not null: ' || (select count(*) from public.bill_items where product_id is not null)::text
;
