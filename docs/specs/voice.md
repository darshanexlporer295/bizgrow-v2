# Spec: Chotu voice (speak an order or sale, the app writes it)

Status: built and checked. Worker route and browser checks pass. The live speech key is optional: without it Chotu works with no outside key, using the phone or computer's own listening and the key-free parser.

## What it does

A shopkeeper taps the mic and speaks Hindi, Marathi, Gujarati or English (or a mix). Without a speech key the phone or computer's own listening gives the words; with the key the clip goes to the Worker, which returns the text. The app then fills the sale or order, and the member checks it before saving.

## Parts

- `worker/index.mjs`: `transcribeVoice` (route `/api/voice/transcribe`) and the config route `/api/voice/config`.
- `worker/billing.mjs`: `signedInUser` (checks the session with the sign-in service).
- `supabase/patch-18.sql`: `voice_take` (shared per-person count, stored in the database) and `voice_attempts`. Revoked from public and anon.
- `v2/assets/v2-voice.js`: mic, clip, language, the bill check sheet with best guess, top-3 picks and corrections.
- `v2/assets/v2-parse.js`: the key-free parser (words, numbers, units, customer names, fuzzy matching against the shop's own names).
- `v2/assets/v2-learn.js`: Chotu's learner (on by default, per shop, this browser only), the on/off switch, and the "Chotu learned" card in Settings.
- `v2/assets/v2-privacy.js`: one sentence about the learner on the privacy page.
- Tests: `tests/voice-smoke.mjs`, `tests/voice-accuracy.mjs`, `tests/voice-heldout.mjs`, `tests/voice-heldout-2.mjs` to `tests/voice-heldout-6.mjs` (held-out sets), `tests/voice-learn-smoke.mjs` (learner, 45 checks), `tests/voice-smart-guess-smoke.mjs` (smart guess, 19 checks), `tests/voice-baseline/`. Browser check: `bizgrow-v2-build/voice-browser-smoke.js`.

## Key-free path (default)

- Without any outside key, the phone or computer's own listening (browser speech recognition) gives the words, and the parser turns them into a bill for the member to check. The speech service route stays off and needs no key.
- The parser knows Hinglish, Hindi, Marathi and Gujarati words for common items, number words (including half, quarter, pauna and sawa forms), dozen and packet units, and common mis-hearings. Customer and item names are matched against the shop's own names by sound, and a name that sounds like a common item word is not used as an item.
- Nothing is sent anywhere for this. No audio is stored.

## Chotu's learner (on by default, can be switched off)

- Each bill the member saves teaches the learner: which spoken word meant which item or customer (the word in Roman letters and the id, never audio), and, when the member did not say a quantity, the quantity that was saved for that item.
- A meaning is used only after two confirmations, and recent confirmations count more (half-life 60 days). One wrong edit never takes effect on its own, and a meaning must be at least 1.5 times stronger than any other meaning for the same word.
- A learned quantity is used only when the member says no number. A number said aloud always wins.
- Popular items break near ties in the guess (a small nudge only; a clear name match still wins). A learned meaning always beats popularity.
- Storage is per shop, in this browser, capped at 200 heard words with up to 4 meanings each, 200 quantity habits and 200 popularity counts (newest kept). Nothing is pooled across shops. Older entries from the previous version move over once and are used only after a fresh confirmation.
- Where to see and reset it: Settings, card headed "Chotu learned" (owner only; the heading uses the assistant's name). It shows the switch (on or off), what was learned in plain words, and a reset button. Reset clears what was learned for that shop in this browser and keeps the switch. The text is in English, Hindi, Marathi and Gujarati.
- The consent line: "Chotu learns from your corrections on this phone, saves words only, never your voice." It is shown on the card and the privacy page has a matching sentence.
- Learning is local only. No new database table or SQL is needed.

## Smart guess (the bill check sheet)

- When a customer or an item is unsure (match score below 0.85), the sheet shows "Best guess:" next to it with a one-tap "Yes, this one" button and the top alternatives ("Not right? Tap the right one"). A quick change of item is one tap on an alternative, and that also confirms the line.
- Save is blocked while any unsure line or unsure customer is not yet confirmed. The message says which one to check. A guess is never saved silently.
- Confident lines (score 0.85 and above) are not flagged.
- Each save feeds the learner, so each confirm or fix counts toward the two confirmations.

## Rules

1. Only a signed-in user may call transcribe. An anonymous call, or a bad token, gets HTTP 401 `login`, is checked before the body is read, and makes no speech call.
2. Size: a clip over 1 MB, or a body over about 1.06 MB, gets 413. The size is counted while the body is read, so a missing or false length header cannot get past it. Clips are at most 25 seconds.
3. Rate: 20 tries per minute per signed-in person, counted in the database so it holds across every Worker instance. Over the limit gets 429. If the database check cannot be made, the route fails closed (503), it does not let the call through.
4. Languages: only `unknown`, `hi-IN`, `en-IN`, `mr-IN`, `gu-IN` are accepted; anything else gets 400.
5. Speech key off: 503 `voice_off`, and the app falls back to the device's own listening.
6. Only product names are sent as hints, never customer names.

## Verification evidence (29 Nov 2026)

- `node tests/voice-smoke.mjs`: 49 of 49 pass. Covers the 401 for anonymous and bad tokens, the 413 for an oversize clip and a streamed oversize body with no length header, the 20-then-429 limit shared across connections, and no speech call on refusal.
- `node tests/voice-learn-smoke.mjs`: 45 of 45 pass (learns after two confirmations, one bad edit does not apply, old confirmations fade, reset works and keeps the switch, switch off means nothing is learned or used, quantity habits after two confirmations, popularity weight, storage caps, shops kept apart, old entries need a fresh confirmation, the Settings card shows to the owner only).
- `node tests/voice-smart-guess-smoke.mjs`: 19 of 19 pass (a clear word is confident, a near miss is unsure with alternatives, a habit quantity is used only when no number is said, a repeated item is explicit, popularity breaks near ties, a learned meaning beats popularity).
- Browser voice check (`bizgrow-v2-build/voice-browser-smoke.js`, served from the dist on 127.0.0.1): 16 of 16 pass.
- Browser learner check (privacy page sentence once; Settings card "Chotu learned" shows the on/off line, the switch flips and flips back, reset keeps the card; learner data kept under this browser's own keys; no page errors): 9 of 9 pass (`bizgrow-v2-build/scratch/learn-settings-check.js`).
- Browser smart-guess check (bill check sheet, phone width): a clear word shows no guess; a near miss shows "Best guess: Yes, this one" and Save is blocked with a message until it is tapped, then Save opens. Checked on the demo items only.
- Browser suites on the dist (29 Nov): stage 4 to 8, stage 10 language, plan logout, promo and promo UI, voice browser 16 of 16, landing 21 of 21: all pass. Stage 8 (online store checkout check box) was 13 of 21 because its test was stale: it expected one Turnstile draw, but the shop page draws two (checkout box and tracking box, since the tracking check was added). The product code was not changed; the test now counts the checkout box only and reads 21 of 21.
- Frozen sets re-run this round with no tuning: set 5 131 of 182 (72%), set 6 115 of 163 (71%). Frozen set files are unchanged since they were frozen (sha256 checks match the values above).
- `node tests/voice-accuracy.mjs`: 158 of 158 pass.
- Held-out sets. Sets 2 to 4 were fixed after their first runs, so they are no longer clean; they read 27/27, 29/29 and 21/21. Set 1 (`voice-heldout.mjs`) reads 39/39.
- Frozen held-out set 5 (`tests/voice-heldout-5.mjs`, 182 phrases, sha256 d95df50b...): before the parser round 95 of 182 (52%); after the earlier round 131 of 182 (72%). Unchanged by this round: 131 of 182 (72%). By language: en 30/47, hi 28/37, mr 25/33, gu 22/32, Hinglish 26/33. Caveat: some words added to the parser after the set was frozen are also in this set, so 72% is not a clean test of those words.
- Frozen held-out set 6 (`tests/voice-heldout-6.mjs`, 163 phrases, new shop, sha256 e31c9dcf...): frozen in commit ae4835d before any change of this round, and never edited to pass. Before this round's parser change: 115 of 163 (71%). After the learner, smart-guess and parser changes of this round: 115 of 163 (71%). No change in score. By language: en 25/36, hi 25/36, mr 25/36, gu 17/25, Hinglish 23/30. By kind: number 37/55, unit 19/33, dozen 6/8, udhar 13/13, pay 10/15, party 7/9, list 11/14, none 5/8, stock 7/8.
- Honest limit: all phrase sets were written by the same person who wrote the parser, so they are not a stranger's speech. The learner's effect on real shops cannot be measured from the sets, because the sets have no learning history. Real shop speech will be checked only with the live speech key or real use.
- Real microphone accuracy has not been tested by the builder. Only the phrase sets above were checked, typed as text.

## Not done

- The speech key has not been tried on a live call (needs the member's key in the Worker secrets).
- Real microphone accuracy: not tested (phrase sets only).
- Learner sync to the database: not done (kept local, on purpose, so no SQL is needed).
- The rate limit is per person, not per shop; a shared shop login can use the same 20 a minute.
- Known miss: "tor dal 2" (a near spelling of Toor Dal) resolves to Moong Dal. Not tuned, to keep set 5 and set 6 clean.

## Manual steps for the member

1. Run `supabase/run-all-pending.sql` in the Supabase SQL editor (safe to repeat), so the shared voice limit exists. No new SQL is needed for this round; a hard refresh of the app is enough.
2. Optional: add the speech key as a Worker secret (see `docs/KEYS-GUIDE.md`, SARVAM_API_KEY).
