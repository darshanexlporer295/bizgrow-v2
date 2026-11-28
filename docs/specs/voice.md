# Spec: Chotu voice (speak an order or sale, the app writes it)

Status: built and checked. Worker route and browser checks pass. The live speech key is optional: without it Chotu uses the phone or computer's own listening.

## What it does

A shopkeeper taps the mic and speaks Hindi, Marathi, Gujarati or English (or a mix). The clip goes to the Worker, which sends it to the speech service and returns the text. The app then fills the sale or order.

## Parts

- `worker/index.mjs`: `transcribeVoice` (route `/api/voice/transcribe`) and the config route `/api/voice/config`.
- `worker/billing.mjs`: `signedInUser` (checks the session with the sign-in service).
- `supabase/patch-18.sql`: `voice_take` (shared per-person count, stored in the database) and `voice_attempts`. Revoked from public and anon.
- `v2/assets/v2-voice.js`: mic, clip, language, top-3 picks and corrections.
- `v2/assets/v2-parse.js`: the key-free parser (words, numbers, units, customer names, fuzzy matching against the shop's own names).
- `v2/assets/v2-learn.js`: Chotu's learner (on by default, per shop, this browser only) and the "what Chotu learned" card in Settings.
- `tests/voice-smoke.mjs`, `tests/voice-accuracy.mjs`, `tests/voice-heldout.mjs`, `tests/voice-heldout-2.mjs`, `tests/voice-heldout-3.mjs`, `tests/voice-heldout-4.mjs`, `tests/voice-heldout-5.mjs` (fresh set, frozen before the parser change), `tests/voice-learn-smoke.mjs`, `tests/voice-baseline/`.

## Key-free path (default)

- Without any outside key, the phone or computer's own listening (browser speech recognition) gives the words, and the parser turns them into a bill for the member to check. The speech service route stays off and needs no key.
- The parser knows Hinglish, Hindi, Marathi and Gujarati words for common items, number words (including half, quarter, pauna and sawa forms), dozen and packet units, and common mis-hearings. Customer and item names are matched against the shop's own names by sound, and a name that sounds like a common item word is not used as an item.
- Nothing is sent anywhere for this. No audio is stored.

## Chotu's learner (on by default)

- Each bill the member saves teaches the learner which spoken word meant which item or customer. A bill that was confirmed without change counts too. Only the word (in Roman letters) and the item or customer id are kept, never audio.
- A meaning is used only after two confirmations, and recent confirmations count more (half-life 60 days). One wrong edit never takes effect on its own, and a meaning must be at least 1.5 times stronger than any other meaning for the same word.
- Storage is per shop, in this browser, capped at 200 heard words with up to 4 meanings each. Older entries from the previous version move over once and are used only after a fresh confirmation.
- Where to see and reset it: Settings, card "what Chotu learned" (owner only). The text is in English, Hindi, Marathi and Gujarati. Reset clears the learner for that shop in this browser.
- Not learned yet: unit habits (quantity words such as packet or dozen keep their fixed meanings). Learning is local only; Supabase sync was not added, so nothing new is stored in the database and no SQL is needed.

## Rules

1. Only a signed-in user may call transcribe. An anonymous call, or a bad token, gets HTTP 401 `login`, is checked before the body is read, and makes no speech call.
2. Size: a clip over 1 MB, or a body over about 1.06 MB, gets 413. The size is counted while the body is read, so a missing or false length header cannot get past it. Clips are at most 25 seconds.
3. Rate: 20 tries per minute per signed-in person, counted in the database so it holds across every Worker instance. Over the limit gets 429. If the database check cannot be made, the route fails closed (503), it does not let the call through.
4. Languages: only `unknown`, `hi-IN`, `en-IN`, `mr-IN`, `gu-IN` are accepted; anything else gets 400.
5. Speech key off: 503 `voice_off`, and the app falls back to the device's own listening.
6. Only product names are sent as hints, never customer names.

## Verification evidence (28 Nov 2026)

- `node tests/voice-smoke.mjs`: 49 of 49 pass. Covers the 401 for anonymous and bad tokens (including an oversize anonymous call, which still gets 401 with no body read), the 413 for an oversize clip and a streamed oversize body with no length header, the 20-then-429 limit shared across connections, and no speech call on refusal.
- Browser voice check (`bizgrow-v2-build/voice-browser-smoke.js`): 16 of 16 pass after the change (commit 876e576).
- `node tests/voice-accuracy.mjs`: 158 of 158 pass (was 157 of 158). The Marathi miss "गीता चा उधार तांदूळ पाच किलो" is fixed: a possessive "चा" right after a customer's name is no longer read as tea. Fixed in the same round: Marathi plurals (कांदे, बटाटे), possessive or dative endings on names (सुनिताचे, सुनीताला), hundreds written as one word (दोनशे, पाचशे), numbers 11 to 19 and the round tens, and the stock word डालो.
- Held-out sets (phrases written apart from the tuning set, in Marathi, Hindi, Gujarati and English):
  - `tests/voice-heldout.mjs`: 39 of 39 on the first run, before any change.
  - `tests/voice-heldout-2.mjs`: 23 of 27 on the first run (the misses were plural nouns, a name with a possessive ending, and "दोनशे"). Those gaps were then fixed in the parser, so this set is no longer clean; it now reads 27 of 27.
  - `tests/voice-heldout-3.mjs`: a clean third set. 24 of 29 on its first run (before the fixes). After the fixes it reads 29 of 29 (the open miss was "બટાકા અને ડુંગળી ત્રણ ત્રણ", now fixed); it is no longer clean.
  - `tests/voice-heldout-4.mjs`: a fresh fourth set, written before this round's parser change and scored once: 17 of 21 on its first run (misses: a Marathi name with the "from" ending, "સો" meaning one hundred alone, a Marathi stock line with "टाका", and "બે બે" on a two-item list). After the four fixes it reads 21 of 21; it is no longer clean.
- Repeated number ("X and Y three three", "બે બે"): fixed. Items with no number of their own take the repeated number that follows the list.
- Honest limit: the phrases in these sets were written by the same person who wrote the parser, so they are not a stranger's speech. Real shop speech will be checked only with the live speech key or real use.

- `tests/voice-heldout-5.mjs`: a new 182-phrase set (languages en, hi, mr, gu, Hinglish; sha256 d95df50bc1c30de36d53d78dbba7d0cf446235413f19df29ed6c3728646ab9fa), written and frozen before the parser change. Before the change: 95 of 182 (52%). After: 131 of 182 (72%). After by language: en 28/47, hi 27/37, mr 25/33, gu 21/32, hg 23/33. Caveat: some words added to the parser after the set was frozen are also in this set (jaggery, besan, poha, rava, jeera, sabudana, toor, coconut, maggi, parle, dettol, eggs, butter, dozen, sawa, pauna), so the 72% is not a clean test of those words. The 52% is the baseline on the same set.
- `tests/voice-learn-smoke.mjs`: 26 of 26 pass (learns after two confirmations, one bad edit does not apply, old confirmations fade, reset works, storage cap holds, shops kept apart, old entries need a fresh confirmation, the Settings card shows to the owner only).
- Tuning sets after the change: `voice-accuracy` 158 of 158, `voice-heldout` 39 of 39, `voice-heldout-2` 27 of 27, `voice-heldout-3` 29 of 29, `voice-heldout-4` 21 of 21. These were used for tuning, so they are not clean tests. `voice-smoke` 49 of 49.
- Real microphone accuracy has not been tested by the builder. Only the phrase sets above were checked, typed as text.

## Not done

- The speech key has not been tried on a live call (needs the member's key in the Worker secrets).
- Real microphone accuracy: not tested (phrase sets only).
- Learner sync to the database: not done (kept local, on purpose, to avoid a new SQL patch).
- Unit habits are not learned (see the learner section).
- The rate limit is per person, not per shop; a shared shop login can use the same 20 a minute.

## Manual steps for the member

1. Run `supabase/run-all-pending.sql` in the Supabase SQL editor (safe to repeat), so the shared voice limit exists.
2. Optional: add the speech key as a Worker secret (see `docs/KEYS-GUIDE.md`, SARVAM_API_KEY).
