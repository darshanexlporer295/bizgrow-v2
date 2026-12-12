# Parked: permission system (BizGrow v2)

Parked on 2026-12-11. Every signed-in user now has full access in the app. The role rules were taken out of the screens and the demo and live adapters, but they are kept here so they can be adapted and reused later.

## What was parked

- The role table (which role may do which action) in `v2/assets/v2-core.js`, `v2/assets/mock-api.js`.
- The role checks in `v2/assets/supabase-api.js` (owner-only, money-only, orders, summary, audit undo, shop settings).
- The owner checks in `v2/assets/app.js` (`isOwner` now returns true for any signed-in user).
- The stock override, staff discount limit and order-step rules that depended on role.

The full files as they were before this change are in `parked/permissions/original/`:

- `v2-core.js` (contains the original role table, `PERM`)
- `mock-api.js` (contains the demo role table, `PERM`)
- `supabase-api.js`
- `app.js` (note: this copy is from before the voice change too, so it still has the voice plan row. Use it for the owner checks and keep the voice row removed if voice stays parked.)

## What is NOT changed

- The database (Supabase SQL in `supabase/`, row-level security and RPCs). Those still enforce roles on the live database. Changing the screens does not change what the database allows. Any database change needs a separate step.
- The Team page (`v2/assets/v2-staff.js`) still works as before.

## How to restore the permission system

1. Copy the four files from `parked/permissions/original/` back to `v2/assets/` (`v2-core.js`, `mock-api.js`, `supabase-api.js`, `app.js`). If voice is still parked, remove the voice plan row again in `app.js` (the line with `s3_row_voice`).
2. Rebuild the single-file app with the build script that lives outside this repo: `node build.js v2 v2/dist/bizgrow-v2.html`.
3. Run the tests in `tests/` (billing-worker-smoke, public-routes-smoke, razorpay-sim, seo).

## How to adapt it later

Start from the `PERM` table in the original `v2-core.js`. Add the rule back to `B.can` (returns true today) and to the matching `need()` calls in `mock-api.js` and `supabase-api.js`. Check the database rules too.
