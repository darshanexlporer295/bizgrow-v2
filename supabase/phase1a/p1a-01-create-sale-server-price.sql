-- =====================================================================================================
-- MIGRATION p1a-01: bills take prices from the stock list; bill edits keep the sale-time snapshot.
-- =====================================================================================================
-- Purpose
--   1. create_sale: stock lines are priced from products.sell_price and cost from products.buy_price
--      at sale time. The browser price is ignored for stock lines. Fractions with more than 3 decimals
--      are refused (bill_items.qty is numeric(12,3)).
--   2. NEW edit_sale_lines: edits a bill's lines, discount, note, payment and customer in one call.
--      Snapshot rule (binding, from the member review):
--        - an existing line keeps its original name, unit price (rate) and cost;
--        - a quantity change on an existing line keeps its original rate and cost (only qty and amount move);
--        - a new line, or a replaced line (product changed), uses the current products row (sell and buy);
--        - a product deleted after the sale does NOT block payment, discount or note edits, and does not
--          block the other lines; it only blocks a quantity change on that deleted product's line.
--      Stock is locked in id order (FOR UPDATE) before any change, so two edits cannot take the same stock.
-- Dependencies
--   Live patch-03 (create_sale, edit_sale, _need, _my_role, _audit, _num, _bill_label, trim_scale),
--   schema.sql (bills, bill_items, products). Nothing from p1a-02 is needed for p1a-01.
-- Adds one nullable column: bills.note (text). Rollback leaves it in place (no column drops).
-- Rollback: rollback/rollback-p1a-01.sql (restores the patch-03 create_sale body, drops edit_sale_lines).
-- Verify: verify/verify-p1a-01.sql (read-only).
-- Expected result after apply: verify-p1a-01 has 0 FAIL rows; test suites 01-create-sale and
--   03-edit-sale-lines pass in PGlite.
-- Stop condition: any verify row FAIL, or create_sale callable by anon, or edit_sale_lines callable by
--   anon. Stop and do not continue to p1a-02.
-- =====================================================================================================

alter table public.bills add column if not exists note text;

-- ---------- create_sale (patch-03 body; stock prices from the database; 3-decimal quantity check) ----------
create or replace function public.create_sale(
  p_shop uuid, p_items jsonb, p_discount numeric, p_method text, p_customer_id uuid,
  p_paid numeric, p_due_date date, p_sale_date date, p_stock_override boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_item jsonb;
  v_pid uuid;
  v_name text;
  v_qty numeric;
  v_price numeric;
  v_count int := 0;
  v_sub numeric := 0;
  v_disc numeric := coalesce(p_discount, 0);
  v_method text := lower(coalesce(nullif(trim(p_method), ''), 'cash'));
  v_total numeric;
  v_paid numeric;
  v_due numeric;
  v_today date := public._ist_today();
  v_date date := coalesce(p_sale_date, public._ist_today());
  v_due_date date;
  v_cust public.customers%rowtype;
  v_prod public.products%rowtype;
  v_limit numeric;
  v_bill_id uuid := gen_random_uuid();
  v_bill_no int;
  v_override boolean := coalesce(p_stock_override, false);
  v_advance_use numeric := 0;
  v_cash_now numeric := 0;
  v_stock_before numeric;
begin
  perform public._need(p_shop, array['owner','manager','cashier'], 'Your role cannot make bills. Ask the owner.');
  v_role := public._my_role(p_shop);

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one item to the bill';
  end if;
  if jsonb_array_length(p_items) > 30 then
    raise exception 'A bill can have at most 30 items. Split it into two bills.';
  end if;

  -- Pass 1: check every line and work out the subtotal. Nothing is changed yet.
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := public._num(v_item->>'qty');
    v_price := public._num(v_item->>'price');
    if v_qty is null or v_qty <= 0 then raise exception 'Quantity must be a number above 0'; end if;
    if v_qty > 9999 then raise exception 'Quantity is too large'; end if;
    if v_qty <> round(v_qty, 3) then raise exception 'Quantity can have at most 3 decimal places'; end if;
    v_pid := nullif(v_item->>'product_id', '')::uuid;
    if v_pid is not null then
      -- Stock lines: the price is the product's sell price in the database. The browser price is ignored.
      select * into v_prod from public.products
        where id = v_pid and shop_id = p_shop and deleted_at is null for update;
      if not found then
        raise exception '"%" is not in your stock list. Remove it and try again.', coalesce(v_item->>'name', 'An item');
      end if;
      v_price := v_prod.sell_price;
    end if;
    if v_price is null or v_price <= 0 then raise exception 'Price must be a number above 0'; end if;
    if v_pid is null then
      v_name := trim(coalesce(v_item->>'name', ''));
      if v_name = '' then raise exception 'Item name is needed'; end if;
      if length(v_name) > 60 then raise exception 'Item name is too long (max 60 letters)'; end if;
    end if;
    v_sub := v_sub + v_qty * v_price;
    v_count := v_count + 1;
  end loop;

  if v_disc < 0 then raise exception 'Discount must be 0 or more'; end if;
  if v_disc > v_sub then raise exception 'Discount cannot be more than the bill (%)', round(v_sub); end if;
  if v_disc > 0 and v_role = 'cashier' then
    select staff_discount_limit into v_limit from public.shops where id = p_shop;
    if v_disc > coalesce(v_limit, 50) then
      raise exception 'Discount above Rs % needs the owner. Ask the owner.', trunc(coalesce(v_limit, 50))
        using errcode = '42501';
    end if;
  end if;

  if v_method not in ('cash', 'upi', 'udhar') then raise exception 'Pick cash, UPI or udhar'; end if;
  v_total := round(v_sub - v_disc, 2);

  if p_customer_id is not null then
    select * into v_cust from public.customers
      where id = p_customer_id and shop_id = p_shop and deleted_at is null;
    if not found then
      if v_method = 'udhar' then raise exception 'Pick a customer for udhar'; end if;
      raise exception 'Customer not found';
    end if;
  end if;
  if v_method = 'udhar' and v_cust.id is null then raise exception 'Pick a customer for udhar'; end if;

  if v_date > v_today then raise exception 'The date cannot be in the future'; end if;
  if v_date < v_today and v_role not in ('owner', 'manager') then
    raise exception 'Only the owner or manager can back-date a bill' using errcode = '42501';
  end if;

  if v_method = 'udhar' then
    v_paid := least(v_total, greatest(coalesce(p_paid, 0), 0));
    v_cash_now := v_paid;
    -- Advance the customer already paid is used up first.
    if v_cust.advance > 0 and v_paid < v_total then
      v_advance_use := least(v_cust.advance, v_total - v_paid);
      v_paid := v_paid + v_advance_use;
      update public.customers set advance = advance - v_advance_use where id = v_cust.id;
    end if;
    v_due_date := coalesce(p_due_date, v_date + 30);
  else
    v_paid := v_total;
    v_due_date := null;
  end if;
  v_due := v_total - v_paid;

  -- Bill numbers are handed out one at a time per shop.
  perform 1 from public.shops where id = p_shop for update;
  select coalesce(max(b.bill_no), 0) + 1 into v_bill_no from public.bills b where b.shop_id = p_shop;

  insert into public.bills (id, shop_id, bill_no, customer_id, total, discount, payment_mode,
                            created_by, paid, due_date, sale_date, advance_used)
  values (v_bill_id, p_shop, v_bill_no, v_cust.id, v_total, v_disc, v_method,
          public._actor(p_shop), v_paid, v_due_date, v_date, v_advance_use);

  -- Money handed over at the counter on an udhar bill goes to the cash log too.
  if v_method = 'udhar' and v_cash_now > 0 then
    insert into public.payments (shop_id, customer_id, bill_id, amount, mode, paid_at, created_by)
    values (p_shop, v_cust.id, v_bill_id, v_cash_now, 'cash', now(), public._actor(p_shop));
  end if;

  -- Pass 2: take stock out line by line and save the lines. Each line re-reads the (locked) product,
  -- so two lines of the same product in one bill see each other's stock.
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := public._num(v_item->>'qty');
    v_price := public._num(v_item->>'price');
    v_pid := nullif(v_item->>'product_id', '')::uuid;
    if v_pid is not null then
      select * into v_prod from public.products
        where id = v_pid and shop_id = p_shop and deleted_at is null for update;
      v_price := v_prod.sell_price;
      v_stock_before := v_prod.stock_qty;
      if v_stock_before - v_qty < 0 and not v_override then
        raise exception 'Only % % of % left. The owner can allow more.',
          trim_scale(v_stock_before), coalesce(v_prod.unit, 'pc'), v_prod.name;
      end if;
      if v_stock_before - v_qty < 0 and v_role <> 'owner' then
        raise exception 'Only the owner can allow stock below zero' using errcode = '42501';
      end if;
      update public.products set stock_qty = stock_qty - v_qty where id = v_pid;
      insert into public.bill_items (shop_id, bill_id, product_id, name, qty, rate, amount, cost)
      values (p_shop, v_bill_id, v_pid, v_prod.name, v_qty, v_price, round(v_qty * v_price, 2), v_prod.buy_price);
    else
      insert into public.bill_items (shop_id, bill_id, product_id, name, qty, rate, amount, cost)
      values (p_shop, v_bill_id, null, trim(coalesce(v_item->>'name', '')), v_qty, v_price,
              round(v_qty * v_price, 2), 0);
    end if;
  end loop;

  if v_due > 0 then
    insert into public.udhar_entries (shop_id, customer_id, bill_id, amount, due_date, note)
    values (p_shop, v_cust.id, v_bill_id, v_due, v_due_date, 'Bill ' || public._bill_label(v_bill_no));
  end if;

  perform public._audit(p_shop, 'create', 'bills', v_bill_id,
    'Bill ' || public._bill_label(v_bill_no) || ' for ' || v_total);
  if v_disc > 0 then
    perform public._audit(p_shop, 'discount', 'bills', v_bill_id,
      'Discount ' || v_disc || ' on ' || public._bill_label(v_bill_no));
  end if;
  if v_date < v_today then
    perform public._audit(p_shop, 'back-date', 'bills', v_bill_id,
      'Back-dated ' || public._bill_label(v_bill_no) || ' to ' || v_date);
  end if;

  return jsonb_build_object('id', v_bill_id, 'bill_no', public._bill_label(v_bill_no), 'total', v_total,
    'paid', v_paid, 'due', v_due, 'method', v_method, 'date', v_date, 'due_date', v_due_date,
    'discount', v_disc, 'items', v_count);
end
$$;

-- ---------- edit_sale_lines (NEW) ----------
-- p_items: null (leave lines alone; only discount, note, payment, customer change) or a list of
--   {line_id, product_id, qty, name, price}. line_id is the bill_items.id of an existing line.
--   A line without line_id is a new line. Existing lines that are not in the list are removed (stock back).
-- Returns: {id, bill_no, method, customer_id, total, discount, paid, due, note, lines}. No cost, no profit.
create or replace function public.edit_sale_lines(
  p_sale uuid, p_items jsonb, p_discount numeric, p_note text, p_method text,
  p_customer_id uuid, p_due_date date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bill public.bills%rowtype;
  v_old public.bill_items%rowtype;
  v_item jsonb;
  v_hit jsonb;
  v_pid uuid;
  v_line_id uuid;
  v_qty numeric;
  v_delta numeric;
  v_prod public.products%rowtype;
  v_name text;
  v_price numeric;
  v_kept uuid[] := '{}';
  v_seen uuid[] := '{}';
  v_orig uuid[];
  v_kept_n int := 0;
  v_removed_n int := 0;
  v_added_n int := 0;
  v_sub numeric;
  v_disc numeric;
  v_note text;
  v_is_kept boolean;
begin
  select * into v_bill from public.bills where id = p_sale and deleted_at is null for update;
  if not found then raise exception 'Bill not found'; end if;
  perform public._need(v_bill.shop_id, array['owner','manager'], 'Only the owner or manager can edit a bill');

  if p_discount is not null and p_discount < 0 then raise exception 'Discount must be 0 or more'; end if;
  if p_note is not null and length(p_note) > 300 then raise exception 'Note is too long (max 300 letters)'; end if;
  v_orig := array(select i.id from public.bill_items i where i.bill_id = v_bill.id);

  if p_items is not null then
    if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
      raise exception 'Add at least one item to the bill';
    end if;
    if jsonb_array_length(p_items) > 30 then
      raise exception 'A bill can have at most 30 items. Split it into two bills.';
    end if;

    -- Lock every product this edit can touch, in id order (no deadlock between two edits).
    perform 1 from (
      select p.id from public.products p
       where p.shop_id = v_bill.shop_id and p.id in (
         select i.product_id from public.bill_items i where i.bill_id = v_bill.id and i.product_id is not null
         union
         select (x->>'product_id')::uuid from jsonb_array_elements(p_items) x
          where nullif(x->>'product_id', '') is not null)
       order by p.id for update) locked;

    -- Pass 1: existing lines. Kept lines keep name, rate and cost; only qty moves (stock moves by the change).
    -- Removed or replaced lines give their stock back (a deleted product gets nothing back).
    for v_old in select * from public.bill_items where bill_id = v_bill.id order by id loop
      v_hit := null;
      select e.value into v_hit from jsonb_array_elements(p_items) e
        where e.value->>'line_id' = v_old.id::text limit 1;
      v_pid := nullif(v_hit->>'product_id', '')::uuid;
      v_is_kept := v_hit is not null and (
        (v_old.product_id is null and v_pid is null)
        or (v_old.product_id is not null and (v_pid is null or v_pid = v_old.product_id)));
      if v_is_kept then
        v_qty := public._num(v_hit->>'qty');
        if v_qty is null or v_qty <= 0 then raise exception 'Quantity must be a number above 0'; end if;
        if v_qty > 9999 then raise exception 'Quantity is too large'; end if;
        if v_qty <> round(v_qty, 3) then raise exception 'Quantity can have at most 3 decimal places'; end if;
        v_delta := v_qty - v_old.qty;
        if v_delta <> 0 and v_old.product_id is not null then
          select * into v_prod from public.products where id = v_old.product_id;
          if v_prod.deleted_at is not null then
            raise exception '"%" is no longer in the stock list, so its quantity cannot change. Keep the quantity, or remove the line and add a new item.', v_old.name;
          end if;
          if v_delta > 0 and v_prod.stock_qty - v_delta < 0 then
            raise exception 'Only % % of % left.', trim_scale(v_prod.stock_qty), coalesce(v_prod.unit, 'pc'), v_prod.name;
          end if;
          update public.products set stock_qty = stock_qty - v_delta where id = v_prod.id;
        end if;
        -- rate and cost are left exactly as they were sold. Only qty and amount change.
        update public.bill_items set qty = v_qty, amount = round(v_qty * rate, 2) where id = v_old.id;
        v_kept := v_kept || v_old.id;
        v_kept_n := v_kept_n + 1;
      else
        if v_old.product_id is not null then
          update public.products set stock_qty = stock_qty + v_old.qty
            where id = v_old.product_id and deleted_at is null;
        end if;
        delete from public.bill_items where id = v_old.id;
        v_removed_n := v_removed_n + 1;
      end if;
    end loop;

    -- Pass 2: new lines and replaced lines. Prices and costs come from the products row right now.
    for v_item in select value from jsonb_array_elements(p_items) loop
      v_line_id := nullif(v_item->>'line_id', '')::uuid;
      if v_line_id is not null then
        if not (v_line_id = any(v_orig)) then raise exception 'That line is not on this bill'; end if;
        if v_line_id = any(v_seen) then raise exception 'The same line is listed twice'; end if;
        v_seen := v_seen || v_line_id;
        if v_line_id = any(v_kept) then continue; end if;
      end if;
      v_qty := public._num(v_item->>'qty');
      if v_qty is null or v_qty <= 0 then raise exception 'Quantity must be a number above 0'; end if;
      if v_qty > 9999 then raise exception 'Quantity is too large'; end if;
      if v_qty <> round(v_qty, 3) then raise exception 'Quantity can have at most 3 decimal places'; end if;
      v_pid := nullif(v_item->>'product_id', '')::uuid;
      if v_pid is not null then
        select * into v_prod from public.products
          where id = v_pid and shop_id = v_bill.shop_id and deleted_at is null for update;
        if not found then
          raise exception '"%" is not in your stock list. Remove it and try again.', coalesce(v_item->>'name', 'An item');
        end if;
        if v_prod.stock_qty - v_qty < 0 then
          raise exception 'Only % % of % left.', trim_scale(v_prod.stock_qty), coalesce(v_prod.unit, 'pc'), v_prod.name;
        end if;
        update public.products set stock_qty = stock_qty - v_qty where id = v_pid;
        insert into public.bill_items (shop_id, bill_id, product_id, name, qty, rate, amount, cost)
        values (v_bill.shop_id, v_bill.id, v_pid, v_prod.name, v_qty, v_prod.sell_price,
                round(v_qty * v_prod.sell_price, 2), v_prod.buy_price);
      else
        v_name := trim(coalesce(v_item->>'name', ''));
        if v_name = '' then raise exception 'Item name is needed'; end if;
        if length(v_name) > 60 then raise exception 'Item name is too long (max 60 letters)'; end if;
        v_price := public._num(v_item->>'price');
        if v_price is null or v_price <= 0 then raise exception 'Price must be a number above 0'; end if;
        insert into public.bill_items (shop_id, bill_id, product_id, name, qty, rate, amount, cost)
        values (v_bill.shop_id, v_bill.id, null, v_name, v_qty, v_price, round(v_qty * v_price, 2), 0);
      end if;
      v_added_n := v_added_n + 1;
    end loop;
  end if;

  -- Totals: subtotal from the saved lines; discount and note as asked (null = keep).
  select coalesce(sum(i.amount), 0) into v_sub from public.bill_items i where i.bill_id = v_bill.id;
  v_disc := coalesce(p_discount, v_bill.discount);
  if v_disc > v_sub then raise exception 'Discount cannot be more than the bill (%)', round(v_sub); end if;
  v_note := case when p_note is null then v_bill.note else nullif(trim(p_note), '') end;
  update public.bills set total = round(v_sub - v_disc, 2), discount = v_disc, note = v_note
    where id = v_bill.id;

  -- Payment, customer and udhar follow the same rules as edit_sale (it recomputes the udhar entry from the new total).
  perform public.edit_sale(v_bill.id, p_method, p_customer_id, p_due_date);

  perform public._audit(v_bill.shop_id, 'edit', 'bills', v_bill.id,
    'Bill ' || public._bill_label(v_bill.bill_no) || ' lines: ' || v_added_n || ' added, '
    || v_removed_n || ' removed, discount ' || v_disc);

  select * into v_bill from public.bills where id = p_sale;
  return jsonb_build_object('id', v_bill.id, 'bill_no', public._bill_label(v_bill.bill_no),
    'method', v_bill.payment_mode, 'customer_id', v_bill.customer_id, 'total', v_bill.total,
    'discount', v_bill.discount, 'paid', v_bill.paid, 'due', greatest(v_bill.total - v_bill.paid, 0),
    'note', v_bill.note, 'lines', v_kept_n + v_added_n);
end
$$;

revoke all on function public.edit_sale_lines(uuid, jsonb, numeric, text, text, uuid, date) from public, anon;
grant execute on function public.edit_sale_lines(uuid, jsonb, numeric, text, text, uuid, date) to authenticated;
revoke all on function public.create_sale(uuid, jsonb, numeric, text, uuid, numeric, date, date, boolean) from public, anon;
grant execute on function public.create_sale(uuid, jsonb, numeric, text, uuid, numeric, date, date, boolean) to authenticated;
