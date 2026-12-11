// Smart-guess checks for Chotu (no browser, no network). Loads v2/assets/v2-parse.js into a sandbox and checks:
// confident lines are not flagged, weak matches are flagged as a best guess, a quantity habit is used only when
// no number is said, a number said always wins, the popularity bonus breaks near ties but never beats a clear
// match, and a learned correction still wins over popularity.
// Usage: node tests/voice-smart-guess-smoke.mjs   (run from the repo folder; exits 1 on any failure)
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(here, '..', 'v2', 'assets', 'v2-parse.js'), 'utf8');
const out = [];
const check = (name, ok, extra) => out.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' (' + extra + ')' : ''));

const PRODUCTS = [
  { id: 21, name: 'Toor Dal', price: 120, cost: 90, stock: 50 },
  { id: 22, name: 'Besan', price: 80, cost: 60, stock: 50 },
  { id: 31, name: 'Moong Dal', price: 110, cost: 85, stock: 50 },
  { id: 32, name: 'Masoor Dal', price: 100, cost: 75, stock: 50 },
  { id: 40, name: 'Sugar', price: 45, cost: 38, stock: 50 },
];
const CUSTOMERS = [{ id: 201, name: 'Anil Kumar' }, { id: 202, name: 'Gita Patil' }];

function sandbox() {
  const B = { S: { products: PRODUCTS, customers: CUSTOMERS } };
  const ctx = { window: { BGV2: B }, console, Math, Array, Object, String, Number, JSON, Set, Map, RegExp };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return B;
}

// 1. Confidence: exact item names are confident; a loose spoken match is flagged
{
  const B = sandbox();
  const p = B.parse('toor dal 2');
  check('exact item is parsed', p.lines.length === 1 && p.lines[0].product_id === 21, JSON.stringify(p.lines.map(l => l.name)));
  check('exact item is confident (not a best guess)', !B.isUnsure(p.lines[0]), p.lines[0] && p.lines[0].score);
  check('confident threshold is 0.85', B.SURE === 0.85);
  const weak = B.parse('besam 2');
  const wl = weak.lines[0];
  check('a loose match is flagged as a best guess', wl && B.isUnsure(wl), wl ? wl.score : 'no line');
  check('a line without a score is treated as unsure', B.isUnsure({}) === true);
  check('the best guess still comes with alternatives', wl && wl.alts && wl.alts.length >= 1);
}

// 2. Quantity habit: used only when no number is said, and a number said always wins
{
  const B = sandbox();
  B.setHabits({ 21: 2 });
  const none = B.parse('toor dal');
  check('habit gives the usual quantity when no number is said', none.lines[0].qty === 2, none.lines[0].qty);
  check('a habit line is not marked as said', none.lines[0].explicit === false);
  const said = B.parse('toor dal 5');
  check('a number said beats the habit', said.lines[0].qty === 5 && said.lines[0].explicit === true, said.lines[0].qty);
  B.setHabits({});
  const plain = B.parse('toor dal');
  check('without a habit the quantity is 1', plain.lines[0].qty === 1);
  check('no habit: explicit is false', plain.lines[0].explicit === false);
  const words = B.parse('toor dal 3 toor dal');
  check('repeated item with a number is explicit', words.lines[0].explicit === true, words.lines[0] && words.lines[0].explicit);
}

// 3. Popularity breaks near ties only
{
  const B = sandbox();
  const plain = B.parse('dal');
  check('without habits, a tie goes to the alphabetical first name', plain.lines[0].product_id === 32, plain.lines[0] && plain.lines[0].name);
  B.setPop({ 31: 3 });
  const pop = B.parse('dal');
  check('a shop that sells Moong Dal often ranks it first on a tie', pop.lines[0].product_id === 31, pop.lines[0] && pop.lines[0].name);
  const clear = B.parse('toor dal');
  check('popularity never beats a clearly better match', clear.lines[0].product_id === 21, clear.lines[0] && clear.lines[0].name);
  B.setPop({ 31: 999 });
  const huge = B.parse('toor dal');
  check('a very large popularity still does not beat a clear match', huge.lines[0].product_id === 21);
}

// 4. A learned correction still wins over popularity
{
  const B = sandbox();
  B.setPop({ 31: 9 });
  B.setFixes({ dal: { k: 'p', id: 32 } });
  const p = B.parse('dal');
  check('a learned meaning beats popularity', p.lines[0].product_id === 32, p.lines[0] && p.lines[0].name);
  check('a learned meaning is confident', !B.isUnsure(p.lines[0]));
}

// 5. Sale lines carry the explicit flag the learner needs
{
  const B = sandbox();
  const p = B.parse('besan 2 sugar');
  check('lines carry an explicit flag', p.lines.every(l => typeof l.explicit === 'boolean'));
}

const fails = out.filter(x => x.startsWith('FAIL')).length;
console.log(out.join('\n'));
console.log('\n' + (out.length - fails) + '/' + out.length + ' pass');
process.exit(fails ? 1 : 0);
