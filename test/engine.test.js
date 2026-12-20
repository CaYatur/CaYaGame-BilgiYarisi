'use strict';
// Oyun kurallarının testleri: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const E = require('../js/engine.js');

const ROOT = path.join(__dirname, '..');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const TR = E.validatePack(readJson('data/questions/tr.json'), { lang: 'tr' });
const EN = E.validatePack(readJson('data/questions/en.json'), { lang: 'en' });
const bankTr = E.createBank(TR.questions);
const bankEn = E.createBank(EN.questions);

test('temel paketler hatasız ve her dilde en az 150 soru var', () => {
  assert.deepEqual(TR.errors, []);
  assert.deepEqual(EN.errors, []);
  assert.ok(TR.questions.length >= 150, `tr: ${TR.questions.length}`);
  assert.ok(EN.questions.length >= 150, `en: ${EN.questions.length}`);
});

test('tr ve en soruları birebir eşleşir (kimlik, kategori, zorluk, doğru cevap, bilgi notu)', () => {
  assert.equal(TR.questions.length, EN.questions.length);
  TR.questions.forEach((q, i) => {
    const e = EN.questions[i];
    assert.equal(e.id, q.id);
    assert.equal(e.cat, q.cat, q.id);
    assert.equal(e.diff, q.diff, q.id);
    assert.equal(e.answer, q.answer, q.id);
    assert.equal(Boolean(e.fact), Boolean(q.fact), q.id);
  });
});

test('her kategoride en az 20 soru ve üç zorluk da var; aynı soru iki kez yok', () => {
  for (const bank of [TR, EN]) {
    const byCat = {}; const texts = new Set();
    for (const q of bank.questions) {
      (byCat[q.cat] = byCat[q.cat] || new Set()).add(q.diff);
      byCat[q.cat].n = (byCat[q.cat].n || 0) + 1;
      assert.ok(!texts.has(q.q), 'tekrar eden soru: ' + q.q);
      texts.add(q.q);
    }
    for (const c of E.CATEGORIES) {
      assert.ok(byCat[c], c);
      assert.ok(byCat[c].n >= 20, `${c}: ${byCat[c].n}`);
      assert.deepEqual([...byCat[c]].sort(), [1, 2, 3], c);
    }
  }
});

test('doğru cevaplar dört konuma dengeli dağılmış', () => {
  const pos = [0, 0, 0, 0];
  TR.questions.forEach((q) => pos[q.answer]++);
  pos.forEach((n) => assert.ok(n > TR.questions.length * 0.15, String(pos)));
});

test('validatePack bozuk soruları atlar, gerisini kullanır', () => {
  const r = E.validatePack({ pack: 'deneme', questions: [
    { id: 'ok-1', cat: 'science', diff: 1, q: 'Geçerli soru?', choices: ['a', 'b', 'c', 'd'], answer: 2 },
    { id: 'az', q: 'Üç seçenek?', choices: ['a', 'b', 'c'], answer: 0 },
    { id: 'kotu-cevap', q: 'Cevap yok?', choices: ['a', 'b', 'c', 'd'], answer: 7 },
    { id: 'ayni', q: 'Aynı seçenekler?', choices: ['a', 'A', 'c', 'd'], answer: 0 },
    { id: 'ok-1', q: 'Tekrar?', choices: ['a', 'b', 'c', 'd'], answer: 0 },
    { id: 'Bad ID!', q: 'Kimlik?', choices: ['a', 'b', 'c', 'd'], answer: 0 },
    { id: 'yeni-kat', cat: 'Uzay', q: 'Bilinmeyen kategori?', choices: [1, 2, 3, 4], answer: 1, fact: '  boşluklar   temizlenir ' },
  ] });
  assert.equal(r.questions.length, 2);
  assert.equal(r.errors.length, 5);
  assert.equal(r.pack.id, 'deneme');
  const last = r.questions[1];
  assert.equal(last.cat, 'uzay');
  assert.deepEqual(last.choices, ['1', '2', '3', '4']);
  assert.equal(last.diff, 2);
  assert.equal(last.fact, 'boşluklar temizlenir');
  assert.equal(E.validatePack('x').questions.length, 0);
  assert.equal(E.validatePack({ questions: [] }).errors.length, 1);
});

test('pickQuestions: sayı, kategori, zorluk, tekrar kaçınma ve tohum', () => {
  const a = E.pickQuestions(bankTr, { count: 10, seed: 42 });
  const b = E.pickQuestions(bankTr, { count: 10, seed: 42 });
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, 10);
  // kategoriler dengeli: 10 soruda 8 kategoriden en az 7'si
  assert.ok(new Set(a.map((id) => bankTr.get(id).cat)).size >= 7);
  const sci = E.pickQuestions(bankTr, { cats: ['science'], count: 5, seed: 1 });
  assert.ok(sci.every((id) => bankTr.get(id).cat === 'science'));
  const hard = E.pickQuestions(bankTr, { diff: 3, count: 8, seed: 2 });
  assert.ok(hard.every((id) => bankTr.get(id).diff === 3));
  const ramp = E.pickQuestions(bankTr, { diff: 'ramp', count: 15, seed: 3 }).map((id) => bankTr.get(id).diff);
  assert.deepEqual(ramp, ramp.slice().sort());
  const avoid = {}; a.forEach((id) => { avoid[id] = true; });
  const c = E.pickQuestions(bankTr, { count: 10, seed: 42, avoid });
  assert.ok(c.every((id) => !avoid[id]));
  // yetmezse başka zorluklardan tamamlar
  const many = E.pickQuestions(bankTr, { cats: ['logic'], diff: 3, count: 12, seed: 5 });
  assert.equal(many.length, 12);
  // aynı tohum iki dilde aynı soruları seçer (günün sorusu, çok oyunculu)
  assert.deepEqual(E.pickQuestions(bankTr, { count: 10, diff: 'ramp', seed: 'daily:2026-12-20' }), E.pickQuestions(bankEn, { count: 10, diff: 'ramp', seed: 'daily:2026-12-20' }));
});

test('choiceOrder ve fiftyFifty', () => {
  const o = E.choiceOrder(99, 'science-001');
  assert.deepEqual(o.slice().sort(), [0, 1, 2, 3]);
  assert.deepEqual(o, E.choiceOrder(99, 'science-001'));
  for (let ans = 0; ans < 4; ans++) for (let s = 0; s < 30; s++) {
    const h = E.fiftyFifty(ans, 's' + s);
    assert.equal(h.length, 2); assert.ok(!h.includes(ans)); assert.notEqual(h[0], h[1]);
  }
});

test('puanlama: hız, seri çarpanı, çift puan, kalkan', () => {
  const full = E.scoreAnswer({ correct: true, diff: 1, elapsedMs: 500, limitMs: 10000, streak: 0 });
  assert.equal(full.points, 200); // 100 taban + 100 hız
  const late = E.scoreAnswer({ correct: true, diff: 1, elapsedMs: 9999, limitMs: 10000, streak: 0 });
  assert.equal(late.points, 100);
  const mid = E.scoreAnswer({ correct: true, diff: 2, elapsedMs: 5500, limitMs: 10000, streak: 0 });
  assert.equal(mid.speed, 75);
  assert.equal(E.comboMultiplier(1), 1);
  assert.equal(E.comboMultiplier(2), 1.25);
  assert.equal(E.comboMultiplier(5), 2);
  assert.equal(E.comboMultiplier(50), 2);
  const combo = E.scoreAnswer({ correct: true, diff: 3, elapsedMs: 0, limitMs: 10000, streak: 4 });
  assert.equal(combo.streak, 5); assert.equal(combo.points, 800);
  const dbl = E.scoreAnswer({ correct: true, diff: 1, elapsedMs: 0, limitMs: 10000, streak: 0, double: true });
  assert.equal(dbl.points, 400);
  const wrong = E.scoreAnswer({ correct: false, diff: 3, elapsedMs: 0, limitMs: 10000, streak: 6 });
  assert.equal(wrong.points, 0); assert.equal(wrong.streak, 0);
  const shield = E.scoreAnswer({ correct: false, diff: 3, elapsedMs: 0, limitMs: 10000, streak: 6, shield: true });
  assert.equal(shield.streak, 6); assert.ok(shield.shieldUsed);
});

test('seviye, unvan ve kariyer', () => {
  assert.equal(E.levelFromXp(0).level, 1);
  assert.equal(E.levelFromXp(250).level, 2);
  assert.equal(E.levelFromXp(1000).level, 3);
  let prev = 0; for (let xp = 0; xp < 50000; xp += 333) { const l = E.levelFromXp(xp); assert.ok(l.level >= prev); assert.ok(l.progress >= 0 && l.progress < 1); prev = l.level; }
  assert.equal(E.rankFor(1), 'rookie'); assert.equal(E.rankFor(10), 'master'); assert.equal(E.rankFor(99), 'legend');
  assert.equal(E.CAREER.length, 12);
  assert.deepEqual([5, 6, 7, 8, 9, 10].map((c) => E.starsFor(c, 10)), [0, 1, 1, 2, 2, 3]);
  assert.ok(E.careerUnlocked({}, 0));
  assert.ok(!E.careerUnlocked({}, 1));
  assert.ok(E.careerUnlocked({ c1: { stars: 1 } }, 1));
  assert.equal(E.careerStars({ c1: { stars: 3 }, c2: { stars: 2 } }), 5);
  for (const c of E.CAREER) for (const k of c.cats || []) assert.ok(E.CATEGORIES.includes(k));
  // her durak için 10 soru bulunur
  E.CAREER.forEach((c, i) => assert.equal(E.pickQuestions(bankTr, { cats: c.cats, diff: c.diff, count: 10, seed: i }).length, 10));
});

test('tek oyunculu oyun: cevap, jokerler, can ve pas', () => {
  const qids = E.pickQuestions(bankTr, { count: 5, seed: 7 });
  const g = E.newSolo({ mode: 'quick', qids, timeSec: 10, jokers: E.JOKERS, seed: 1 });
  const q0 = bankTr.get(qids[0]);
  assert.ok(E.useJoker(g, 'double'));
  assert.ok(!E.useJoker(g, 'double'), 'joker bir kez');
  let r = E.soloAnswer(g, bankTr, q0.answer, 0);
  assert.ok(r.correct); assert.equal(r.points, 2 * (E.BASE[q0.diff] * 2));
  assert.deepEqual(g.active, {});
  const q1 = bankTr.get(qids[1]);
  r = E.soloAnswer(g, bankTr, (q1.answer + 1) % 4, 1000);
  assert.ok(!r.correct); assert.equal(g.streak, 0); assert.equal(r.answer, q1.answer);
  assert.ok(E.soloSkip(g).skipped); assert.equal(g.idx, 3);
  assert.equal(E.soloSkip(g), null);
  E.soloAnswer(g, bankTr, null, 10000); // süre doldu
  E.soloAnswer(g, bankTr, 0, 100);
  assert.ok(g.over); assert.equal(g.answered, 4);
  assert.equal(g.history.length, 5);

  const s = E.newSolo({ mode: 'survival', qids: E.pickQuestions(bankTr, { count: 10, seed: 3 }), timeSec: 15, lives: 3, jokers: ['shield'] });
  const wrongOf = (st) => (bankTr.get(st.qids[st.idx]).answer + 1) % 4;
  E.useJoker(s, 'shield');
  r = E.soloAnswer(s, bankTr, wrongOf(s), 100);
  assert.ok(!r.lifeLost); assert.equal(s.lives, 3);
  E.soloAnswer(s, bankTr, wrongOf(s), 100);
  E.soloAnswer(s, bankTr, wrongOf(s), 100);
  assert.equal(s.lives, 1); assert.ok(!s.over);
  r = E.soloAnswer(s, bankTr, wrongOf(s), 100);
  assert.ok(r.over); assert.equal(s.lives, 0);
});

test('günlük seri', () => {
  assert.equal(E.dayKey(new Date(Date.UTC(2026, 0, 5, 23))), '2026-01-05');
  assert.equal(E.dailyStreak(null, '2026-12-20'), 1);
  assert.equal(E.dailyStreak({ last: '2026-12-19', streak: 4 }, '2026-12-20'), 5);
  assert.equal(E.dailyStreak({ last: '2026-12-20', streak: 4 }, '2026-12-20'), 4);
  assert.equal(E.dailyStreak({ last: '2026-12-17', streak: 9 }, '2026-12-20'), 1);
  assert.equal(E.dailyStreak({ last: '2026-12-31', streak: 2 }, '2027-01-01'), 3);
});

test('çok oyunculu maç: baştan sona, geç katılan, host değişimi ve iki dil', () => {
  const players = [{ id: 'a', name: 'Ayşe' }, { id: 'b', name: 'Bora' }, { id: 'c', name: 'Cem' }];
  let m = E.newMatch({ count: 5, timeSec: 10, diff: 'mixed', jokers: true, cats: ['history', 'nope!'] }, 1);
  assert.deepEqual(m.settings.cats, ['history']);
  m = E.syncSeats(m, players);
  m = E.startMatch(m, bankTr, players, 1234, {});
  assert.equal(m.phase, 'question'); assert.equal(m.qids.length, 5); assert.equal(m.idx, 0);
  assert.ok(m.qids.every((id) => bankTr.get(id).cat === 'history'));
  const qa = (mm) => bankTr.get(mm.qids[mm.idx]).answer;

  // 1. soru: a doğru ve çift puan, b yanlış, c cevaplamadı
  let n = E.recordAnswer(m, 'a', { seq: m.seq, choice: qa(m), ms: 1000, joker: 'double' });
  assert.ok(n); m = n;
  assert.equal(E.recordAnswer(m, 'a', { seq: m.seq, choice: 0, ms: 1 }), null, 'ikinci cevap yok');
  assert.equal(E.recordAnswer(m, 'b', { seq: m.seq + 1, choice: 0, ms: 1 }), null, 'eski/yanlış seq');
  assert.equal(E.recordAnswer(m, 'zz', { seq: m.seq, choice: 0, ms: 1 }), null, 'koltuğu olmayan');
  m = E.recordAnswer(m, 'b', { seq: m.seq, choice: (qa(m) + 1) % 4, ms: 99999 });
  assert.equal(m.answers.b.ms, 10000, 'süre kırpılır');
  assert.ok(!E.everyoneAnswered(m, ['a', 'b', 'c']));
  assert.ok(E.everyoneAnswered(m, ['a', 'b']), 'bağlantısı kopan beklenmez');

  // host değişimi: durum JSON'dan geri okunur, yeni host devam eder
  m = JSON.parse(JSON.stringify(m));
  m = E.revealQuestion(m, (id) => bankEn.get(id)); // yeni host İngilizce oynuyor: cevaplar aynı
  assert.equal(m.phase, 'reveal');
  assert.ok(m.results.a.correct); assert.ok(!m.results.b.correct); assert.equal(m.results.c.choice, null);
  assert.ok(m.seats.a.score > 0); assert.equal(m.seats.b.score, 0);
  assert.ok(m.seats.a.used.double);
  assert.equal(m.dist.reduce((x, y) => x + y, 0), 2);
  assert.deepEqual(m.answers, {});

  // geç katılan oyuncu 0 puanla eklenir, mevcut puanlar korunur
  const scoreA = m.seats.a.score;
  m = E.syncSeats(m, players.concat([{ id: 'd', name: 'Deniz' }, { id: 's', name: 'İzleyici', spectator: true }]));
  assert.equal(m.seats.d.score, 0); assert.equal(m.seats.a.score, scoreA); assert.ok(!m.seats.s);

  m = E.nextQuestion(m);
  assert.equal(m.phase, 'question'); assert.equal(m.idx, 1);
  // kullanılmış joker ikinci kez sayılmaz
  m = E.recordAnswer(m, 'a', { seq: m.seq, choice: qa(m), ms: 0, joker: 'double' });
  assert.equal(m.answers.a.joker, null);
  // kalkan seriyi korur
  m = E.recordAnswer(m, 'b', { seq: m.seq, choice: (qa(m) + 1) % 4, ms: 0, joker: 'shield' });
  m = E.revealQuestion(m, (id) => bankTr.get(id));
  assert.equal(m.seats.a.streak, 2);
  for (let i = 2; i < 5; i++) {
    m = E.nextQuestion(m);
    for (const p of ['a', 'b', 'c', 'd']) m = E.recordAnswer(m, p, { seq: m.seq, choice: p === 'c' ? qa(m) : (qa(m) + 1) % 4, ms: 3000 }) || m;
    assert.ok(E.everyoneAnswered(m));
    m = E.revealQuestion(m, (id) => bankTr.get(id));
  }
  m = E.nextQuestion(m);
  assert.equal(m.phase, 'final');
  const st = E.standings(m);
  assert.equal(st[0].id, 'a');
  assert.deepEqual(st.map((s) => s.rank), [1, 2, 3, 3], 'eşit puan ve doğru sayısı aynı sıra');
  assert.equal(E.nextQuestion(m), m, 'final sonrası değişmez');

  // oda durumu sınırın (64 KB) çok altında
  const big = E.startMatch(E.newMatch({ count: 20 }, 1), bankTr, Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, name: 'Oyuncu ' + i })), 5, {});
  assert.ok(JSON.stringify(big).length < 8000);
});

test('maç ayarları temizlenir', () => {
  const s = E.sanitizeSettings({ count: 999, timeSec: 2, diff: 'x', jokers: false, pack: 'all', cats: [] });
  assert.deepEqual(s, { cats: null, count: 10, timeSec: 15, diff: 'mixed', jokers: false, pack: 'all', packName: '' });
  assert.equal(E.sanitizeSettings(null).count, 10);
  assert.equal(E.sanitizeSettings({ pack: 'players' }).pack, 'players');
  assert.deepEqual([E.sanitizeSettings({ pack: 'p:sinif-7b', packName: '  7-B   Fen ' }).pack, E.sanitizeSettings({ pack: 'p:sinif-7b', packName: '  7-B   Fen ' }).packName], ['p:sinif-7b', '7-B Fen']);
  assert.equal(E.sanitizeSettings({ pack: 'p:../x' }).pack, 'core');
  assert.equal(E.sanitizeSettings({ pack: 'herhangi' }).pack, 'core');
});


const own = (n, tag = 'q') => Array.from({ length: n }, (_, i) => ({ id: tag + i, cat: 'mixed', diff: 2, q: `${tag} sorusu ${i}?`, choices: ['bir', 'iki', 'üç', 'dört'], answer: i % 4 }));

test('oyuncu soruları: kısaltma, en çok 5 soru, sırayla diziliş', () => {
  const long = { id: 'x', q: 'S'.repeat(300), choices: ['a'.repeat(120), 'b', 'c', 'd'], answer: 1, fact: 'f'.repeat(400), cat: 'science', diff: 3 };
  const c = E.contribution([long].concat(own(8)), 1);
  assert.equal(c.length, E.ROOM_LIMITS.perPlayer);
  const all = E.contribution([long]);
  assert.equal(all[0].q.length, E.ROOM_LIMITS.q);
  assert.equal(all[0].choices[0].length, E.ROOM_LIMITS.choice);
  assert.equal(all[0].fact.length, E.ROOM_LIMITS.fact);
  assert.ok(!('id' in all[0]));
  assert.deepEqual(E.contribution([{ q: 'bozuk' }, 'x', null]), []);
  assert.deepEqual(E.contribution('değil'), []);

  const r = E.collectContributions({ a: own(5, 'a'), b: own(2, 'b'), c: [] }, 77, 10);
  assert.equal(r.qids.length, 7);
  // ilk dört soru iki oyuncu arasında dönüşümlü
  const firstAuthors = r.qids.slice(0, 4).map((id) => r.authors[id]);
  assert.notEqual(firstAuthors[0], firstAuthors[1]);
  assert.deepEqual(Object.values(r.authors).filter((a) => a === 'b').length, 2);
  for (const id of r.qids) assert.match(id, /^[a-z0-9][a-z0-9_-]*$/);
  assert.equal(E.collectContributions({ a: own(5, 'a'), b: own(5, 'b') }, 77, 4).qids.length, 4);
  assert.deepEqual(E.collectContributions({ a: own(3) }, 5, 10), E.collectContributions({ a: own(3) }, 5, 10));
});

test('oyuncu soruları maçta: yazar kendi sorusunu cevaplayamaz ve beklenmez', () => {
  const players = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
  const pre = E.collectContributions({ a: own(2, 'a'), b: own(2, 'b') }, 9, 10);
  let m = E.startMatch(E.newMatch({ pack: 'players', count: 10 }, 1), bankTr, players, 9, null, pre);
  assert.deepEqual(m.qids, pre.qids);
  const qOf = (id) => pre.items[id];
  for (let i = 0; i < m.qids.length; i++) {
    const author = E.authorOf(m);
    assert.equal(author, pre.authors[m.qids[m.idx]]);
    assert.equal(E.recordAnswer(m, author, { seq: m.seq, choice: 0, ms: 10 }), null, 'yazar cevaplayamaz');
    const others = players.map((p) => p.id).filter((id) => id !== author);
    m = E.recordAnswer(m, others[0], { seq: m.seq, choice: qOf(m.qids[m.idx]).answer, ms: 500 });
    assert.ok(!E.everyoneAnswered(m, ['a', 'b', 'c']));
    m = E.recordAnswer(m, others[1], { seq: m.seq, choice: (qOf(m.qids[m.idx]).answer + 1) % 4, ms: 500 });
    assert.ok(E.everyoneAnswered(m, ['a', 'b', 'c']), 'yazar beklenmez');
    const before = m.seats[author].score;
    m = E.revealQuestion(m, qOf);
    assert.ok(m.results[author].author);
    assert.equal(m.seats[author].score, before, 'yazar puan almaz');
    assert.ok(m.results[others[0]].correct);
    m = E.nextQuestion(m);
  }
  assert.equal(m.phase, 'final');
  assert.equal(E.authorOf(E.startMatch(E.newMatch({}, 1), bankTr, players, 3, {})), null);
});

test('oda durumu parçaları: her parça mesaj sınırının altında, hiçbir soru kaybolmaz', () => {
  const items = {};
  const big = E.contribution(own(5).map((q) => Object.assign(q, { q: 'Ğ'.repeat(300), fact: 'ş'.repeat(400), choices: ['ç'.repeat(120), 'ö'.repeat(120), 'ü'.repeat(120), 'ı'.repeat(120)] })));
  for (let p = 0; p < 8; p++) big.forEach((q, i) => { items[`r-p${p}-${i}`] = q; });
  const chunks = E.chunkItems(items);
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.ok(E.byteLen(JSON.stringify({ key: 'qs.0', value: c })) < 12000);
  assert.deepEqual(Object.assign({}, ...chunks), items);
  // bütün oda durumu (sorular + maç) 64 KB'nin altında
  const pre = E.collectContributions(Object.fromEntries(Array.from({ length: 8 }, (_, p) => ['p' + p, big])), 1, 20);
  const m = E.startMatch(E.newMatch({ pack: 'players', count: 20 }, 1), bankTr, Array.from({ length: 8 }, (_, p) => ({ id: 'p' + p, name: 'Oyuncu ' + p })), 1, null, pre);
  assert.ok(E.byteLen(JSON.stringify({ match: m, chunks: E.chunkItems(pre.items) })) < 60000);
  // en kötü durumda: 8 oyuncunun beşer uzun sorusu ve lobideki maç aynı anda odada
  const lobby = E.syncSeats(E.newMatch({ pack: 'players' }, 1), Array.from({ length: 8 }, (_, p) => ({ id: 'oyuncu-kimligi-' + p, name: 'Uzun bir oyuncu adı ' + p })));
  const state = { match: lobby }; for (let p = 0; p < 8; p++) state['players.oyuncu-kimligi-' + p + '.qs'] = big;
  assert.ok(E.byteLen(JSON.stringify(state)) < 64000, String(E.byteLen(JSON.stringify(state))));
  for (let p = 0; p < 8; p++) assert.ok(E.byteLen(JSON.stringify({ key: 'players.x.qs', value: big })) < 16000);
});
