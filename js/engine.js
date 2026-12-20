/*
 * Bilgi Yarışı: oyun kuralları. DOM'a dokunmaz; tarayıcıda window.QuizEngine, Node'da require() ile kullanılır.
 * Puanlama, jokerler, kariyer, soru paketleri ve çok oyunculu maçın host tarafı burada; testler bu dosyayı sınar.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QuizEngine = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // ------------------------------------------------------------ sabitler
  var CATEGORIES = ['science', 'history', 'geography', 'nature', 'arts', 'tech', 'sports', 'logic'];
  var BASE = { 1: 100, 2: 150, 3: 200 };
  var JOKERS = ['fifty', 'time', 'double', 'shield', 'skip'];
  var ONLINE_JOKERS = ['fifty', 'double', 'shield'];
  var LIMITS = { id: 60, q: 300, choice: 120, fact: 400, questions: 2000, packBytes: 1024 * 1024 };
  var ID_RE = /^[a-z0-9][a-z0-9_-]{0,59}$/;

  // ------------------------------------------------------------ rastgelelik (tohumlu)
  function hashStr(s) {
    var h = 2166136261 >>> 0;
    s = String(s);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function rng(seed) {
    var a = (typeof seed === 'number' ? seed : hashStr(seed)) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rand) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var x = a[i]; a[i] = a[j]; a[j] = x; }
    return a;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // ------------------------------------------------------------ soru paketleri
  function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
  function cleanText(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : ''; }

  /**
   * Bir soru paketini denetler. Biçim: { format: 1, lang, pack, name, questions: [{ id, cat, diff, q, choices[4], answer, fact? }] }
   * Hatalı sorular atlanır ve nedeni errors listesine yazılır; paketin geri kalanı kullanılır.
   */
  function validatePack(json, opts) {
    opts = opts || {};
    var errors = []; var out = [];
    if (!isObj(json)) return { pack: null, questions: [], errors: ['Paket bir JSON nesnesi olmalı.'] };
    if (json.format !== undefined && json.format !== 1) errors.push('Desteklenen biçim 1.');
    var packId = cleanText(json.pack || opts.pack || 'custom', 40).toLowerCase();
    if (!ID_RE.test(packId)) { errors.push('pack küçük harf, rakam ve tire olmalı.'); packId = 'custom'; }
    var list = Array.isArray(json.questions) ? json.questions : [];
    if (!list.length) errors.push('questions boş.');
    var seen = {};
    list.slice(0, LIMITS.questions).forEach(function (q, i) {
      var where = '#' + (i + 1);
      if (!isObj(q)) { errors.push(where + ': soru nesne olmalı.'); return; }
      var id = cleanText(q.id, LIMITS.id).toLowerCase();
      if (!ID_RE.test(id)) { errors.push(where + ': id geçersiz.'); return; }
      where = id;
      if (seen[id]) { errors.push(where + ': aynı id iki kez var.'); return; }
      var text = cleanText(q.q, LIMITS.q);
      if (text.length < 3) { errors.push(where + ': soru metni yok.'); return; }
      if (!Array.isArray(q.choices) || q.choices.length !== 4) { errors.push(where + ': tam 4 seçenek gerekli.'); return; }
      var choices = q.choices.map(function (c) { return cleanText(typeof c === 'number' ? String(c) : c, LIMITS.choice); });
      if (choices.some(function (c) { return !c; })) { errors.push(where + ': boş seçenek var.'); return; }
      var uniq = {}; choices.forEach(function (c) { uniq[c.toLocaleLowerCase()] = 1; });
      if (Object.keys(uniq).length !== 4) { errors.push(where + ': seçenekler birbirinden farklı olmalı.'); return; }
      var answer = q.answer;
      if (!(answer === 0 || answer === 1 || answer === 2 || answer === 3)) { errors.push(where + ': answer 0-3 arası olmalı.'); return; }
      var diff = q.diff === 1 || q.diff === 2 || q.diff === 3 ? q.diff : 2;
      var cat = cleanText(q.cat, 24).toLowerCase();
      if (!ID_RE.test(cat)) cat = 'mixed';
      var item = { id: id, cat: cat, diff: diff, q: text, choices: choices, answer: answer, pack: packId };
      var fact = cleanText(q.fact, LIMITS.fact);
      if (fact) item.fact = fact;
      seen[id] = 1;
      out.push(item);
    });
    var name = isObj(json.name) ? cleanText(json.name[opts.lang] || json.name.en || json.name.tr || '', 60) : cleanText(json.name, 60);
    return { pack: { id: packId, name: name || packId, lang: cleanText(json.lang, 12) || null, count: out.length }, questions: out, errors: errors };
  }

  /** Soru bankası: id -> soru. Aynı id'li sonraki soru öncekinin yerine geçer (paket güncellemesi). */
  function createBank(questions) {
    var byId = {}; var order = [];
    function add(list) { (list || []).forEach(function (q) { if (!byId[q.id]) order.push(q.id); byId[q.id] = q; }); }
    add(questions);
    return {
      add: add,
      get: function (id) { return byId[id] || null; },
      has: function (id) { return Boolean(byId[id]); },
      ids: function () { return order.slice(); },
      all: function () { return order.map(function (id) { return byId[id]; }); },
      get size() { return order.length; },
      categories: function () { var c = {}; order.forEach(function (id) { c[byId[id].cat] = (c[byId[id].cat] || 0) + 1; }); return c; },
    };
  }

  /**
   * Soru seçer. opts: { cats: [..] | null (hepsi), diff: 1|2|3|'mixed'|'ramp', count, seed, avoid: { id: true } (yakın zamanda sorulanlar) }
   * 'ramp': kolaydan zora sıralı. Yeterli soru yoksa kaçınılanlar ve diğer zorluklar da kullanılır.
   */
  function pickQuestions(bank, opts) {
    var rand = rng(opts.seed === undefined ? Date.now() : opts.seed);
    var cats = opts.cats && opts.cats.length ? opts.cats : null;
    var count = Math.max(1, opts.count || 10);
    var avoid = opts.avoid || {};
    var pool = bank.all().filter(function (q) { return !cats || cats.indexOf(q.cat) >= 0; });
    if (!pool.length) pool = bank.all();
    var wantDiff = function (q) { return opts.diff === 1 || opts.diff === 2 || opts.diff === 3 ? q.diff === opts.diff : true; };
    var tiers = [
      pool.filter(function (q) { return wantDiff(q) && !avoid[q.id]; }),
      pool.filter(function (q) { return wantDiff(q) && avoid[q.id]; }),
      pool.filter(function (q) { return !wantDiff(q) && !avoid[q.id]; }),
      pool.filter(function (q) { return !wantDiff(q) && avoid[q.id]; }),
    ];
    var picked = [];
    for (var t = 0; t < tiers.length && picked.length < count; t++) {
      // kategoriler dengeli dağılsın: her kategoriden sırayla
      var groups = {};
      shuffle(tiers[t], rand).forEach(function (q) { (groups[q.cat] = groups[q.cat] || []).push(q); });
      var keys = shuffle(Object.keys(groups).sort(), rand);
      var progress = true;
      while (picked.length < count && progress) {
        progress = false;
        for (var k = 0; k < keys.length && picked.length < count; k++) { var g = groups[keys[k]]; if (g.length) { picked.push(g.shift()); progress = true; } }
      }
    }
    if (opts.diff === 'ramp') picked.sort(function (a, b) { return a.diff - b.diff; });
    return picked.map(function (q) { return q.id; });
  }

  /** Seçeneklerin ekranda gösterileceği sıra: aynı tohumla herkes aynı sırayı görür (dil fark etmez). */
  function choiceOrder(seed, qid) { return shuffle([0, 1, 2, 3], rng(hashStr(String(seed) + ':' + qid))); }

  /** %50 jokeri: gizlenecek iki yanlış seçeneğin (sorudaki) indeksleri. */
  function fiftyFifty(answer, seed) {
    var wrong = [0, 1, 2, 3].filter(function (i) { return i !== answer; });
    return shuffle(wrong, rng(seed)).slice(0, 2).sort();
  }

  // ------------------------------------------------------------ puan
  function comboMultiplier(streak) { return streak < 2 ? 1 : 1 + 0.25 * Math.min(streak - 1, 4); }

  /**
   * Bir cevabın puanı. a: { correct, diff, elapsedMs, limitMs, streak (önceki seri), double, shield }
   * Doğru: (taban + hız) × seri çarpanı × (çift puan ? 2 : 1). Hız bonusu ilk %10'luk sürede tam, sonra azalır.
   * Yanlış: 0 puan ve seri sıfırlanır; kalkan seriyi korur.
   */
  function scoreAnswer(a) {
    var base = BASE[a.diff] || BASE[2];
    var limit = Math.max(1000, a.limitMs || 15000);
    var elapsed = clamp(a.elapsedMs || 0, 0, limit);
    if (!a.correct) {
      return { points: 0, base: 0, speed: 0, mult: 1, streak: a.shield ? (a.streak || 0) : 0, shieldUsed: Boolean(a.shield) };
    }
    var frac = clamp((limit - elapsed) / (limit * 0.9), 0, 1);
    var speed = Math.round(base * frac);
    var streak = (a.streak || 0) + 1;
    var mult = comboMultiplier(streak);
    var points = Math.round((base + speed) * mult * (a.double ? 2 : 1));
    return { points: points, base: base, speed: speed, mult: mult, streak: streak, shieldUsed: false };
  }

  // ------------------------------------------------------------ seviye ve kariyer
  function levelFromXp(xp) {
    xp = Math.max(0, xp || 0);
    var level = Math.floor(Math.sqrt(xp / 250)) + 1;
    var cur = 250 * Math.pow(level - 1, 2); var next = 250 * Math.pow(level, 2);
    return { level: level, xp: xp, from: cur, to: next, progress: (xp - cur) / (next - cur) };
  }
  var RANKS = [[1, 'rookie'], [3, 'curious'], [6, 'scholar'], [10, 'master'], [15, 'sage'], [22, 'legend']];
  function rankFor(level) { var r = RANKS[0][1]; RANKS.forEach(function (x) { if (level >= x[0]) r = x[1]; }); return r; }
  function xpForGame(points, correct) { return Math.round(points / 10) + correct * 5; }

  /** Kariyer: 12 durak. Her durak 10 soru; açılması için önceki durakta en az 1 yıldız gerekir. */
  var CAREER = [
    { id: 'c1', cats: null, diff: 1, time: 20 },
    { id: 'c2', cats: ['science', 'nature'], diff: 1, time: 20 },
    { id: 'c3', cats: ['history', 'geography'], diff: 1, time: 18 },
    { id: 'c4', cats: ['arts', 'sports', 'tech'], diff: 'ramp', time: 18 },
    { id: 'c5', cats: ['logic'], diff: 'ramp', time: 20 },
    { id: 'c6', cats: null, diff: 2, time: 16 },
    { id: 'c7', cats: ['science', 'tech', 'logic'], diff: 2, time: 16 },
    { id: 'c8', cats: ['history', 'arts'], diff: 2, time: 15 },
    { id: 'c9', cats: ['geography', 'nature', 'sports'], diff: 'ramp', time: 15 },
    { id: 'c10', cats: null, diff: 'ramp', time: 14 },
    { id: 'c11', cats: null, diff: 3, time: 15 },
    { id: 'c12', cats: null, diff: 3, time: 12, boss: true },
  ];
  function starsFor(correct, total) {
    var r = total ? correct / total : 0;
    return r >= 1 ? 3 : r >= 0.8 ? 2 : r >= 0.6 ? 1 : 0;
  }
  function careerUnlocked(progress, index) {
    if (index === 0) return true;
    var prev = progress && progress[CAREER[index - 1].id];
    return Boolean(prev && prev.stars >= 1);
  }
  function careerStars(progress) { var s = 0; CAREER.forEach(function (c) { s += (progress && progress[c.id] && progress[c.id].stars) || 0; }); return s; }

  // ------------------------------------------------------------ tek oyunculu oyun
  /**
   * Yerel oyun durumu. settings: { mode: 'quick'|'career'|'survival'|'daily', qids, timeSec, lives?, jokers: [..] }
   * answer(choice, elapsedMs) ve skip() sonucu döndürür; durum nesnesi saklanabilir düz veridir.
   */
  function newSolo(settings) {
    var jokers = {}; (settings.jokers || []).forEach(function (j) { jokers[j] = 1; });
    return {
      mode: settings.mode, stage: settings.stage === undefined ? null : settings.stage, qids: settings.qids.slice(), idx: 0, timeSec: settings.timeSec || 15,
      seed: settings.seed === undefined ? Date.now() : settings.seed,
      lives: settings.mode === 'survival' ? (settings.lives || 3) : null,
      score: 0, streak: 0, bestStreak: 0, correct: 0, answered: 0, fastest: null, jokers: jokers, active: {},
      byCat: {}, history: [], over: false,
    };
  }
  function useJoker(g, name) {
    if (!g || g.over || !g.jokers[name]) return false;
    g.jokers[name]--; g.active[name] = true;
    return true;
  }
  function soloAnswer(g, bank, choice, elapsedMs) {
    var q = bank.get(g.qids[g.idx]);
    var correct = choice === q.answer;
    var limitMs = (g.timeSec + (g.active.time ? 10 : 0)) * 1000;
    var r = scoreAnswer({ correct: correct, diff: q.diff, elapsedMs: elapsedMs, limitMs: limitMs, streak: g.streak, double: g.active.double, shield: g.active.shield });
    g.score += r.points; g.streak = r.streak; g.bestStreak = Math.max(g.bestStreak, g.streak);
    g.answered++;
    var c = g.byCat[q.cat] = g.byCat[q.cat] || [0, 0]; c[1]++;
    if (correct) { g.correct++; c[0]++; if (g.fastest === null || elapsedMs < g.fastest) g.fastest = elapsedMs; }
    var lifeLost = false;
    if (!correct && g.lives !== null && !g.active.shield) { g.lives--; lifeLost = true; }
    g.history.push({ id: q.id, choice: choice, correct: correct, points: r.points, ms: Math.round(elapsedMs) });
    g.active = {};
    g.idx++;
    if ((g.lives !== null && g.lives <= 0) || g.idx >= g.qids.length) g.over = true;
    return { correct: correct, answer: q.answer, points: r.points, streak: r.streak, mult: r.mult, speed: r.speed, lifeLost: lifeLost, shieldUsed: r.shieldUsed, over: g.over };
  }
  function soloSkip(g) {
    if (!g.jokers.skip) return null;
    g.jokers.skip--; g.active = {};
    g.history.push({ id: g.qids[g.idx], choice: null, correct: null, points: 0, ms: 0, skipped: true });
    g.idx++;
    if (g.idx >= g.qids.length) g.over = true;
    return { skipped: true, over: g.over };
  }

  // ------------------------------------------------------------ günlük meydan okuma
  function dayKey(d) { d = d || new Date(); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
  function dailyStreak(prev, today) {
    // prev: { last: 'YYYY-MM-DD', streak }
    if (!prev || !prev.last) return 1;
    if (prev.last === today) return prev.streak || 1;
    var y = new Date(today + 'T00:00:00Z'); y.setUTCDate(y.getUTCDate() - 1);
    return prev.last === dayKey(y) ? (prev.streak || 0) + 1 : 1;
  }

  // ------------------------------------------------------------ çok oyunculu (host yetkili)
  /*
   * Maç durumu odanın 'match' anahtarında durur; yalnız host yazar. Oyuncular cevaplarını host'a gönderir.
   * Evreler: lobby -> question -> reveal -> (question ...) -> final
   * Süreler host saatine göre değil, istemcinin durumu aldığı ana göre çizilir; geçen süreyi istemci ölçüp yollar.
   */
  var MP = { readyMs: 2500, revealMs: 5500, graceMs: 1500, maxPlayers: 8 };
  /** Oda kaynağı: temel paket, temel + kendi paketlerim, tek bir paketim (p:<id>) ya da oyuncuların kattığı sorular. */
  var PACK_RE = /^(core|all|players|p:[a-z0-9][a-z0-9_-]{0,39})$/;
  /** Odada taşınan sorular kısaltılır: oda durumu 64 KB, tek mesaj 16 KB ile sınırlı. */
  var ROOM_LIMITS = { q: 180, choice: 70, fact: 150, perPlayer: 5, chunkBytes: 9000 };

  function byteLen(str) { return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(str).length : str.length * 3; }
  /** Bir soruyu odada taşınacak kısa biçime çevirir (kimlik yok). */
  function roomQuestion(q) {
    var out = { cat: q.cat, diff: q.diff, q: q.q.slice(0, ROOM_LIMITS.q), choices: q.choices.map(function (c) { return c.slice(0, ROOM_LIMITS.choice); }), answer: q.answer };
    if (q.fact) out.fact = q.fact.slice(0, ROOM_LIMITS.fact);
    return out;
  }
  /** Oyuncunun odaya katacağı sorular: denetlenir, kısaltılır, en çok 5 tane. */
  function contribution(list, seed) {
    var arr = Array.isArray(list) ? list.slice(0, 400) : [];
    var res = validatePack({ pack: 'room', questions: arr.map(function (q, i) { return Object.assign({}, q, { id: 'k' + i }); }) });
    var qs = seed === undefined ? res.questions : shuffle(res.questions, rng(seed));
    return qs.slice(0, ROOM_LIMITS.perPlayer).map(roomQuestion);
  }
  /**
   * Oyuncuların kattığı soruları maça dizer. byPlayer: { oyuncuKimliği: [soru...] }.
   * Sırayla her oyuncudan bir soru alınır; dönüş { qids, items: { qid: soru }, authors: { qid: oyuncuKimliği } }.
   */
  function collectContributions(byPlayer, seed, count) {
    var rand = rng(seed); var lists = {};
    Object.keys(byPlayer || {}).sort().forEach(function (pid) {
      var c = contribution(byPlayer[pid]);
      if (c.length) lists[pid] = shuffle(c.map(function (q, i) { return { q: q, qid: 'r-' + hashStr(pid + ':' + seed).toString(36) + '-' + i, pid: pid }; }), rand);
    });
    var order = shuffle(Object.keys(lists), rand);
    var out = { qids: [], items: {}, authors: {} };
    var progress = true;
    while (progress && out.qids.length < count) {
      progress = false;
      for (var i = 0; i < order.length && out.qids.length < count; i++) {
        var x = lists[order[i]].shift(); if (!x) continue;
        progress = true; out.qids.push(x.qid); out.items[x.qid] = x.q; out.authors[x.qid] = x.pid;
      }
    }
    return out;
  }
  /** Soruları oda durumuna sığacak parçalara böler: her parça JSON olarak en çok chunkBytes. */
  function chunkItems(items, maxBytes) {
    maxBytes = maxBytes || ROOM_LIMITS.chunkBytes;
    var chunks = []; var cur = {}; var size = 2;
    Object.keys(items).forEach(function (id) {
      var add = byteLen(JSON.stringify(id) + ':' + JSON.stringify(items[id])) + 1;
      if (size + add > maxBytes && Object.keys(cur).length) { chunks.push(cur); cur = {}; size = 2; }
      cur[id] = items[id]; size += add;
    });
    if (Object.keys(cur).length) chunks.push(cur);
    return chunks;
  }

  function defaultMatchSettings() { return { cats: null, count: 10, timeSec: 15, diff: 'mixed', jokers: true, pack: 'core' }; }
  function sanitizeSettings(s) {
    s = isObj(s) ? s : {};
    var d = defaultMatchSettings();
    var cats = Array.isArray(s.cats) ? s.cats.filter(function (c) { return typeof c === 'string' && ID_RE.test(c); }).slice(0, 20) : null;
    return {
      cats: cats && cats.length ? cats : null,
      count: [5, 10, 15, 20].indexOf(s.count) >= 0 ? s.count : d.count,
      timeSec: [10, 15, 20, 30].indexOf(s.timeSec) >= 0 ? s.timeSec : d.timeSec,
      diff: [1, 2, 3, 'mixed', 'ramp'].indexOf(s.diff) >= 0 ? s.diff : d.diff,
      jokers: s.jokers !== false,
      pack: PACK_RE.test(String(s.pack)) ? String(s.pack) : 'core',
      packName: /^p:/.test(String(s.pack)) ? cleanText(s.packName, 60) : '',
    };
  }
  function emptySeat(name) { return { name: name || '', score: 0, streak: 0, best: 0, correct: 0, used: {}, last: 0 }; }

  function newMatch(settings, seed) {
    return { v: 1, round: 0, phase: 'lobby', settings: sanitizeSettings(settings), seed: seed, qids: [], idx: -1, seq: 0, answers: {}, results: null, seats: {} };
  }
  /** Odaya gelen oyuncuları koltuklara ekler (geç katılan 0 puanla başlar); adları günceller. */
  function syncSeats(m, players) {
    var next = Object.assign({}, m.seats);
    (players || []).forEach(function (p) {
      if (p.spectator) return;
      next[p.id] = Object.assign(emptySeat(p.name), next[p.id] || {}, { name: p.name || (next[p.id] && next[p.id].name) || '' });
    });
    return Object.assign({}, m, { seats: next });
  }
  function startMatch(m, bank, players, seed, avoid, preset) {
    var s = m.settings;
    var qids = preset ? preset.qids.slice() : pickQuestions(bank, { cats: s.pack === 'core' || s.pack === 'all' ? s.cats : null, diff: s.diff, count: s.count, seed: seed, avoid: avoid });
    var seats = {};
    (players || []).forEach(function (p) { if (!p.spectator) seats[p.id] = emptySeat(p.name); });
    return { v: 1, round: (m.round || 0) + 1, phase: 'question', settings: s, seed: seed, qids: qids, idx: 0, seq: (m.seq || 0) + 1, answers: {}, results: null, seats: seats, authors: preset && preset.authors ? preset.authors : null };
  }
  /** Host bir oyuncunun cevabını kaydeder. a: { seq, choice (0-3 ya da null), ms, joker } */
  function recordAnswer(m, pid, a) {
    if (!m || m.phase !== 'question' || !isObj(a) || a.seq !== m.seq || !m.seats[pid] || m.answers[pid]) return null;
    if (authorOf(m) === pid) return null; // kendi sorusunu cevaplayamaz
    var choice = a.choice === 0 || a.choice === 1 || a.choice === 2 || a.choice === 3 ? a.choice : null;
    var ms = clamp(Number(a.ms) || 0, 0, m.settings.timeSec * 1000);
    var joker = null;
    if (m.settings.jokers && ONLINE_JOKERS.indexOf(a.joker) >= 0 && !m.seats[pid].used[a.joker]) joker = a.joker;
    var fifty = Boolean(m.settings.jokers && a.fifty && !m.seats[pid].used.fifty);
    var answers = Object.assign({}, m.answers); answers[pid] = { choice: choice, ms: ms, joker: joker, fifty: fifty };
    return Object.assign({}, m, { answers: answers });
  }
  /** Açık sorunun yazarı (oyuncu soruları kipinde), yoksa null. */
  function authorOf(m) { return (m && m.authors && m.qids && m.authors[m.qids[m.idx]]) || null; }
  function everyoneAnswered(m, activeIds) {
    var author = authorOf(m);
    var ids = (activeIds || Object.keys(m.seats)).filter(function (id) { return m.seats[id] && id !== author; });
    return ids.length > 0 && ids.every(function (id) { return m.answers[id]; });
  }
  /** Soruyu kapatır, puanları hesaplar. questionOf(id) bankadan soruyu verir (cevap için). */
  function revealQuestion(m, questionOf) {
    if (m.phase !== 'question') return m;
    var q = questionOf(m.qids[m.idx]) || {};
    var limitMs = m.settings.timeSec * 1000;
    var seats = {}; var results = {}; var dist = [0, 0, 0, 0]; var author = authorOf(m);
    Object.keys(m.seats).forEach(function (pid) {
      var seat = Object.assign({}, m.seats[pid], { used: Object.assign({}, m.seats[pid].used) });
      if (pid === author) { seat.last = 0; seats[pid] = seat; results[pid] = { author: true, choice: null, correct: false, points: 0, ms: null, joker: null }; return; }
      var a = m.answers[pid];
      var correct = Boolean(a && a.choice !== null && a.choice === q.answer);
      if (a && a.choice !== null) dist[a.choice]++;
      var r = scoreAnswer({ correct: correct, diff: q.diff || 2, elapsedMs: a ? a.ms : limitMs, limitMs: limitMs, streak: seat.streak, double: a && a.joker === 'double', shield: a && a.joker === 'shield' });
      if (a && a.joker) seat.used[a.joker] = true;
      if (a && a.fifty) seat.used.fifty = true;
      seat.score += r.points; seat.streak = r.streak; seat.best = Math.max(seat.best, r.streak); seat.last = r.points;
      if (correct) seat.correct++;
      seats[pid] = seat;
      results[pid] = { choice: a ? a.choice : null, correct: correct, points: r.points, ms: a ? a.ms : null, joker: a ? a.joker : null };
    });
    return Object.assign({}, m, { phase: 'reveal', seats: seats, results: results, dist: dist, answer: q.answer, answers: {} });
  }
  function nextQuestion(m) {
    if (m.phase !== 'reveal') return m;
    if (m.idx + 1 >= m.qids.length) return Object.assign({}, m, { phase: 'final', results: m.results });
    return Object.assign({}, m, { phase: 'question', idx: m.idx + 1, seq: m.seq + 1, answers: {}, results: null, dist: null, answer: null });
  }
  /** Sıralama: puan, sonra doğru sayısı, sonra en uzun seri, sonra ad. */
  function standings(m) {
    return Object.keys(m.seats || {}).map(function (id) { return Object.assign({ id: id }, m.seats[id]); })
      .sort(function (a, b) { return b.score - a.score || b.correct - a.correct || b.best - a.best || String(a.name).localeCompare(String(b.name)); })
      .map(function (s, i, arr) { s.rank = i > 0 && arr[i - 1].score === s.score && arr[i - 1].correct === s.correct ? arr[i - 1].rank : i + 1; return s; });
  }

  return {
    CATEGORIES: CATEGORIES, JOKERS: JOKERS, ONLINE_JOKERS: ONLINE_JOKERS, BASE: BASE, CAREER: CAREER, MP: MP, LIMITS: LIMITS,
    hashStr: hashStr, rng: rng, shuffle: shuffle, clamp: clamp,
    validatePack: validatePack, createBank: createBank, pickQuestions: pickQuestions, choiceOrder: choiceOrder, fiftyFifty: fiftyFifty,
    comboMultiplier: comboMultiplier, scoreAnswer: scoreAnswer,
    levelFromXp: levelFromXp, rankFor: rankFor, xpForGame: xpForGame, starsFor: starsFor, careerUnlocked: careerUnlocked, careerStars: careerStars,
    newSolo: newSolo, useJoker: useJoker, soloAnswer: soloAnswer, soloSkip: soloSkip,
    dayKey: dayKey, dailyStreak: dailyStreak,
    defaultMatchSettings: defaultMatchSettings, sanitizeSettings: sanitizeSettings, newMatch: newMatch, syncSeats: syncSeats, startMatch: startMatch,
    recordAnswer: recordAnswer, everyoneAnswered: everyoneAnswered, authorOf: authorOf,
    ROOM_LIMITS: ROOM_LIMITS, roomQuestion: roomQuestion, contribution: contribution, collectContributions: collectContributions, chunkItems: chunkItems, byteLen: byteLen, revealQuestion: revealQuestion, nextQuestion: nextQuestion, standings: standings,
  };
});
