/*
 * Bilgi Yarışı: arayüz ve oyun akışı. Kurallar js/engine.js'te, sesler js/audio.js'te, çizimler js/art.js ve js/fx.js'te.
 * Tek oyunculu kipler: kariyer, hızlı oyun, hayatta kalma, günün sorusu. Çok oyunculu: CaYaGame odası, host yetkili.
 */
(async function () {
  'use strict';
  var G = window.CaYaGame, E = window.QuizEngine, A = window.QuizAudio, ART = window.QuizArt, FX = window.QuizFx;
  var $ = function (id) { return document.getElementById(id); };
  var esc = ART.escape;
  var QLANGS = ['tr', 'en'];
  var DEFAULT_AVATAR = 'assets/avatar.png';
  var MOTION_MQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false, addEventListener: function () {} };

  FX.init();
  var MARK = '<svg class="wordmark" viewBox="0 0 287.34 36.78" role="img" aria-label="CaYaDev"><g class="wm-red"><polygon points="47.33 0 34.18 8.71 8.62 8.71 8.62 29.55 34.07 29.55 47.33 36.7 0 36.7 0 0 47.33 0"/><polygon points="133.16 .05 115.25 21.85 112.95 36.78 107.85 36.78 104.27 21.85 83.58 .05 90.78 .05 109.93 16.85 125.95 .05 133.16 .05"/><path d="M84.34,18.89l-1.61-4.21L77.14,0h-19.22l-3.9,15.61-1.11,4.43-4.17,16.65h4.94l6.86-13.08,6.16,2.88h4.22l6.17-3.5,9.1,13.7h4.94l-6.79-17.81ZM68.81,20.5l-5.65-1.87,4.87-9.3,5.97,8.99-5.19,2.17Z"/><path d="M165.49,18.89l-1.61-4.21L158.29,0h-19.22l-3.9,15.61-1.11,4.43-4.17,16.65h4.94l6.86-13.08,6.16,2.88h4.22l6.17-3.5,9.1,13.7h4.94l-6.79-17.81ZM149.96,20.5l-5.65-1.87,4.87-9.3,5.97,8.99-5.19,2.17Z"/></g><g class="wm-ink"><path d="M246.93,0l21.5,22.56,13.19-21.51L287.34,0l-17.23,36.69h-3.35L241.21,0h5.72Z"/><path d="M184.93,32.42l15.99-15.72-22.52-12.42L177.15,0l33.84,15.45v2.51l-24.77,18.74-1.3-4.28Z"/><polygon points="174.93 0 166.64 0 178.65 36.78 184.39 36.7 174.93 0"/><polygon points="243.91 36.7 227.66 36.7 221.91 36.78 209.91 0 218.19 0 218.19 .01 239.17 0 237.85 3.22 219.83 6.36 222.09 15.13 237.15 15.13 237.38 19.11 223.73 21.48 226.04 30.41 241.59 33.12 243.91 36.7"/></g></svg>';
  var scene = null; // canvas yoksa düz zemin kalır
  await G.init({ languages: { default: 'tr', supported: ['tr', 'en'], files: 'locales/{lang}.json' } });
  var t = function (k, v) { return G.t(k, v); };
  var num = function (n) { return G.i18n.number(n); };

  // ================================================================= profil (kayıt)
  function defaultProfile() {
    return {
      v: 1, xp: 0, career: {}, ach: {}, recent: [],
      stats: { games: 0, answered: 0, correct: 0, bestCombo: 0, survivalBest: 0, onlineWins: 0, byCat: {} },
      daily: { last: null, streak: 0, results: {} },
      prefs: { sound: true, volume: 0.7, motion: 'system', quick: { cats: null, diff: 'mixed', count: 10, time: 15, jokers: true, pack: 'core' }, room: null },
    };
  }
  function mergeProfile(base, saved) {
    if (!saved || typeof saved !== 'object') return base;
    Object.keys(saved).forEach(function (k) {
      if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && saved[k] && typeof saved[k] === 'object' && !Array.isArray(saved[k])) base[k] = mergeProfile(base[k], saved[k]);
      else if (saved[k] !== undefined) base[k] = saved[k];
    });
    return base;
  }
  var P = defaultProfile();
  try { var loaded = await G.save.load('profile'); if (loaded && loaded.data) P = mergeProfile(defaultProfile(), loaded.data); } catch (e) { /* ilk açılış */ }
  var saveTimer = 0;
  function saveProfile(now) {
    clearTimeout(saveTimer);
    var go = function () { G.save.store('profile', P).catch(function () {}); };
    if (now) go(); else saveTimer = setTimeout(go, 400);
  }

  // ================================================================= ses ve hareket
  A.setMuted(!P.prefs.sound); A.setVolume(P.prefs.volume);
  function applyMotion() { document.documentElement.classList.toggle('motion-ok', P.prefs.motion === 'off'); FX.setReduced(P.prefs.motion === 'on' || (P.prefs.motion === 'system' && MOTION_MQ.matches)); }
  applyMotion();
  try { if (window.QuizScene) scene = window.QuizScene.create($('scene'), function () { return FX.reduced; }); } catch (e) { scene = null; }
  if (MOTION_MQ.addEventListener) MOTION_MQ.addEventListener('change', applyMotion);
  document.addEventListener('pointerdown', function once() { A.unlock(); document.removeEventListener('pointerdown', once); });
  G.on('pause', function () { FX.setPaused(true); if (play && play.kind === 'solo') timerPause(true); });
  G.on('resume', function () { FX.setPaused(false); if (play && play.kind === 'solo') timerPause(false); });

  // ================================================================= soru bankaları
  var coreBank = E.createBank([]); var fullBank = E.createBank([]);
  var bankLang = null;
  /*
   * Oyuncunun kendi soru paketleri. Girişli oyuncuda bulut kayıtta ('packs' yuvası), misafirde tarayıcıda durur.
   * Paket: { id, name, lang, questions: [{ id, cat, diff, q, choices[4], answer, fact? }], updated }
   */
  var PACKS = [];
  var PACKS_MAX_BYTES = 240000; // bulut kayıt yuvası 256 KB
  var MAX_PACKS = 20, MAX_PER_PACK = 200;
  function userPacks() { return PACKS; }
  function packById(id) { return PACKS.filter(function (p) { return p.id === id; })[0] || null; }
  function cleanPacks(list) {
    return (Array.isArray(list) ? list : []).slice(0, MAX_PACKS).map(function (p) {
      var r = E.validatePack({ pack: p && p.id, questions: (p && p.questions) || [] });
      return { id: r.pack.id, name: String((p && p.name) || r.pack.id).slice(0, 60), lang: ['tr', 'en'].indexOf(p && p.lang) >= 0 ? p.lang : '', questions: r.questions.slice(0, MAX_PER_PACK).map(stripPack), updated: (p && p.updated) || 0 };
    });
  }
  function stripPack(q) { var o = Object.assign({}, q); delete o.pack; return o; }
  async function loadPacks() {
    try { var s = await G.save.load('packs'); if (s && s.data && Array.isArray(s.data.packs)) PACKS = cleanPacks(s.data.packs); } catch (e) { /* yok */ }
  }
  function packsBytes(list) { return E.byteLen(JSON.stringify({ v: 1, packs: list })); }
  function savePacks() {
    if (packsBytes(PACKS) > PACKS_MAX_BYTES) { toast(t('editor.full'), 'bad'); return false; }
    G.save.store('packs', { v: 1, packs: PACKS }).catch(function () { toast(t('editor.saveFail'), 'bad'); });
    rebuildFull();
    return true;
  }
  /** Paket sorularının bankadaki kimliği: başka paketlerle ve temel paketle çakışmasın diye paket adıyla. */
  function packQuestions(p) { return (p.questions || []).map(function (q) { return Object.assign({}, q, { id: ('u-' + p.id + '-' + q.id).slice(0, 60), pack: p.id }); }); }
  function packBank(id) { var p = packById(id); return E.createBank(p ? packQuestions(p) : []); }
  async function loadBanks(lang) {
    var ql = QLANGS.indexOf(lang) >= 0 ? lang : 'en';
    if (bankLang === ql && coreBank.size) return;
    var manifest = await fetch('data/packs.json').then(function (r) { if (!r.ok) throw new Error('packs'); return r.json(); });
    var core = E.createBank([]);
    for (var i = 0; i < manifest.packs.length; i++) {
      var p = manifest.packs[i]; var file = (p.files && (p.files[ql] || p.files.en)) || null;
      if (!file) continue;
      var json = await fetch(file).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
      if (!json) continue;
      var res = E.validatePack(json, { lang: ql, pack: p.id });
      if (res.errors.length) console.warn('[Bilgi Yarışı] ' + p.id + ':', res.errors.slice(0, 5));
      core.add(res.questions);
    }
    if (!core.size) throw new Error('empty');
    coreBank = core; bankLang = ql; rebuildFull();
    if (scene) scene.set(core.all());
  }
  function rebuildFull() {
    fullBank = E.createBank(coreBank.all());
    PACKS.forEach(function (p) { fullBank.add(packQuestions(p)); });
  }
  function bankFor(pack) {
    if (pack === 'all') return fullBank;
    if (/^p:/.test(String(pack))) { var b = packBank(pack.slice(2)); if (b.size) return b; }
    return coreBank;
  }
  function packOptions(withCore, withPlayers) {
    var o = [];
    if (withCore) { o.push(['core', t('quick.packCore')]); if (PACKS.length) o.push(['all', t('quick.packAll')]); }
    PACKS.forEach(function (p) { if (p.questions.length) o.push(['p:' + p.id, t('quick.packOne', { name: p.name, n: p.questions.length })]); });
    if (withPlayers) o.push(['players', t('room.srcPlayers')]);
    return o;
  }
  function selectField(id, label, options, current, disabled) {
    return '<label class="field"><span class="field-label">' + esc(label) + '</span><select id="' + id + '"' + (disabled ? ' disabled' : '') + '>' +
      options.map(function (o) { return '<option value="' + esc(String(o[0])) + '"' + (String(o[0]) === String(current) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>';
  }

  // ================================================================= ekranlar
  var screen = 'loading';
  var SCREENS = ['loading', 'home', 'career', 'quick', 'play', 'result', 'board', 'stats', 'settings', 'room', 'podium', 'editor'];
  var RENDER = {};
  function show(name, opts) {
    screen = name;
    SCREENS.forEach(function (s) { var el = $('s-' + s); if (el) el.hidden = s !== name; });
    document.body.dataset.screen = name;
    if (scene) scene.show(name !== 'play' && name !== 'podium');
    if (RENDER[name]) RENDER[name](opts || {});
    var focusTarget = $('s-' + name).querySelector('[data-autofocus]');
    if (focusTarget && !opts?.noFocus) focusTarget.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: FX.reduced ? 'auto' : 'smooth' });
  }
  function rerender() { if (RENDER[screen] && screen !== 'play') RENDER[screen]({ noFocus: true }); }

  $('btn-back').innerHTML = ART.icon('back', 22);
  $('btn-settings').innerHTML = ART.icon('settings', 22);
  function renderSoundBtn() { $('btn-sound').innerHTML = ART.icon(A.muted ? 'mute' : 'sound', 22); $('btn-sound').setAttribute('aria-label', t('settings.sound') + ': ' + t(A.muted ? 'off' : 'on')); }
  renderSoundBtn();
  $('btn-sound').addEventListener('click', function () { P.prefs.sound = A.muted; A.setMuted(!P.prefs.sound); renderSoundBtn(); A.play('tap'); saveProfile(); if (screen === 'settings') rerender(); });
  $('btn-settings').addEventListener('click', function () { if (screen === 'play' || screen === 'room' || screen === 'podium') return; A.play('tap'); show('settings'); });
  $('btn-back').addEventListener('click', goBack);
  $('screens').addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-back]'); if (b) goBack(); });
  /** Alt ekranların başı: geri düğmesi, başlık ve sağda kısa bilgi. */
  function head(title, info) { return '<div class="colhead"><button type="button" class="icon-btn" data-back aria-label="' + esc(t('back')) + '">' + ART.icon('back', 22) + '</button><h2>' + esc(title) + '</h2>' + (info ? '<span class="info">' + info + '</span>' : '') + '</div>'; }
  function wrap(html, cls) { return '<div class="split ' + (cls === undefined ? 'plain' : cls) + '"><div class="pane">' + html + '</div></div>'; }
  function goBack() {
    A.play('tap');
    if (screen === 'play') {
      if (play && play.kind === 'mp') return confirmBox(t('room.leave') + '?', function () { leaveRoom(); });
      return confirmBox(t('quitConfirm'), function () { endPlay(); show('home'); });
    }
    if (screen === 'room' || screen === 'podium') return confirmBox(t('room.leave') + '?', function () { leaveRoom(); });
    if (screen === 'editor') return edBack();
    if (screen === 'result' && lastResult && lastResult.mode === 'career') return show('career');
    show('home');
  }
  function syncChrome() {
    document.documentElement.lang = G.i18n.lang; document.title = t('title');
    $('btn-back').setAttribute('aria-label', t('back'));
    $('btn-settings').setAttribute('aria-label', t('settings.title'));
    renderSoundBtn();
  }

  // ---------------------------------------------------------------- küçük yardımcılar
  function toast(text, kind) {
    var el = document.createElement('div'); el.className = 'toast ' + (kind || ''); el.textContent = text;
    $('toasts').appendChild(el);
    setTimeout(function () { el.classList.add('out'); setTimeout(function () { el.remove(); }, 400); }, 2600);
  }
  function confirmBox(text, yes) {
    $('modal-text').textContent = text; $('modal-yes').textContent = t('yes'); $('modal-no').textContent = t('no');
    $('modal').hidden = false; $('modal-no').focus();
    var close = function () { $('modal').hidden = true; $('modal-yes').onclick = null; $('modal-no').onclick = null; };
    $('modal-yes').onclick = function () { close(); yes(); };
    $('modal-no').onclick = close;
  }
  function catName(c) { return G.i18n.has('cat.' + c) ? t('cat.' + c) : (c || t('cat.mixed')); }
  function diffName(d) { return t('diff.' + d); }
  function avatarOf(p) { return (p && p.avatar) || ART.initialsAvatar(p && p.name || '?', p && p.id); }
  function myAvatar() { return G.player.avatarOr(G.player.name ? ART.initialsAvatar(G.player.name, G.player.id) : DEFAULT_AVATAR); }
  function myName() { return G.player.name || t('you'); }
  function accuracy() { return P.stats.answered ? Math.round(100 * P.stats.correct / P.stats.answered) : 0; }
  function seg(name, options, current, label) {
    return '<div class="field"><span class="field-label">' + esc(label) + '</span><div class="seg" role="radiogroup" data-seg="' + name + '">' +
      options.map(function (o) { return '<button type="button" role="radio" aria-checked="' + (String(o[0]) === String(current)) + '" data-v="' + esc(String(o[0])) + '">' + esc(o[1]) + '</button>'; }).join('') + '</div></div>';
  }
  function bindSeg(root, name, fn) {
    var el = root.querySelector('[data-seg="' + name + '"]'); if (!el) return;
    el.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      A.play('tap');
      el.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-checked', String(x === b)); });
      var v = b.dataset.v; fn(/^\d+$/.test(v) ? Number(v) : v);
    });
  }
  function catChips(selected, disabled) {
    var all = !selected || !selected.length;
    return '<div class="chips" data-cats>' +
      '<button type="button" class="chip all" aria-pressed="' + all + '"' + (disabled ? ' disabled' : '') + ' data-c="*">' + esc(t('cat.all')) + '</button>' +
      E.CATEGORIES.map(function (c) {
        var on = !all && selected.indexOf(c) >= 0;
        return '<button type="button" class="chip" aria-pressed="' + on + '"' + (disabled ? ' disabled' : '') + ' data-c="' + c + '">' + ART.catIcon(c, 16) + esc(catName(c)) + '</button>';
      }).join('') + '</div>';
  }
  function bindChips(root, getSel, setSel) {
    var box = root.querySelector('[data-cats]'); if (!box) return;
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || b.disabled) return;
      A.play('tap');
      var c = b.dataset.c; var sel = (getSel() || []).slice();
      if (c === '*') sel = null;
      else { var i = sel.indexOf(c); if (i >= 0) sel.splice(i, 1); else sel.push(c); if (!sel.length || sel.length === E.CATEGORIES.length) sel = null; }
      setSel(sel);
    });
  }

  // ================================================================= ANA SAYFA
  RENDER.home = function () {
    var lv = E.levelFromXp(P.xp); var stars = E.careerStars(P.career);
    var today = E.dayKey(); var dailyDone = P.daily.results[today];
    var el = $('s-home');
    var langs = G.i18n.languages.map(function (l) { return '<option value="' + l + '"' + (l === G.i18n.lang ? ' selected' : '') + '>' + esc(G.i18n.name(l)) + '</option>'; }).join('');
    el.innerHTML = wrap(
      '<header class="brandrow"><img src="assets/icon.png" alt="" width="40" height="40">' + MARK + '<select id="lang" class="lang" aria-label="' + esc(t('settings.language')) + '">' + langs + '</select></header>' +
      '<div class="hero"><h1>' + esc(t('title')) + '</h1><p class="tagline">' + esc(t('tagline')) + '</p></div>' +
      '<div class="actions-row"><button type="button" class="tile btn primary big" data-mode="career">' + esc(t('play.go')) + '</button><button type="button" class="tile btn big" data-mode="online">' + esc(t('mode.online')) + '</button>' +
        '<small class="hint">' + esc(t('mode.career') + ', ' + t('career.stars', { n: stars, max: 36 })) + '</small></div>' +
      '<nav class="rows-nav">' +
        tile('daily', t('mode.daily'), dailyDone ? t('points', { n: dailyDone.score }) : t('mode.dailyDesc'), dailyDone) +
        tile('quick', t('mode.quick'), t('mode.quickDesc')) +
        tile('survival', t('mode.survival'), P.stats.survivalBest ? t('board.yourBest', { n: P.stats.survivalBest }) : t('mode.survivalDesc')) +
        tile('editor', t('mode.editor'), PACKS.length ? t('editor.packsN', { n: PACKS.length }) : t('mode.editorDesc')) +
      '</nav>' +
      '<div class="linksrow"><button type="button" class="textlink" data-go="board">' + esc(t('mode.board')) + '</button><button type="button" class="textlink" data-go="stats">' + esc(t('mode.stats')) + '</button></div>' +
      '<div class="me" style="--p:' + lv.progress.toFixed(3) + '"><img class="avatar" src="' + esc(myAvatar()) + '" alt="" width="44" height="44"><div class="me-main"><b>' + esc(myName()) + '</b>' +
        '<small title="' + esc(t('profile.xp', { xp: lv.xp, next: lv.to })) + '">' + esc(t('rank.' + E.rankFor(lv.level)) + ', ' + t('profile.level', { n: lv.level })) + (P.stats.answered ? ' · ' + esc(t('profile.summary', { correct: P.stats.correct, acc: accuracy() })) : '') + '</small>' +
        (G.player.signedIn || G.env !== 'hub' ? '' : '<a href="#" class="link" id="sign-in">' + esc(t('signIn')) + '</a>') + '</div></div>', '');
    $('lang').addEventListener('change', function () { G.i18n.set($('lang').value); });
    el.querySelectorAll('[data-mode]').forEach(function (b) { b.addEventListener('click', function () { A.play('tap'); openMode(b.dataset.mode); }); });
    el.querySelectorAll('[data-go]').forEach(function (b) { b.addEventListener('click', function () { A.play('tap'); show(b.dataset.go); }); });
    var si = $('sign-in'); if (si) si.addEventListener('click', function (e) { e.preventDefault(); G.ui.signIn(); });
  };
  function tile(mode, name, meta, done) {
    return '<button type="button" class="tile' + (done ? ' done' : '') + '" data-mode="' + mode + '"><b>' + esc(name) + '</b><small>' + esc(meta) + (done ? ART.icon('check', 16) : '') + '</small></button>';
  }
  function openMode(mode) {
    if (mode === 'career') return show('career');
    if (mode === 'quick') return show('quick');
    if (mode === 'survival') return startSurvival();
    if (mode === 'daily') { if (P.daily.results[E.dayKey()]) return toast(t('mode.dailyDone', { score: P.daily.results[E.dayKey()].score })); return startDaily(); }
    if (mode === 'online') return openOnline();
    if (mode === 'editor') { ed.view = 'list'; return show('editor'); }
  }

  // ================================================================= KARİYER
  var selectedStage = null;
  RENDER.career = function () {
    var el = $('s-career');
    var stars = E.careerStars(P.career);
    if (selectedStage === null) { selectedStage = 0; E.CAREER.forEach(function (c, i) { if (E.careerUnlocked(P.career, i)) selectedStage = i; }); }
    var nodes = E.CAREER.map(function (c, i) {
      var open = E.careerUnlocked(P.career, i); var st = P.career[c.id] ? P.career[c.id].stars : 0;
      return '<button type="button" class="node' + (open ? '' : ' locked') + (i === selectedStage ? ' sel' : '') + '" data-i="' + i + '" aria-label="' + esc(t('career.stage', { n: i + 1 }) + ': ' + t('career.names.' + c.id)) + '">' +
        '<span class="node-n">' + (i + 1) + '</span><span class="node-stars">' + (open ? starRow(st, 14) : ART.icon('lock', 15)) + '</span></button>';
    }).join('');
    el.innerHTML = wrap(head(t('career.title'), ART.icon('star', 16, 'gold') + esc(t('career.stars', { n: stars, max: 36 }))) + '<div class="map">' + nodes + '</div><div class="stage-panel" id="stage-panel"></div>');
    el.querySelectorAll('.node').forEach(function (b) { b.addEventListener('click', function () { A.play('tap'); selectedStage = Number(b.dataset.i); RENDER.career(); var sp = $('stage-panel'); if (sp) sp.scrollIntoView({ block: 'nearest', behavior: FX.reduced ? 'auto' : 'smooth' }); }); });
    renderStagePanel();
  };
  function starRow(n, size) { return [0, 1, 2].map(function (k) { return '<i class="' + (k < n ? 'on' : '') + '">' + ART.icon('star', size) + '</i>'; }).join(''); }
  function renderStagePanel() {
    var i = selectedStage; var c = E.CAREER[i]; var open = E.careerUnlocked(P.career, i); var pr = P.career[c.id];
    var cats = c.cats || E.CATEGORIES;
    $('stage-panel').innerHTML =
      '<div><h3>' + esc(t('career.names.' + c.id)) + '</h3><p class="muted">' + esc((c.boss ? t('career.boss') + ' · ' : '') + diffName(c.diff) + ' · ' + t('questionsN', { n: 10 }) + ' · ' + t('seconds', { n: c.time }) + (pr ? ' · ' + t('career.best', { score: pr.best || 0 }) : '')) + '</p></div>' +
      '<p class="sp-cats">' + (c.cats ? cats.map(function (k) { return '<span>' + ART.catIcon(k, 18) + esc(catName(k)) + '</span>'; }).join('') : '<span>' + esc(t('cat.all')) + '</span>') + '</p>' +
      (open ? '<div class="actions-row"><button type="button" class="btn primary big" id="stage-go" data-autofocus>' + esc(t('start')) + '</button></div>' : '<p class="locked-note">' + ART.icon('lock', 16) + esc(t('career.locked')) + '</p>') +
      '<p class="hint">' + esc(t('career.rule')) + '</p>';
    var go = $('stage-go'); if (go) go.addEventListener('click', function () { startCareer(i); });
  }
  // ================================================================= HIZLI OYUN AYARLARI
  RENDER.quick = function () {
    var Q = P.prefs.quick; var el = $('s-quick');
    var hasPacks = PACKS.length > 0;
    if (Q.pack !== 'core' && Q.pack !== 'all' && !(/^p:/.test(Q.pack) && packById(Q.pack.slice(2)))) Q.pack = 'core';
    if (!hasPacks) Q.pack = 'core';
    var avail = bankFor(Q.pack).all().filter(function (q) { return (!Q.cats || Q.cats.indexOf(q.cat) >= 0) && (typeof Q.diff !== 'number' || q.diff === Q.diff); }).length;
    el.innerHTML =
      wrap(head(t('quick.title')) +
        '<div class="field"><span class="field-label">' + esc(t('quick.categories')) + '</span>' + catChips(Q.cats) + '</div>' +
        seg('diff', [['mixed', t('diff.mixed')], [1, t('diff.1')], [2, t('diff.2')], [3, t('diff.3')], ['ramp', t('diff.ramp')]], Q.diff, t('diff.label')) +
        seg('count', [[5, '5'], [10, '10'], [15, '15'], [20, '20']], Q.count, t('quick.count')) +
        seg('time', [[10, t('seconds', { n: 10 })], [15, t('seconds', { n: 15 })], [20, t('seconds', { n: 20 })], [30, t('seconds', { n: 30 })]], Q.time, t('quick.time')) +
        seg('jokers', [[1, t('on')], [0, t('off')]], Q.jokers ? 1 : 0, t('quick.jokers')) +
        (hasPacks ? selectField('quick-pack', t('quick.pack'), packOptions(true, false), Q.pack) : '') +
        '<div class="actions-row stick"><button type="button" class="btn primary big" id="quick-go" data-autofocus' + (avail ? '' : ' disabled') + '>' + esc(t('start')) + '</button><span class="muted small">' + esc(t('quick.available', { n: avail })) + '</span></div>', 'plain mid');
    bindChips(el, function () { return Q.cats; }, function (s) { Q.cats = s; saveProfile(); RENDER.quick({ noFocus: true }); });
    bindSeg(el, 'diff', function (v) { Q.diff = v; saveProfile(); RENDER.quick({ noFocus: true }); });
    bindSeg(el, 'count', function (v) { Q.count = v; saveProfile(); });
    bindSeg(el, 'time', function (v) { Q.time = v; saveProfile(); });
    bindSeg(el, 'jokers', function (v) { Q.jokers = Boolean(v); saveProfile(); });
    var qp = $('quick-pack'); if (qp) qp.addEventListener('change', function () { Q.pack = qp.value; saveProfile(); RENDER.quick({ noFocus: true }); });
    $('quick-go').addEventListener('click', startQuick);
  };

  // ================================================================= OYUN BAŞLATMA (tek oyunculu)
  function avoidMap() { var m = {}; P.recent.forEach(function (id) { m[id] = true; }); return m; }
  function startCareer(i) {
    var c = E.CAREER[i];
    var qids = E.pickQuestions(coreBank, { cats: c.cats, diff: c.diff, count: 10, seed: Date.now(), avoid: avoidMap() });
    startSolo({ mode: 'career', stage: i, qids: qids, timeSec: c.time, jokers: E.JOKERS, bank: coreBank });
  }
  function startQuick() {
    var Q = P.prefs.quick; var bank = bankFor(Q.pack);
    var qids = E.pickQuestions(bank, { cats: Q.cats, diff: Q.diff, count: Q.count, seed: Date.now(), avoid: avoidMap() });
    startSolo({ mode: 'quick', qids: qids, timeSec: Q.time, jokers: Q.jokers ? E.JOKERS : [], bank: bank });
  }
  function startSurvival() {
    var seed = Date.now(); var avoid = avoidMap(); var qids = [];
    [[1, 8], [2, 14], [3, 60]].forEach(function (x) {
      var ids = E.pickQuestions(coreBank, { diff: x[0], count: x[1], seed: seed + x[0], avoid: avoid });
      ids.forEach(function (id) { if (qids.indexOf(id) < 0) { qids.push(id); avoid[id] = true; } });
    });
    coreBank.ids().forEach(function (id) { if (qids.indexOf(id) < 0) qids.push(id); }); // bütün sorular bitene kadar sürer
    startSolo({ mode: 'survival', qids: qids, timeSec: 15, lives: 3, jokers: ['fifty', 'shield', 'skip'], bank: coreBank });
  }
  function startDaily() {
    var day = E.dayKey();
    var qids = E.pickQuestions(coreBank, { count: 10, diff: 'ramp', seed: 'daily:' + day });
    startSolo({ mode: 'daily', qids: qids, timeSec: 15, jokers: [], bank: coreBank, seed: 'daily:' + day, day: day });
  }

  // ================================================================= OYUN EKRANI
  var play = null; // { kind: 'solo'|'mp', ... }
  var timer = { raf: 0, start: 0, limit: 0, paused: false, pausedAt: 0, onEnd: null, lastSec: -1 };

  function timerStart(limitMs, onEnd) {
    timerStop();
    timer.start = performance.now(); timer.limit = limitMs; timer.onEnd = onEnd; timer.paused = false; timer.lastSec = -1;
    $('timer').classList.remove('warn', 'off');
    var frame = function () {
      var rem = Math.max(0, timer.limit - timerElapsed());
      var k = rem / timer.limit;
      $('timebar').style.transform = 'scaleX(' + k.toFixed(4) + ')';
      var sec = Math.ceil(rem / 1000);
      if (sec !== timer.lastSec) {
        $('timer-num').textContent = sec; timer.lastSec = sec;
        var warn = rem <= 5000; $('timer').classList.toggle('warn', warn);
        if (warn && sec > 0) A.play('tick', sec <= 3);
      }
      if (rem <= 0) { var fn = timer.onEnd; timerStop(); if (fn) fn(); return; }
      timer.raf = requestAnimationFrame(frame);
    };
    timer.raf = requestAnimationFrame(frame);
  }
  function timerElapsed() { return (timer.paused ? timer.pausedAt : performance.now()) - timer.start; }
  function timerStop() { cancelAnimationFrame(timer.raf); timer.raf = 0; timer.onEnd = null; }
  function timerPause(p) {
    if (!timer.raf && !timer.paused) return;
    if (p && !timer.paused) { timer.paused = true; timer.pausedAt = performance.now(); }
    else if (!p && timer.paused) { timer.start += performance.now() - timer.pausedAt; timer.paused = false; }
  }
  function timerFreeze() { cancelAnimationFrame(timer.raf); timer.raf = 0; timer.onEnd = null; $('timer').classList.add('off'); }

  function readyCountdown(ms, done) {
    var r = $('ready'); var n = FX.reduced ? 1 : 3;
    r.hidden = false; var i = n;
    var step = function () {
      if (!play) { r.hidden = true; return; }
      if (i <= 0) { r.hidden = true; A.play('go'); done(); return; }
      $('ready-num').textContent = i; FX.pop($('ready-num')); A.play('count'); i--;
      setTimeout(step, ms / n);
    };
    step();
  }

  var ANS = [['#2f6fe4', '#1f4fae'], ['#7a45d6', '#5629a3'], ['#c9357f', '#94215a'], ['#0e7c86', '#07565e']];
  /** Soruyu çizer. q: soru, order: ekrandaki sıra (sorudaki indeksler), opts: { hidden: [...], total, n } */
  function renderQuestion(q, order, opts) {
    var color = ART.catColor(q.cat);
    $('qcard').style.setProperty('--cc', color);
    $('q-cat').innerHTML = ART.catIcon(q.cat, 18) + '<span>' + esc(catName(q.cat)) + '</span>';
    $('q-diff').textContent = diffName(q.diff);
    $('q-text').textContent = q.q; $('q-text').style.setProperty('--len', q.q.length);
    FX.pop($('qcard'));
    var hidden = opts.hidden || [];
    $('answers').classList.toggle('long', q.choices.some(function (c) { return c.length > 34; }));
    $('answers').innerHTML = order.map(function (qi, pos) {
      return '<button type="button" class="ans' + (hidden.indexOf(qi) >= 0 ? ' gone' : '') + '" data-i="' + qi + '"' + (hidden.indexOf(qi) >= 0 ? ' disabled' : '') + ' style="--d:' + (pos * 50) + 'ms;--ac:' + ANS[pos][0] + ';--ae:' + ANS[pos][1] + '">' +
        '<span class="key">' + 'ABCD'[pos] + '</span><span class="txt">' + esc(q.choices[qi]) + '</span><span class="dist"></span><span class="mark"></span></button>';
    }).join('');
    $('answers').querySelectorAll('.ans').forEach(function (b) { b.addEventListener('click', function () { onPick(Number(b.dataset.i), b); }); });
    $('reveal').hidden = true; $('reveal').innerHTML = '';
    $('timer').classList.remove('off');
  }
  function setAnswersLocked(lock) { $('answers').querySelectorAll('.ans').forEach(function (b) { b.disabled = lock || b.classList.contains('gone'); }); }
  function markAnswers(answer, chosen) {
    $('answers').querySelectorAll('.ans').forEach(function (b) {
      var i = Number(b.dataset.i);
      b.disabled = true;
      if (i === answer) { b.classList.add('right'); b.querySelector('.mark').innerHTML = ART.icon('check', 22); }
      else if (i === chosen) { b.classList.add('wrong'); b.querySelector('.mark').innerHTML = ART.icon('cross', 22); }
      else b.classList.add('dim');
    });
  }
  function renderHud() {
    var g = play.kind === 'solo' ? play.g : null;
    var score, streak, n, total;
    if (g) { score = g.score; streak = g.streak; n = Math.min(g.idx + 1, g.qids.length); total = play.mode === 'survival' ? null : g.qids.length; }
    else { var seat = mpSeat(); score = seat ? seat.score : 0; streak = seat ? seat.streak : 0; n = play.m.idx + 1; total = play.m.qids.length; }
    $('play-name').textContent = g ? t('mode.' + play.mode) + (play.mode === 'career' ? ', ' + t('career.names.' + E.CAREER[g.stage].id) : '') : t('mode.online');
    $('hud-progress').textContent = t('play.question', { n: total ? t('play.progress', { n: n, total: total }) : n });
    var sEl = $('hud-score'); var prev = Number(sEl.dataset.v || 0);
    FX.countUp(sEl, prev, score, 600, num); sEl.dataset.v = score;
    var cb = $('hud-combo');
    if (streak >= 2) { cb.hidden = false; cb.textContent = t('play.combo', { mult: num(E.comboMultiplier(streak)) }); }
    else cb.hidden = true;
    var lv = $('hud-lives');
    if (g && g.lives !== null) { lv.hidden = false; lv.innerHTML = [0, 1, 2].map(function (i) { return '<i class="' + (i < g.lives ? 'on' : '') + '">' + ART.icon('heart', 18) + '</i>'; }).join(''); lv.setAttribute('aria-label', t('play.lives') + ': ' + g.lives); }
    else lv.hidden = true;
    // ilerleme noktaları
    var dots = $('hud-dots');
    if (g && total && total <= 20) dots.innerHTML = g.qids.map(function (id, i) { var h = g.history[i]; return '<i class="' + (h ? (h.skipped ? 'skip' : h.correct ? 'ok' : 'bad') : i === g.idx ? 'cur' : '') + '"></i>'; }).join('');
    else if (!g) dots.innerHTML = play.m.qids.map(function (id, i) { return '<i class="' + (i < play.m.idx ? 'past' : i === play.m.idx ? 'cur' : '') + '"></i>'; }).join('');
    else dots.innerHTML = '';
  }
  function renderJokers() {
    var box = $('jokers');
    var list = play.kind === 'solo' ? Object.keys(play.g.jokers).filter(function (j) { return play.jokerSet.indexOf(j) >= 0; }) : (play.m.settings.jokers ? E.ONLINE_JOKERS : []);
    if (!list.length) { box.innerHTML = ''; return; }
    box.innerHTML = list.map(function (j) {
      var left, active;
      if (play.kind === 'solo') { left = play.g.jokers[j] > 0; active = Boolean(play.g.active[j]) || (j === 'fifty' && play.fiftyUsedNow); }
      else { var seat = mpSeat(); left = seat && !seat.used[j] && !(play.mpJoker && play.mpJoker !== j && j !== 'fifty') && !(j === 'fifty' && play.fiftyUsedNow); active = play.mpJoker === j || (j === 'fifty' && play.fiftyUsedNow); }
      return '<button type="button" class="joker' + (active ? ' active' : '') + '" data-j="' + j + '"' + (left && !active && !play.locked ? '' : ' disabled') + ' title="' + esc(t('joker.' + j + 'Desc')) + '">' +
        ART.icon(j, 22) + '<span><b>' + esc(t('joker.' + j)) + '</b><small>' + esc(t('joker.' + j + 'Desc')) + '</small></span>' + (active ? '<em>' + esc(t('joker.active')) + '</em>' : left ? '' : '<em>' + esc(t('joker.used')) + '</em>') + '</button>';
    }).join('');
    box.querySelectorAll('.joker').forEach(function (b) { b.addEventListener('click', function () { useJoker(b.dataset.j); }); });
  }

  // ---------------------------------------------------------------- tek oyunculu akış
  function startSolo(cfg) {
    if (!cfg.qids.length) return toast(t('loadFailed'), 'bad');
    endPlay();
    var g = E.newSolo({ mode: cfg.mode, stage: cfg.stage, qids: cfg.qids, timeSec: cfg.timeSec, lives: cfg.lives, jokers: cfg.jokers, seed: cfg.seed });
    play = { kind: 'solo', mode: cfg.mode, g: g, bank: cfg.bank, packAll: cfg.bank === fullBank, jokerSet: cfg.jokers, locked: true, day: cfg.day, usedJoker: false, qStart: 0, nextT: 0 };
    $('live').hidden = true; $('hud-score').dataset.v = 0; $('hud-score').textContent = '0';
    $('keys-hint').hidden = !window.matchMedia || !window.matchMedia('(pointer: fine)').matches;
    show('play');
    soloQuestion(true);
  }
  function soloQuestion(first) {
    var g = play.g;
    if (g.over) return finishSolo();
    var q = play.bank.get(g.qids[g.idx]);
    play.q = q; play.order = E.choiceOrder(g.seed, q.id); play.locked = true; play.fiftyUsedNow = false;
    renderQuestion(q, play.order, {});
    renderHud(); renderJokers(); setAnswersLocked(true);
    $('timer-num').textContent = g.timeSec; $('timebar').style.transform = 'scaleX(1)';
    var go = function () { if (!play || play.g !== g) return; play.locked = false; setAnswersLocked(false); renderJokers(); timerStart(g.timeSec * 1000, function () { onPick(null, null, true); }); };
    if (first) readyCountdown(2100, go); else go();
  }
  function onPick(i, btn, timeout) {
    if (!play || play.locked) return;
    if (play.kind === 'mp') return mpPick(i, btn, timeout);
    play.locked = true;
    var elapsed = timeout ? timer.limit : timerElapsed();
    timerFreeze(); setAnswersLocked(true);
    if (btn) { btn.classList.add('chosen'); A.play('lock'); }
    var g = play.g; var q = play.q;
    var res = E.soloAnswer(g, play.bank, timeout ? null : i, elapsed);
    setTimeout(function () {
      if (!play || play.g !== g) return;
      markAnswers(q.answer, timeout ? null : i);
      if (res.correct) {
        A.play('correct', res.streak); if (res.streak >= 3 && res.streak % 1 === 0) A.play('combo', Math.min(res.streak, 8));
        var target = $('answers').querySelector('.ans.right'); if (target) FX.floatText(target, '+' + num(res.points), 'ok');
      } else {
        A.play(timeout ? 'timeout' : 'wrong'); FX.shake($('qcard'));
        if (res.lifeLost) { A.play('life'); FX.shake($('hud-lives')); }
      }
      renderHud(); renderJokers();
      showReveal({ correct: res.correct, timeout: timeout, points: res.points, speed: res.speed, mult: res.mult, q: q, lifeLost: res.lifeLost, shield: res.shieldUsed, auto: true });
    }, 280);
  }
  function showReveal(r) {
    var el = $('reveal'); var q = r.q;
    var head;
    if (r.authorNote) head = '<div class="verdict"><b>' + esc(r.authorNote) + '</b></div>';
    else if (r.correct) head = '<div class="verdict ok"><b>' + esc(t('play.correct')) + '</b><span class="pts">+' + esc(num(r.points)) + '</span></div>';
    else head = '<div class="verdict bad"><b>' + esc(r.timeout ? t('play.timeUp') : t('play.wrong')) + '</b>' +
      (r.lifeLost ? '<span class="sub">' + ART.icon('heart', 14) + ' ' + esc(t('play.lifeLost')) + '</span>' : '') + (r.shield ? '<span class="sub">' + ART.icon('shield', 14) + ' ' + esc(t('play.shieldSaved')) + '</span>' : '') + '</div>' +
      '<p class="answer-was">' + esc(t('play.answerWas', { answer: q.choices[q.answer] })) + '</p>';
    if (r.authorNote) head += '<p class="answer-was">' + esc(t('play.answerWas', { answer: q.choices[q.answer] })) + '</p>';
    var parts = !r.authorNote && r.correct && r.speed ? '<p class="breakdown">' + esc(t('play.speedBonus', { n: r.speed })) + (r.mult > 1 ? ' · ×' + esc(num(r.mult)) : '') + '</p>' : '';
    var fact = q.fact ? '<p class="fact"><b>' + esc(t('play.didYouKnow')) + '</b> ' + esc(q.fact) + '</p>' : '';
    var next = r.mpNote ? '<p class="muted small" id="next-in">' + esc(r.mpNote) + '</p>' : '<button type="button" class="btn primary" id="btn-next">' + esc(play.g && play.g.over ? t('continue') : t('next')) + '</button>';
    el.innerHTML = '<div class="rv-text">' + head + parts + fact + '</div>' + next;
    el.hidden = false; FX.pop(el);
    if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: FX.reduced ? 'auto' : 'smooth' });
    var nb = $('btn-next');
    if (nb) {
      nb.addEventListener('click', advanceSolo); nb.focus({ preventScroll: true });
      if (r.auto) { clearTimeout(play.nextT); play.nextT = setTimeout(advanceSolo, q.fact ? 7000 : (r.correct ? 1800 : 2600)); }
    }
  }
  function advanceSolo() {
    if (!play || play.kind !== 'solo' || $('reveal').hidden) return;
    clearTimeout(play.nextT); A.play('tap');
    soloQuestion(false);
  }
  function useJoker(j) {
    if (!play || play.locked) return;
    if (play.kind === 'mp') return mpJoker(j);
    var g = play.g;
    if (j === 'skip') {
      if (!g.jokers.skip) return;
      timerFreeze(); play.locked = true; play.usedJoker = true; A.play('joker');
      E.soloSkip(g); toast(t('play.skipped'));
      setTimeout(function () { if (play && play.g === g) soloQuestion(false); }, 350);
      return;
    }
    if (!E.useJoker(g, j)) return;
    play.usedJoker = true; A.play('joker');
    if (j === 'fifty') { play.fiftyUsedNow = true; hideTwo(play.q, g.seed + ':' + play.q.id); }
    if (j === 'time') { timer.limit += 10000; FX.pop($('timer')); }
    renderJokers();
  }
  function hideTwo(q, seed) {
    E.fiftyFifty(q.answer, seed).forEach(function (i) { var b = $('answers').querySelector('.ans[data-i="' + i + '"]'); if (b) { b.classList.add('gone'); b.disabled = true; } });
  }
  function endPlay() {
    timerStop(); $('ready').hidden = true;
    if (play) clearTimeout(play.nextT);
    play = null;
  }

  // ---------------------------------------------------------------- oyun sonu (tek oyunculu)
  var lastResult = null;
  function finishSolo() {
    var p = play; var g = p.g; endPlay();
    var before = E.levelFromXp(P.xp);
    var total = p.mode === 'survival' ? g.answered : g.qids.length;
    var xp = E.xpForGame(g.score, g.correct);
    P.xp += xp;
    var after = E.levelFromXp(P.xp);
    var S = P.stats;
    S.games++; S.answered += g.answered; S.correct += g.correct; S.bestCombo = Math.max(S.bestCombo, g.bestStreak);
    Object.keys(g.byCat).forEach(function (c) { var x = S.byCat[c] = S.byCat[c] || [0, 0]; x[0] += g.byCat[c][0]; x[1] += g.byCat[c][1]; });
    P.recent = P.recent.concat(g.qids.slice(0, g.idx)).slice(-140);
    var res = { mode: p.mode, score: g.score, correct: g.correct, total: total, answered: g.answered, bestStreak: g.bestStreak, fastest: g.fastest, xp: xp, before: before, after: after, history: g.history, bank: p.bank, newAch: [], stage: g.stage };
    if (p.mode === 'career') {
      var c = E.CAREER[g.stage]; var stars = E.starsFor(g.correct, g.qids.length); var prev = P.career[c.id] || { stars: 0, best: 0 };
      res.stars = stars; res.newBest = g.score > (prev.best || 0);
      P.career[c.id] = { stars: Math.max(prev.stars || 0, stars), best: Math.max(prev.best || 0, g.score) };
      res.cleared = stars >= 1;
      if (res.cleared && g.stage >= 4) grant('career-5', res);
      if (res.cleared && g.stage === E.CAREER.length - 1) grant('career-12', res);
      if (E.careerStars(P.career) >= 36) grant('stars-36', res);
      G.scores.submit('career-stars', E.careerStars(P.career)).catch(function () {});
    }
    if (p.mode === 'survival') {
      res.newBest = g.correct > S.survivalBest; S.survivalBest = Math.max(S.survivalBest, g.correct);
      if (g.correct >= 20) grant('survival-20', res);
      G.scores.submit('survival', g.correct).catch(function () {});
    }
    if (p.mode === 'daily') {
      P.daily.streak = E.dailyStreak(P.daily, p.day); P.daily.last = p.day;
      P.daily.results[p.day] = { score: g.score, correct: g.correct };
      var keys = Object.keys(P.daily.results).sort(); while (keys.length > 30) delete P.daily.results[keys.shift()];
      if (P.daily.streak >= 7) grant('daily-7', res);
    }
    commonAchievements(res, g.bestStreak, g.fastest, g.correct, g.qids.length, p.usedJoker);
    G.scores.submit('correct', S.correct).catch(function () {});
    saveProfile(true);
    lastResult = res;
    show('result');
  }
  function commonAchievements(res, bestStreak, fastest, correct, total, usedJoker) {
    grant('first-game', res);
    if (bestStreak >= 5) grant('combo-5', res);
    if (bestStreak >= 10) grant('combo-10', res);
    if (fastest !== null && fastest < 2000) grant('lightning', res);
    if (total >= 10 && correct === total) { grant('perfect', res); if (!usedJoker) grant('no-jokers', res); }
    if (P.stats.correct >= 100) grant('centurion', res);
    if (E.CATEGORIES.every(function (c) { return P.stats.byCat[c] && P.stats.byCat[c][0] >= 10; })) grant('polymath', res);
  }
  function grant(id, res) {
    if (P.ach[id]) return;
    P.ach[id] = Date.now();
    if (res) res.newAch.push(id);
    G.achievements.unlock(id).catch(function () {});
    if (G.env !== 'hub') toast(t('ach.unlocked', { name: t('ach.' + id) }), 'gold');
  }

  RENDER.result = function () {
    var r = lastResult; if (!r) return show('home');
    var el = $('s-result');
    var ratio = r.total ? r.correct / r.total : 0;
    var headline = r.mode === 'career' ? (r.cleared ? (r.stars === 3 ? t('result.perfect') : t('result.stageClear')) : t('result.stageFail'))
      : r.mode === 'survival' ? t('result.survivedN', { n: r.correct })
      : ratio === 1 ? t('result.perfect') : ratio >= 0.8 ? t('result.great') : ratio >= 0.5 ? t('result.good') : t('result.try');
    var nextStage = r.mode === 'career' && r.stage < E.CAREER.length - 1 && E.careerUnlocked(P.career, r.stage + 1);
    el.innerHTML =
      '<div class="split"><div class="pane result">' +
        '<div><p class="muted">' + esc(t('mode.' + r.mode)) + (r.mode === 'career' ? ', ' + esc(t('career.names.' + E.CAREER[r.stage].id)) : '') + '</p>' +
        '<h2 class="headline">' + esc(headline) + '</h2></div>' +
        (r.mode === 'career' ? '<div class="big-stars">' + [0, 1, 2].map(function (i) { return '<i data-k="' + i + '">' + ART.icon('star', 40) + '</i>'; }).join('') + '</div>' : '') +
        '<div class="big-score"><b id="res-score">0</b><span>' + esc(t('play.score')) + '</span>' + (r.newBest ? '<em class="new-best">' + esc(t('result.newBest')) + '</em>' : '') + '</div>' +
        '<div class="stat-grid">' +
          stat(t('result.correct'), r.correct + ' / ' + r.total) +
          stat(t('result.accuracy'), pct(ratio)) +
          stat(t('result.bestCombo'), r.bestStreak) +
          stat(t('result.fastest'), r.fastest === null ? '-' : num(Math.round(r.fastest / 100) / 10) + ' s') +
        '</div>' +
        '<div class="xp-gain"><div class="xp-row"><span>' + esc(t('profile.level', { n: r.after.level })) + '</span><b>' + esc(t('result.xpGain', { n: r.xp })) + '</b></div><div class="xpbar big"><span id="res-xp" style="width:' + (r.before.level === r.after.level ? r.before.progress * 100 : 0).toFixed(1) + '%"></span></div>' +
          (r.after.level > r.before.level ? '<p class="level-up">' + esc(t('result.levelUp', { n: r.after.level })) + '</p>' : '') + '</div>' +
        (r.newAch.length ? '<p class="new-ach">' + ART.icon('star', 16, 'gold') + r.newAch.map(function (id) { return esc(t('ach.' + id)); }).join(', ') + '</p>' : '') +
        (r.mode === 'daily' ? '<p class="muted small">' + esc(t('result.dailyShare', { correct: r.correct, total: r.total, score: r.score })) + '</p>' : '') +
        '<div class="actions-row">' +
          (nextStage ? '<button type="button" class="btn primary" id="res-next" data-autofocus>' + esc(t('result.nextStage')) + '</button>' : '') +
          (r.mode !== 'daily' ? '<button type="button" class="btn ' + (nextStage ? '' : 'primary') + '" id="res-again"' + (nextStage ? '' : ' data-autofocus') + '>' + esc(t('again')) + '</button>' : '') +
          '<button type="button" class="btn" id="res-menu">' + esc(t('menu')) + '</button>' +
        '</div>' +
        '<details class="review" id="review"><summary>' + esc(t('result.review')) + '</summary><ol>' + r.history.map(function (h) {
          var q = r.bank.get(h.id); if (!q) return '';
          return '<li class="' + (h.skipped ? 'skip' : h.correct ? 'ok' : 'bad') + '"><span class="rv-ic">' + ART.icon(h.skipped ? 'skip' : h.correct ? 'check' : 'cross', 16) + '</span><div><p>' + esc(q.q) + '</p><small>' +
            (h.skipped ? esc(t('play.skipped')) : (!h.correct && h.choice !== null ? '<s>' + esc(q.choices[h.choice]) + '</s> · ' : '') + '<b>' + esc(q.choices[q.answer]) + '</b>' + (h.points ? ' · +' + esc(num(h.points)) : '')) + '</small></div></li>';
        }).join('') + '</ol></details>' +
      '</div></div>';
    FX.countUp($('res-score'), 0, r.score, 1100, num);
    setTimeout(function () { var x = $('res-xp'); if (x) x.style.width = (r.after.progress * 100).toFixed(1) + '%'; }, 300);
    if (r.mode === 'career') el.querySelectorAll('.big-stars i').forEach(function (s, i) { if (i < r.stars) setTimeout(function () { s.classList.add('on'); A.play('star', i); }, 500 + i * 380); });
    if (ratio === 1 && r.total >= 5) { A.play('fanfare'); FX.confetti(160); } else if (ratio >= 0.6 || (r.mode === 'career' && r.cleared)) A.play('fanfare'); else A.play('lose');
    var a = $('res-again'); if (a) a.addEventListener('click', function () { A.play('tap'); replay(r); });
    var n = $('res-next'); if (n) n.addEventListener('click', function () { A.play('tap'); selectedStage = r.stage + 1; startCareer(r.stage + 1); });
    $('res-menu').addEventListener('click', function () { A.play('tap'); show(r.mode === 'career' ? 'career' : 'home'); });
  };
  function pct(r) { return G.i18n.number(r, { style: 'percent', maximumFractionDigits: 0 }); }
  function stat(label, value) { return '<div class="stat"><span>' + esc(label) + '</span><b>' + esc(String(value)) + '</b></div>'; }
  function replay(r) {
    if (r.mode === 'career') return startCareer(r.stage);
    if (r.mode === 'quick') return startQuick();
    if (r.mode === 'survival') return startSurvival();
    show('home');
  }

  // ================================================================= SKOR TABLOLARI
  var BOARDS = [['correct', 'board.correct', function () { return P.stats.correct; }], ['survival', 'board.survival', function () { return P.stats.survivalBest; }], ['career-stars', 'board.careerStars', function () { return E.careerStars(P.career); }], ['online-wins', 'board.onlineWins', function () { return P.stats.onlineWins; }]];
  var boardTab = 'correct';
  RENDER.board = function () {
    var el = $('s-board');
    el.innerHTML = wrap(head(t('board.title')) +
      '<div class="seg tabs" role="tablist">' + BOARDS.map(function (b) { return '<button type="button" role="tab" aria-selected="' + (b[0] === boardTab) + '" data-b="' + b[0] + '">' + esc(t(b[1])) + '</button>'; }).join('') + '</div>' +
      '<div class="board-list" id="board-list"><p class="muted">' + esc(t('loading')) + '</p></div>', 'plain mid');
    el.querySelectorAll('[data-b]').forEach(function (b) { b.addEventListener('click', function () { A.play('tap'); boardTab = b.dataset.b; RENDER.board(); }); });
    var def = BOARDS.filter(function (b) { return b[0] === boardTab; })[0];
    G.scores.top(boardTab, { limit: 10 }).then(function (r) {
      if (screen !== 'board') return;
      var list = $('board-list');
      if (r.local) { list.innerHTML = '<p class="muted">' + esc(t('board.local')) + '</p><p class="mine">' + esc(t('board.yourBest', { n: def[2]() })) + '</p>'; return; }
      if (!r.top || !r.top.length) { list.innerHTML = '<p class="muted">' + esc(t('board.empty')) + '</p>'; return; }
      list.innerHTML = '<ol class="rows">' + r.top.map(function (x) {
        var me = r.me && r.me.rank === x.rank && r.me.score === x.score;
        return '<li class="' + (me ? 'me' : '') + (x.rank <= 3 ? ' top' + x.rank : '') + '"><span class="rk">' + x.rank + '</span><img src="' + esc(x.avatar || ART.initialsAvatar(x.name, x.name)) + '" alt="" width="32" height="32"><span class="nm">' + esc(x.name || '?') + '</span><b>' + esc(num(x.score)) + '</b></li>';
      }).join('') + '</ol>' + (r.me && r.me.rank > 10 ? '<p class="mine">#' + r.me.rank + ' · ' + esc(num(r.me.score)) + ' (' + esc(t('board.you')) + ')</p>' : '');
    }).catch(function () { if (screen === 'board') $('board-list').innerHTML = '<p class="muted">' + esc(t('board.local')) + '</p>'; });
  };

  // ================================================================= İSTATİSTİK VE ROZETLER
  var ACH = ['first-game', 'perfect', 'combo-5', 'combo-10', 'lightning', 'career-5', 'career-12', 'stars-36', 'survival-20', 'daily-7', 'online-win', 'polymath', 'centurion', 'no-jokers'];
  var HIDDEN_ACH = ['stars-36', 'no-jokers'];
  RENDER.stats = function () {
    var S = P.stats; var el = $('s-stats');
    var vals = {}; var labels = {};
    E.CATEGORIES.forEach(function (c) { var x = S.byCat[c]; vals[c] = x && x[1] ? x[0] / x[1] : 0; labels[c] = catName(c); });
    el.innerHTML = wrap(head(t('stats.title')) +
      '<div class="cols"><div class="stat-grid">' + stat(t('stats.games'), num(S.games)) + stat(t('stats.answered'), num(S.answered)) + stat(t('stats.correct'), num(S.correct)) + stat(t('stats.accuracy'), pct(accuracy() / 100)) + stat(t('stats.bestCombo'), S.bestCombo) + stat(t('stats.dailyStreak'), P.daily.streak || 0) + '</div>' +
      '<div class="bycat"><h3>' + esc(t('stats.byCategory')) + '</h3>' + (S.answered ? ART.radar(E.CATEGORIES, vals, labels) +
        '<ul class="cat-bars">' + E.CATEGORIES.map(function (c) { var x = S.byCat[c] || [0, 0]; return '<li>' + ART.catIcon(c, 18) + '<span>' + esc(catName(c)) + '</span><i><b style="width:' + (vals[c] * 100).toFixed(0) + '%"></b></i><em>' + x[0] + '/' + x[1] + '</em></li>'; }).join('') + '</ul>'
        : '<p class="muted">' + esc(t('stats.noData')) + '</p>') + '</div></div>' +
      '<div><h3>' + esc(t('stats.achievements')) + ' ' + Object.keys(P.ach).filter(function (k) { return ACH.indexOf(k) >= 0; }).length + ' / ' + ACH.length + '</h3><ul class="ach-grid">' + ACH.map(function (id) {
        var on = Boolean(P.ach[id]); var hide = !on && HIDDEN_ACH.indexOf(id) >= 0;
        return '<li class="' + (on ? 'on' : '') + '"><span class="ach-ic">' + ART.icon(on ? 'star' : hide ? 'lock' : 'star', 22) + '</span><div><b>' + esc(hide ? t('stats.hidden') : t('ach.' + id)) + '</b><small>' + esc(hide ? '' : t('ach.' + id + '.d')) + '</small></div></li>';
      }).join('') + '</ul></div>', 'plain broad');
  };

  // ================================================================= AYARLAR
  RENDER.settings = function () {
    var el = $('s-settings');
    var packs = userPacks();
    el.innerHTML = wrap(head(t('settings.title')) + '<div class="cols"><div class="form">' +
        '<label class="field"><span class="field-label">' + esc(t('settings.language')) + '</span><select id="set-lang">' + G.i18n.languages.map(function (l) { return '<option value="' + l + '"' + (l === G.i18n.lang ? ' selected' : '') + '>' + esc(G.i18n.name(l)) + '</option>'; }).join('') + '</select></label>' +
        '<div class="field"><span class="field-label">' + esc(t('settings.name')) + '</span>' + (G.player.signedIn ? '<p class="muted small">' + esc(G.player.name || '') + ' · ' + esc(t('settings.nameLocked')) + '</p>'
          : '<div class="inline"><input id="set-name" maxlength="24" autocomplete="nickname" value="' + esc(G.player.name || '') + '" placeholder="' + esc(t('settings.namePlaceholder')) + '"><button type="button" class="btn" id="set-name-save">' + esc(t('settings.nameSave')) + '</button></div>') + '</div>' +
        seg('sound', [[1, t('on')], [0, t('off')]], P.prefs.sound ? 1 : 0, t('settings.sound')) +
        '<label class="field"><span class="field-label">' + esc(t('settings.volume')) + '</span><input type="range" id="set-vol" min="0" max="100" value="' + Math.round(P.prefs.volume * 100) + '"></label>' +
        seg('motion', [['system', t('settings.motionSystem')], ['on', t('on')], ['off', t('off')]], P.prefs.motion, t('settings.motion')) +
      '</div>' +
      '<div class="form"><h3>' + esc(t('settings.packs')) + '</h3><p class="muted">' + esc(t('settings.packsHelp')) + '</p><div class="actions-row"><button type="button" class="btn" id="set-editor">' + esc(t('mode.editor')) + '</button></div>' +
      '<div class="actions-row"><button type="button" class="btn danger" id="set-reset">' + esc(t('settings.reset')) + '</button></div></div></div>', 'plain broad');
    $('set-lang').addEventListener('change', function () { G.i18n.set($('set-lang').value); });
    var sv = $('set-name-save'); if (sv) sv.addEventListener('click', function () { var n = $('set-name').value.trim(); if (!n) return; G.player.setName(n).then(function () { toast(t('settings.nameSaved')); }).catch(function () {}); });
    bindSeg(el, 'sound', function (v) { P.prefs.sound = Boolean(v); A.setMuted(!P.prefs.sound); renderSoundBtn(); saveProfile(); A.play('tap'); });
    $('set-vol').addEventListener('input', function () { P.prefs.volume = Number($('set-vol').value) / 100; A.setVolume(P.prefs.volume); saveProfile(); });
    $('set-vol').addEventListener('change', function () { A.play('correct', 0); });
    bindSeg(el, 'motion', function (v) { P.prefs.motion = v; applyMotion(); saveProfile(); });
    $('set-editor').addEventListener('click', function () { A.play('tap'); ed.view = 'list'; show('editor'); });
    $('set-reset').addEventListener('click', function () { confirmBox(t('settings.resetConfirm'), function () { var prefs = P.prefs; P = defaultProfile(); P.prefs = prefs; saveProfile(true); toast(t('settings.resetDone')); show('home'); }); });
  };
  // ================================================================= SORU DÜZENLEYİCİ
  /*
   * Oyuncular kendi soru paketlerini burada hazırlar: paket oluştur, soru ekle/düzenle/sil, JSON olarak dışa ve içe aktar.
   * Paketler hızlı oyunda, kurdukları odalarda ve "Herkes soru getirsin" odalarında kullanılır.
   */
  var ed = { view: 'list', packId: null, qi: -1, draft: null, errors: [], from: 'list' };
  function newId() { return Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36); }
  function slugify(name) {
    var map = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
    var base = String(name || '').toLocaleLowerCase('tr').replace(/[çğıöşüâîû]/g, function (c) { return map[c]; }).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28);
    return (base || 'paket') + '-' + Math.floor(Math.random() * 46656).toString(36);
  }
  function edBack() {
    if (ed.view === 'form') { ed.view = 'pack'; ed.draft = null; return RENDER.editor(); }
    if (ed.view === 'io' && ed.from === 'pack' && packById(ed.packId)) { ed.view = 'pack'; return RENDER.editor(); }
    if (ed.view !== 'list') { ed.view = 'list'; return RENDER.editor(); }
    if (G.rooms.inRoom) return show('room');
    show('home');
  }
  function edGo(view, extra) {
    A.play('tap'); Object.assign(ed, extra || {}, { view: view }); RENDER.editor(); window.scrollTo({ top: 0, behavior: 'auto' });
    var f = $('s-editor').querySelector('[data-autofocus]'); if (f) f.focus({ preventScroll: true });
  }
  RENDER.editor = function () {
    var el = $('s-editor');
    if ((ed.view === 'pack' || ed.view === 'form') && !packById(ed.packId)) ed.view = 'list';
    if (ed.view === 'pack') return edPack(el);
    if (ed.view === 'form') return edForm(el);
    if (ed.view === 'io') return edIO(el);
    return edList(el);
  };
  function langTag(l) { return l ? ' · ' + esc(G.i18n.name(l)) : ''; }
  function edList(el) {
    el.innerHTML = wrap(head(t('editor.title')) + '<p class="muted">' + esc(t('editor.intro')) + '</p>' +
      '<div class="actions-row"><button type="button" class="btn primary" id="ed-new" data-autofocus>' + esc(t('editor.newPack')) + '</button><button type="button" class="btn" id="ed-import">' + esc(t('editor.import')) + '</button></div>' +
      (PACKS.length ? '<ul class="list packs">' + PACKS.map(function (p) {
        return '<li class="pack-card"><div class="grow"><b>' + esc(p.name) + '</b><small>' + esc(t('questionsN', { n: p.questions.length })) + langTag(p.lang) + '</small></div>' +
          '<button type="button" class="btn small" data-edit="' + esc(p.id) + '">' + esc(t('editor.edit')) + '</button>' +
          (p.questions.length ? '<button type="button" class="btn small" data-play="' + esc(p.id) + '">' + esc(t('editor.play')) + '</button>' : '') + '</li>';
      }).join('') + '</ul>' : '<p class="empty">' + esc(t('editor.empty')) + '</p>'), 'plain mid');
    $('ed-new').addEventListener('click', function () {
      if (PACKS.length >= MAX_PACKS) return toast(t('editor.tooManyPacks'), 'bad');
      var name = t('editor.defaultName', { n: PACKS.length + 1 });
      var p = { id: slugify(name), name: name, lang: QLANGS.indexOf(G.i18n.lang) >= 0 ? G.i18n.lang : '', questions: [], updated: Date.now() };
      PACKS.push(p); savePacks();
      edGo('pack', { packId: p.id });
    });
    $('ed-import').addEventListener('click', function () { edGo('io', { packId: null, from: 'list' }); });
    el.querySelectorAll('[data-edit]').forEach(function (b) { b.addEventListener('click', function () { edGo('pack', { packId: b.dataset.edit }); }); });
    el.querySelectorAll('[data-play]').forEach(function (b) { b.addEventListener('click', function () { playPack(b.dataset.play); }); });
  }
  function playPack(id) {
    var Q = P.prefs.quick; Q.pack = 'p:' + id; Q.cats = null; Q.diff = 'mixed'; saveProfile();
    startQuick();
  }
  function edPack(el) {
    var p = packById(ed.packId);
    el.innerHTML = wrap(head(p.name, esc(t('questionsN', { n: p.questions.length }))) +
      '<div class="form two">' +
        '<label class="field"><span class="field-label">' + esc(t('editor.packName')) + '</span><input id="ed-name" maxlength="60" value="' + esc(p.name) + '"></label>' +
        selectField('ed-lang', t('editor.packLang'), [['tr', G.i18n.name('tr')], ['en', G.i18n.name('en')], ['', t('editor.langOther')]], p.lang) +
      '</div>' +
      '<div class="actions-row"><button type="button" class="btn primary" id="ed-add" data-autofocus>' + esc(t('editor.addQuestion')) + '</button>' +
        (p.questions.length ? '<button type="button" class="btn" id="ed-play">' + esc(t('editor.play')) + '</button>' : '') +
        '<button type="button" class="btn" id="ed-export">' + esc(t('editor.export')) + '</button></div>' +
      (p.questions.length ? '<ol class="qlist">' + p.questions.map(function (q, i) {
        return '<li><span class="ql-ic">' + ART.catIcon(q.cat, 18) + '</span><div class="ql-body"><b>' + esc(q.q) + '</b><small>' + esc(q.choices[q.answer]) + ' · ' + esc(diffName(q.diff)) + '</small></div>' +
          '<div class="ql-act"><button type="button" class="icon-btn" data-q="' + i + '" aria-label="' + esc(t('editor.edit')) + '">' + ART.icon('pen', 18) + '</button><button type="button" class="icon-btn" data-del="' + i + '" aria-label="' + esc(t('editor.delete')) + '">' + ART.icon('close', 18) + '</button></div></li>';
      }).join('') + '</ol>' : '<p class="empty">' + esc(t('editor.noQuestions')) + '</p>') +
      '<div class="actions-row"><button type="button" class="btn danger" id="ed-del-pack">' + esc(t('editor.deletePack')) + '</button></div>', 'plain mid');
    $('ed-name').addEventListener('change', function () { var v = $('ed-name').value.replace(/\s+/g, ' ').trim().slice(0, 60); if (v) { p.name = v; p.updated = Date.now(); savePacks(); RENDER.editor(); } });
    $('ed-lang').addEventListener('change', function () { p.lang = $('ed-lang').value; p.updated = Date.now(); savePacks(); });
    $('ed-add').addEventListener('click', function () {
      if (p.questions.length >= MAX_PER_PACK) return toast(t('editor.packFull', { n: MAX_PER_PACK }), 'bad');
      edGo('form', { qi: -1, draft: { q: '', choices: ['', '', '', ''], answer: 0, cat: (p.questions[p.questions.length - 1] || {}).cat || 'mixed', diff: 2, fact: '' }, errors: [] });
    });
    var pl = $('ed-play'); if (pl) pl.addEventListener('click', function () { playPack(p.id); });
    $('ed-export').addEventListener('click', function () { edGo('io', { from: 'pack' }); });
    el.querySelectorAll('[data-q]').forEach(function (b) { b.addEventListener('click', function () { var q = p.questions[Number(b.dataset.q)]; edGo('form', { qi: Number(b.dataset.q), draft: { q: q.q, choices: q.choices.slice(), answer: q.answer, cat: q.cat, diff: q.diff, fact: q.fact || '' }, errors: [] }); }); });
    el.querySelectorAll('[data-del]').forEach(function (b) { b.addEventListener('click', function () { var i = Number(b.dataset.del); confirmBox(t('editor.deleteConfirm'), function () { p.questions.splice(i, 1); p.updated = Date.now(); savePacks(); RENDER.editor(); }); }); });
    $('ed-del-pack').addEventListener('click', function () { confirmBox(t('editor.deletePackConfirm', { name: p.name }), function () { PACKS = PACKS.filter(function (x) { return x !== p; }); savePacks(); ed.view = 'list'; RENDER.editor(); }); });
  }
  function edForm(el) {
    var p = packById(ed.packId); var d = ed.draft;
    var cats = E.CATEGORIES.concat(['mixed']);
    if (cats.indexOf(d.cat) < 0) cats.push(d.cat);
    el.innerHTML = wrap(head(t(ed.qi < 0 ? 'editor.addQuestion' : 'editor.editQuestion'), esc(p.name)) +
      '<form class="form" id="ed-form" novalidate>' +
        '<label class="field"><span class="field-label">' + esc(t('editor.question')) + '</span><textarea id="f-q" rows="3" maxlength="300" data-autofocus placeholder="' + esc(t('editor.questionPh')) + '">' + esc(d.q) + '</textarea></label>' +
        '<div class="field"><span class="field-label">' + esc(t('editor.choices')) + '</span><p class="muted small">' + esc(t('editor.choicesHelp')) + '</p>' +
          [0, 1, 2, 3].map(function (i) {
            return '<div class="choice-row' + (d.answer === i ? ' right' : '') + '"><label class="radio"><input type="radio" name="f-ans" id="f-ans' + i + '" value="' + i + '"' + (d.answer === i ? ' checked' : '') + '><span>' + 'ABCD'[i] + '</span></label>' +
              '<input id="f-c' + i + '" maxlength="120" value="' + esc(d.choices[i] || '') + '" placeholder="' + esc(t(i === 0 ? 'editor.choicePhRight' : 'editor.choicePh', { n: i + 1 })) + '" aria-label="' + esc(t('editor.choice', { n: 'ABCD'[i] })) + '"></div>';
          }).join('') + '</div>' +
        selectField('f-cat', t('editor.category'), cats.map(function (c) { return [c, catName(c)]; }), d.cat) +
        seg('f-diff', [[1, t('diff.1')], [2, t('diff.2')], [3, t('diff.3')]], d.diff, t('diff.label')) +
        '<label class="field"><span class="field-label">' + esc(t('editor.fact')) + '</span><textarea id="f-fact" rows="2" maxlength="400" placeholder="' + esc(t('editor.factPh')) + '">' + esc(d.fact || '') + '</textarea></label>' +
        '<p class="form-err" id="f-err" role="alert"' + (ed.errors.length ? '' : ' hidden') + '>' + esc(ed.errors.join(' ')) + '</p>' +
        '<div class="actions-row"><button type="submit" class="btn primary">' + esc(t('editor.save')) + '</button>' +
          (ed.qi < 0 ? '<button type="button" class="btn" id="f-save-new">' + esc(t('editor.saveAndNew')) + '</button>' : '') +
          '<button type="button" class="btn" id="f-cancel">' + esc(t('editor.cancel')) + '</button></div>' +
      '</form>', 'plain mid');
    var read = function () {
      d.q = $('f-q').value; d.choices = [0, 1, 2, 3].map(function (i) { return $('f-c' + i).value; });
      var r = el.querySelector('input[name="f-ans"]:checked'); d.answer = r ? Number(r.value) : d.answer;
      d.cat = $('f-cat').value; d.fact = $('f-fact').value;
    };
    $('ed-form').addEventListener('input', read);
    el.querySelectorAll('input[name="f-ans"]').forEach(function (r) { r.addEventListener('change', function () { read(); el.querySelectorAll('.choice-row').forEach(function (row, i) { row.classList.toggle('right', i === d.answer); }); }); });
    bindSeg(el, 'f-diff', function (v) { d.diff = v; });
    var save = function (again) {
      read();
      var errs = [];
      var clean = function (x) { return String(x || '').replace(/\s+/g, ' ').trim(); };
      var ch = d.choices.map(clean);
      if (clean(d.q).length < 3) errs.push(t('editor.errQuestion'));
      if (ch.some(function (c) { return !c; })) errs.push(t('editor.errChoices'));
      else if (new Set(ch.map(function (c) { return c.toLocaleLowerCase(); })).size !== 4) errs.push(t('editor.errDuplicate'));
      if (!errs.length) {
        var old = ed.qi >= 0 ? p.questions[ed.qi] : null;
        var res = E.validatePack({ pack: p.id, questions: [{ id: old ? old.id : newId(), cat: d.cat, diff: d.diff, q: d.q, choices: ch, answer: d.answer, fact: d.fact }] });
        if (!res.questions.length) errs.push(res.errors[0] || t('editor.errQuestion'));
        else {
          var q = stripPack(res.questions[0]);
          var backup = p.questions.slice();
          if (old) p.questions[ed.qi] = q; else p.questions.push(q);
          p.updated = Date.now();
          if (!savePacks()) { p.questions = backup; return; }
          A.play('correct', 0); toast(t('editor.saved'));
          if (again && p.questions.length < MAX_PER_PACK) { ed.qi = -1; ed.draft = { q: '', choices: ['', '', '', ''], answer: 0, cat: d.cat, diff: d.diff, fact: '' }; ed.errors = []; RENDER.editor(); $('f-q').focus(); }
          else { ed.view = 'pack'; ed.draft = null; RENDER.editor(); }
          return;
        }
      }
      ed.errors = errs; var fe = $('f-err'); fe.textContent = errs.join(' '); fe.hidden = false; A.play('wrong'); FX.shake($('ed-form'));
    };
    $('ed-form').addEventListener('submit', function (e) { e.preventDefault(); save(false); });
    var sn = $('f-save-new'); if (sn) sn.addEventListener('click', function () { save(true); });
    $('f-cancel').addEventListener('click', function () { edBack(); });
  }
  function packExport(p) {
    return JSON.stringify({ format: 1, pack: p.id, name: p.name, lang: p.lang || undefined, questions: p.questions.map(function (q) { var o = { id: q.id, cat: q.cat, diff: q.diff, q: q.q, choices: q.choices, answer: q.answer }; if (q.fact) o.fact = q.fact; return o; }) }, null, 2);
  }
  function edIO(el) {
    var p = ed.from === 'pack' ? packById(ed.packId) : null;
    el.innerHTML = wrap(head(t(p ? 'editor.export' : 'editor.import'), p ? esc(p.name) : '') +
      (p ? '<div class="form"><p class="muted">' + esc(t('editor.exportHelp')) + '</p><textarea id="io-out" rows="8" readonly>' + esc(packExport(p)) + '</textarea>' +
        '<div class="actions-row"><button type="button" class="btn primary" id="io-copy" data-autofocus>' + esc(t('editor.copy')) + '</button></div></div>' : '') +
      '<div class="form">' + (p ? '<h3>' + esc(t('editor.import')) + '</h3>' : '') + '<p class="muted">' + esc(t('editor.importHelp')) + '</p>' +
        '<textarea id="io-in" rows="6" placeholder="' + esc(t('editor.pastePh')) + '"></textarea>' +
        '<div class="actions-row"><button type="button" class="btn' + (p ? '' : ' primary') + '" id="io-go">' + esc(t('editor.importGo')) + '</button>' +
        '<label class="btn file-btn"><span>' + esc(t('settings.packUpload')) + '</span><input type="file" id="io-file" accept="application/json,.json" class="sr"></label></div></div>', 'plain mid');
    var cp = $('io-copy');
    if (cp) cp.addEventListener('click', function () {
      var ta = $('io-out');
      var fallback = function () { try { ta.focus(); ta.select(); } catch (e) { /* */ } toast(t('editor.copyManual')); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(function () { toast(t('editor.copied')); }, fallback); else fallback();
    });
    $('io-go').addEventListener('click', function () { importPackText($('io-in').value); });
    $('io-file').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      if (f.size > E.LIMITS.packBytes) return toast(t('settings.packTooBig'), 'bad');
      f.text().then(importPackText);
    });
  }
  /** JSON metninden paket ekler; aynı kimlikli paket varsa yerine geçer. */
  function importPackText(txt) {
    var json; try { json = JSON.parse(String(txt || '')); } catch (err) { return toast(t('settings.packInvalid', { reason: 'JSON' }), 'bad'); }
    if (Array.isArray(json)) json = { questions: json };
    var res = E.validatePack(json, { lang: G.i18n.lang });
    if (!res.questions.length) return toast(t('settings.packInvalid', { reason: res.errors[0] || '?' }), 'bad');
    var id = res.pack.id === 'custom' || res.pack.id === 'core' || res.pack.id === 'room' ? slugify(res.pack.name) : res.pack.id;
    var existing = packById(id);
    if (!existing && PACKS.length >= MAX_PACKS) return toast(t('editor.tooManyPacks'), 'bad');
    var pack = { id: id, name: res.pack.name === 'custom' ? t('editor.defaultName', { n: PACKS.length + 1 }) : res.pack.name, lang: ['tr', 'en'].indexOf(json.lang) >= 0 ? json.lang : '', questions: res.questions.slice(0, MAX_PER_PACK).map(stripPack), updated: Date.now() };
    var before = PACKS.slice();
    PACKS = PACKS.filter(function (p) { return p.id !== id; }).concat([pack]);
    if (!savePacks()) { PACKS = before; rebuildFull(); return; }
    toast(t('settings.packAdded', { name: pack.name, n: pack.questions.length }));
    if (res.errors.length) toast(t('settings.packErrors', { n: res.errors.length, first: res.errors[0] }), 'bad');
    edGo('pack', { packId: id });
  }

  // ================================================================= ÇOK OYUNCULU
  /*
   * Akış: oda -> 'match' durumu (host yazar). Host cevapları toplar, süre dolunca ya da herkes cevaplayınca açar.
   * Her oyuncu soruyu kendi dilinde görür (soru kimlikleri iki dilde aynı); seçenek sırası maç tohumundan gelir.
   */
  var mp = { m: null, hostTimer: 0, lastKey: '', recordedRound: null, seen: {}, off: {} };
  function reportPlayer(pid) {
    if (!pid || pid === G.rooms.me || !G.rooms.report) return;
    G.rooms.report(pid).catch(function (err) { if (err && err.code !== 'CANCELLED') toast(t('room.reportFailed'), 'bad'); });
  }
  function mpResync() {
    if (!G.rooms.inRoom) return;
    if (G.rooms.isHost) {
      var hm = hostCurrent();
      if (hm) {
        hostSet(hm.phase === 'final' || hm.phase === 'lobby' ? hm : E.syncSeats(hm, activePlayers()));
        if (hm.phase === 'question' && E.everyoneAnswered(hm, connectedIds())) { clearTimeout(mp.hostTimer); mp.hostTimer = setTimeout(hostReveal, 500); }
        else hostSchedule(hm);
      }
    } else {
      G.rooms.send({ t: 'sync' }, { to: 'host' }).catch(function () {});
      var cur = mpMatch();
      if (cur) onMatch(cur);
    }
  }
  function mpMatch() { return G.rooms.state.match || null; }
  function mpSeat() { var m = play && play.kind === 'mp' ? play.m : mpMatch(); return m && m.seats ? m.seats[G.rooms.me] : null; }
  function activePlayers() { return G.rooms.players.filter(function (p) { return !p.spectator; }); }
  function connectedIds() { return activePlayers().filter(function (p) { return p.connected !== false; }).map(function (p) { return p.id; }); }
  function playerById(id) { return G.rooms.players.filter(function (p) { return p.id === id; })[0] || null; }
  function hostBank(m) { return bankFor(m && m.settings.pack); }
  /*
   * Temel paketin dışındaki sorular (host'un paketi ya da oyuncuların kattıkları) odada 'qs' ve 'qs.0', 'qs.1'… anahtarlarında taşınır:
   * tek mesaj 16 KB ile sınırlı olduğu için parça parça. Host kendi kopyasını mp.items'ta da tutar.
   */
  function qOf(m, id) {
    if (!m || !id) return null;
    if (mp.items && mp.items.round === m.round && mp.items.seed === m.seed && mp.items.map[id]) return Object.assign({ id: id }, mp.items.map[id]);
    var st = G.rooms.state; var meta = st.qs;
    if (meta && meta.round === m.round && meta.seed === m.seed) for (var i = 0; i < meta.n; i++) { var ch = st['qs.' + i]; if (ch && ch[id]) return Object.assign({ id: id }, ch[id]); }
    return coreBank.get(id) || fullBank.get(id) || null;
  }
  function contributions() {
    var out = {}; var st = G.rooms.state;
    activePlayers().forEach(function (p) { var list = st['players.' + p.id + '.qs']; if (Array.isArray(list) && list.length) out[p.id] = list; });
    return out;
  }
  function contributionCount() { var c = contributions(); return Object.keys(c).reduce(function (n, k) { return n + Math.min(c[k].length, E.ROOM_LIMITS.perPlayer); }, 0); }

  function hostSet(m) { mp.m = m; G.rooms.setState('match', m).catch(function () {}); }
  function hostSchedule(m) {
    clearTimeout(mp.hostTimer);
    if (!G.rooms.isHost || !m) return;
    if (m.phase === 'question') mp.hostTimer = setTimeout(hostReveal, E.MP.readyMs + m.settings.timeSec * 1000 + E.MP.graceMs);
    else if (m.phase === 'reveal') mp.hostTimer = setTimeout(hostNext, E.MP.revealMs);
  }
  function hostCurrent() { return mp.m || mpMatch(); }
  function hostReveal() { var m = hostCurrent(); if (!G.rooms.isHost || !m || m.phase !== 'question') return; var r = E.revealQuestion(m, function (id) { return qOf(m, id); }); hostSet(r); hostSchedule(r); }
  function hostNext() { var m = hostCurrent(); if (!G.rooms.isHost || !m || m.phase !== 'reveal') return; var n = E.nextQuestion(m); hostSet(n); hostSchedule(n); }
  function hostStart() {
    var m = hostCurrent(); if (!G.rooms.isHost || !m) return;
    var seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    var src = m.settings.pack; var s; var items = {};
    if (src === 'players') {
      var c = contributions();
      var pre = E.collectContributions(c, seed, m.settings.count);
      if (pre.qids.length < 3) return toast(t('room.contribNeed'), 'bad');
      s = E.startMatch(m, coreBank, activePlayers(), seed, null, pre);
      items = pre.items;
      // Kullanılan sorular odadan kalkar (oda durumu 64 KB ile sınırlı); oyuncular sonraki maç için yeniden katar
      Object.keys(c).forEach(function (pid) { G.rooms.setState('players.' + pid + '.qs', null).catch(function () {}); });
    } else {
      if (/^p:/.test(src) && !packBank(src.slice(2)).size) return toast(t('room.packMissing'), 'bad');
      var bank = hostBank(m);
      s = E.startMatch(m, bank, activePlayers(), seed, avoidMap());
      s.qids.forEach(function (id) { if (!coreBank.has(id)) { var q = bank.get(id); if (q) items[id] = E.roomQuestion(q); } });
    }
    if (!s.qids.length) return toast(t('room.packMissing'), 'bad');
    mp.items = { round: s.round, seed: s.seed, map: items };
    var chunks = E.chunkItems(items);
    var oldN = (G.rooms.state.qs && G.rooms.state.qs.n) || 0;
    chunks.forEach(function (ch, i) { G.rooms.setState('qs.' + i, ch).catch(function () {}); });
    for (var k = chunks.length; k < oldN; k++) G.rooms.setState('qs.' + k, null).catch(function () {});
    G.rooms.setState('qs', { round: s.round, seed: s.seed, n: chunks.length }).catch(function () {});
    G.rooms.setProps({ started: true }).catch(function () {});
    hostSet(s); hostSchedule(s);
  }
  function hostHandleAnswer(from, data) {
    var m = hostCurrent(); if (!m) return;
    var next = E.recordAnswer(m, from, data); if (!next) return;
    hostSet(next);
    if (E.everyoneAnswered(next, connectedIds())) { clearTimeout(mp.hostTimer); mp.hostTimer = setTimeout(hostReveal, 700); }
  }
  function hostEnsureMatch() {
    if (!G.rooms.isHost) return;
    var m = mpMatch();
    if (!m) { var fresh = E.newMatch(Object.assign(E.defaultMatchSettings(), P.prefs.room || {}), Date.now()); hostSet(E.syncSeats(fresh, activePlayers())); return; }
    mp.m = m;
    if (m.phase !== 'lobby' && m.phase !== 'final') { var synced = E.syncSeats(m, activePlayers()); if (JSON.stringify(synced.seats) !== JSON.stringify(m.seats)) hostSet(synced); }
  }

  /** Sitede sitenin lobisi açılır; tek başına kipte (yerelde) aynı tarayıcının sekmeleri arasında bir deneme odası kurulur. Odaya giriş 'room' olayıyla gelir. */
  function openOnline() { G.rooms.openLobby().catch(function () { toast(t('room.lobbyFail'), 'bad'); }); }
  function onRoomJoined() {
    endPlay(); mp.lastKey = ''; mp.m = null;
    A.play('join');
    hostEnsureMatch();
    // Odaya sonradan girenler güncel maç durumunu host'tan ister
    if (!G.rooms.isHost) G.rooms.send({ t: 'sync' }, { to: 'host' }).catch(function () {});
    var m = mpMatch(); if (m) onMatch(m); else show('room');
  }
  G.on('room', onRoomJoined);
  G.on('state', function (e) {
    if (e.key === 'match' && e.value) {
      // Maçı yalnız host yazar. Kendini bir anlığına host sanan biri (ör. sayfayı yeniden açıp odaya dönen oyuncu)
      // süren maçın üstüne yeni lobi yazarsa host kendi maçını geri yazar; kimsenin sırası ve puanı kaybolmaz.
      if (G.rooms.isHost && e.by && e.by !== G.rooms.me && mp.m && mp.m.phase !== 'lobby' && mp.m.round >= (e.value.round || 0)) {
        mp.m = E.syncSeats(mp.m, activePlayers());
        // O arada verdiği kendi cevabı kaybolmasın: yalnız yazanın kendi cevabı, aynı soru için alınır
        var own = e.value.answers && e.value.answers[e.by];
        var rec = own && e.value.seq === mp.m.seq ? E.recordAnswer(mp.m, e.by, Object.assign({}, own, { t: 'ans', seq: e.value.seq })) : null;
        if (rec) mp.m = rec;
        hostSet(mp.m);
        if (rec && E.everyoneAnswered(rec, connectedIds())) { clearTimeout(mp.hostTimer); mp.hostTimer = setTimeout(hostReveal, 700); }
        return;
      }
      if (!G.rooms.isHost) mp.m = null;
      // Host olduğunu sanan ama elinde yalnız boş lobi olan oyuncu süren maçı benimser, eski lobiyi bir daha yazmaz
      else if (e.by && e.by !== G.rooms.me && (!mp.m || mp.m.phase === 'lobby')) mp.m = e.value;
      onMatch(e.value); return;
    }
    if (/^qs(\.|$)/.test(e.key) && mp.waitingQs) { var m = mpMatch(); if (m) { mp.lastKey = ''; onMatch(m); } return; }
    if (/^players\./.test(e.key) && screen === 'room') RENDER.room({ noFocus: true });
  });
  G.on('message', function (msg) {
    if (!G.rooms.isHost || !msg.data) return;
    if (msg.data.t === 'ans') hostHandleAnswer(msg.from, msg.data);
    else if (msg.data.t === 'sync') { var m = hostCurrent(); if (m) hostSet(m.phase === 'final' || m.phase === 'lobby' ? m : E.syncSeats(m, activePlayers())); }
  });
  function onPlayerConn(p, isOff) {
    if (!G.rooms.inRoom || !p || !p.id) return;
    if (isOff) {
      if (!mp.off[p.id]) { mp.off[p.id] = 1; if (p.id !== G.rooms.me) toast(t('room.disconnected', { name: p.name || '?' })); }
      var m = hostCurrent();
      if (G.rooms.isHost && m && m.phase === 'question' && E.everyoneAnswered(m, connectedIds())) { clearTimeout(mp.hostTimer); mp.hostTimer = setTimeout(hostReveal, 500); }
    } else if (mp.off[p.id]) {
      delete mp.off[p.id];
      if (p.id !== G.rooms.me) toast(t('room.reconnected', { name: p.name || '?' }));
      if (G.rooms.isHost) { var hm = hostCurrent(); if (hm) hostSet(hm); }
    }
    if (screen === 'room') RENDER.room(); else if (play && play.kind === 'mp') renderLive();
  }
  G.on('player-join', function (p) {
    if (!G.rooms.inRoom) return;
    var wasOff = p && p.id && mp.off[p.id];
    if (p && p.id) delete mp.off[p.id];
    if (p && p.id !== G.rooms.me && p.name) {
      if (wasOff) toast(t('room.reconnected', { name: p.name }));
      else if (!mp.seen[p.id]) { mp.seen[p.id] = 1; toast(t('room.joined', { name: p.name })); A.play('join'); }
    }
    if (G.rooms.isHost) { var m = hostCurrent(); if (m && m.phase !== 'final') hostSet(E.syncSeats(m, activePlayers())); }
    if (screen === 'room') RENDER.room(); else if (play && play.kind === 'mp') renderLive();
  });
  G.on('player-update', function (p) { onPlayerConn(p, p && p.connected === false); });
  G.on('player-disconnect', function (p) { onPlayerConn(p, true); });
  G.on('player-reconnect', function (p) { onPlayerConn(p, false); });
  G.on('player-leave', function (p) {
    if (!G.rooms.inRoom) return;
    toast(t('room.left', { name: (p && p.name) || '?' }));
    if (p) { delete mp.seen[p.id]; delete mp.off[p.id]; }
    var m = hostCurrent();
    if (G.rooms.isHost && m && m.phase === 'question' && E.everyoneAnswered(m, connectedIds())) { clearTimeout(mp.hostTimer); mp.hostTimer = setTimeout(hostReveal, 500); }
    if (screen === 'room') RENDER.room(); else if (play && play.kind === 'mp') renderLive();
  });
  G.on('host', function (hostId) {
    if (!G.rooms.inRoom) return;
    if (hostId === G.rooms.me) {
      toast(t('room.youHost'));
      mp.m = mpMatch(); hostEnsureMatch();
      if (mp.m) {
        hostSet(mp.m);
        if (mp.m.phase === 'question' && E.everyoneAnswered(mp.m, connectedIds())) { clearTimeout(mp.hostTimer); mp.hostTimer = setTimeout(hostReveal, 500); }
        else hostSchedule(mp.m);
      }
    } else {
      var hp = playerById(hostId); if (hp) toast(t('room.newHost', { name: hp.name }));
      clearTimeout(mp.hostTimer); mp.m = null;
      // Yeni host'tan güncel maçı iste (odaya dönerken host'u geç öğrenen oyuncu da böylece süren maça girer)
      G.rooms.send({ t: 'sync' }, { to: 'host' }).catch(function () {});
    }
    if (screen === 'room') RENDER.room();
  });
  G.on('start', function () {
    if (G.rooms.isHost && screen === 'room' && activePlayers().length >= 2) {
      var m = hostCurrent();
      if (m && m.phase === 'lobby') hostStart();
    }
  });
  G.on('room-closed', function () { if (inMp()) { leaveLocal(); toast(t('room.closed')); } });
  G.on('kicked', function () { if (inMp()) { leaveLocal(); toast(t('room.kicked'), 'bad'); } });
  G.on('net', function (e) {
    if (!inMp()) return;
    var up = e && (e.online || e.connected || e.rejoined || e.state === 'online');
    toast(t(up ? 'room.online' : 'room.offline'), up ? '' : 'bad');
    if (up) mpResync();
  });
  G.on('room-sync', mpResync);
  G.on('resume', mpResync);
  G.on('visibility', function (d) { if (d && !d.hidden) mpResync(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && inMp()) mpResync(); });
  function inMp() { return screen === 'room' || screen === 'podium' || (play && play.kind === 'mp'); }
  function leaveLocal() { clearTimeout(mp.hostTimer); endPlay(); mp.m = null; mp.lastKey = ''; show('home'); }
  function leaveRoom() { G.rooms.leave().catch(function () {}); leaveLocal(); }

  /** Maç durumu değişti: hangi ekranın ne göstereceğini seçer. */
  function onMatch(m) {
    if (!G.rooms.inRoom) return;
    var key = m.round + ':' + m.phase + ':' + m.seq;
    var phaseChanged = key !== mp.lastKey; mp.lastKey = key;
    if (m.phase === 'lobby') { endPlay(); if (screen !== 'room') show('room'); else RENDER.room(); return; }
    if (m.phase === 'question') {
      if (phaseChanged || !play || play.kind !== 'mp') return mpQuestion(m);
      play.m = m; renderLive(); return;
    }
    if (m.phase === 'reveal') {
      if (!play || play.kind !== 'mp') { if (mpQuestion(Object.assign({}, m, { phase: 'question' }), true) === false) return; }
      play.m = m;
      if (phaseChanged) mpReveal(m); else renderLive();
      return;
    }
    if (m.phase === 'final') { if (phaseChanged || screen !== 'podium') mpFinal(m); }
  }

  function srcLabel(s) {
    if (s.pack === 'players') return t('room.srcPlayers');
    if (s.pack === 'all') return t('quick.packAll');
    if (/^p:/.test(s.pack)) return t('room.srcHostPack', { name: s.packName || '?' });
    return t('quick.packCore');
  }
  RENDER.room = function () {
    var el = $('s-room'); var m = mpMatch() || E.newMatch(E.defaultMatchSettings(), 0);
    var s = m.settings; var host = G.rooms.isHost; var players = G.rooms.players;
    var max = (G.rooms.info && G.rooms.info.maxPlayers) || E.MP.maxPlayers;
    var playersMode = s.pack === 'players';
    var st = G.rooms.state; var mine = st['players.' + G.rooms.me + '.qs'];
    var total = contributionCount();
    var can = activePlayers().length >= 2 && (!playersMode || total >= 3);
    var srcOptions = packOptions(true, true);
    if (host && srcOptions.every(function (o) { return o[0] !== s.pack; })) srcOptions.unshift([s.pack, srcLabel(s)]);
    var myPacks = PACKS.filter(function (p) { return p.questions.length; });
    el.innerHTML = wrap(head(t('room.title'), G.rooms.code ? esc(t('room.code', { code: '' })) + ' <b class="code">' + esc(G.rooms.code) + '</b>' : '') +
      '<p class="muted">' + esc(t('room.invite')) + ' ' + esc(t(playersMode || /^p:/.test(s.pack) ? 'room.ownLang' : 'room.mixedLang')) + '</p>' +
      '<div class="cols">' +
        '<div class="form"><div><h3>' + esc(t('room.players', { n: players.length, max: max })) + '</h3><ul class="plist">' + players.map(function (p) {
          var c = st['players.' + p.id + '.qs'];
          return '<li class="' + (p.connected === false ? 'off' : '') + '"><img src="' + esc(avatarOf(p)) + '" alt="" width="40" height="40"><span class="nm">' + esc(p.name || '?') + (p.id === G.rooms.me ? ' <em>(' + esc(t('board.you')) + ')</em>' : '') + '</span>' +
            (playersMode ? '<small>' + esc(t('questionsN', { n: Array.isArray(c) ? Math.min(c.length, E.ROOM_LIMITS.perPlayer) : 0 })) + '</small>' : '') +
            (p.id === G.rooms.hostId ? '<small>' + esc(t('room.host')) + '</small>' : '') +
            (p.id !== G.rooms.me && G.rooms.report ? '<button type="button" class="btn-report" data-report="' + esc(p.id) + '" aria-label="' + esc(t('room.reportPlayer', { name: p.name || '?' })) + '">' + esc(t('room.report')) + '</button>' : '') + '</li>';
        }).join('') + '</ul></div>' +
      (playersMode ? '<div class="form contrib"><h3>' + esc(t('room.contribTitle')) + '</h3><p class="muted small">' + esc(t('room.contribHelp', { n: E.ROOM_LIMITS.perPlayer })) + '</p>' +
        (Array.isArray(mine) && mine.length ? '<p class="contrib-done">' + esc(t('room.contribDone', { n: mine.length })) + '</p><div class="actions-row"><button type="button" class="btn small" id="c-undo">' + esc(t('room.contribUndo')) + '</button></div>'
          : myPacks.length ? '<div class="inline">' + '<select id="c-pack" aria-label="' + esc(t('quick.pack')) + '">' + myPacks.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name + ' (' + p.questions.length + ')') + '</option>'; }).join('') + '</select><button type="button" class="btn" id="c-add">' + esc(t('room.contribAdd')) + '</button></div>'
          : '<p class="muted">' + esc(t('room.contribNoPack')) + '</p>') +
        '<div class="actions-row"><button type="button" class="btn small" id="c-editor">' + esc(t('mode.editor')) + '</button></div>' +
        '<p class="muted small">' + esc(t('room.contribTotal', { n: total })) + '</p></div>' : '') +
        '</div>' +
        '<div class="form"><h3>' + esc(t('room.settings')) + '</h3>' + (host ? '' : '<p class="muted">' + esc(t('room.hostOnly')) + '</p>') +
          (host ? selectField('m-src', t('room.source'), srcOptions, s.pack) : '<p class="summary">' + esc(srcLabel(s)) + '</p>') +
          (s.pack === 'core' || s.pack === 'all' ? '<div class="field"><span class="field-label">' + esc(t('quick.categories')) + '</span>' + catChips(s.cats, !host) + '</div>' : '') +
          (host ? (playersMode ? '' : seg('m-diff', [['mixed', t('diff.mixed')], [1, t('diff.1')], [2, t('diff.2')], [3, t('diff.3')], ['ramp', t('diff.ramp')]], s.diff, t('diff.label'))) +
            seg('m-count', [[5, '5'], [10, '10'], [15, '15'], [20, '20']], s.count, t('quick.count')) +
            seg('m-time', [[10, t('seconds', { n: 10 })], [15, t('seconds', { n: 15 })], [20, t('seconds', { n: 20 })], [30, t('seconds', { n: 30 })]], s.timeSec, t('quick.time')) +
            seg('m-jokers', [[1, t('on')], [0, t('off')]], s.jokers ? 1 : 0, t('quick.jokers'))
          : '<p class="summary">' + (playersMode ? '' : esc(diffName(s.diff)) + ' · ') + esc(t('questionsN', { n: s.count })) + ' · ' + esc(t('seconds', { n: s.timeSec })) + ' · ' + esc(t('quick.jokers')) + ': ' + esc(t(s.jokers ? 'on' : 'off')) + '</p>') +
        '</div>' +
      '</div>' +
      '<div class="actions-row stick">' + (host ? '<button type="button" class="btn primary big" id="room-start"' + (can ? ' data-autofocus' : ' disabled') + '>' + esc(t('room.start')) + '</button>' : '<p class="muted waiting">' + esc(t('room.waitingHost')) + '</p>') +
        '<button type="button" class="btn big" id="room-leave">' + esc(t('room.leave')) + '</button></div>' +
      (host && activePlayers().length < 2 ? '<p class="hint">' + esc(t('room.needPlayers')) + '</p>' : host && playersMode && total < 3 ? '<p class="hint">' + esc(t('room.contribNeed')) + '</p>' : ''), 'plain broad');
    if (host) {
      var upd = function (patch) { var cur = hostCurrent(); if (!cur || cur.phase !== 'lobby') return; var ns = E.sanitizeSettings(Object.assign({}, cur.settings, patch)); P.prefs.room = ns; saveProfile(); hostSet(Object.assign({}, cur, { settings: ns })); };
      bindChips(el, function () { return (hostCurrent() || m).settings.cats; }, function (v) { upd({ cats: v }); });
      bindSeg(el, 'm-diff', function (v) { upd({ diff: v }); });
      bindSeg(el, 'm-count', function (v) { upd({ count: v }); });
      bindSeg(el, 'm-time', function (v) { upd({ timeSec: v }); });
      bindSeg(el, 'm-jokers', function (v) { upd({ jokers: Boolean(v) }); });
      $('m-src').addEventListener('change', function () { var v = $('m-src').value; var pk = /^p:/.test(v) ? packById(v.slice(2)) : null; A.play('tap'); upd({ pack: v, packName: pk ? pk.name : '' }); });
      $('room-start').addEventListener('click', function () { A.play('go'); hostStart(); });
    }
    var add = $('c-add');
    if (add) add.addEventListener('click', function () {
      var pk = packById($('c-pack').value); if (!pk) return;
      var list = E.contribution(pk.questions, Date.now());
      if (!list.length) return toast(t('room.contribNoPack'), 'bad');
      A.play('joker');
      G.rooms.setMyState('qs', list).then(function () { if (screen === 'room') RENDER.room({ noFocus: true }); }).catch(function () { toast(t('room.contribFail'), 'bad'); });
    });
    var undo = $('c-undo'); if (undo) undo.addEventListener('click', function () { A.play('tap'); G.rooms.setMyState('qs', null).catch(function () {}); });
    var ce = $('c-editor'); if (ce) ce.addEventListener('click', function () { A.play('tap'); ed.view = 'list'; show('editor'); });
    $('room-leave').addEventListener('click', function () { A.play('tap'); leaveRoom(); });
    el.querySelectorAll('[data-report]').forEach(function (b) { b.addEventListener('click', function () { reportPlayer(b.dataset.report); }); });
  };

  function mpQuestion(m, silent) {
    timerStop(); clearTimeout(play && play.nextT);
    var q = qOf(m, m.qids[m.idx]);
    if (!q) { mp.waitingQs = true; return false; } // sorular odadan henüz gelmedi; 'qs' gelince yeniden denenir
    mp.waitingQs = false;
    var author = E.authorOf(m);
    play = { kind: 'mp', m: m, q: q, order: E.choiceOrder(m.seed, q.id), locked: true, answered: false, mpJoker: null, fiftyUsedNow: false, qStart: 0, nextT: 0, isAuthor: author === G.rooms.me };
    if (screen !== 'play') { $('hud-score').dataset.v = (mpSeat() || {}).score || 0; show('play'); }
    $('live').hidden = false; $('keys-hint').hidden = true;
    renderQuestion(q, play.order, {});
    var by = $('q-by'); var ap = author ? playerById(author) || { name: (m.seats[author] || {}).name } : null;
    by.hidden = !ap; if (ap) by.textContent = t('room.askedBy', { name: ap.name || '?' });
    renderHud(); renderJokers(); renderLive(); setAnswersLocked(true);
    $('timer-num').textContent = m.settings.timeSec; $('timebar').style.transform = 'scaleX(1)';
    if (play.isAuthor) { var rv = $('reveal'); rv.hidden = false; rv.innerHTML = '<p class="locked-line">' + esc(t('room.yourTurnWatch')) + '</p>'; }
    if (silent) return;
    readyCountdown(E.MP.readyMs, function () {
      if (!play || play.kind !== 'mp' || play.m.seq !== m.seq || play.m.phase !== 'question') return;
      if (play.isAuthor) { timerStart(m.settings.timeSec * 1000, function () {}); return; }
      play.locked = false; setAnswersLocked(false); renderJokers();
      timerStart(m.settings.timeSec * 1000, function () { mpPick(null, null, true); });
    });
  }
  function mpPick(i, btn, timeout) {
    if (!play || play.kind !== 'mp' || play.answered || play.isAuthor) return;
    play.answered = true; play.locked = true;
    var ms = timeout ? play.m.settings.timeSec * 1000 : timerElapsed();
    timerFreeze(); setAnswersLocked(true);
    if (btn) { btn.classList.add('chosen'); A.play('lock'); }
    var payload = { t: 'ans', seq: play.m.seq, choice: timeout ? null : i, ms: Math.round(ms), joker: play.mpJoker, fifty: play.fiftyUsedNow };
    if (G.rooms.isHost) hostHandleAnswer(G.rooms.me, payload); else G.rooms.send(payload, { to: 'host' }).catch(function () {});
    renderJokers(); renderLive();
    var el = $('reveal'); el.hidden = false; el.innerHTML = '<p class="locked-line">' + esc(t('play.locked')) + '</p>';
  }
  function mpJoker(j) {
    var seat = mpSeat(); if (!seat || seat.used[j] || play.answered) return;
    A.play('joker');
    if (j === 'fifty') { play.fiftyUsedNow = true; hideTwo(play.q, play.m.seed + ':' + play.q.id + ':' + G.rooms.me); }
    else play.mpJoker = play.mpJoker === j ? null : j;
    renderJokers();
  }
  function mpReveal(m) {
    timerFreeze(); $('ready').hidden = true;
    play.locked = true; play.answered = true;
    var q = play.q; var me = m.results && m.results[G.rooms.me];
    markAnswers(m.answer, me ? me.choice : null);
    // kaç kişi hangi seçeneği seçti
    $('answers').querySelectorAll('.ans').forEach(function (b) { var n = (m.dist || [])[Number(b.dataset.i)] || 0; var d = b.querySelector('.dist'); if (n) { d.textContent = n; d.classList.add('show'); } });
    if (me && me.author) {
      var res = m.results || {}; var others = Object.keys(res).filter(function (k) { return !res[k].author; });
      var right = others.filter(function (k) { return res[k].correct; }).length;
      A.play('star', 1); renderHud(); renderJokers(); renderLive(true);
      showReveal({ authorNote: t('room.yourQuestionResult', { n: right, total: others.length }), q: q, mpNote: m.idx + 1 >= m.qids.length ? t('room.podium') + '…' : t('play.nextIn', { n: Math.round(E.MP.revealMs / 1000) }) });
      return;
    }
    if (me) {
      if (me.correct) { A.play('correct', (mpSeat() || {}).streak); var target = $('answers').querySelector('.ans.right'); if (target) FX.floatText(target, '+' + num(me.points), 'ok'); }
      else { A.play(me.choice === null ? 'timeout' : 'wrong'); FX.shake($('qcard')); }
    }
    renderHud(); renderJokers(); renderLive(true);
    var last = m.idx + 1 >= m.qids.length;
    showReveal({ correct: Boolean(me && me.correct), timeout: me ? me.choice === null : true, points: me ? me.points : 0, speed: 0, mult: 1, q: q, mpNote: last ? t('room.podium') + '…' : t('play.nextIn', { n: Math.round(E.MP.revealMs / 1000) }) });
    if (!last) { var left = Math.round(E.MP.revealMs / 1000); var tick = function () { var n = $('next-in'); if (!n || !play || play.kind !== 'mp' || play.m.seq !== m.seq || play.m.phase !== 'reveal') return; left--; if (left > 0) { n.textContent = t('play.nextIn', { n: left }); setTimeout(tick, 1000); } }; setTimeout(tick, 1000); }
  }
  function renderLive(withDelta) {
    if (!play || play.kind !== 'mp') return;
    var m = play.m; var list = E.standings(m);
    $('live-list').innerHTML = list.map(function (s) {
      var p = playerById(s.id) || { id: s.id, name: s.name };
      var answered = m.phase === 'question' && m.answers && m.answers[s.id];
      var r = withDelta && m.results && m.results[s.id];
      var isAuthor = E.authorOf(m) === s.id;
      return '<li class="' + (s.id === G.rooms.me ? 'me' : '') + (p.connected === false ? ' off' : '') + '"><span class="rk">' + s.rank + '</span><img src="' + esc(avatarOf(p)) + '" alt="" width="28" height="28"><span class="nm">' + esc(p.name || s.name || '?') + '</span>' +
        (answered ? '<span class="ok-dot" title="' + esc(t('room.answered')) + '">' + ART.icon('check', 14) + '</span>' : '') +
        (isAuthor ? '<span class="ok-dot" title="' + esc(t('room.author')) + '">' + ART.icon('pen', 14) + '</span>' : '') +
        (r && !r.author ? '<span class="delta ' + (r.correct ? 'up' : 'zero') + '">' + (r.correct ? '+' + num(r.points) : '0') + '</span>' : '') +
        (s.streak >= 2 && !withDelta ? '<span class="streak">×' + s.streak + '</span>' : '') +
        '<b>' + esc(num(s.score)) + '</b>' + (s.id !== G.rooms.me && G.rooms.report ? '<button type="button" class="btn-report" data-report="' + esc(s.id) + '" aria-label="' + esc(t('room.reportPlayer', { name: p.name || s.name || '?' })) + '">' + esc(t('room.report')) + '</button>' : '') + '</li>';
    }).join('');
    $('live-list').querySelectorAll('[data-report]').forEach(function (b) { b.addEventListener('click', function () { reportPlayer(b.dataset.report); }); });
    if (m.phase === 'question' && play.answered) {
      var au = E.authorOf(m); var ids = connectedIds().filter(function (id) { return id !== au; }); var n = ids.filter(function (id) { return m.answers && m.answers[id]; }).length;
      var lp = $('reveal').querySelector('.locked-line'); if (lp) lp.innerHTML = esc(t('play.waiting', { n: n, total: ids.length }));
    }
  }
  function mpFinal(m) {
    endPlay(); clearTimeout(mp.hostTimer);
    var list = E.standings(m); var meRow = list.filter(function (s) { return s.id === G.rooms.me; })[0];
    // istatistikleri bir kez işle
    var roundKey = m.seed + ':' + m.round;
    if (meRow && mp.recordedRound !== roundKey) {
      mp.recordedRound = roundKey;
      var S = P.stats; var res = { newAch: [] };
      var mineQ = m.authors ? Object.keys(m.authors).filter(function (k) { return m.authors[k] === G.rooms.me; }).length : 0;
      S.games++; S.answered += m.qids.length - mineQ; S.correct += meRow.correct; S.bestCombo = Math.max(S.bestCombo, meRow.best);
      P.xp += E.xpForGame(meRow.score, meRow.correct);
      if (meRow.rank === 1 && list.length >= 2) { S.onlineWins++; grant('online-win', res); G.scores.submit('online-wins', S.onlineWins).catch(function () {}); }
      commonAchievements(res, meRow.best, null, meRow.correct, m.qids.length, true);
      G.scores.submit('correct', S.correct).catch(function () {});
      P.recent = P.recent.concat(m.qids.filter(function (id) { return coreBank.has(id); })).slice(-140);
      saveProfile(true);
    }
    show('podium', { m: m, list: list, me: meRow });
  }
  RENDER.podium = function (o) {
    var m = o.m || mpMatch(); if (!m) return;
    var list = o.list || E.standings(m); var meRow = o.me || list.filter(function (s) { return s.id === G.rooms.me; })[0];
    var top = list.slice(0, 3); var spots = [top[1], top[0], top[2]];
    var el = $('s-podium');
    var title = meRow && meRow.rank === 1 ? t('room.youWon') : top[0] ? t('room.winner', { name: top[0].name || '?' }) : t('room.podium');
    el.innerHTML = '<div class="split"><div class="podium" aria-hidden="true">' + spots.map(function (s, i) {
        if (!s) return '<div class="spot empty"></div>';
        var place = [2, 1, 3][i]; var p = playerById(s.id) || { id: s.id, name: s.name };
        return '<div class="spot p' + place + '" style="--d:' + ([1, 2, 0][i] * 260) + 'ms"><img src="' + esc(avatarOf(p)) + '" alt="" width="72" height="72"><b class="nm">' + esc(s.name || p.name || '?') + '</b><div class="block"><span>' + place + '</span></div></div>';
      }).join('') + '</div><div class="pane result"><div><h2 class="headline">' + esc(title) + '</h2>' + (meRow ? '<p class="muted">' + esc(t('room.yourRank', { n: meRow.rank })) + '</p>' : '') + '</div>' +
      '<ol class="rows">' + list.map(function (s) { var p = playerById(s.id) || s; return '<li class="' + (s.id === G.rooms.me ? 'me' : '') + '"><span class="rk">' + s.rank + '</span><img src="' + esc(avatarOf(p)) + '" alt="" width="32" height="32"><span class="nm">' + esc(s.name || '?') + '</span><b>' + esc(t('points', { n: s.score })) + '</b></li>'; }).join('') + '</ol>' +
      '<div class="actions-row">' + (G.rooms.isHost ? '<button type="button" class="btn primary big" id="pod-again" data-autofocus>' + esc(t('room.rematch')) + '</button>' : '<p class="muted waiting">' + esc(t('room.waitingHost')) + '</p>') +
      '<button type="button" class="btn big" id="pod-leave">' + esc(t('room.leave')) + '</button></div></div></div>';
    if (!o.noFocus) { if (meRow && meRow.rank === 1) { A.play('fanfare'); FX.confetti(200); } else A.play('star', 0); }
    var again = $('pod-again'); if (again) again.addEventListener('click', function () { A.play('tap'); var cur = hostCurrent(); hostSet(E.syncSeats(E.newMatch(cur.settings, Date.now()), activePlayers())); G.rooms.setProps({ started: false }).catch(function () {}); });
    $('pod-leave').addEventListener('click', function () { A.play('tap'); leaveRoom(); });
  };

  // ================================================================= klavye
  document.addEventListener('keydown', function (e) {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (!$('modal').hidden) { if (e.key === 'Escape') $('modal-no').click(); return; }
    if (e.key === 'Escape' && screen !== 'home' && screen !== 'loading') { e.preventDefault(); goBack(); return; }
    if (screen !== 'play' || !play) return;
    var k = e.key.toLowerCase(); var pos = ['1', '2', '3', '4'].indexOf(k); if (pos < 0) pos = ['a', 'b', 'c', 'd'].indexOf(k);
    if (pos >= 0 && !play.locked) { var b = $('answers').querySelectorAll('.ans')[pos]; if (b && !b.disabled) { e.preventDefault(); b.click(); } return; }
    if ((e.key === ' ' || e.key === 'Enter') && play.kind === 'solo' && !$('reveal').hidden && document.activeElement && document.activeElement.id !== 'btn-next') { e.preventDefault(); advanceSolo(); }
  });

  // ================================================================= dil
  G.on('lang', async function () {
    syncChrome();
    try { await loadBanks(G.i18n.lang); } catch (e) { /* önceki banka kalır */ }
    if (play && play.q) {
      var q;
      if (play.kind === 'solo') { play.bank = play.packAll ? fullBank : coreBank; q = play.bank.get(play.q.id); }
      else q = qOf(play.m, play.q.id);
      if (q) { play.q = q; $('q-text').textContent = q.q; $('q-cat').querySelector('span').textContent = catName(q.cat); $('answers').querySelectorAll('.ans').forEach(function (b) { b.querySelector('.txt').textContent = q.choices[Number(b.dataset.i)]; }); }
      renderJokers(); renderHud();
    }
    rerender();
  });
  G.on('player', function () { if (screen === 'home' || screen === 'settings') rerender(); });

  // ================================================================= açılış
  syncChrome();
  $('loading-text').textContent = t('loading');
  await loadPacks();
  try { await loadBanks(G.i18n.lang); }
  catch (e) { $('loading-text').textContent = t('loadFailed'); G.ready(); return; }
  G.i18n.apply();
  G.ready();
  if (G.rooms.inRoom) { hostEnsureMatch(); var m0 = mpMatch(); if (m0) onMatch(m0); else show('room'); }
  else show('home');
})();
