// Security headers for every Worker response, including the static files (worker/index.mjs wraps every reply).
// Switch: env.SECURITY_HEADERS_MODE (a plain var, not a secret):
//   'off'          (default) no security headers are added. Nothing changes for visitors.
//   'report-only'  all headers below are added. The Content-Security-Policy is REPORT-ONLY: the browser
//                  never blocks anything because of it. Violations are sent to POST /api/csp-report.
// Any other value is treated as 'off' (and logged once, with the value's first two characters only).
// The enforcing Content-Security-Policy header is deliberately not in this file. It needs a separate decision.

export const CSP_REPORT_PATH = '/api/csp-report';
const REPORT_MAX_BYTES = 10 * 1024;
const REPORT_MAX_ITEMS = 20;
const REPORT_TYPES = new Set(['application/csp-report', 'application/reports+json', 'application/json']);

let warnedMode = false;
export function securityMode(env) {
  const raw = env && typeof env.SECURITY_HEADERS_MODE === 'string' ? env.SECURITY_HEADERS_MODE.trim().toLowerCase() : 'off';
  if (raw === 'report-only') return 'report-only';
  if (raw !== 'off' && raw !== '' && !warnedMode) {
    warnedMode = true;
    console.error('SECURITY_HEADERS_MODE has an unknown value; security headers are off');
  }
  return 'off';
}

// The origin of the Supabase project (the database address the browser talks to), from env.SUPABASE_URL.
function supabaseOrigin(env) {
  try { return new URL(String(env.SUPABASE_URL || '')).origin; } catch (e) { return ''; }
}
function websocketOf(origin) { return origin.replace(/^https:/, 'wss:'); }

// The Content-Security-Policy text. Built from what the app really loads (audit in phase1a/web/INTERFACE.md):
// scripts only from this site, Turnstile (challenges.cloudflare.com) and the barcode library (cdn.jsdelivr.net);
// styles from this site, inline style blocks and style attributes (needed by the app and public pages), and Google Fonts;
// fonts from Google Fonts' file host; images from this site, data: and blob: (QR and print); connections to this site
// and the Supabase project only; Turnstile in a frame.
export function cspReportOnly(env) {
  const sb = supabaseOrigin(env);
  const connect = ["'self'", 'https://challenges.cloudflare.com'];
  if (sb) { connect.push(sb); connect.push(websocketOf(sb)); }
  const img = ["'self'", 'data:', 'blob:'];
  if (sb) img.push(sb);
  return [
    "default-src 'self'",
    "script-src 'self' https://challenges.cloudflare.com https://cdn.jsdelivr.net",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    'img-src ' + img.join(' '),
    'connect-src ' + connect.join(' '),
    "frame-src https://challenges.cloudflare.com",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'report-uri ' + CSP_REPORT_PATH,
    'report-to csp-endpoint'
  ].join('; ');
}

// Headers added in report-only mode. Conservative: HSTS max-age one day, no includeSubDomains, no preload.
// Camera is allowed for this site only, because the barcode scanner in the owner app uses it. Everything else is denied.
export function securityHeaders(env) {
  return {
    'Content-Security-Policy-Report-Only': cspReportOnly(env),
    'Reporting-Endpoints': 'csp-endpoint="' + CSP_REPORT_PATH + '"',
    'Strict-Transport-Security': 'max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), midi=(), magnetometer=(), gyroscope=(), accelerometer=(), interest-cohort=()',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups'
  };
}

// Returns the same reply with the headers added (report-only mode), or the reply unchanged (off).
// Status, body and the headers already set (for example X-Robots-Tag and cache-control) are kept.
export function applySecurityHeaders(response, env) {
  if (securityMode(env) !== 'report-only') return response;
  const h = new Headers(response.headers);
  for (const [k, v] of Object.entries(securityHeaders(env))) h.set(k, v);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: h });
}

// POST /api/csp-report. Browsers send one report (application/csp-report) or a list (application/reports+json).
// Checks the type and the size, then logs COUNTS ONLY: how many reports came in, and each violated directive name.
// No URL, no page address, no source file, no address of the visitor and no user agent is logged or stored.
// Replies 204 when accepted. 405, 413, 415 and 400 for a wrong method, too big, wrong type and unreadable body.
export async function cspReport(request) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } });
  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!REPORT_TYPES.has(type)) return new Response(null, { status: 415 });
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > REPORT_MAX_BYTES) return new Response(null, { status: 413 });
  let buf;
  try { buf = await request.arrayBuffer(); } catch (e) { return new Response(null, { status: 400 }); }
  if (buf.byteLength > REPORT_MAX_BYTES) return new Response(null, { status: 413 });
  let parsed;
  try { parsed = JSON.parse(new TextDecoder().decode(buf)); } catch (e) { return new Response(null, { status: 400 }); }
  const list = (Array.isArray(parsed) ? parsed : [parsed]).slice(0, REPORT_MAX_ITEMS);
  const counts = {};
  let n = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const body = item.body && typeof item.body === 'object' ? item.body : (item['csp-report'] && typeof item['csp-report'] === 'object' ? item['csp-report'] : item);
    const raw = String(body['effective-directive'] || body.effectiveDirective || body['violated-directive'] || 'unknown');
    const name = raw.toLowerCase().replace(/[^a-z-]/g, '').slice(0, 40) || 'unknown';
    counts[name] = (counts[name] || 0) + 1;
    n++;
  }
  console.log(JSON.stringify({ event: 'csp_report', reports: n, directives: counts }));
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}
