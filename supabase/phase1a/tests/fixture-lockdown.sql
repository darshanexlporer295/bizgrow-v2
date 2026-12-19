-- Synthetic test fixture for Phase 1A database tests. No live rows, no real people, no real phone numbers.
-- Shop A and B: plan 'all' (store allowed). Shop C: plan 'free', store off (plan-guard before-case).

insert into auth.users (id, email) values
  ('b0000000-0000-4000-8000-000000000001', 'owner-a@example.test'),
  ('b0000000-0000-4000-8000-000000000002', 'cashier-a@example.test'),
  ('b0000000-0000-4000-8000-000000000003', 'owner-b@example.test'),
  ('b0000000-0000-4000-8000-000000000004', 'owner-c@example.test');

insert into public.shops (id, name, store_slug, store_enabled, plan) values
  ('a0000000-0000-4000-8000-000000000001', 'Test Shop A', 'test-shop-a', true, 'all'),
  ('a0000000-0000-4000-8000-000000000002', 'Test Shop B', 'test-shop-b', true, 'all'),
  ('a0000000-0000-4000-8000-000000000003', 'Test Shop C', 'test-shop-c', false, 'free');

insert into public.staff (shop_id, auth_user_id, name, email, role, active) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'Owner A', 'owner-a@example.test', 'owner', true),
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'Cashier A', 'cashier-a@example.test', 'cashier', true),
  ('a0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000003', 'Owner B', 'owner-b@example.test', 'owner', true),
  ('a0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000004', 'Owner C', 'owner-c@example.test', 'owner', true);

insert into public.products (id, shop_id, name, sell_price, buy_price, stock_qty) values
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Test Tea 250g', 120, 80, 10),
  ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Test Deleted Item', 50, 30, 5),
  ('c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000002', 'Test Biscuit', 50, 30, 10);

update public.products set deleted_at = now() where id = 'c0000000-0000-4000-8000-000000000002';
