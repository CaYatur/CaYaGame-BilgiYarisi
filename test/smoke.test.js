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
    assert.equal(w.document.querySelectorAll('.tile').length, 6);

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

    // Soru düzenleyici: paket oluştur, soru yaz, hatalı kaydı reddet, dışa ve içe aktar, kendi paketini oyna
    w.click(w.$('btn-back'));
    await waitFor(() => w.visible('s-home'));
    w.click(w.document.querySelector('[data-mode="editor"]'));
    await waitFor(() => w.visible('s-editor') && w.$('ed-new'));
    assert.match(w.$('s-editor').textContent, /Henüz paketin yok/);
    w.click(w.$('ed-new'));
    await waitFor(() => w.$('ed-add'), 2000, 'paket ekranı');
    w.click(w.$('ed-add'));
    await waitFor(() => w.$('ed-form'));
    w.$('ed-form').dispatchEvent({ type: 'submit' });
    assert.ok(!w.$('f-err').hidden, 'boş soru reddedilir');
    const writeQ = (q, choices, right) => {
      w.$('f-q').type_(q);
      choices.forEach((c, i) => w.$('f-c' + i).type_(c));
      w.click(w.$('f-ans' + right));
    };
    writeQ('Kendi sorum bir?', ['a', 'b', 'b', 'd'], 1);
    w.$('ed-form').dispatchEvent({ type: 'submit' });
    assert.match(w.$('f-err').textContent, /farklı/, 'aynı seçenekler reddedilir');
    w.$('f-c2').type_('c');
    w.click(w.$('f-save-new'));
    await waitFor(() => w.$('f-q') && w.$('f-q').value === '', 2000, 'yeni soru formu');
    writeQ('Kendi sorum iki?', ['e', 'f', 'g', 'h'], 3);
    w.click(w.$('f-save-new'));
    await waitFor(() => w.$('f-q') && w.$('f-q').value === '');
    writeQ('Kendi sorum üç?', ['i', 'j', 'k', 'l'], 0);
    w.$('ed-form').dispatchEvent({ type: 'submit' });
    await waitFor(() => w.document.querySelectorAll('.qlist li').length === 3, 2000, 'üç soru');
    assert.match(w.document.querySelector('.qlist li').textContent, /b/, 'doğru cevap listede');
    const nameIn = w.$('ed-name'); nameIn.value = 'Sınıf paketi'; nameIn.dispatchEvent({ type: 'change' });
    await waitFor(() => /Sınıf paketi/.test(w.document.querySelector('#s-editor h2').textContent));
    // soruyu düzenle
    w.click(w.document.querySelector('[data-q="1"]'));
    await waitFor(() => w.$('f-q') && w.$('f-q').value === 'Kendi sorum iki?');
    w.$('f-q').type_('Kendi sorum iki (düzeltildi)?');
    w.$('ed-form').dispatchEvent({ type: 'submit' });
    await waitFor(() => /düzeltildi/.test(w.$('s-editor').textContent));
    // dışa aktar
    w.click(w.$('ed-export'));
    await waitFor(() => w.$('io-out'));
    const exported = JSON.parse(w.$('io-out').value);
    assert.equal(exported.questions.length, 3);
    assert.equal(exported.name, 'Sınıf paketi');
    assert.equal(exported.questions[0].answer, 1);
    // içe aktar: başka bir paket (bir sorusu bozuk)
    w.$('io-in').type_(JSON.stringify({ pack: 'arkadas', name: 'Arkadaş paketi', questions: [
      { id: 'q1', cat: 'science', diff: 1, q: 'İçe aktarılan bir?', choices: ['a', 'b', 'c', 'd'], answer: 0 },
      { id: 'q2', cat: 'history', diff: 1, q: 'İçe aktarılan iki?', choices: ['a', 'b', 'c', 'd'], answer: 1 },
      { id: 'kotu', q: 'Bozuk', choices: ['a'], answer: 0 },
    ] }));
    w.click(w.$('io-go'));
    await waitFor(() => /Arkadaş paketi/.test(w.$('s-editor').textContent) && w.document.querySelectorAll('.qlist li').length === 2, 2000, 'içe aktarılan paket');
    assert.match(w.$('toasts').textContent, /2 soru eklendi/);
    w.click(w.$('btn-back'));
    await waitFor(() => w.document.querySelectorAll('.pack-card').length === 2, 2000, 'iki paket');
    // kendi paketini oyna
    w.click(w.document.querySelector('[data-play]'));
    await waitFor(() => w.visible('s-play'));
    await waitFor(() => [...w.document.querySelectorAll('#answers .ans')].some((b) => !b.disabled), 4000);
    assert.match(w.$('q-text').textContent, /Kendi sorum/);
    assert.equal(await playSolo(w, (a) => a[0]), 3);
    w.click(w.$('res-menu'));
    await waitFor(() => w.visible('s-home'));
    w.click(w.document.querySelector('[data-mode="quick"]'));
    await waitFor(() => w.$('quick-pack'), 2000, 'paket seçimi');
    assert.equal(w.$('quick-pack').value, 'p:' + exported.pack);
    w.click(w.$('btn-back'));

    // Dil değişimi: arayüz ve sorular İngilizceye geçer
    w.click(w.$('btn-settings'));
    await waitFor(() => w.visible('s-settings'));
    const sel = w.$('set-lang'); sel.value = 'en'; sel.dispatchEvent({ type: 'change', target: sel });
    await waitFor(() => /Settings/.test(w.$('s-settings').textContent), 3000, 'İngilizce ayarlar');
    w.click(w.$('btn-back'));
    await waitFor(() => /Quiz Race/.test(w.document.querySelector('.hero h1').textContent));
    w.click(w.document.querySelector('[data-mode="quick"]'));
    const qp = w.$('quick-pack'); qp.value = 'core'; qp.dispatchEvent({ type: 'change' });
    await waitFor(() => w.$('quick-pack').value === 'core');
    w.click(w.$('quick-go'));
    await waitFor(() => [...w.document.querySelectorAll('#answers .ans')].some((b) => !b.disabled), 4000);
    assert.match(w.$('q-cat').textContent, /Science|History|Geography|Nature|Arts|Technology|Sports|Maths/);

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
    // "Herkes soru getirsin": iki sekme de paket yapar, sorularını katar; kendi sorusunda o turu izler
    const importPack = async (w, tag) => {
      w.click(w.document.querySelector('#c-editor') || w.document.querySelector('[data-mode="editor"]'));
      await waitFor(() => w.visible('s-editor') && w.$('ed-import'));
      w.click(w.$('ed-import'));
      await waitFor(() => w.$('io-in'));
      w.$('io-in').type_(JSON.stringify({ pack: tag, name: tag, questions: Array.from({ length: 4 }, (_, i) => ({ id: 'q' + i, q: `${tag} soru ${i}?`, choices: ['a', 'b', 'c', 'd'], answer: i % 4 })) }));
      w.click(w.$('io-go'));
      await waitFor(() => w.$('ed-add'));
      w.click(w.$('btn-back')); // paket -> liste
      w.click(w.$('btn-back')); // liste -> oda
      await waitFor(() => w.visible('s-room'), 2000, tag + ' odaya döner');
    };
    const src = A.$('m-src'); src.value = 'players'; src.dispatchEvent({ type: 'change' });
    await waitFor(() => B.$('c-editor') && A.$('c-editor'), 4000, 'katkı paneli');
    assert.ok(A.$('room-start').disabled, 'soru yokken başlamaz');
    await importPack(A, 'aaa'); await importPack(B, 'bbb');
    for (const w of [A, B]) { await waitFor(() => w.$('c-add')); w.click(w.$('c-add')); }
    await waitFor(() => /Odada toplam 8 soru/.test(A.$('s-room').textContent) && !A.$('room-start').disabled, 4000, 'sekiz soru katıldı');
    A.click(A.$('room-start'));
    await waitFor(() => A.visible('s-play') && B.visible('s-play'), 4000, 'oyuncu soruları maçı');
    let authorRounds = 0; let prevText = '';
    for (let q = 0; q < 5; q++) {
      await waitFor(() => A.document.querySelector('#q-by:not([hidden])') && A.$('q-text').textContent !== prevText && A.$('q-text').textContent === B.$('q-text').textContent && A.$('ready').hidden && B.$('ready').hidden, 5000, 'soru ' + (q + 1));
      prevText = A.$('q-text').textContent;
      const mineA = /aaa/.test(A.$('q-text').textContent);
      const [author, other] = mineA ? [A, B] : [B, A];
      await waitFor(() => [...other.document.querySelectorAll('#answers .ans')].some((b) => !b.disabled), 5000, 'diğer oyuncu cevaplayabilir');
      assert.ok([...author.document.querySelectorAll('#answers .ans')].every((b) => b.disabled), 'yazar cevaplayamaz');
      assert.match(author.$('reveal').textContent, /Bu soru senin|your question/);
      authorRounds++;
      other.click([...other.document.querySelectorAll('#answers .ans')].find((b) => !b.disabled));
      await waitFor(() => author.document.querySelector('#answers .ans.right') && other.document.querySelector('#answers .ans.right'), 5000, 'açıklama');
      assert.match(author.$('reveal').textContent, /Senin sorun|Your question/);
    }
    assert.equal(authorRounds, 5);
    await waitFor(() => A.visible('s-podium') && B.visible('s-podium'), 6000, 'kürsü 2');
    // kullanılan sorular odadan kalktı
    assert.equal(Object.keys(A.win.CaYaGame.rooms.state).filter((k) => /\.qs$/.test(k)).length, 0);
    A.click(A.$('pod-again'));
    await waitFor(() => A.visible('s-room') && B.visible('s-room'), 4000, 'rövanş lobisi 2');

    // B ayrılır, A tek kalır
    B.click(B.$('room-leave'));
    await waitFor(() => B.visible('s-home'));
    assert.deepEqual(A.errors.map(String), []);
    assert.deepEqual(B.errors.map(String), []);
    assert.deepEqual(rejections.map(String), []);
  } finally { A.close(); B.close(); }
});

test('çok oyunculu: sayfadan çıkıp geri gelen oyuncu aynı oyuncu olarak kaldığı yerden oynar', { skip, timeout: 120000 }, async () => {
  const sess = new Map(); // aynı sekmenin oturum deposu: yeniden yüklenen sayfa aynı oyuncu kimliğini alır
  const A = open({ fast: true, lang: 'tr-TR' });
  let B = open({ fast: true, lang: 'tr-TR', sharedSession: sess });
  let B2 = null;
  try {
    await waitFor(() => A.visible('s-home') && B.visible('s-home'), 8000, 'iki sekme açılır');
    A.click(A.document.querySelector('[data-mode="online"]'));
    await waitFor(() => A.visible('s-room'), 4000, 'A odada');
    B.click(B.document.querySelector('[data-mode="online"]'));
    await waitFor(() => A.document.querySelectorAll('.plist li').length === 2 && !A.$('room-start').disabled, 6000, 'A iki oyuncuyu görür');
    // Kendisi dışındaki her oyuncunun yanında "Bildir" var
    assert.equal(A.document.querySelectorAll('.plist [data-report]').length, 1);
    const bId = B.win.CaYaGame.rooms.me;
    assert.equal(A.document.querySelector('.plist [data-report]').dataset.report, bId);
    const reported = []; const realReport = A.win.CaYaGame.rooms.report;
    A.win.CaYaGame.rooms.report = (id, note) => { reported.push(id); return realReport(id, note); };
    A.click(A.document.querySelector('.plist [data-report]'));
    assert.deepEqual(reported, [bId], 'Bildir, sitenin bildirim penceresini o oyuncu için açar');
    A.click(A.document.querySelector('[data-seg="m-count"] [data-v="5"]'));
    await waitFor(() => /5 soru/.test(B.$('s-room').textContent), 4000, 'ayar B\'ye geçer');
    A.click(A.$('room-start'));
    await waitFor(() => A.visible('s-play') && B.visible('s-play'), 4000, 'iki sekme oyunda');
    const seats = () => A.win.CaYaGame.rooms.state.match.seats;
    // 1. soru: ikisi de cevaplar
    for (const w of [A, B]) await waitFor(() => [...w.document.querySelectorAll('#answers .ans')].some((b) => !b.disabled), 5000, 'soru 1');
    A.click([...A.document.querySelectorAll('#answers .ans')].find((b) => !b.disabled));
    B.click([...B.document.querySelectorAll('#answers .ans')].find((b) => !b.disabled));
    await waitFor(() => A.document.querySelector('#answers .ans.right') && B.document.querySelector('#answers .ans.right'), 5000, 'açıklama 1');
    await waitFor(() => A.win.CaYaGame.rooms.state.match.idx === 1 && A.win.CaYaGame.rooms.state.match.phase === 'question', 5000, '2. soru açıldı');
    const before = JSON.parse(JSON.stringify(seats()[bId]));
    // B sayfadan çıkar (sekme kapanır) ve hemen geri gelir: yeni sayfa, yeni bağlantı, aynı oturum
    B.close(); B = null;
    B2 = open({ fast: true, lang: 'tr-TR', sharedSession: sess });
    await waitFor(() => B2.visible('s-home'), 8000, 'B geri geldi');
    B2.click(B2.document.querySelector('[data-mode="online"]'));
    await waitFor(() => B2.visible('s-play'), 5000, 'B doğrudan süren maça döner');
    assert.equal(B2.win.CaYaGame.rooms.me, bId, 'aynı oyuncu kimliği');
    assert.equal(Object.keys(seats()).length, 2, 'yeni koltuk açılmadı');
    assert.equal(seats()[bId].score, before.score, 'puanı korunur');
    assert.equal(seats()[bId].correct, before.correct, 'doğru sayısı korunur');
    // Geri gelen oyuncu açık soruyu cevaplayabilir ve maç sürer
    let prev = '';
    for (let q = 1; q < 5; q++) {
      for (const w of [A, B2]) await waitFor(() => w.$('q-text').textContent !== prev && w.$('ready').hidden && [...w.document.querySelectorAll('#answers .ans')].some((b) => !b.disabled), 6000, 'soru ' + (q + 1) + ' ' + (w === A ? 'A' : 'B'));
      prev = A.$('q-text').textContent;
      assert.equal(B2.$('q-text').textContent, prev, 'aynı soru');
      A.click([...A.document.querySelectorAll('#answers .ans')].find((b) => !b.disabled));
      B2.click([...B2.document.querySelectorAll('#answers .ans')].find((b) => !b.disabled));
      await waitFor(() => A.document.querySelector('#answers .ans.right') && B2.document.querySelector('#answers .ans.right'), 5000, 'açıklama ' + (q + 1));
      const res = A.win.CaYaGame.rooms.state.match.results;
      assert.ok(res && res[bId] && res[bId].choice !== null, 'geri gelen oyuncunun cevabı sayıldı');
    }
    await waitFor(() => A.visible('s-podium') && B2.visible('s-podium'), 6000, 'kürsü');
    assert.ok(seats()[bId].score >= before.score, 'puan sıfırlanmadı');
    assert.equal(B2.document.querySelectorAll('#s-podium li').length >= 2 || /2/.test(B2.$('s-podium').textContent), true);
    assert.deepEqual(A.errors.map(String), []);
    assert.deepEqual(B2.errors.map(String), []);
    assert.deepEqual(rejections.map(String), []);
  } finally { A.close(); if (B) B.close(); if (B2) B2.close(); }
});
