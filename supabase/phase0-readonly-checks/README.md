# Phase 0 read-only checks (version 2)

This folder has one file, `phase0-readonly-checks-v2.sql`. It only reads the database. It changes nothing, adds nothing, grants nothing and removes nothing. It reads no personal data: no names, phone numbers, addresses or bill contents. It needs no key and no password.

Version 1 has been removed from this branch. Do not run it.

## How to run it

1. Open the BizGrow project in the Supabase dashboard (the project the live app uses).
2. In the left menu, open **SQL Editor**, then choose **New query**.
3. Open `phase0-readonly-checks-v2.sql` from this folder, select all of its text, and paste it into the editor.
4. Press **Run**. It takes a few seconds.
5. You get one table with three columns: `check_name`, `result`, `evidence`, in check order.
6. Copy the table as text, or download it as CSV, and send it back in the private chat. Do not send screenshots of personal data; this table holds none.

## What the rows show

- Excluded names and the staff column from the Phase 0 report, section 9.
- The create and delete sale functions, who can run them, and their argument lists.
- For each patch from 01 to 20: live, partly live or not live, with the objects found and missing. Patches 14 to 19 overlap with the cleanup branch, so read those rows together with the backup rows.
- The auth.users trigger and handle_new_user: names, timing and events only.
- Row level security on each public table: enabled, forced, and how many policies it has.
- Which store functions anon and authenticated can run, and which other public functions anon can run.
- The products buy_price column: policies and grants for anon, authenticated and PUBLIC. The last row says what this check cannot prove.
- Row counts for shops, staff, bills and customers, and the newest bill date (date only).
- Old plan, promo and voice tables and columns, plan triggers, billing functions, and their row counts.
- Backup schemas (names and table counts only), extensions (names only), default privileges and the server version.
