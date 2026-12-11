// PARKED 2026-12-11: the voice (speech-to-text) code that was in worker/index.mjs.
// Not imported anywhere. The full original file is in parked/voice/original/index.mjs.
// To restore, see parked/voice/README.md. This file is a reference copy of the removed parts.

// Voice (speech-to-text): the Worker secret SARVAM_API_KEY is used only here, on the server.
//   GET  /api/voice/config      says whether voice is on (the key is set) and the max recording length.
//   POST /api/voice/transcribe  takes one short recording, sends it to the speech service, returns the text.
//   Only a signed-in user may call it (401 otherwise, checked before the body is read). Limits: 1 MB per
//   recording (counted while reading), 20 requests per minute per user (shared count in the database, patch-18;
//   refused when that count cannot be checked), 20 second timeout. When voice is off or a call fails, the page uses its own
//   browser recognition instead. Only product names are sent as hints; customer names never are.

const SARVAM_URL = 'https://api.sarvam.ai/speech-to-text';
const SARVAM_MODEL = 'saaras:v4';
const VOICE_MAX_BYTES = 1024 * 1024;
const VOICE_BODY_MAX = VOICE_MAX_BYTES + 64 * 1024;   // the clip plus the form wrapper
const VOICE_MAX_SECONDS = 25;
const VOICE_LANGS = ['unknown', 'hi-IN', 'en-IN', 'mr-IN', 'gu-IN'];
const VOICE_RATE_MAX = 20;
const VOICE_RATE_WINDOW_MS = 60000;
const VOICE_TIMEOUT_MS = 20000;
const VOICE_FAILED = 'Voice typing did not work this time. Please try again or type it.';


function voiceKeyOn(env) {
  return typeof env.SARVAM_API_KEY === 'string' && env.SARVAM_API_KEY.trim() !== '';
}

// Counts voice tries per signed-in user in the database, so every Worker instance shares one count (patch-18).
// The call runs with the user's own session token (not the server key), so the database sees that user only.
// Returns 'ok', 'limited', or 'down' when the count cannot be checked (the call is then refused: fail closed).
async function voiceRateOk(env, token) {
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  let r = null;
  try {
    const res = await fetch(base + '/rest/v1/rpc/voice_take', {
      method: 'POST',
      headers: {
        apikey: String(env.SUPABASE_ANON_KEY || '').trim(),
        authorization: 'Bearer ' + token,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ p_max: VOICE_RATE_MAX, p_window_seconds: Math.round(VOICE_RATE_WINDOW_MS / 1000) })
    });
    const data = await res.json().catch(() => null);
    r = { res, data };
  } catch (e) { r = null; }
  if (!r || r.res.status >= 400 || !r.data || typeof r.data !== 'object') return 'down';
  return r.data.ok === true ? 'ok' : 'limited';
}

function bearerToken(request) {
  return (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
}

// Reads the whole body but stops as soon as it passes the limit, so a request with no length header cannot fill memory.
// Returns null when the limit is passed.
async function readBodyCapped(request, limit) {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const parts = [];
  let total = 0;
  for (;;) {
    const got = await reader.read();
    if (got.done) break;
    total += got.value.byteLength;
    if (total > limit) { await reader.cancel().catch(() => {}); return null; }
    parts.push(got.value);
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.byteLength; }
  return all;
}


// Product-name hints only: plain text, up to 50 terms of up to 64 characters each.
function voiceTerms(v) {
  if (typeof v !== 'string' || !v) return [];
  let arr;
  try { arr = JSON.parse(v); } catch (e) { return []; }
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const t of arr) {
    if (typeof t !== 'string') continue;
    const s = t.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 64);
    if (s && out.indexOf(s) < 0) out.push(s);
    if (out.length >= 50) break;
  }
  return out;
}

async function transcribeVoice(request, env) {
  if (!voiceKeyOn(env)) return json(503, { ok: false, code: 'voice_off', error: VOICE_FAILED });
  // Only a signed-in user may use the speech service. This is checked before the body is read.
  const userId = await signedInUser(request, env);
  if (!userId) return json(401, { ok: false, code: 'login', error: 'Please log in again and try again.' });
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > VOICE_BODY_MAX) {
    return json(413, { ok: false, code: 'too_big', error: 'That recording is too long. Please try a shorter one.' });
  }
  const rate = await voiceRateOk(env, bearerToken(request));
  if (rate === 'down') return json(503, { ok: false, code: 'failed', error: VOICE_FAILED });
  if (rate === 'limited') {
    return json(429, { ok: false, code: 'rate_limited', error: 'Too many voice tries. Wait a minute and try again.' });
  }

  // Counted while reading, so a missing or false length header cannot get past the limit.
  let bytes;
  try { bytes = await readBodyCapped(request, VOICE_BODY_MAX); } catch (e) { bytes = undefined; }
  if (bytes === null) {
    return json(413, { ok: false, code: 'too_big', error: 'That recording is too long. Please try a shorter one.' });
  }
  if (!bytes) return json(400, { ok: false, code: 'bad_request', error: 'Please try again.' });
  let form;
  try {
    form = await new Response(bytes, { headers: { 'content-type': request.headers.get('content-type') || '' } }).formData();
  } catch (e) { form = null; }
  if (!form) return json(400, { ok: false, code: 'bad_request', error: 'Please try again.' });
  const audio = form.get('audio');
  if (!audio || typeof audio === 'string' || !(audio.size > 0)) {
    return json(400, { ok: false, code: 'no_audio', error: 'No sound was recorded. Please try again.' });
  }
  if (audio.size > VOICE_MAX_BYTES) {
    return json(413, { ok: false, code: 'too_big', error: 'That recording is too long. Please try a shorter one.' });
  }
  const lang = typeof form.get('language') === 'string' ? form.get('language') : 'unknown';
  if (VOICE_LANGS.indexOf(lang) < 0) return json(400, { ok: false, code: 'bad_language', error: 'Please try again.' });

  const out = new FormData();
  const name = typeof audio.name === 'string' && audio.name ? audio.name : 'speech.webm';
  out.append('file', audio, name);
  out.append('model', SARVAM_MODEL);
  out.append('mode', 'transcribe');
  out.append('language_code', lang);
  const terms = voiceTerms(form.get('keyterms'));
  if (terms.length) out.append('keyterms', JSON.stringify(terms));

  let res;
  try {
    res = await fetch(SARVAM_URL, {
      method: 'POST',
      headers: { 'api-subscription-key': env.SARVAM_API_KEY.trim() },
      body: out,
      signal: AbortSignal.timeout(VOICE_TIMEOUT_MS)
    });
  } catch (e) {
    return json(503, { ok: false, code: 'failed', error: VOICE_FAILED });
  }
  if (!res.ok) return json(503, { ok: false, code: 'failed', error: VOICE_FAILED });
  const data = await res.json().catch(() => null);
  const transcript = data && typeof data.transcript === 'string' ? data.transcript.trim().slice(0, 500) : '';
  if (!transcript) return json(200, { ok: false, code: 'empty', error: 'I did not hear anything. Please try again.' });
  const got = data && typeof data.language_code === 'string' ? data.language_code.slice(0, 12) : lang;
  return json(200, { ok: true, transcript, language_code: got });
}


// The removed branches from fetch() in worker/index.mjs:
/*
    if (url.pathname === '/api/voice/config') {
      if (request.method !== 'GET') return json(405, { error: 'Use GET' });
      return json(200, { enabled: voiceKeyOn(env), maxSeconds: VOICE_MAX_SECONDS });
    }
    if (url.pathname === '/api/voice/transcribe') {
      if (request.method !== 'POST') return json(405, { ok: false, error: 'Use POST' });
      return transcribeVoice(request, env);
    }

*/
