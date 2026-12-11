# Parked: voice feature (Chotu voice, mic and learner)

Parked on 2026-12-11. The voice feature did not work well yet, so it was taken out of the app. Nothing was deleted. The files are kept here so the feature can be fixed and restored later.

## What was parked

- `assets/v2-voice.js`: the Home card "Talk to Chotu" (mic, typed sale box, confirm sheet, rename of the helper, mute).
- `assets/v2-learn.js`: the learner that remembers words and habits on the phone.
- `assets/v2-parse.js`: the parser that reads a spoken or typed sale line.
- `worker-voice-routes.mjs`: a reference copy of the server code that was in the Worker (speech-to-text route, its limits, the rate check and the helpers). It is not imported anywhere.
- `original/index.mjs`: the full Worker file before this change (use it for an exact restore).
- `original/index.html`: the app page before this change (it lists the three voice script tags).
- `original/v2-privacy.js`: the privacy page script before this change (it had the learner note).
- `tests/`: the voice tests (voice-accuracy, voice-heldout and -2 to -6, voice-learn-smoke, voice-smart-guess-smoke, voice-smoke) and `tests/voice-baseline/v2-parse-before.js`.
- `docs/voice.md`: the voice spec (was `docs/specs/voice.md`).

## What was removed from the live app

- The three voice script tags in `v2/index.html`.
- The Home voice card. Its typed sale box went with it. The normal Sell screen is unchanged.
- The voice learner note on the privacy page.
- The "Chotu voice" row on the plans comparison table (in `v2/assets/app.js`).
- The Worker routes `/api/voice/config` and `/api/voice/transcribe` (in `worker/index.mjs`). The speech key setting (SARVAM_API_KEY) is no longer used by the app.
- The voice check in `scripts/post-keys-check.sh`.

## What was left in place (to clean up later)

- Voice wording in the public SEO pages (`v2/voice-billing-hindi/`, `v2/hi/voice-billing-hindi/`), the home page meta description and FAQ, `v2/sitemap.xml`, `v2/llms.txt`, `v2/facts.txt`, and the voice lines in `README.md` and `CHANGES.md`.
- Voice translations in `v2/assets/v2-i18n*.js`.
- Voice styles in `v2/assets/v2-layer.css` (now unused).
- The voice flags in the demo plan data (`v2/assets/mock-api.js`) and the database plan table (`supabase/`).

## How to restore the voice feature

1. Move the files back: `assets/*.js` to `v2/assets/`, `tests/*` to `tests/` (the `voice-baseline` folder goes to `tests/voice-baseline/`), `docs/voice.md` to `docs/specs/voice.md`. The tests use relative paths, so they only run again from their original folders.
2. Copy `original/index.mjs` to `worker/index.mjs` (or re-add the parts listed in `worker-voice-routes.mjs`).
3. Add back the three script tags in `v2/index.html`, in this order after `v2-core.js` and `v2-validate.js`: `v2-parse.js`, `v2-learn.js`, `v2-voice.js`.
4. Add back the privacy learner note from `original/v2-privacy.js`, and the voice row on the plans table in `app.js`.
5. Rebuild `v2/dist/bizgrow-v2.html` (the build script is outside this repo).
6. Set the speech key again in the Worker settings if the Worker route is back.

Known issue when parked: `tests/voice-heldout-6.mjs` failed before the change (115 pass, 48 fail, 71%). Fix that before relying on the voice accuracy numbers.
