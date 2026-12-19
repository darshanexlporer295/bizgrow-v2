-- Migration 01: create_sale takes sell prices from the stock list, never from the browser.
-- Source: patch-03.sql create_sale (live). Only the price handling changes; signature unchanged.
-- Custom lines (no product) keep the typed price and cost 0, as before.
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
    v_pid := nullif(v_item->>'product_id', '')::uuid;
    if v_pid is not null then
      -- Stock lines: the price is the product's sell price in the database. The browser price is ignored.
      -- The row is locked here so pass 2 sees the same price.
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

  -- Pass 2: take stock out line by line and save the lines.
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
