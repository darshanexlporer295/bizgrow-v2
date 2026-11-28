/* BizGrow v2: Chotu's learner. On by default, per shop, kept in this browser only.
   Every bill the member saves teaches it which spoken word meant which item or customer.
   Only words and ids are kept, never audio. A word is used only after two confirmations
   (recent ones count more), and a single wrong edit never takes effect on its own.
   Storage is capped, and the owner can see and reset what was learned in Settings. */
(function () {
  'use strict';
  var B = window.BGV2; if (!B) return;

  var PREFIX = 'bg_v2_learn_';
  var LEGACY = 'bg_v2_fix_';
  var MAX_WORDS = 200;      // heard words kept per shop
  var MAX_CANDS = 4;        // candidate meanings kept per heard word
  var THRESH = 1.8;         // weight needed before a meaning is used (two fresh confirmations)
  var HALF_LIFE_DAYS = 60;  // older confirmations count for less
  var DAY = 86400000;

  // Pure logic. storage needs getItem, setItem, removeItem (window.localStorage in the app, a Map in tests).
  function makeLearner(storage) {
    function key(shopId) { return PREFIX + (shopId || 'shop'); }
    function legacyKey(shopId) { return LEGACY + (shopId || 'shop'); }
    function fresh() { return { v: 1, e: {} }; }

    function read(shopId) {
      var st = null;
      try { st = JSON.parse(storage.getItem(key(shopId)) || 'null'); } catch (e) { st = null; }
      if (!st || typeof st !== 'object' || !st.e || typeof st.e !== 'object') return fresh();
      return st;
    }
    function write(shopId, st) {
      var words = Object.keys(st.e);
      // Bounded storage: keep the words with the most recent use, drop the rest.
      if (words.length > MAX_WORDS) {
        words.sort(function (a, b) { return (st.e[b].t || 0) - (st.e[a].t || 0); });
        words.slice(MAX_WORDS).forEach(function (w) { delete st.e[w]; });
      }
      try { storage.setItem(key(shopId), JSON.stringify(st)); return true; } catch (e) { return false; }
    }
    function weightOf(c, now) {
      var ageDays = Math.max(0, now - (c.t || 0)) / DAY;
      return (c.n || 0) * Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
    }
    function okWord(h) { return typeof h === 'string' && h.length >= 2 && h.length <= 40 && h.indexOf(' ') < 0; }

    // Judge one heard word: best meaning, and whether it is strong enough to use.
    function judge(ent, now) {
      var best = null, bestW = 0, total = 0;
      Object.keys(ent.c || {}).forEach(function (ck) {
        var c = ent.c[ck], w = weightOf(c, now);
        total += w;
        if (w > bestW) { bestW = w; best = ck; }
      });
      var others = total - bestW;
      var use = !!best && bestW >= THRESH && bestW >= 1.5 * others;
      if (!use) return null;
      var parts = best.split(':');
      return { k: parts[0], id: +parts[1], w: bestW };
    }

    // Record confirmed or edited results. events: [{ h: heard word (roman), k: 'p' product | 'c' customer, id }]
    function record(shopId, events, now) {
      now = now || Date.now();
      var st = read(shopId);
      (events || []).forEach(function (ev) {
        if (!ev || !okWord(ev.h) || (ev.k !== 'p' && ev.k !== 'c') || !(+ev.id > 0)) return;
        var ent = st.e[ev.h] || (st.e[ev.h] = { c: {}, t: 0 });
        var ck = ev.k + ':' + (+ev.id);
        var c = ent.c[ck] || (ent.c[ck] = { n: 0, t: 0 });
        c.n = Math.min(50, (c.n || 0) + 1);
        c.t = now;
        ent.t = now;
        var keys = Object.keys(ent.c);
        if (keys.length > MAX_CANDS) {
          keys.sort(function (a, b) { return weightOf(ent.c[b], now) - weightOf(ent.c[a], now); });
          keys.slice(MAX_CANDS).forEach(function (k2) { delete ent.c[k2]; });
        }
      });
      write(shopId, st);
      return st;
    }

    // The map the parser uses: heard word -> { k, id } for meanings that passed the bar.
    function mapping(shopId, now) {
      now = now || Date.now();
      var st = read(shopId), out = {};
      Object.keys(st.e).forEach(function (h) {
        var j = judge(st.e[h], now);
        if (j) out[h] = { k: j.k, id: j.id };
      });
      return out;
    }

    // Plain list for the Settings card. learned: used now. pending: seen but not yet confirmed twice.
    function view(shopId, now) {
      now = now || Date.now();
      var st = read(shopId), learned = [], pending = 0;
      Object.keys(st.e).forEach(function (h) {
        var j = judge(st.e[h], now);
        if (j) learned.push({ h: h, k: j.k, id: j.id, n: st.e[h].c[j.k + ':' + j.id].n || 0 });
        else pending++;
      });
      learned.sort(function (a, b) { return a.h < b.h ? -1 : a.h > b.h ? 1 : 0; });
      return { learned: learned, pending: pending };
    }

    function reset(shopId) {
      try { storage.removeItem(key(shopId)); } catch (e) { /* nothing to remove */ }
      try { storage.removeItem(legacyKey(shopId)); } catch (e) { /* nothing to remove */ }
      return true;
    }

    // Old single-edit entries from the previous version: each becomes one event, so it is used only
    // after the member confirms it again.
    function migrate(shopId, legacyMap, now) {
      if (!legacyMap || typeof legacyMap !== 'object') return 0;
      var events = Object.keys(legacyMap).map(function (h) {
        var v = legacyMap[h] || {};
        return { h: h, k: v.k === 'c' ? 'c' : 'p', id: +v.id };
      });
      record(shopId, events, now || Date.now());
      return events.length;
    }

    return { record: record, mapping: mapping, view: view, reset: reset, migrate: migrate,
      read: read, write: write, judge: judge, weightOf: weightOf, legacyKey: legacyKey,
      MAX_WORDS: MAX_WORDS, THRESH: THRESH };
  }

  B.Learn = { make: makeLearner };

  function storageOrNull() { try { return window.localStorage; } catch (e) { return null; } }
  var mem = {};
  var memStore = { getItem: function (k) { return mem[k] || null; }, setItem: function (k, v) { mem[k] = String(v); }, removeItem: function (k) { delete mem[k]; } };
  var real = storageOrNull();
  B.learner = makeLearner(real || memStore);

  function shopId() { return (B.S && B.S.me && B.S.me.shop && B.S.me.shop.id) || 'shop'; }

  // Load the learned map into the parser. Old single-edit entries are moved over once.
  B.loadLearned = function () {
    try {
      var id = shopId();
      var old = null;
      try { old = JSON.parse((real && real.getItem(LEGACY + id)) || 'null'); } catch (e) { old = null; }
      if (old && typeof old === 'object') {
        B.learner.migrate(id, old);
        try { real.removeItem(LEGACY + id); } catch (e) { /* keep going */ }
      }
      B.setFixes(B.learner.mapping(id));
    } catch (e) { B.setFixes({}); }
  };

  // Called after a bill is saved: every line and the customer teach the learner.
  B.learnFromSale = function (lines, party, partyHeard) {
    var ev = [];
    (lines || []).forEach(function (l) {
      if (l && l.heard && l.product_id) ev.push({ h: B.toRoman(l.heard), k: 'p', id: l.product_id });
    });
    if (party && party.id && partyHeard) ev.push({ h: B.toRoman(partyHeard), k: 'c', id: party.id });
    try { B.learner.record(shopId(), ev); B.loadLearned(); } catch (e) { /* learning is best effort */ }
  };

  // ---- text for the Settings card (en, hi, mr, gu) ----
  var TXT = {
    en: { v2_learn_title: '{name} learned', v2_learn_sub: 'Chotu learns from bills you save. Only words are kept, never your voice. Kept in this browser only.',
      v2_learn_says: 'You say "{heard}" for {name}', v2_learn_none: 'Nothing learned yet. Save a few bills and it will start.',
      v2_learn_pending: '{n} more word(s) are waiting for one more confirmation.', v2_learn_reset: 'Reset what {name} learned',
      v2_learn_done: 'Cleared. Chotu starts fresh.', v2_learn_cust: 'customer' },
    hi: { v2_learn_title: '{name} ने जो सीखा', v2_learn_sub: 'Chotu आपके सहेजे गए बिलों से सीखता है। सिर्फ शब्द रखे जाते हैं, आवाज़ नहीं। सिर्फ इसी ब्राउज़र में रहता है।',
      v2_learn_says: 'आप "{heard}" बोलते हैं, मतलब {name}', v2_learn_none: 'अभी कुछ नहीं सीखा। कुछ बिल सहेजें, तब शुरू होगा।',
      v2_learn_pending: '{n} और शब्द एक और पुष्टि का इंतज़ार कर रहे हैं।', v2_learn_reset: '{name} का सीखा हुआ मिटाएं',
      v2_learn_done: 'मिटा दिया गया। Chotu नए सिरे से शुरू करता है।', v2_learn_cust: 'ग्राहक' },
    mr: { v2_learn_title: '{name} ने जे शिकले', v2_learn_sub: 'Chotu तुम्ही सेव केलेल्या बिलांवरून शिकतो. फक्त शब्द ठेवले जातात, आवाज नाही. फक्त याच ब्राउझरमध्ये राहते.',
      v2_learn_says: 'तुम्ही "{heard}" म्हणता, म्हणजे {name}', v2_learn_none: 'अजून काही शिकलेले नाही. काही बिले सेव्ह करा, मग सुरू होईल.',
      v2_learn_pending: '{n} आणखी शब्द एका पुष्टीची वाट पाहत आहेत.', v2_learn_reset: '{name} ने शिकलेले पुसा',
      v2_learn_done: 'पुसले. Chotu नव्याने सुरू होतो.', v2_learn_cust: 'ग्राहक' },
    gu: { v2_learn_title: '{name} એ જે શીખ્યું', v2_learn_sub: 'Chotu તમે સેવ કરેલા બિલ પરથી શીખે છે. ફક્ત શબ્દો રાખવામાં આવે છે, અવાજ નહીં. ફક્ત આ બ્રાઉઝરમાં રહે છે.',
      v2_learn_says: 'તમે "{heard}" કહો છો, એટલે {name}', v2_learn_none: 'હજી કંઈ શીખ્યું નથી. થોડાં બિલ સેવ કરો, પછી શરૂ થશે.',
      v2_learn_pending: '{n} વધુ શબ્દો બીજી પુષ્ટિની રાહ જુએ છે.', v2_learn_reset: '{name} એ શીખેલું ભૂંસો',
      v2_learn_done: 'ભૂંસી નાખ્યું. Chotu નવેસરથી શરૂ કરે છે.', v2_learn_cust: 'ગ્રાહક' }
  };
  window.I18N = window.I18N || {};
  ['en', 'hi', 'mr', 'gu'].forEach(function (l) { window.I18N[l] = Object.assign(window.I18N[l] || {}, TXT[l]); });

  // Settings card: what Chotu learned, plain words, with a reset button (owner only).
  B.on('settings', function (v) {
    if (!B.can('settings') || !v) return;
    var id = shopId(), now = Date.now();
    var info = B.learner.view(id, now);
    var prods = B.S.products || [], custs = B.S.customers || [];
    var name = B.assistant();
    function nameOf(k, n) {
      if (k === 'c') { var c = custs.filter(function (x) { return x.id === n; })[0]; return c ? c.name : ''; }
      var p = prods.filter(function (x) { return x.id === n; })[0]; return p ? p.name : '';
    }
    var rows = info.learned.map(function (r) {
      var nm = nameOf(r.k, r.id);
      if (!nm) return '';
      return '<li>' + B.esc(B.tx('v2_learn_says', { heard: r.h, name: nm })) + (r.k === 'c' ? ' (' + B.esc(B.tx('v2_learn_cust')) + ')' : '') + '</li>';
    }).join('');
    var body = rows ? '<ul class="small">' + rows + '</ul>' : '<p class="muted small">' + B.esc(B.tx('v2_learn_none')) + '</p>';
    var pend = info.pending ? '<p class="muted small">' + B.esc(B.tx('v2_learn_pending', { n: info.pending })) + '</p>' : '';
    var card = document.createElement('div');
    card.className = 'card mt'; card.style.maxWidth = '640px'; card.setAttribute('data-learn-card', '1');
    card.innerHTML = '<h3>' + B.esc(B.tx('v2_learn_title', { name: name })) + '</h3>' +
      '<p class="muted small mb">' + B.esc(B.tx('v2_learn_sub')) + '</p>' + body + pend +
      '<button class="btn sec" data-v2="learn-reset">' + B.esc(B.tx('v2_learn_reset', { name: name })) + '</button>';
    v.appendChild(card);
  });

  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-v2="learn-reset"]'); if (!el) return;
    if (!B.can('settings')) return;
    B.learner.reset(shopId());
    B.setFixes({});
    B.toast(B.tx('v2_learn_done'));
    try { B.render(); } catch (err) { /* the card refreshes on the next visit */ }
  });
})();
