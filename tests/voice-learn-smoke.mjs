// Learner checks for Chotu (no browser, no network). Loads v2/assets/v2-learn.js into a sandbox with a
// Map-backed storage and checks: learns after two confirmations, one bad edit does not take effect,
// old weak evidence fades, reset clears, storage cap holds, shops are kept apart, old single-edit entries
// are used only after a fresh confirmation, the Settings card is shown to the owner only, the on/off switch,
// quantity habits and popularity counts work and stay bounded.
// Usage: node tests/voice-learn-smoke.mjs   (run from the repo folder; exits 1 on any failure)
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(here, '..', 'v2', 'assets', 'v2-learn.js'), 'utf8');

const out = [];
const check = (name, ok, extra) => out.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' (' + extra + ')' : ''));

// A fresh sandbox (own Map storage) so each group starts clean.
function sandbox(opts = {}) {
  const store = new Map();
  const storage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  const listeners = [];
  const B = { S: { me: { shop: { id: opts.shop || 'shop-a' }, v2role: opts.role || 'owner' }, products: [{ id: 21, name: 'Toor Dal' }, { id: 22, name: 'Besan' }], customers: [{ id: 201, name: 'Anil Kumar' }] },
    can: k => (opts.role || 'owner') === 'owner' || k !== 'settings', assistant: () => 'Chotu', tx: (k, vars) => Object.keys(vars || {}).reduce((t, n) => t.split('{' + n + '}').join(vars[n]), (ctx.window.I18N.en || {})[k] || k), esc: s => String(s), toast: () => {}, render: () => {},
    setFixes(m) { B.fixes = m; }, toRoman: s => String(s).toLowerCase(), on(pages, fn) { listeners.push({ pages, fn }); } };
  const ctx = { window: { BGV2: B, I18N: {} }, document: { addEventListener() {}, createElement: () => ({ style: {}, setAttribute() {}, innerHTML: '' }) }, console, Date, Math, JSON, Object, Array, String, Number };
  ctx.window.localStorage = storage;
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return { B, ctx, store, storage, learner: B.Learn.make(storage), listeners };
}

const DAY = 86400000;
const NOW = Date.UTC(2026, 10, 29, 6, 0, 0);

// 1. Learns after two confirmations
{
  const s = sandbox();
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW);
  check('one confirmation does not apply yet', !s.learner.mapping('shop-a', NOW).gud);
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW + 60000);
  const m = s.learner.mapping('shop-a', NOW + 60000);
  check('two confirmations apply the meaning', m.gud && m.gud.k === 'p' && m.gud.id === 21, JSON.stringify(m.gud));
  check('view lists it as learned', s.learner.view('shop-a', NOW).learned.length === 1);
  s.learner.record('shop-a', [{ h: 'anil', k: 'c', id: 201 }], NOW);
  s.learner.record('shop-a', [{ h: 'anil', k: 'c', id: 201 }], NOW);
  check('customer spelling learns the same way', s.learner.mapping('shop-a', NOW).anil && s.learner.mapping('shop-a', NOW).anil.k === 'c');
}

// 2. One bad edit does not poison a word
{
  const s = sandbox();
  s.learner.record('shop-a', [{ h: 'tur', k: 'p', id: 22 }], NOW);
  check('a single wrong edit is not used', !s.learner.mapping('shop-a', NOW).tur);
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW);
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW);
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 22 }], NOW + 1000);
  const m = s.learner.mapping('shop-a', NOW + 1000);
  check('two good confirmations survive one bad edit', m.gud && m.gud.id === 21, JSON.stringify(m.gud));
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 22 }], NOW + 2000);
  check('a second bad edit that matches the count does not apply the wrong meaning', !s.learner.mapping('shop-a', NOW + 2000).gud);
}

// 3. Old evidence fades: two confirmations from months ago are not enough
{
  const s = sandbox();
  s.learner.record('shop-a', [{ h: 'poha', k: 'p', id: 23 }], NOW - 300 * DAY);
  s.learner.record('shop-a', [{ h: 'poha', k: 'p', id: 23 }], NOW - 300 * DAY);
  check('old confirmations do not apply', !s.learner.mapping('shop-a', NOW).poha);
  s.learner.record('shop-a', [{ h: 'poha', k: 'p', id: 23 }], NOW);
  s.learner.record('shop-a', [{ h: 'poha', k: 'p', id: 23 }], NOW);
  check('fresh confirmations apply again', !!s.learner.mapping('shop-a', NOW).poha);
}

// 4. Reset works
{
  const s = sandbox();
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW);
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW);
  s.learner.reset('shop-a');
  check('reset clears the mapping', Object.keys(s.learner.mapping('shop-a', NOW)).length === 0);
  check('reset clears the view', s.learner.view('shop-a', NOW).learned.length === 0 && s.learner.view('shop-a', NOW).pending === 0);
}

// 5. Storage cap holds
{
  const s = sandbox();
  for (let i = 0; i < 1000; i++) {
    const h = 'w' + i.toString(36) + 'x';
    s.learner.record('shop-a', [{ h, k: 'p', id: 21 }], NOW + i);
    s.learner.record('shop-a', [{ h, k: 'p', id: 21 }], NOW + i);
    s.learner.record('shop-a', [{ h, k: 'p', id: 22 }], NOW + i);
    s.learner.record('shop-a', [{ h, k: 'p', id: 23 }], NOW + i);
    s.learner.record('shop-a', [{ h, k: 'p', id: 24 }], NOW + i);
    s.learner.record('shop-a', [{ h, k: 'p', id: 25 }], NOW + i);
  }
  const raw = s.store.get('bg_v2_learn_shop-a') || '';
  const st = JSON.parse(raw);
  const words = Object.keys(st.e).length;
  const maxCands = Math.max(...Object.values(st.e).map(e => Object.keys(e.c).length));
  check('word count stays within the cap', words <= s.learner.MAX_WORDS, words + ' words');
  check('candidates per word stay within the cap', maxCands <= 4, maxCands);
  check('stored size stays small', raw.length < 60000, raw.length + ' chars');
  check('the newest words are the ones kept', !!st.e['w' + (999).toString(36) + 'x']);
  const pull = s.learner.mapping('shop-a', NOW + 999);
  check('mapping still works after the cap', typeof pull === 'object');
}

// 6. Shops are kept apart
{
  const s = sandbox();
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW);
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW);
  check('shop A learned', !!s.learner.mapping('shop-a', NOW).gud);
  check('shop B does not see it', !s.learner.mapping('shop-b', NOW).gud);
  s.learner.reset('shop-b');
  check('resetting shop B keeps shop A', !!s.learner.mapping('shop-a', NOW).gud);
}

// 7. Old single-edit entries move over but need a fresh confirmation
{
  const s = sandbox();
  const n = s.learner.migrate('shop-a', { gud: { k: 'p', id: 21 } }, NOW);
  check('old entry is moved over', n === 1);
  check('old entry is not used until confirmed again', !s.learner.mapping('shop-a', NOW).gud);
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW);
  check('one fresh confirmation after the move applies it', !!s.learner.mapping('shop-a', NOW).gud);
}

// 8. Bad or empty input is ignored; spaces and audio-like keys are refused
{
  const s = sandbox();
  s.learner.record('shop-a', [{ h: 'two words', k: 'p', id: 21 }, { h: 'x', k: 'p', id: 21 }, { h: 'gud', k: 'z', id: 21 }, { h: 'gud', k: 'p', id: 0 }, null], NOW);
  check('bad events are not stored', Object.keys(s.learner.read('shop-a').e).length === 0);
}

// 9. Settings card: shown to the owner with the learned words and a reset button; not shown to staff
{
  const run = (role) => {
    const s = sandbox({ role, shop: 'shop-a' });
    s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], Date.now());
    s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], Date.now());
    const added = [];
    const view = { appendChild: el => added.push(el) };
    s.listeners.filter(l => l.pages === 'settings').forEach(l => l.fn(view, [], 'settings'));
    return added;
  };
  const ownerCards = run('owner');
  check('settings card is added for the owner', ownerCards.length === 1);
  check('card has the reset button and the learned word', ownerCards.length === 1 && /learn-reset/.test(ownerCards[0].innerHTML) && /gud/.test(ownerCards[0].innerHTML));
  check('card is not added for staff', run('cashier').length === 0);
}

// 10. Off switch: on by default, nothing is learned or used while off, and it comes back on
{
  const s = sandbox();
  check('learning is on by default', s.learner.enabled('shop-a') === true);
  s.learner.setEnabled('shop-a', false);
  check('switch off is kept', s.learner.enabled('shop-a') === false);
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW);
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW);
  check('nothing is learned while off', !s.store.has('bg_v2_learn_shop-a'));
  check('nothing is used while off', Object.keys(s.learner.mapping('shop-a', NOW)).length === 0);
  check('no habits or popularity used while off', Object.keys(s.learner.habits('shop-a', NOW)).length === 0 && Object.keys(s.learner.popularity('shop-a', NOW)).length === 0);
  s.learner.setEnabled('shop-a', true);
  check('switch back on', s.learner.enabled('shop-a') === true);
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW);
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW);
  check('learns again after switching on', !!s.learner.mapping('shop-a', NOW).gud);
  s.learner.setEnabled('shop-a', false);
  check('switching off keeps the stored view for the card', s.learner.view('shop-a', NOW).on === false);
  s.learner.reset('shop-a');
  s.learner.setEnabled('shop-a', false);
  check('reset does not change the switch', s.learner.enabled('shop-a') === false);
}

// 11. Quantity habits: the usual number for an item, used only after two matching confirmations
{
  const s = sandbox();
  s.learner.record('shop-a', [{ k: 'u', id: 22, q: 2 }], NOW);
  check('one confirmed quantity is not a habit yet', !s.learner.habits('shop-a', NOW)[22]);
  s.learner.record('shop-a', [{ k: 'u', id: 22, q: 2 }], NOW);
  check('two matching confirmations make the habit', s.learner.habits('shop-a', NOW)[22] === 2, JSON.stringify(s.learner.habits('shop-a', NOW)));
  s.learner.record('shop-a', [{ k: 'u', id: 22, q: 5 }], NOW + 1000);
  check('one bad quantity edit does not change the habit', s.learner.habits('shop-a', NOW + 1000)[22] === 2);
  s.learner.record('shop-a', [{ k: 'u', id: 22, q: 0 }, { k: 'u', id: 0, q: 3 }, { k: 'u', id: 22, q: 'x' }], NOW);
  check('bad quantity events are ignored', s.learner.habits('shop-a', NOW)[22] === 2 && !s.learner.habits('shop-a', NOW)[0]);
  const v = s.learner.view('shop-a', NOW);
  check('view lists the habit', v.habits.length === 1 && v.habits[0].id === 22 && v.habits[0].q === 2);
}

// 12. Popularity counts confirmed items, and fades with age
{
  const s = sandbox();
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW);
  s.learner.record('shop-a', [{ h: 'gud', k: 'p', id: 21 }], NOW);
  const now = s.learner.popularity('shop-a', NOW);
  check('confirmed item has a popularity weight', now[21] > 1.9 && now[21] < 2.1, now[21]);
  const later = s.learner.popularity('shop-a', NOW + 60 * DAY);
  check('popularity halves after 60 days', Math.abs(later[21] - now[21] / 2) < 0.01, later[21]);
}

// 13. Storage cap also holds for habits and popularity
{
  const s = sandbox();
  for (let i = 1; i <= 300; i++) {
    s.learner.record('shop-a', [{ k: 'u', id: i, q: 1 }, { k: 'u', id: i, q: 1 }], NOW + i);
    s.learner.record('shop-a', [{ h: 'w' + i + 'x', k: 'p', id: i }], NOW + i);
  }
  const st = JSON.parse(s.store.get('bg_v2_learn_shop-a'));
  check('habits stay within the cap', Object.keys(st.u).length <= s.learner.MAX_HABITS, Object.keys(st.u).length);
  check('popularity stays within the cap', Object.keys(st.pc).length <= s.learner.MAX_POP, Object.keys(st.pc).length);
  check('newest habit kept', !!st.u[300]);
}

const fails = out.filter(x => x.startsWith('FAIL')).length;
console.log(out.join('\n'));
console.log('\n' + (out.length - fails) + '/' + out.length + ' pass');
process.exit(fails ? 1 : 0);
