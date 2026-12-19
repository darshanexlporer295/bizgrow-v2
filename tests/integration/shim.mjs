// Local PostgREST-SUBSET shim for the Phase 1A integrated test. NOT PostgREST.
// It serves only what the test needs: POST /rest/v1/rpc/<function> and GET /rest/v1/<table>?select=...&col=eq.value.
// Each request runs in one transaction on a local PGlite (Postgres 17) database:
//   set_config('request.jwt.claims', ...) and request.jwt.claim.sub, then SET LOCAL ROLE anon | authenticated | service_role,
//   so the GRANTs and the RLS policies of the database apply exactly as they would for that role.
// Role mapping (the test's fake keys): bearer = service key -> service_role; bearer = HS256 token signed with the test
// JWT secret -> authenticated (sub = user id); no bearer or the anon key -> anon. Anything else -> 401.
// The JWT check is a local stand-in for the Supabase auth service: the signature is checked, the issuer is not.
import crypto from 'node:crypto';

const ROLE_SQL = { anon: 'anon', authenticated: 'authenticated', service_role: 'service_role' };
const IDENT = /^[a-z_][a-z0-9_]{0,62}$/;

export function signTestJwt(secret, claims) {
  const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const p = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const s = crypto.createHmac('sha256', secret).update(h + '.' + p).digest('base64url');
  return h + '.' + p + '.' + s;
}

function verifyTestJwt(secret, tok) {
  const parts = tok.split('.');
  if (parts.length !== 3) return null;
  const want = Buffer.from(crypto.createHmac('sha256', secret).update(parts[0] + '.' + parts[1]).digest('base64url'));
  const got = Buffer.from(parts[2]);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  if (claims.exp && claims.exp * 1000 < Date.now()) return null;
  return claims;
}

export function createShim({ db, serviceKey, anonKey, jwtSecret }) {
  const calls = [];            // one entry per request that reached the database: { method, route, role, status }
  let queue = Promise.resolve();

  // Which role a request runs as. Returns { role, uid } or { error }.
  function identify(req) {
    const apikey = String(req.headers.apikey || '');
    const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (apikey && apikey !== serviceKey && apikey !== anonKey) return { error: 'Invalid API key' };
    if (bearer && bearer === serviceKey) return { role: 'service_role', uid: null };
    if (!bearer || bearer === anonKey) return { role: 'anon', uid: null };
    const claims = verifyTestJwt(jwtSecret, bearer);
    if (!claims || !claims.sub) return { error: 'JWT invalid' };
    return { role: 'authenticated', uid: String(claims.sub) };
  }

  // Runs fn(tx) as the role. Claims and role are set transaction-locally; a failure rolls the whole thing back.
  function inRole(role, uid, fn) {
    const claims = role === 'anon' ? { role: 'anon' } : role === 'service_role' ? { role: 'service_role' }
      : { role: 'authenticated', sub: uid };
    return db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)",
        [JSON.stringify(claims), uid || '']);
      await tx.query('set local role ' + ROLE_SQL[role]);
      return fn(tx);
    });
  }

  // Function signatures for one name (catalogue metadata, not a permission check).
  // Input arguments only (IN, INOUT, VARIADIC). OUT columns of "returns table" functions are not arguments.
  async function signatures(name) {
    return (await db.query(`select p.proretset,
        coalesce(array_agg(a.name order by a.ord) filter (where a.mode in ('i', 'b', 'v')), '{}') as proargnames,
        coalesce(array_agg(format_type(a.typ, null) order by a.ord) filter (where a.mode in ('i', 'b', 'v')), '{}') as types
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      cross join lateral (
        select t.ord::int as ord, t.typ, coalesce(p.proargnames[t.ord], '') as name, coalesce(p.proargmodes[t.ord]::text, 'i') as mode
        from unnest(coalesce(p.proallargtypes, p.proargtypes::oid[])) with ordinality as t(typ, ord)
      ) a
      where n.nspname = 'public' and p.proname = $1
      group by p.proretset`, [name])).rows;
  }

  async function rpc(name, args) {
    const keys = Object.keys(args || {});
    const sigs = await signatures(name);
    const sig = sigs.find((s) => {
      const names = s.proargnames || [];
      return names.length === keys.length && keys.every((k) => names.includes(k));
    });
    if (!sig) return { status: 404, body: { code: 'PGRST202', message: 'Could not find the function public.' + name } };
    const parts = keys.map((k) => {
      const idx = sig.proargnames.indexOf(k);
      return { k, type: sig.types[idx] };
    });
    const argSql = parts.map((p, i) => `"${p.k}" => $${i + 1}::${p.type}`).join(', ');
    const params = parts.map((p) => {
      const v = args[p.k];
      if (v === null || v === undefined) return null;
      if (/json/.test(p.type)) return JSON.stringify(v);
      if (typeof v === 'object') return JSON.stringify(v);
      return v;
    });
    const sql = sig.proretset
      ? `select coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb) as r from public.${name}(${argSql}) q`
      : `select to_jsonb(public.${name}(${argSql})) as r`;
    return { status: 200, sql, params };
  }

  function table(name, query) {
    const cols = String(query.select || '*').split(',').map((c) => c.trim());
    if (!cols.every((c) => c === '*' || IDENT.test(c))) return { status: 400, body: { code: 'PGRST100', message: 'bad select' } };
    const where = [];
    const params = [];
    for (const [k, v] of Object.entries(query)) {
      if (k === 'select' || k === 'limit') continue;
      const m = /^eq\.(.*)$/.exec(String(v));
      if (!IDENT.test(k) || !m) return { status: 400, body: { code: 'PGRST100', message: 'only col=eq.value filters' } };
      params.push(m[1]);
      where.push(`"${k}" = $${params.length}`);
    }
    const limit = query.limit ? ' limit ' + Math.min(100, Math.max(1, parseInt(query.limit, 10) || 1)) : ' limit 100';
    const sql = `select coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb) as r from (select ${cols.map((c) => c === '*' ? '*' : '"' + c + '"').join(', ')} from public."${name}"` +
      (where.length ? ' where ' + where.join(' and ') : '') + limit + ') q';
    return { status: 200, sql, params };
  }

  async function handle(req, body) {
    const url = new URL(req.url, 'http://shim.local');
    const id = identify(req);
    if (id.error) return { status: 401, body: { code: 'PGRST301', message: id.error } };
    const m = /^\/rest\/v1\/(rpc\/)?([a-z_][a-z0-9_]*)$/.exec(url.pathname);
    if (!m) return { status: 404, body: { code: 'PGRST125', message: 'not in the shim subset' } };
    let plan;
    if (m[1]) {
      if (req.method !== 'POST') return { status: 405, body: { code: 'PGRST105', message: 'POST only for rpc' } };
      plan = await rpc(m[2], body);
    } else {
      if (req.method !== 'GET') return { status: 405, body: { code: 'PGRST105', message: 'GET only for tables' } };
      plan = table(m[2], Object.fromEntries(url.searchParams));
    }
    if (plan.body) return plan;   // refused before the database
    const route = (m[1] ? 'rpc/' : '') + m[2];
    try {
      const rows = await inRole(id.role, id.uid, async (tx) => (await tx.query(plan.sql, plan.params)).rows);
      const out = { status: 200, body: rows[0] ? rows[0].r : [] };
      calls.push({ method: req.method, route, role: id.role, status: out.status });
      return out;
    } catch (e) {
      const code = String(e.code || '');
      let status = 400;
      if (code === '42501') status = id.role === 'anon' ? 401 : 403;
      else if (code === '42P01' || code === '42703') status = 404;
      calls.push({ method: req.method, route, role: id.role, status, code });
      return { status, body: { code: code || 'XX000', message: String(e.message || '').slice(0, 200), details: null, hint: null } };
    }
  }

  // Requests are serialised: one PGlite connection, one transaction at a time.
  function serve(req, body) {
    const run = queue.then(() => handle(req, body));
    queue = run.catch(() => {});
    return run;
  }

  return { serve, calls, signTestJwt: (c) => signTestJwt(jwtSecret, c) };
}
