-- Migration 02: buy_price (products) and cost (bill_items) are owner-only. Profit is owner-only.
-- Live today (probe, PGlite 17): a cashier can read products.buy_price and bill_items.cost directly,
-- and a manager's day_summary returns profit.
-- Changes:
--  1. Column grants: authenticated reads products without buy_price and bill_items without cost.
--  2. anon and authenticated lose direct INSERT, UPDATE, DELETE on products and bill_items.
--     The browser never writes these two tables directly (only tasks, consent_records and
--     signup_answers are written directly). All writes go through SECURITY DEFINER functions.
--  3. New owner-only functions: owner_product_costs(p_shop), owner_bill_item_costs(p_shop, p_from, p_to).
--  4. day_summary: the 'profit' key is only returned to the owner. Body copied from patch-03.sql;
--     only the profit lines and the final return change.
--  5. upsert_product: the owner and the stock-keeper may set cost (buy_price). Manager, cashier and
--     accountant cost input is ignored: a new item gets cost 0, an edit keeps the stored cost.
--  6. owner_export_json(p_shop): the export. Cost keys ('buy_price', 'cost') only for the owner.
-- Rollback: rollback/rollback-p1a-02.sql (restores grants, the patch-03 day_summary and upsert_product
--   text, and drops the owner_* functions).
-- Verify: verify/verify-p1a-02.sql (read-only).
-- Expected result: verify-p1a-02 has 0 FAIL rows; suite 02-cost-owner-only passes in PGlite.
-- Stop condition: any verify row FAIL, or anon/authenticated can INSERT/UPDATE/DELETE products or
--   bill_items, or a non-owner export contains a cost key. Stop; do not deploy the front end.
-- Deploy order: front end (v2 with owner_export_json fallback) FIRST, then this migration. See MIGRATIONS.md.

-- 1. Column-level read rights.
do $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position) into v_cols
    from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'products' and c.column_name <> 'buy_price';
  revoke select on public.products from anon, authenticated;
  execute format('grant select (%s) on public.products to authenticated', v_cols);

  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position) into v_cols
    from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'bill_items' and c.column_name <> 'cost';
  revoke select on public.bill_items from anon, authenticated;
  execute format('grant select (%s) on public.bill_items to authenticated', v_cols);
end
$$;

-- 2. No direct writes to these two tables from the API roles.
revoke insert, update, delete on public.products, public.bill_items from anon, authenticated;

-- 3. Owner-only reads of cost data.
create or replace function public.owner_product_costs(p_shop uuid)
returns table (product_id uuid, cost numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._need(p_shop, array['owner'], 'Only the owner can see cost prices.');
  return query
    select p.id, p.buy_price
      from public.products p
     where p.shop_id = p_shop and p.deleted_at is null
     order by p.name;
end
$$;

create or replace function public.owner_bill_item_costs(p_shop uuid, p_from date, p_to date)
returns table (bill_id uuid, sale_date date, item_name text, qty numeric, amount numeric, cost numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._need(p_shop, array['owner'], 'Only the owner can see cost prices.');
  return query
    select i.bill_id, b.sale_date, i.name, i.qty, i.amount, i.cost
      from public.bill_items i
      join public.bills b on b.id = i.bill_id
     where b.shop_id = p_shop and b.deleted_at is null
       and b.sale_date between coalesce(p_from, b.sale_date) and coalesce(p_to, b.sale_date)
     order by b.sale_date, i.bill_id;
end
$$;

revoke all on function public.owner_product_costs(uuid) from public, anon;
grant execute on function public.owner_product_costs(uuid) to authenticated;
revoke all on function public.owner_bill_item_costs(uuid, date, date) from public, anon;
grant execute on function public.owner_bill_item_costs(uuid, date, date) to authenticated;

-- 4. day_summary: profit only for the owner.
create or replace function public.day_summary(p_shop uuid, p_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_shop_name text;
  v_bills int := 0;
  v_sales numeric := 0;
  v_cash numeric := 0;
  v_upi numeric := 0;
  v_udhar_added numeric := 0;
  v_credit numeric := 0;
  v_disc numeric := 0;
  v_paid_bills numeric := 0;
  v_rec numeric := 0;
  v_rec_cash numeric := 0;
  v_counter numeric := 0;
  v_exp numeric := 0;
  v_exp_cash numeric := 0;
  v_profit numeric := 0;
  v_edits int := 0;
  v_deletes int := 0;
  v_lines jsonb := '[]'::jsonb;
  v_out jsonb;
begin
  perform public._need(p_shop, array['owner','manager','accountant'],
    'Only the owner, manager or accountant can see the day summary.');
  v_role := public._my_role(p_shop);
  select name into v_shop_name from public.shops where id = p_shop;

  select count(*), coalesce(sum(b.total), 0),
         coalesce(sum(b.paid - b.advance_used - coalesce((select sum(p.amount) from public.payments p
                  where p.bill_id = b.id and p.deleted_at is null), 0)) filter (where b.payment_mode = 'cash'), 0),
         coalesce(sum(b.paid - b.advance_used - coalesce((select sum(p.amount) from public.payments p
                  where p.bill_id = b.id and p.deleted_at is null), 0)) filter (where b.payment_mode = 'upi'), 0),
         coalesce(sum(b.total) filter (where b.payment_mode = 'udhar'), 0),
         coalesce(sum(greatest(b.total - b.paid, 0)) filter (where b.payment_mode = 'udhar'), 0),
         coalesce(sum(b.discount), 0), coalesce(sum(b.paid) filter (where b.payment_mode <> 'udhar'), 0)
    into v_bills, v_sales, v_cash, v_upi, v_udhar_added, v_credit, v_disc, v_paid_bills
    from public.bills b
    where b.shop_id = p_shop and b.deleted_at is null and b.sale_date = p_date;

  -- Profit needs cost prices: owner only. Other roles never compute it.
  if v_role = 'owner' then
    select coalesce(sum(i.amount - i.qty * i.cost), 0) into v_profit
      from public.bill_items i join public.bills b on b.id = i.bill_id
      where b.shop_id = p_shop and b.deleted_at is null and b.sale_date = p_date;
  end if;

  -- Money in today: all payments logged today (udhar bills' counter payments and later recoveries).
  -- Recovered = the later ones only, so nothing is counted twice.
  select coalesce(sum(p.amount) filter (where p.bill_id is null), 0),
         coalesce(sum(p.amount) filter (where p.mode = 'cash'), 0)
    into v_rec, v_rec_cash
    from public.payments p
    where p.shop_id = p_shop and p.deleted_at is null
      and (p.paid_at at time zone 'Asia/Kolkata')::date = p_date;
  select coalesce(sum(p.amount), 0) into v_counter
    from public.payments p
    where p.shop_id = p_shop and p.deleted_at is null and p.bill_id is not null
      and (p.paid_at at time zone 'Asia/Kolkata')::date = p_date;

  select coalesce(sum(e.amount), 0), coalesce(sum(e.amount) filter (where e.method = 'cash'), 0)
    into v_exp, v_exp_cash
    from public.expenses e
    where e.shop_id = p_shop and e.deleted_at is null and e.spent_on = p_date;
  if v_role = 'owner' then
    v_profit := v_profit - v_exp;
  end if;

  select count(*) filter (where a.action in ('edit', 'role change')),
         count(*) filter (where a.action = 'delete')
    into v_edits, v_deletes
    from public.audit_log a
    where a.shop_id = p_shop and not a.undone and (a.created_at at time zone 'Asia/Kolkata')::date = p_date;

  select coalesce(jsonb_agg(x.line), '[]'::jsonb) into v_lines from (
    select coalesce(s.name, 'Someone') || ': ' || a.summary as line, a.created_at
    from public.audit_log a left join public.staff s on s.id = a.actor_id
    where a.shop_id = p_shop and not a.undone and a.action = 'delete'
      and (a.created_at at time zone 'Asia/Kolkata')::date = p_date
    order by a.created_at desc limit 5
  ) x;

  v_out := jsonb_build_object(
    'date', p_date, 'shop', v_shop_name,
    'bills', v_bills, 'sales', v_sales, 'profit', v_profit,
    'cash_sales', v_cash, 'upi_sales', v_upi,
    'udhar_added', v_udhar_added, 'credit_given', v_credit,
    'discounts_given', v_disc,
    'payments_recovered', v_rec, 'udhar_cash', v_rec_cash,
    'collected', v_cash + v_upi + v_rec + v_counter,
    'expenses', v_exp, 'expenses_cash', v_exp_cash,
    'cash_in_hand', v_cash + v_rec_cash - v_exp_cash,
    'edits', v_edits, 'deletes', v_deletes, 'delete_lines', v_lines);
  if v_role is distinct from 'owner' then
    v_out := v_out - 'profit';
  end if;
  return v_out;
end
$$;

-- 5. upsert_product: the owner and the stock-keeper set or change buy_price (cost). Other roles' cost input
-- is ignored: a new item gets cost 0, and an edit keeps the stored cost. Body copied from patch-03.sql.
create or replace function public.upsert_product(
  p_shop uuid, p_id uuid, p_name text, p_category text, p_unit text,
  p_buy numeric, p_sell numeric, p_stock numeric, p_reorder numeric,
  p_sku text, p_gst numeric, p_hsn text, p_quick boolean, p_stock_override boolean)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_name text := trim(coalesce(p_name, ''));
  v_old public.products%rowtype;
  v_id uuid;
  v_override boolean := coalesce(p_stock_override, false);
begin
  perform public._need(p_shop, array['owner','manager','stock-keeper'], 'Your role cannot change stock items. Ask the owner.');
  v_role := public._my_role(p_shop);

  if v_name = '' then raise exception 'Item name is needed'; end if;
  if length(v_name) > 60 then raise exception 'Item name is too long (max 60 letters)'; end if;
  if p_sell is null or p_sell <= 0 then raise exception 'Price must be a number above 0'; end if;
  if v_role in ('owner', 'stock-keeper') and p_buy is not null and p_buy < 0 then
    raise exception 'Cost must be 0 or more';
  end if;
  if v_role in ('owner', 'stock-keeper') and p_buy is not null and p_buy > 9999999 then
    raise exception 'Cost is too large';
  end if;
  if p_stock is null then raise exception 'Stock must be a number'; end if;
  if p_stock < 0 and not (v_override and v_role = 'owner') then
    raise exception 'Stock cannot go below zero. The owner can allow it.';
  end if;
  if coalesce(p_reorder, 0) < 0 then raise exception 'Reorder level must be 0 or more'; end if;
  if coalesce(p_gst, 0) < 0 or coalesce(p_gst, 0) > 100 then raise exception 'GST rate must be between 0 and 100'; end if;

  if p_id is null then
    insert into public.products (shop_id, name, category, unit, buy_price, sell_price, stock_qty, low_stock_at,
                                 sku, gst_rate, hsn, quick)
    values (p_shop, v_name, nullif(trim(coalesce(p_category, '')), ''),
            coalesce(nullif(trim(coalesce(p_unit, '')), ''), 'pc'),
            case when v_role in ('owner', 'stock-keeper') then coalesce(p_buy, 0) else 0 end, p_sell, p_stock,
            coalesce(p_reorder, 0), nullif(trim(coalesce(p_sku, '')), ''), coalesce(p_gst, 0),
            nullif(trim(coalesce(p_hsn, '')), ''), coalesce(p_quick, false))
    returning id into v_id;
    perform public._audit(p_shop, 'create', 'products', v_id,
      'Item ' || v_name || ' added with ' || trim_scale(p_stock) || ' in stock');
  else
    select * into v_old from public.products where id = p_id and shop_id = p_shop and deleted_at is null for update;
    if not found then raise exception 'Item not found'; end if;
    update public.products
      set name = v_name, category = nullif(trim(coalesce(p_category, '')), ''),
          unit = coalesce(nullif(trim(coalesce(p_unit, '')), ''), 'pc'),
          buy_price = case when v_role in ('owner', 'stock-keeper') then coalesce(p_buy, v_old.buy_price)
                           else v_old.buy_price end,
          sell_price = p_sell, stock_qty = p_stock,
          low_stock_at = coalesce(p_reorder, 0), sku = nullif(trim(coalesce(p_sku, '')), ''),
          gst_rate = coalesce(p_gst, 0), hsn = nullif(trim(coalesce(p_hsn, '')), ''),
          quick = coalesce(p_quick, false)
      where id = p_id
      returning id into v_id;
    perform public._audit(p_shop, 'edit', 'products', v_id,
      'Item ' || v_name || case when v_old.stock_qty <> p_stock
        then ', stock ' || trim_scale(v_old.stock_qty) || ' to ' || trim_scale(p_stock) else '' end);
  end if;
  return v_id;
end
$$;

-- 6. Export. Products and bill lines for the shop. Cost keys are added only for the owner.
-- Callable by any signed-in staff role of the shop (the same roles that can see the shop's data).
create or replace function public.owner_export_json(p_shop uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_products jsonb;
  v_lines jsonb;
begin
  perform public._need(p_shop, array['owner','manager','cashier','stock-keeper','accountant'],
    'Your role cannot export data.');
  v_role := public._my_role(p_shop);

  select coalesce(jsonb_agg(case when v_role = 'owner' then to_jsonb(p)
                                 else to_jsonb(p) - 'buy_price' end order by p.name), '[]'::jsonb)
    into v_products
    from public.products p where p.shop_id = p_shop and p.deleted_at is null;

  select coalesce(jsonb_agg(case when v_role = 'owner' then to_jsonb(i)
                                 else to_jsonb(i) - 'cost' end order by i.bill_id, i.id), '[]'::jsonb)
    into v_lines
    from public.bill_items i join public.bills b on b.id = i.bill_id
   where b.shop_id = p_shop and b.deleted_at is null;

  return jsonb_build_object('products', v_products, 'bill_items', v_lines);
end
$$;

revoke all on function public.owner_export_json(uuid) from public, anon;
grant execute on function public.owner_export_json(uuid) to authenticated;
