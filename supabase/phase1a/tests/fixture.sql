-- Synthetic test data only (no live rows). Run as the superuser in the PGlite harness.
-- Shop A: owner, manager, cashier, stock-keeper, accountant. Shop B: its own owner.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000a001', 'owner-a@test.invalid'),
  ('00000000-0000-0000-0000-00000000a002', 'manager-a@test.invalid'),
  ('00000000-0000-0000-0000-00000000a003', 'cashier-a@test.invalid'),
  ('00000000-0000-0000-0000-00000000a004', 'stock-a@test.invalid'),
  ('00000000-0000-0000-0000-00000000a005', 'accountant-a@test.invalid'),
  ('00000000-0000-0000-0000-00000000b001', 'owner-b@test.invalid');

insert into public.shops (id, name, store_slug, store_enabled, staff_discount_limit) values
  ('10000000-0000-0000-0000-00000000000a', 'Test Shop A', 'test-shop-a', false, 50),
  ('10000000-0000-0000-0000-00000000000b', 'Test Shop B', 'test-shop-b', false, 50);

insert into public.staff (shop_id, auth_user_id, name, role) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a001', 'Owner A', 'owner'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a002', 'Manager A', 'manager'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a003', 'Cashier A', 'cashier'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a004', 'Stock A', 'stock-keeper'),
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000a005', 'Accountant A', 'accountant'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000b001', 'Owner B', 'owner');

insert into public.products (id, shop_id, name, unit, buy_price, sell_price, stock_qty, low_stock_at) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Test Rice 1kg', 'pc', 60, 100, 10, 2),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'Test Oil 1L', 'pc', 120, 150, 5, 1),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-00000000000a', 'Test Gone Item', 'pc', 10, 20, 3, 1),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'Test B Item', 'pc', 30, 45, 8, 1);
update public.products set deleted_at = now() where id = '20000000-0000-0000-0000-0000000000a3';

insert into public.customers (id, shop_id, name) values
  ('30000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Test Customer A');
