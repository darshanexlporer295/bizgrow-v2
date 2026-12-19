-- Verify migration 01 (create_sale takes sell prices from the database). READ ONLY: select statements only.
-- Run in the Supabase SQL editor after the migration. Each row: check_name, result (PASS / FAIL / INFO), evidence.
with f as (
  select pg_get_functiondef(p.oid) as def, p.oid
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'create_sale'
     and p.pronargs = 9
)
select 'create_sale exists once with the 9-argument signature' as check_name,
       case when (select count(*) from f) = 1 then 'PASS' else 'FAIL' end as result,
       'matching functions: ' || (select count(*) from f) as evidence
union all
select 'create_sale prices stock lines from products.sell_price',
       case when (select def like '%v_price := v_prod.sell_price;%' from f) then 'PASS' else 'FAIL' end,
       'looks for: v_price := v_prod.sell_price'
union all
select 'create_sale locks the product row (for update)',
       case when (select lower(def) like '%for update%' from f) then 'PASS' else 'FAIL' end,
       'looks for: for update in the function text'
union all
select 'create_sale is callable by signed-in users, not anon',
       case when has_function_privilege('authenticated', 'public.create_sale(uuid,jsonb,numeric,text,uuid,numeric,date,date,boolean)', 'EXECUTE')
             and not has_function_privilege('anon', 'public.create_sale(uuid,jsonb,numeric,text,uuid,numeric,date,date,boolean)', 'EXECUTE')
            then 'PASS' else 'FAIL' end,
       'authenticated execute and anon no execute'
union all
select 'INFO: stock lines in the last 30 days whose saved rate differs from the current sell price',
       'INFO',
       'count: ' || (select count(*) from public.bill_items i
                       join public.products p on p.id = i.product_id
                       join public.bills b on b.id = i.bill_id
                      where b.created_at > now() - interval '30 days' and i.rate <> p.sell_price)
       || ' (old bills keep the price they were sold at; this only shows price changes)';
