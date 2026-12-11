/* BizGrow v2: Chotu's learner. On by default, per shop, kept in this browser only.
   Every bill the member saves teaches it which spoken word meant which item or customer,
   and how many of an item the member sells when no number is said.
   Only words and ids are kept, never audio. A meaning is used only after two confirmations
   (recent ones count more), and a single wrong edit never takes effect on its own.
   Storage is capped, the owner can switch learning off, and can see and reset what was learned in Settings. */
(function () {
  'use strict';
  var B = window.BGV2; if (!B) return;

  var PREFIX = 'bg_v2_learn_';       // learned words, habits and popularity for one shop
  var OFF_PREFIX = 'bg_v2_learnoff_'; // '1' when the owner has switched learning off for this shop
  var LEGACY = 'bg_v2_fix_';
  var MAX_WORDS = 200;      // heard words kept per shop
  var MAX_CANDS = 4;        // candidate meanings kept per heard word (and quantities kept per item)
  var MAX_HABITS = 200;     // items with a quantity habit kept per shop
  var MAX_POP = 200;        // items with a popularity count kept per shop
  var THRESH = 1.8;         // weight needed before a meaning is used (two fresh confirmations)
  var HALF_LIFE_DAYS = 60;  // older confirmations count for less
  var POP_FULL = 5;         // popularity weight at which the parser gives its full tie-break bonus
  var DAY = 86400000;

  // Pure logic. storage needs getItem, setItem, removeItem (window.localStorage in the app, a Map in tests).
  function makeLearner(storage) {
    function key(shopId) { return PREFIX + (shopId || 'shop'); }
    function offKey(shopId) { return OFF_PREFIX + (shopId || 'shop'); }
    function legacyKey(shopId) { return LEGACY + (shopId || 'shop'); }
    function fresh() { return { v: 2, e: {}, u: {}, pc: {} }; }

    function read(shopId) {
      var st = null;
      try { st = JSON.parse(storage.getItem(key(shopId)) || 'null'); } catch (e) { st = null; }
      if (!st || typeof st !== 'object' || !st.e || typeof st.e !== 'object') return fresh();
      if (!st.u || typeof st.u !== 'object') st.u = {};
      if (!st.pc || typeof st.pc !== 'object') st.pc = {};
      return st;
    }
    function write(shopId, st) {
      // Bounded storage: keep the most recently used entries, drop the rest.
      function keepNewest(obj, max) {
        var ks = Object.keys(obj);
        if (ks.length <= max) return;
        ks.sort(function (a, b) { return (obj[b].t || 0) - (obj[a].t || 0); });
        ks.slice(max).forEach(function (k) { delete obj[k]; });
      }
      keepNewest(st.e, MAX_WORDS);
      keepNewest(st.u, MAX_HABITS);
      keepNewest(st.pc, MAX_POP);
      try { storage.setItem(key(shopId), JSON.stringify(st)); return true; } catch (e) { return false; }
    }
    function enabled(shopId) {
      try { return storage.getItem(offKey(shopId)) !== '1'; } catch (e) { return true; }
    }
    function setEnabled(shopId, on) {
      try {
        if (on) storage.removeItem(offKey(shopId)); else storage.setItem(offKey(shopId), '1');
        return true;
      } catch (e) { return false; }
    }
    function weightOf(c, now) {
      var ageDays = Math.max(0, now - (c.t || 0)) / DAY;
      return (c.n || 0) * Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
    }
    function okWord(h) { return typeof h === 'string' && h.length >= 2 && h.length <= 40 && h.indexOf(' ') < 0; }

    // The best candidate, if it is strong enough to use: enough weight, and well ahead of the rest.
    function pick(cands, now) {
      var best = null, bestW = 0, total = 0;
      Object.keys(cands || {}).forEach(function (ck) {
        var w = weightOf(cands[ck], now);
        total += w;
        if (w > bestW) { bestW = w; best = ck; }
      });
      var others = total - bestW;
      if (!best || bestW < THRESH || bestW < 1.5 * others) return null;
      return { k: best, w: bestW };
    }

    // Judge one heard word: best meaning, and whether it is strong enough to use.
    function judge(ent, now) {
      var j = pick(ent.c, now);
      if (!j) return null;
      var parts = j.k.split(':');
      return { k: parts[0], id: +parts[1], w: j.w };
    }

    // Record confirmed or edited results. events:
    //   { h: heard word (roman), k: 'p' product | 'c' customer, id }   a word meant this item or customer
    //   { k: 'u', id: product, q: quantity }                          this item was sold with no number said, at this quantity
    function record(shopId, events, now) {
      now = now || Date.now();
      var st = read(shopId);
      if (!enabled(shopId)) return st;
      (events || []).forEach(function (ev) {
        if (!ev || !(+ev.id > 0)) return;
        if (ev.k === 'u') {
          var q = +ev.q;
          if (!(q > 0) || q > 100000) return;
          var hab = st.u[ev.id] || (st.u[ev.id] = { c: {}, t: 0 });
          var qk = String(Math.round(q * 100) / 100);
          var hc = hab.c[qk] || (hab.c[qk] = { n: 0, t: 0 });
          hc.n = Math.min(50, (hc.n || 0) + 1); hc.t = now; hab.t = now;
          capCands(hab.c, now);
          return;
        }
        if (!okWord(ev.h) || (ev.k !== 'p' && ev.k !== 'c')) return;
        var ent = st.e[ev.h] || (st.e[ev.h] = { c: {}, t: 0 });
        var ck = ev.k + ':' + (+ev.id);
        var c = ent.c[ck] || (ent.c[ck] = { n: 0, t: 0 });
        c.n = Math.min(50, (c.n || 0) + 1);
        c.t = now;
        ent.t = now;
        capCands(ent.c, now);
        if (ev.k === 'p') {
          var pop = st.pc[ev.id] || (st.pc[ev.id] = { n: 0, t: 0 });
          pop.n = Math.min(50, (pop.n || 0) + 1); pop.t = now;
        }
      });
      write(shopId, st);
      return st;
    }
    function capCands(obj, now) {
      var keys = Object.keys(obj);
      if (keys.length > MAX_CANDS) {
        keys.sort(function (a, b) { return weightOf(obj[b], now) - weightOf(obj[a], now); });
        keys.slice(MAX_CANDS).forEach(function (k2) { delete obj[k2]; });
      }
    }

    // The map the parser uses: heard word -> { k, id } for meanings that passed the bar. Empty when learning is off.
    function mapping(shopId, now) {
      now = now || Date.now();
      var out = {};
      if (!enabled(shopId)) return out;
      var st = read(shopId);
      Object.keys(st.e).forEach(function (h) {
        var j = judge(st.e[h], now);
        if (j) out[h] = { k: j.k, id: j.id };
      });
      return out;
    }

    // Quantity habits the parser uses when no number is spoken: product id -> quantity. Empty when learning is off.
    function habits(shopId, now) {
      now = now || Date.now();
      var out = {};
      if (!enabled(shopId)) return out;
      var st = read(shopId);
      Object.keys(st.u).forEach(function (id) {
        var j = pick(st.u[id].c, now);
        if (j) out[id] = +j.k;
      });
      return out;
    }

    // How often each item was confirmed lately (decayed): product id -> weight. Used only to break near ties.
    function popularity(shopId, now) {
      now = now || Date.now();
      var out = {};
      if (!enabled(shopId)) return out;
      var st = read(shopId);
      Object.keys(st.pc).forEach(function (id) { out[id] = weightOf(st.pc[id], now); });
      return out;
    }

    // Plain lists for the Settings card. learned: used now. pending: seen but not yet confirmed twice.
    function view(shopId, now) {
      now = now || Date.now();
      var st = read(shopId), learned = [], pending = 0, habitList = [];
      Object.keys(st.e).forEach(function (h) {
        var j = judge(st.e[h], now);
        if (j) learned.push({ h: h, k: j.k, id: j.id, n: st.e[h].c[j.k + ':' + j.id].n || 0 });
        else pending++;
      });
      learned.sort(function (a, b) { return a.h < b.h ? -1 : a.h > b.h ? 1 : 0; });
      var hab = habits(shopId, now);
      Object.keys(hab).forEach(function (id) { habitList.push({ id: +id, q: hab[id] }); });
      return { on: enabled(shopId), learned: learned, pending: pending, habits: habitList };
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

    return { record: record, mapping: mapping, habits: habits, popularity: popularity, view: view, reset: reset,
      migrate: migrate, read: read, write: write, judge: judge, pick: pick, weightOf: weightOf, enabled: enabled,
      setEnabled: setEnabled, legacyKey: legacyKey, MAX_WORDS: MAX_WORDS, MAX_HABITS: MAX_HABITS, MAX_POP: MAX_POP,
      MAX_CANDS: MAX_CANDS, THRESH: THRESH, POP_FULL: POP_FULL };
  }

  B.Learn = { make: makeLearner };

  function storageOrNull() { try { return window.localStorage; } catch (e) { return null; } }
  var mem = {};
  var memStore = { getItem: function (k) { return mem.hasOwnProperty(k) ? mem[k] : null; }, setItem: function (k, v) { mem[k] = String(v); }, removeItem: function (k) { delete mem[k]; } };
  var real = storageOrNull();
  B.learner = makeLearner(real || memStore);

  function shopId() { return (B.S && B.S.me && B.S.me.shop && B.S.me.shop.id) || 'shop'; }

  // Load what was learned into the parser. Old single-edit entries are moved over once.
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
      B.setHabits(B.learner.habits(id));
      B.setPop(B.learner.popularity(id));
    } catch (e) { B.setFixes({}); B.setHabits({}); B.setPop({}); }
  };

  // Called after a bill is saved. Each line and the customer teach the learner, but only what the member confirmed.
  B.learnFromSale = function (lines, party, partyHeard) {
    var ev = [];
    (lines || []).forEach(function (l) {
      if (!l || !l.product_id) return;
      if (l.heard) ev.push({ h: B.toRoman(l.heard), k: 'p', id: l.product_id });
      if (l.explicit === false) {
        var q = Number(String(l.qty).replace(',', '.'));
        if (q > 0) ev.push({ k: 'u', id: l.product_id, q: q });
      }
    });
    if (party && party.id && partyHeard) ev.push({ h: B.toRoman(partyHeard), k: 'c', id: party.id });
    try { B.learner.record(shopId(), ev); B.loadLearned(); } catch (e) { /* learning is best effort */ }
  };

  B.learnOn = function () { try { return B.learner.enabled(shopId()); } catch (e) { return true; } };
  B.setLearnOn = function (on) { try { B.learner.setEnabled(shopId(), !!on); B.loadLearned(); return true; } catch (e) { return false; } };

  // ---- text for the Settings card and privacy note (en, hi, mr, gu) ----
  var TXT = {
    en: { v2_learn_title: '{name} learned', v2_learn_sub: 'Chotu learns from your corrections on this phone, saves words only, never your voice.',
      v2_learn_says: 'You say "{heard}" for {name}', v2_learn_none: 'Nothing learned yet. Save a few bills and it will start.',
      v2_learn_pending: '{n} more word(s) are waiting for one more confirmation.', v2_learn_reset: 'Reset what {name} learned',
      v2_learn_done: 'Cleared. Chotu starts fresh.', v2_learn_cust: 'customer',
      v2_learn_on: 'Learning is on', v2_learn_off: 'Learning is off', v2_learn_turn_off: 'Turn learning off', v2_learn_turn_on: 'Turn learning on',
      v2_learn_off_note: 'Learning is off. Chotu uses only your items and customer names.',
      v2_learn_habit: 'When no number is said, {name} is {q}', v2_learn_habit_head: 'Usual quantities',
      v2_learn_privacy: 'Chotu learns from your corrections on this phone, saves words only, never your voice. You can see, reset or switch it off in Settings.' },
    hi: { v2_learn_title: '{name} ने जो सीखा', v2_learn_sub: 'Chotu आपके सुधारों से इस फ़ोन पर सीखता है, सिर्फ़ शब्द सहेजता है, आपकी आवाज़ कभी नहीं।',
      v2_learn_says: 'आप "{heard}" बोलते हैं, मतलब {name}', v2_learn_none: 'अभी कुछ नहीं सीखा। कुछ बिल सहेजें, तब शुरू होगा।',
      v2_learn_pending: '{n} और शब्द एक और पुष्टि का इंतज़ार कर रहे हैं।', v2_learn_reset: '{name} का सीखा हुआ मिटाएं',
      v2_learn_done: 'मिटा दिया गया। Chotu नए सिरे से शुरू करता है।', v2_learn_cust: 'ग्राहक',
      v2_learn_on: 'सीखना चालू है', v2_learn_off: 'सीखना बंद है', v2_learn_turn_off: 'सीखना बंद करें', v2_learn_turn_on: 'सीखना चालू करें',
      v2_learn_off_note: 'सीखना बंद है। Chotu सिर्फ़ आपके सामान और ग्राहकों के नाम इस्तेमाल करता है।',
      v2_learn_habit: 'संख्या न बोलें तो {name} {q}', v2_learn_habit_head: 'आम तौर पर कितना',
      v2_learn_privacy: 'Chotu आपके सुधारों से इस फ़ोन पर सीखता है, सिर्फ़ शब्द सहेजता है, आपकी आवाज़ कभी नहीं। Settings में देख सकते हैं, मिटा सकते हैं या बंद कर सकते हैं।' },
    mr: { v2_learn_title: '{name} ने जे शिकले', v2_learn_sub: 'Chotu तुमच्या दुरुस्त्यांवरून या फोनवर शिकतो, फक्त शब्द सेव्ह करतो, तुमचा आवाज कधीच नाही.',
      v2_learn_says: 'तुम्ही "{heard}" म्हणता, म्हणजे {name}', v2_learn_none: 'अजून काही शिकलेले नाही. काही बिले सेव्ह करा, मग सुरू होईल.',
      v2_learn_pending: '{n} आणखी शब्द एका पुष्टीची वाट पाहत आहेत.', v2_learn_reset: '{name} ने शिकलेले पुसा',
      v2_learn_done: 'पुसले. Chotu नव्याने सुरू होतो.', v2_learn_cust: 'ग्राहक',
      v2_learn_on: 'शिकणे चालू आहे', v2_learn_off: 'शिकणे बंद आहे', v2_learn_turn_off: 'शिकणे बंद करा', v2_learn_turn_on: 'शिकणे चालू करा',
      v2_learn_off_note: 'शिकणे बंद आहे. Chotu फक्त तुमच्या वस्तू आणि ग्राहकांची नावे वापरतो.',
      v2_learn_habit: 'संख्या न सांगितल्यास {name} {q}', v2_learn_habit_head: 'नेहमीची संख्या',
      v2_learn_privacy: 'Chotu तुमच्या दुरुस्त्यांवरून या फोनवर शिकतो, फक्त शब्द सेव्ह करतो, तुमचा आवाज कधीच नाही. Settings मध्ये पाहू, पुसू किंवा बंद करू शकता.' },
    gu: { v2_learn_title: '{name} એ જે શીખ્યું', v2_learn_sub: 'Chotu તમારા સુધારા પરથી આ ફોન પર શીખે છે, ફક્ત શબ્દો સાચવે છે, તમારો અવાજ ક્યારેય નહીં.',
      v2_learn_says: 'તમે "{heard}" કહો છો, એટલે {name}', v2_learn_none: 'હજી કંઈ શીખ્યું નથી. થોડાં બિલ સેવ કરો, પછી શરૂ થશે.',
      v2_learn_pending: '{n} વધુ શબ્દો બીજી પુષ્ટિની રાહ જુએ છે.', v2_learn_reset: '{name} એ શીખેલું ભૂંસો',
      v2_learn_done: 'ભૂંસી નાખ્યું. Chotu નવેસરથી શરૂ કરે છે.', v2_learn_cust: 'ગ્રાહક',
      v2_learn_on: 'શીખવું ચાલુ છે', v2_learn_off: 'શીખવું બંધ છે', v2_learn_turn_off: 'શીખવું બંધ કરો', v2_learn_turn_on: 'શીખવું ચાલુ કરો',
      v2_learn_off_note: 'શીખવું બંધ છે. Chotu ફક્ત તમારી વસ્તુઓ અને ગ્રાહકોનાં નામ વાપરે છે.',
      v2_learn_habit: 'સંખ્યા ન કહો તો {name} {q}', v2_learn_habit_head: 'સામાન્ય રીતે કેટલું',
      v2_learn_privacy: 'Chotu તમારા સુધારા પરથી આ ફોન પર શીખે છે, ફક્ત શબ્દો સાચવે છે, તમારો અવાજ ક્યારેય નહીં. Settings માં જોઈ, ભૂંસી કે બંધ કરી શકો છો.' }
  };
  window.I18N = window.I18N || {};
  ['en', 'hi', 'mr', 'gu'].forEach(function (l) { window.I18N[l] = Object.assign(window.I18N[l] || {}, TXT[l]); });

  // Settings card: what Chotu learned, plain words, the on/off switch and a reset button (owner only).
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
    var hrows = info.habits.map(function (h) {
      var nm = nameOf('p', h.id);
      if (!nm) return '';
      return '<li>' + B.esc(B.tx('v2_learn_habit', { name: nm, q: B.qn ? B.qn(h.q) : String(h.q) })) + '</li>';
    }).join('');
    var body = rows ? '<ul class="small">' + rows + '</ul>' : '<p class="muted small">' + B.esc(B.tx('v2_learn_none')) + '</p>';
    if (hrows) body += '<p class="small bold">' + B.esc(B.tx('v2_learn_habit_head')) + '</p><ul class="small">' + hrows + '</ul>';
    var pend = info.pending && info.on ? '<p class="muted small">' + B.esc(B.tx('v2_learn_pending', { n: info.pending })) + '</p>' : '';
    var card = document.createElement('div');
    card.className = 'card mt'; card.style.maxWidth = '640px'; card.setAttribute('data-learn-card', '1');
    card.innerHTML = '<h3>' + B.esc(B.tx('v2_learn_title', { name: name })) + '</h3>' +
      '<p class="muted small mb">' + B.esc(B.tx('v2_learn_sub')) + '</p>' +
      '<p class="small bold">' + B.esc(B.tx(info.on ? 'v2_learn_on' : 'v2_learn_off')) + '</p>' +
      (info.on ? body + pend : '<p class="muted small">' + B.esc(B.tx('v2_learn_off_note')) + '</p>') +
      '<button class="btn sec" data-v2="learn-toggle">' + B.esc(B.tx(info.on ? 'v2_learn_turn_off' : 'v2_learn_turn_on')) + '</button> ' +
      '<button class="btn sec" data-v2="learn-reset">' + B.esc(B.tx('v2_learn_reset', { name: name })) + '</button>';
    v.appendChild(card);
  });

  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-v2="learn-toggle"]');
    if (t) {
      if (!B.can('settings')) return;
      B.setLearnOn(!B.learnOn());
      B.toast(B.tx(B.learnOn() ? 'v2_learn_on' : 'v2_learn_off_note'));
      try { B.render(); } catch (err) { /* the card refreshes on the next visit */ }
      return;
    }
    var el = e.target.closest && e.target.closest('[data-v2="learn-reset"]'); if (!el) return;
    if (!B.can('settings')) return;
    B.learner.reset(shopId());
    B.setFixes({}); B.setHabits({}); B.setPop({});
    B.toast(B.tx('v2_learn_done'));
    try { B.render(); } catch (err) { /* the card refreshes on the next visit */ }
  });
})();
