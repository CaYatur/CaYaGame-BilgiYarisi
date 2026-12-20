'use strict';
/*
 * Tarayıcısız duman testi: oyun sahte bir DOM'da gerçek CaYaGame SDK'sıyla (tek başına kip) açılır ve oynanır.
 * Çok oyunculu bölümde iki ayrı "sekme" aynı yerel odaya girer (SDK'nın BroadcastChannel deneme odası).
 * SDK için GameCaYaDev-System deposu gerekir: GAMECAYADEV_SYSTEM=<yol> ya da yan klasörde gamecayadev-system.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createWindow } = require('./fake-dom.js');

const ROOT = path.join(__dirname, '..');
const SYSTEM = [process.env.GAMECAYADEV_SYSTEM, path.join(ROOT, '..', 'gamecayadev-system'), path.join(ROOT, '..', 'GameCaYaDev-System')]
  .filter(Boolean).find((p) => fs.existsSync(path.join(p, 'public', 'sdk', 'v1', 'cayagame.js')));
const SDK = SYSTEM && path.join(SYSTEM, 'public', 'sdk', 'v1', 'cayagame.js');
const skip = !SYSTEM && 'GameCaYaDev-System bulunamadı';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 8000, what = '') {
  const t0 = Date.now();
  for (;;) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; if (Date.now() - t0 > ms) throw new Error('Beklenen olmadı: ' + what); await sleep(25); }
}
const quiet = { log() {}, info() {}, warn() {}, error: (...a) => console.error(...a), debug() {} };
const rejections = [];
process.on('unhandledRejection', (e) => rejections.push(e));

function open(opts = {}) {
  const w = createWindow(ROOT, Object.assign({ console: quiet }, opts));
  for (const f of [SDK, 'js/engine.js', 'js/audio.js', 'js/art.js', 'js/fx.js']) w.load(path.isAbsolute(f) ? f : path.join(ROOT, f));
  if (opts.fast) Object.assign(w.win.QuizEngine.MP, { readyMs: 300, revealMs: 600, graceMs: 300 });
  w.load(path.join(ROOT, 'js/game.js'));
  w.visible = (id) => !w.$(id).hidden;
  w.click = (el) => { assert.ok(el, 'tıklanacak öğe yok'); el.click(); };
  return w;
}
/** Açık sorunun bütün cevaplarını oynar; sonuç ekranına kadar sürer. pick: (answers) => button */
async function playSolo(w, pick, max = 60) {
  for (let i = 0; i < max; i++) {
    if (w.visible('s-result')) return i;
    await waitFor(() => w.visible('s-result') || [...w.document.querySelectorAll('#answers .ans')].some((b) => !b.disabled), 6000, 'cevaplanabilir soru');
    if (w.visible('s-result')) return i;
    const answers = [...w.document.querySelectorAll('#answers .ans')].filter((b) => !b.disabled);
    w.click(pick(answers, i));
    await waitFor(() => !w.$('reveal').hidden && w.$('btn-next'), 3000, 'cevap açıklaması');
    w.click(w.$('btn-next'));
  }
  throw new Error('oyun bitmedi');
}

test('tek oyunculu kipler: hızlı oyun, jokerler, kariyer, hayatta kalma, günün sorusu', { skip, timeout: 120000 }, async () => {
  const w = open();
  try {
    await waitFor(() => w.visible('s-home') && w.document.querySelector('[data-mode="quick"]'), 8000, 'ana sayfa');
    assert.match(w.document.querySelector('.hero h1').textContent, /Bilgi Yarışı/);
    assert.equal(w.document.querySelectorAll('.tile').length, 5);

    // Hızlı oyun: 5 soru, yalnız Bilim
    w.click(w.document.querySelector('[data-mode="quick"]'));
    await waitFor(() => w.visible('s-quick'));
    w.click(w.document.querySelector('[data-cats] [data-c="science"]'));
    w.click(w.document.querySelector('[data-seg="count"] [data-v="5"]'));
    assert.match(w.$('s-quick').textContent, /soru var/);
    w.click(w.$('quick-go'));
    await waitFor(() => w.visible('s-play'));
    assert.ok(!w.$('ready').hidden, 'geri sayım');
    await waitFor(() => [...w.document.querySelectorAll('#answers .ans')].some((b) => !b.disabled), 4000, 'ilk soru açılır');
    assert.equal(w.$('q-cat').textContent.trim(), 'Bilim');
    assert.equal(w.document.querySelectorAll('#answers .ans').length, 4);
    // jokerler: yarı yarıya iki seçeneği kaldırır, çift puan etkin olur
    w.click(w.document.querySelector('.joker[data-j="fifty"]'));
    assert.equal(w.document.querySelectorAll('#answers .ans.gone').length, 2);
    w.click(w.document.querySelector('.joker[data-j="double"]'));
    assert.ok(w.document.querySelector('.joker[data-j="double"]').classList.contains('active'));
    // klavye: 1 tuşu ilk görünür cevabı seçer
    const firstOpen = [...w.document.querySelectorAll('#answers .ans')].find((b) => !b.disabled);
    w.document.dispatch('keydown', { key: String([...w.document.querySelectorAll('#answers .ans')].indexOf(firstOpen) + 1) });
    await waitFor(() => !w.$('reveal').hidden && w.$('btn-next'));
    assert.ok(w.document.querySelector('#answers .ans.right'), 'doğru cevap gösterilir');
    w.click(w.$('btn-next'));
    // pas jokeri
    await waitFor(() => [...w.document.querySelectorAll('#answers .ans')].some((b) => !b.disabled));
    w.click(w.document.querySelector('.joker[data-j="skip"]'));
    await sleep(500);
    const n = await playSolo(w, (a) => a[0]);
    assert.ok(n >= 2);
    assert.ok(w.visible('s-result'));
    assert.match(w.$('s-result').textContent, /Puan/);
    assert.equal(w.document.querySelectorAll('.review li').length, 5, 'gözden geçirme listesi');
    assert.match(w.$('s-result').textContent, /İlk adım/, 'ilk rozet');

    // Kariyer: ilk durak
    w.click(w.$('res-menu'));
    await waitFor(() => w.visible('s-home'));
    w.click(w.document.querySelector('[data-mode="career"]'));
    await waitFor(() => w.visible('s-career') && w.$('stage-go'));
    assert.equal(w.document.querySelectorAll('.node').length, 12);
    assert.equal(w.document.querySelectorAll('.node.locked').length, 11);
    w.click(w.$('stage-go'));
    // her soruda doğru cevabı bulmak için: önce en üsttekini dene, açıklamadaki doğruyu not et (puan önemsiz)
    const turns = await playSolo(w, (a) => a[a.length - 1]);
    assert.equal(turns, 10);
    assert.ok(w.document.querySelector('.big-stars'), 'yıldızlar');

    // Hayatta kalma: üç yanlışla biter
    w.click(w.$('res-menu'));
    await waitFor(() => w.visible('s-career'));
    w.click(w.$('btn-back'));
    await waitFor(() => w.visible('s-home'));
    w.click(w.document.querySelector('[data-mode="survival"]'));
    await waitFor(() => w.visible('s-play'));
    assert.equal(w.$('hud-lives').querySelectorAll('i.on').length, 3);
    await playSolo(w, (a, i) => a[i % a.length], 300);
    assert.match(w.$('s-result').textContent, /dayandın/);

    // Günün sorusu: bir kez oynanır
    w.click(w.$('res-menu'));
    await waitFor(() => w.visible('s-home'));
    w.click(w.document.querySelector('[data-mode="daily"]'));
    await waitFor(() => w.visible('s-play'));
    assert.equal(w.$('jokers').children.length, 0, 'günün sorusunda joker yok');
    await playSolo(w, (a) => a[1]);
    w.click(w.$('res-menu'));
    await waitFor(() => w.visible('s-home'));
    assert.ok(w.document.querySelector('[data-mode="daily"]').classList.contains('done'));

    // İstatistik, skor tablosu, ayarlar
    w.click(w.document.querySelector('[data-go="stats"]'));
    await waitFor(() => w.visible('s-stats'));
    assert.ok(w.document.querySelector('.radar'));
    assert.equal(w.document.querySelectorAll('.ach-grid li').length, 14);
    w.click(w.$('btn-back'));
    w.click(w.document.querySelector('[data-go="board"]'));
    await waitFor(() => w.visible('s-board') && /giriş yapınca/.test(w.$('board-list').textContent), 3000, 'yerel skor notu');
    w.click(w.document.querySelector('[data-b="survival"]'));
    await waitFor(() => /rekorun/.test(w.$('board-list').textContent));

    // Ayarlar: kendi soru paketi yükle
    w.click(w.$('btn-settings'));
    await waitFor(() => w.visible('s-settings'));
    const pack = { pack: 'sinif', name: 'Sınıf paketi', questions: [
      { id: 'q1', cat: 'science', diff: 1, q: 'Test sorusu bir?', choices: ['a', 'b', 'c', 'd'], answer: 0 },
      { id: 'q2', cat: 'science', diff: 1, q: 'Test sorusu iki?', choices: ['a', 'b', 'c', 'd'], answer: 1 },
      { id: 'kotu', q: 'Bozuk', choices: ['a'], answer: 0 },
    ] };
    const input = w.$('set-pack');
    input.files = [{ size: 400, text: () => Promise.resolve(JSON.stringify(pack)) }];
    input.dispatchEvent({ type: 'change', target: input });
    await waitFor(() => w.document.querySelector('.packs li'), 3000, 'paket listesi');
    assert.match(w.$('toasts').textContent, /2 soru eklendi/);
    w.click(w.$('btn-back'));
    w.click(w.document.querySelector('[data-mode="quick"]'));
    await waitFor(() => w.document.querySelector('[data-seg="pack"]'), 2000, 'paket seçimi');

    // Dil değişimi: arayüz ve sorular İngilizceye geçer
    w.click(w.$('btn-settings'));
    await waitFor(() => w.visible('s-settings'));
    const sel = w.$('set-lang'); sel.value = 'en'; sel.dispatchEvent({ type: 'change', target: sel });
    await waitFor(() => /Settings/.test(w.$('s-settings').textContent), 3000, 'İngilizce ayarlar');
    w.click(w.$('btn-back'));
    await waitFor(() => /Quiz Race/.test(w.document.querySelector('.hero h1').textContent));
    w.click(w.document.querySelector('[data-mode="quick"]'));
    w.click(w.$('quick-go'));
    await waitFor(() => [...w.document.querySelectorAll('#answers .ans')].some((b) => !b.disabled), 4000);
    assert.match(w.$('q-cat').textContent, /Science/);

    assert.deepEqual(w.errors.map(String), []);
    assert.deepEqual(rejections.map(String), []);
  } finally { w.close(); }
});

test('çok oyunculu: iki sekme aynı odada maçı baştan sona oynar', { skip, timeout: 120000 }, async () => {
  const A = open({ fast: true, lang: 'tr-TR' });
  const B = open({ fast: true, lang: 'en-US' });
  try {
    await waitFor(() => A.visible('s-home') && B.visible('s-home'), 8000, 'iki sekme açılır');
    A.click(A.document.querySelector('[data-mode="online"]'));
    await waitFor(() => A.visible('s-room'), 4000, 'A odada');
    assert.ok(A.$('room-start').disabled, 'tek kişiyle başlamaz');
    B.click(B.document.querySelector('[data-mode="online"]'));
    await waitFor(() => B.visible('s-room'), 4000, 'B odada');
    await waitFor(() => A.document.querySelectorAll('.plist li').length === 2 && !A.$('room-start').disabled, 6000, 'A iki oyuncuyu görür');
    // host ayarı: 3 soru, B'ye de yansır
    A.click(A.document.querySelector('[data-seg="m-count"] [data-v="5"]'));
    await waitFor(() => /5 questions/.test(B.$('s-room').textContent), 4000, 'ayar B\'ye geçer');
    assert.match(B.$('s-room').textContent, /Waiting for the host/);
    A.click(A.$('room-start'));
    await waitFor(() => A.visible('s-play') && B.visible('s-play'), 4000, 'iki sekme oyunda');
    // aynı soru, iki dilde
    await waitFor(() => A.$('q-text').textContent && B.$('q-text').textContent);
    assert.notEqual(A.$('q-text').textContent, B.$('q-text').textContent, 'farklı dillerde');
    for (let q = 0; q < 5; q++) {
      for (const w of [A, B]) await waitFor(() => [...w.document.querySelectorAll('#answers .ans')].some((b) => !b.disabled), 5000, 'soru ' + (q + 1));
      if (q === 0) {
        B.click(B.document.querySelector('.joker[data-j="double"]'));
        B.click(B.document.querySelector('.joker[data-j="fifty"]'));
        assert.equal(B.document.querySelectorAll('#answers .ans.gone').length, 2);
      }
      // İki sekme aynı konumdaki seçeneği seçer: seçenek sırası iki dilde de aynı olmalı
      const pos = q % 4;
      const pa = [...A.document.querySelectorAll('#answers .ans')][pos]; const pb = [...B.document.querySelectorAll('#answers .ans')][pos];
      assert.equal(pa.dataset.i, pb.dataset.i, 'seçenek sırası aynı');
      if (!pa.disabled) A.click(pa);
      if (!pb.disabled) B.click(pb); else B.click([...B.document.querySelectorAll('#answers .ans')].find((b) => !b.disabled));
      await waitFor(() => A.document.querySelector('#answers .ans.right') && B.document.querySelector('#answers .ans.right'), 5000, 'açıklama ' + (q + 1));
      assert.equal(A.document.querySelector('#answers .ans.right').dataset.i, B.document.querySelector('#answers .ans.right').dataset.i, 'aynı doğru cevap');
      assert.equal(A.document.querySelectorAll('#live-list li').length, 2);
    }
    await waitFor(() => A.visible('s-podium') && B.visible('s-podium'), 6000, 'kürsü');
    assert.ok(A.$('pod-again'), 'host rövanş açabilir');
    assert.ok(!B.$('pod-again'));
    // rövanş: iki sekme odaya döner
    A.click(A.$('pod-again'));
    await waitFor(() => A.visible('s-room') && B.visible('s-room'), 4000, 'rövanş lobisi');
    // B ayrılır, A tek kalır
    B.click(B.$('room-leave'));
    await waitFor(() => B.visible('s-home'));
    assert.deepEqual(A.errors.map(String), []);
    assert.deepEqual(B.errors.map(String), []);
    assert.deepEqual(rejections.map(String), []);
  } finally { A.close(); B.close(); }
});
