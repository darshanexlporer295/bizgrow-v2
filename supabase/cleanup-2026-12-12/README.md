# Remove the plan, promo and voice data (2026-12-12)

**Where to run it:** open the BizGrow project in the Supabase dashboard, go to **SQL Editor**, click **New query**, paste the whole file `remove-plan-voice-promo-data.sql`, and press **Run** once.

**What it does:**
1. Copies the plan, payment, promo and voice tables, and the six plan settings on shops, into a private backup area (schema `bizgrow_backup`, names ending `_2026_12_12`), and checks every copy has the same number of rows as the original.
2. Removes the plan, promo and voice tables, functions, triggers and the six plan columns on shops, only after those checks pass.
3. Keeps `platform_admins` and everything else. Everything runs as one step, so if any check fails nothing is changed.

Do not run `supabase/run-all-pending.sql` or `patch-14` to `patch-19` after this, because they bring the plan parts back.
