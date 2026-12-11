# Parked: plans (2026-12-11)

On 2026-12-11 the member asked for all plans to be removed so the app is open to everyone. The plan code was moved here, not deleted. The app no longer shows plans, plan limits, plan upgrade requests, promo codes or online payment for plans.

## What was parked (moved here with history kept)

- v2/assets/v2-billing.js: the plan screen helpers, the promo code screen and the pay buttons (billing only).
- v2/assets/v2-i18n-billing.js: the wording for plans, promo codes and payments (billing only).
- worker/billing.mjs: online payments for plan upgrades (Razorpay).
- tests/billing-worker-smoke.mjs, tests/razorpay-sim.mjs, tests/plan-logout-smoke.js: tests for the parked payment and plan code. The first two import ../worker/billing.mjs, which resolves inside this folder.
- docs/specs/billing.md and docs/specs/promo-codes.md: the specs for the above.

## Copies of the files before the change

original/ holds the versions of the files that were edited to remove plan code, as they were before the change (same paths under original/):

- v2/assets/app.js, v2/assets/mock-api.js, v2/assets/supabase-api.js, v2/assets/v2-store.js, v2/assets/v2-layer.css, v2/assets/i18n.js, v2/index.html, worker/index.mjs

## What was removed from the app (still in the repository history)

- The Plans link in the sidebar and in the More list, and its special navy and saffron style.
- The plan screen, the plan settings link, the usage meter and the plan notices on the sell screen and the receipt.
- The lock screens on the online store, reminders, full reports and suppliers. These screens now open for everyone.
- The plan limits in the demo: bills per month, items, people, suppliers and the online store switch.
- The worker route for payments, and the scripts that load the parked payment and promo code files.
- The sentence about locked online payment extras in the terms text.

## How to restore

Use the commit before the plan removal on branch park-permissions-voice-2026-12-11 (its message says the plans were parked). Move the files back to their old paths with git mv, or copy them from original/ for the edited files. Then rebuild the single-file app with the build script.

## Left in place on purpose

- Database files under supabase/ (the plans table, limits and promo functions). The live database still enforces plan limits until a separate database step is run.
- Public marketing and SEO pages that mention plans (the plans page, FAQs, footer links, sitemap, llms.txt) and the scripts that build them. Changing them is a content step and the SEO tests check them.
- v2/assets/v2-i18n-stage3.js: it has some plan wording mixed with shared text. Nothing shows the plan wording now.
- docs/PAYMENTS-GUIDE.md and docs/KEYS-GUIDE.md: they describe the parked payment set-up.

## Not checked

The screens were not clicked through in a browser in this session. The browser test helper is not available here, so the plan-logout and landing browser checks did not run.
