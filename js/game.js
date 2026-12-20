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
  if (MOTION_MQ.addEventListener) MOTION_MQ.addEventListener('change', applyMotion);
  document.addEventListener('pointerdown', function once() { A.unlock(); document.removeEventListener('pointerdown', once); });
  G.on('pause', function () { FX.setPaused(true); if (play && play.kind === 'solo') timerPause(true); });
  G.on('resume', function () { FX.setPaused(false); if (play && play.kind === 'solo') timerPause(false); });

  // ================================================================= soru bankaları
  var coreBank = E.createBank([]); var fullBank = E.createBank([]);
  var bankLang = null;
  function userPacks() { var p = G.storage.get('packs', []); return Array.isArray(p) ? p : []; }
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
  }
  function rebuildFull() {
    fullBank = E.createBank(coreBank.all());
    userPacks().forEach(function (p) { fullBank.add(p.questions || []); });
  }
  function bankFor(pack) { return pack === 'all' ? fullBank : coreBank; }

  // ================================================================= ekranlar
  var screen = 'loading';
  var SCREENS = ['loading', 'home', 'career', 'quick', 'play', 'result', 'board', 'stats', 'settings', 'room', 'podium'];
  var RENDER = {};
  function show(name, opts) {
    screen = name;
    SCREENS.forEach(function (s) { var el = $('s-' + s); if (el) el.hidden = s !== name; });
    var back = $('btn-back');
    back.hidden = name === 'home' || name === 'loading';
    $('brand').classList.toggle('compact', !back.hidden);
    document.body.dataset.screen = name;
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
  $('btn-settings').addEventListener('click', function () { if (screen === 'play' || screen === 'room') return; A.play('tap'); show('settings'); });
  $('btn-back').addEventListener('click', goBack);
  function goBack() {
    A.play('tap');
    if (screen === 'play') {
      if (play && play.kind === 'mp') return confirmBox(t('room.leave') + '?', function () { leaveRoom(); });
      return confirmBox(t('quitConfirm'), function () { endPlay(); show('home'); });
    }
    if (screen === 'room' || screen === 'podium') return confirmBox(t('room.leave') + '?', function () { leaveRoom(); });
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
      '<button type="button" class="chip all" aria-pressed="' + all + '"' + (disabled ? ' disabled' : '') + ' data-c="*">' + ART.icon('star', 16) + esc(t('cat.all')) + '</button>' +
      E.CATEGORIES.map(function (c) {
        var on = !all && selected.indexOf(c) >= 0;
        return '<button type="button" class="chip" style="--cc:' + ART.catColor(c) + '" aria-pressed="' + on + '"' + (disabled ? ' disabled' : '') + ' data-c="' + c + '">' + ART.catIcon(c, 16) + esc(catName(c)) + '</button>';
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
    el.innerHTML =
      '<div class="hero"><h1>' + esc(t('title')) + '</h1><p class="muted">' + esc(t('tagline')) + '</p></div>' +
      '<div class="profile card">' +
        '<div class="ring" style="--p:' + lv.progress.toFixed(3) + '"><img src="' + esc(myAvatar()) + '" alt="" width="64" height="64"></div>' +
        '<div class="who"><b>' + esc(myName()) + '</b>' +
          '<div class="tags"><span class="tag accent">' + esc(t('rank.' + E.rankFor(lv.level))) + '</span><span class="tag">' + esc(t('profile.level', { n: lv.level })) + '</span><span class="tag">' + ART.icon('star', 14) + ' ' + stars + '</span></div>' +
          '<div class="xpbar" title="' + esc(t('profile.xp', { xp: lv.xp, next: lv.to })) + '"><span style="width:' + (lv.progress * 100).toFixed(1) + '%"></span></div>' +
          '<small class="muted">' + esc(t('profile.summary', { correct: P.stats.correct, acc: accuracy() })) + '</small>' +
          (G.player.signedIn || G.env !== 'hub' ? '' : '<a href="#" class="link" id="sign-in">' + esc(t('signIn')) + '</a>') +
        '</div></div>' +
      '<div class="modes">' +
        tile('career', 'career', t('mode.career'), t('mode.careerDesc'), t('career.stars', { n: stars, max: 36 }), '#fb923c') +
        tile('quick', 'quick', t('mode.quick'), t('mode.quickDesc'), '', '#38bdf8') +
        tile('survival', 'survival', t('mode.survival'), t('mode.survivalDesc'), P.stats.survivalBest ? t('board.yourBest', { n: P.stats.survivalBest }) : '', '#ef4444') +
        tile('daily', 'daily', t('mode.daily'), dailyDone ? t('mode.dailyDone', { score: dailyDone.score }) : t('mode.dailyDesc'), P.daily.streak > 1 ? ART.icon('flame', 14) + ' ' + P.daily.streak : '', '#facc15', dailyDone) +
        tile('online', 'online', t('mode.online'), t('mode.onlineDesc'), '', '#34d399', false, 'wide') +
      '</div>' +
      '<div class="minor">' +
        '<button type="button" class="btn ghost" data-go="board">' + ART.icon('trophy', 18) + esc(t('mode.board')) + '</button>' +
        '<button type="button" class="btn ghost" data-go="stats">' + ART.icon('stats', 18) + esc(t('mode.stats')) + '</button>' +
      '</div>';
    el.querySelectorAll('[data-mode]').forEach(function (b) { b.addEventListener('click', function () { A.play('tap'); openMode(b.dataset.mode); }); });
    el.querySelectorAll('[data-go]').forEach(function (b) { b.addEventListener('click', function () { A.play('tap'); show(b.dataset.go); }); });
    var si = $('sign-in'); if (si) si.addEventListener('click', function (e) { e.preventDefault(); G.ui.signIn(); });
  };
  function tile(mode, icon, name, desc, meta, color, done, cls) {
    return '<button type="button" class="tile ' + (cls || '') + (done ? ' done' : '') + '" data-mode="' + mode + '" style="--tc:' + color + '">' +
      '<span class="tile-ic">' + ART.icon(icon, 26) + '</span><span class="tile-body"><b>' + esc(name) + '</b><small>' + esc(desc) + '</small>' + (meta ? '<em>' + (meta.indexOf('<svg') >= 0 ? meta : esc(meta)) + '</em>' : '') + '</span>' +
      (done ? '<span class="tile-done">' + ART.icon('check', 18) + '</span>' : '') + '</button>';
  }
  function openMode(mode) {
    if (mode === 'career') return show('career');
    if (mode === 'quick') return show('quick');
    if (mode === 'survival') return startSurvival();
    if (mode === 'daily') { if (P.daily.results[E.dayKey()]) return toast(t('mode.dailyDone', { score: P.daily.results[E.dayKey()].score })); return startDaily(); }
    if (mode === 'online') return openOnline();
  }

  // ================================================================= KARİYER
  var selectedStage = null;
  RENDER.career = function () {
    var el = $('s-career');
    var stars = E.careerStars(P.career);
    var width = Math.min(680, (el.clientWidth || window.innerWidth) - 8);
    var path = ART.careerPath(E.CAREER.length, width);
    if (selectedStage === null) { selectedStage = 0; E.CAREER.forEach(function (c, i) { if (E.careerUnlocked(P.career, i)) selectedStage = i; }); }
    var nodes = E.CAREER.map(function (c, i) {
      var p = path.points[i]; var open = E.careerUnlocked(P.career, i); var pr = P.career[c.id];
      var st = pr ? pr.stars : 0;
      return '<button type="button" class="node' + (open ? '' : ' locked') + (st === 3 ? ' gold' : '') + (c.boss ? ' boss' : '') + (i === selectedStage ? ' sel' : '') + '" data-i="' + i + '" style="left:' + (p[0] / width * 100).toFixed(2) + '%;top:' + p[1] + 'px" aria-label="' + esc(t('career.stage', { n: i + 1 }) + ': ' + t('career.names.' + c.id)) + '">' +
        '<span class="node-n">' + (open ? (i + 1) : ART.icon('lock', 18)) + '</span>' +
        '<span class="node-stars">' + [0, 1, 2].map(function (k) { return '<i class="' + (k < st ? 'on' : '') + '">' + ART.icon('star', 12) + '</i>'; }).join('') + '</span></button>';
    }).join('');
    var done = 0; E.CAREER.forEach(function (c, i) { if (E.careerUnlocked(P.career, i)) done = i; });
    el.innerHTML =
      '<div class="sec-head"><h2>' + esc(t('career.title')) + '</h2><span class="pill gold">' + ART.icon('star', 16) + ' ' + esc(t('career.stars', { n: stars, max: 36 })) + '</span></div>' +
      '<div class="map" style="height:' + path.height + 'px;max-width:' + width + 'px"><svg viewBox="0 0 ' + width + ' ' + path.height + '" preserveAspectRatio="none" aria-hidden="true">' +
        '<path class="road" d="' + path.d + '"/><path class="road-done" d="' + path.d + '" pathLength="100" style="stroke-dasharray:' + ((done / (E.CAREER.length - 1)) * 100).toFixed(1) + ' 100"/></svg>' + nodes + '</div>' +
      '<div class="stage-panel card" id="stage-panel"></div>';
    el.querySelectorAll('.node').forEach(function (b) { b.addEventListener('click', function () { A.play('tap'); selectedStage = Number(b.dataset.i); RENDER.career(); var sp = $('stage-panel'); if (sp) sp.scrollIntoView({ block: 'nearest', behavior: FX.reduced ? 'auto' : 'smooth' }); }); });
    renderStagePanel();
  };
  function renderStagePanel() {
    var i = selectedStage; var c = E.CAREER[i]; var open = E.careerUnlocked(P.career, i); var pr = P.career[c.id];
    var cats = c.cats || E.CATEGORIES;
    $('stage-panel').innerHTML =
      '<div class="sp-head"><span class="pill">' + esc(t('career.stage', { n: i + 1 })) + (c.boss ? ' · ' + esc(t('career.boss')) : '') + '</span><h3>' + esc(t('career.names.' + c.id)) + '</h3></div>' +
      '<div class="sp-cats">' + cats.map(function (k) { return '<span class="mini-cat" style="--cc:' + ART.catColor(k) + '" title="' + esc(catName(k)) + '">' + ART.catIcon(k, 18) + '</span>'; }).join('') + '</div>' +
      '<p class="muted">' + esc(diffName(c.diff)) + ' · ' + esc(t('questionsN', { n: 10 })) + ' · ' + esc(t('seconds', { n: c.time })) + '</p>' +
      '<p class="muted small">' + esc(t('career.rule')) + '</p>' +
      (pr ? '<p class="small">' + esc(t('career.best', { score: pr.best || 0 })) + '</p>' : '') +
      (open ? '<button type="button" class="btn primary big" id="stage-go" data-autofocus>' + esc(t('start')) + '</button>' : '<p class="locked-note">' + ART.icon('lock', 16) + ' ' + esc(t('career.locked')) + '</p>');
    var go = $('stage-go'); if (go) go.addEventListener('click', function () { startCareer(i); });
  }
  var resizeT = 0;
  window.addEventListener('resize', function () { clearTimeout(resizeT); resizeT = setTimeout(function () { if (screen === 'career') RENDER.career(); }, 150); });

  // ================================================================= HIZLI OYUN AYARLARI
  RENDER.quick = function () {
    var Q = P.prefs.quick; var el = $('s-quick');
    var hasPacks = userPacks().length > 0;
    if (!hasPacks) Q.pack = 'core';
    var avail = bankFor(Q.pack).all().filter(function (q) { return (!Q.cats || Q.cats.indexOf(q.cat) >= 0) && (typeof Q.diff !== 'number' || q.diff === Q.diff); }).length;
    el.innerHTML =
      '<div class="sec-head"><h2>' + esc(t('quick.title')) + '</h2></div>' +
      '<div class="card form">' +
        '<div class="field"><span class="field-label">' + esc(t('quick.categories')) + '</span>' + catChips(Q.cats) + '</div>' +
        seg('diff', [['mixed', t('diff.mixed')], [1, t('diff.1')], [2, t('diff.2')], [3, t('diff.3')], ['ramp', t('diff.ramp')]], Q.diff, t('diff.label')) +
        seg('count', [[5, '5'], [10, '10'], [15, '15'], [20, '20']], Q.count, t('quick.count')) +
        seg('time', [[10, t('seconds', { n: 10 })], [15, t('seconds', { n: 15 })], [20, t('seconds', { n: 20 })], [30, t('seconds', { n: 30 })]], Q.time, t('quick.time')) +
        seg('jokers', [[1, t('on')], [0, t('off')]], Q.jokers ? 1 : 0, t('quick.jokers')) +
        (hasPacks ? seg('pack', [['core', t('quick.packCore')], ['all', t('quick.packAll')]], Q.pack, t('quick.pack')) : '') +
        '<p class="muted small">' + esc(t('quick.available', { n: avail })) + '</p>' +
        '<button type="button" class="btn primary big" id="quick-go" data-autofocus' + (avail ? '' : ' disabled') + '>' + esc(t('start')) + '</button>' +
      '</div>';
    bindChips(el, function () { return Q.cats; }, function (s) { Q.cats = s; saveProfile(); RENDER.quick({ noFocus: true }); });
    bindSeg(el, 'diff', function (v) { Q.diff = v; saveProfile(); RENDER.quick({ noFocus: true }); });
    bindSeg(el, 'count', function (v) { Q.count = v; saveProfile(); });
    bindSeg(el, 'time', function (v) { Q.time = v; saveProfile(); });
    bindSeg(el, 'jokers', function (v) { Q.jokers = Boolean(v); saveProfile(); });
    bindSeg(el, 'pack', function (v) { Q.pack = v; saveProfile(); RENDER.quick({ noFocus: true }); });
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
  var CIRC = 2 * Math.PI * 19;

  function timerStart(limitMs, onEnd) {
    timerStop();
    timer.start = performance.now(); timer.limit = limitMs; timer.onEnd = onEnd; timer.paused = false; timer.lastSec = -1;
    $('timer').classList.remove('warn', 'off');
    var frame = function () {
      var rem = Math.max(0, timer.limit - timerElapsed());
      var k = rem / timer.limit;
      $('timer-bar').style.strokeDashoffset = (CIRC * (1 - k)).toFixed(2);
      $('timebar').style.transform = 'scaleX(' + k.toFixed(4) + ')';
      var sec = Math.ceil(rem / 1000);
      if (sec !== timer.lastSec) {
        $('timer-num').textContent = sec; timer.lastSec = sec;
        var warn = rem <= 5000; $('timer').classList.toggle('warn', warn); $('timebar').parentNode.classList.toggle('warn', warn);
        if (warn && sec > 0) A.play('tick', sec <= 3);
      }
      if (rem <= 0) { var fn = timer.onEnd; timerStop(); if (fn) fn(); return; }
      timer.raf = requestAnimationFrame(frame);
    };
    $('timer-bar').style.strokeDasharray = CIRC.toFixed(2);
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

  /** Soruyu çizer. q: soru, order: ekrandaki sıra (sorudaki indeksler), opts: { hidden: [...], total, n } */
  function renderQuestion(q, order, opts) {
    var color = ART.catColor(q.cat);
    $('qcard').style.setProperty('--cc', color);
    $('q-cat').innerHTML = ART.catIcon(q.cat, 18) + '<span>' + esc(catName(q.cat)) + '</span>';
    $('q-diff').innerHTML = [1, 2, 3].map(function (d) { return '<i class="' + (d <= q.diff ? 'on' : '') + '"></i>'; }).join('');
    $('q-diff').setAttribute('title', diffName(q.diff));
    $('q-text').textContent = q.q;
    FX.pop($('qcard'));
    var hidden = opts.hidden || [];
    $('answers').innerHTML = order.map(function (qi, pos) {
      return '<button type="button" class="ans' + (hidden.indexOf(qi) >= 0 ? ' gone' : '') + '" data-i="' + qi + '"' + (hidden.indexOf(qi) >= 0 ? ' disabled' : '') + ' style="--d:' + (pos * 60) + 'ms">' +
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
    $('hud-progress').textContent = total ? t('play.progress', { n: n, total: total }) : '#' + n;
    var sEl = $('hud-score'); var prev = Number(sEl.dataset.v || 0);
    FX.countUp(sEl, prev, score, 600, num); sEl.dataset.v = score;
    var cb = $('hud-combo');
    if (streak >= 2) { cb.hidden = false; cb.innerHTML = ART.icon('flame', 16) + '<span>' + esc(t('play.combo', { mult: num(E.comboMultiplier(streak)) })) + '</span>'; cb.dataset.level = Math.min(streak, 5); }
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
        ART.icon(j, 22) + '<span>' + esc(t('joker.' + j)) + '</span>' + (active ? '<em>' + esc(t('joker.active')) + '</em>' : left ? '' : '<em>' + esc(t('joker.used')) + '</em>') + '</button>';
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
    $('timer-num').textContent = g.timeSec; $('timer-bar').style.strokeDashoffset = 0; $('timebar').style.transform = 'scaleX(1)';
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
    if (r.correct) head = '<div class="verdict ok">' + ART.icon('check', 22) + '<b>' + esc(t('play.correct')) + '</b><span class="pts">+' + esc(num(r.points)) + '</span></div>';
    else head = '<div class="verdict bad">' + ART.icon(r.timeout ? 'time' : 'cross', 22) + '<b>' + esc(r.timeout ? t('play.timeUp') : t('play.wrong')) + '</b>' +
      (r.lifeLost ? '<span class="sub">' + ART.icon('heart', 14) + ' ' + esc(t('play.lifeLost')) + '</span>' : '') + (r.shield ? '<span class="sub">' + ART.icon('shield', 14) + ' ' + esc(t('play.shieldSaved')) + '</span>' : '') + '</div>' +
      '<p class="answer-was">' + esc(t('play.answerWas', { answer: q.choices[q.answer] })) + '</p>';
    var parts = r.correct && r.speed ? '<p class="breakdown">' + esc(t('play.speedBonus', { n: r.speed })) + (r.mult > 1 ? ' · ×' + esc(num(r.mult)) : '') + '</p>' : '';
    var fact = q.fact ? '<div class="fact"><b>' + ART.icon('book', 16) + esc(t('play.didYouKnow')) + '</b><p>' + esc(q.fact) + '</p></div>' : '';
    var next = r.mpNote ? '<p class="muted small" id="next-in">' + esc(r.mpNote) + '</p>' : '<button type="button" class="btn primary" id="btn-next">' + esc(play.g && play.g.over ? t('continue') : t('next')) + '</button>';
    el.innerHTML = head + parts + fact + next;
    el.hidden = false; FX.pop(el);
    var nb = $('btn-next');
    if (nb) {
      nb.addEventListener('click', advanceSolo); nb.focus({ preventScroll: true });
      if (r.auto) { clearTimeout(play.nextT); play.nextT = setTimeout(advanceSolo, q.fact ? 7000 : (r.correct ? 1800 : 2600)); }
    }
    if (window.innerWidth < 700) el.scrollIntoView({ block: 'nearest', behavior: FX.reduced ? 'auto' : 'smooth' });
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
      '<div class="result card">' +
        '<p class="pill">' + esc(t('mode.' + r.mode)) + (r.mode === 'career' ? ' · ' + esc(t('career.names.' + E.CAREER[r.stage].id)) : '') + '</p>' +
        '<h2 class="headline">' + esc(headline) + '</h2>' +
        (r.mode === 'career' ? '<div class="big-stars">' + [0, 1, 2].map(function (i) { return '<i data-k="' + i + '">' + ART.icon('star', 44) + '</i>'; }).join('') + '</div>' : '') +
        '<div class="big-score"><b id="res-score">0</b><span>' + esc(t('play.score')) + '</span>' + (r.newBest ? '<em class="new-best">' + esc(t('result.newBest')) + '</em>' : '') + '</div>' +
        '<div class="stat-grid">' +
          stat(t('result.correct'), r.correct + ' / ' + r.total) +
          stat(t('result.accuracy'), pct(ratio)) +
          stat(t('result.bestCombo'), r.bestStreak) +
          stat(t('result.fastest'), r.fastest === null ? '–' : num(Math.round(r.fastest / 100) / 10) + ' s') +
        '</div>' +
        '<div class="xp-gain"><div class="xp-row"><span>' + esc(t('profile.level', { n: r.after.level })) + '</span><b>' + esc(t('result.xpGain', { n: r.xp })) + '</b></div><div class="xpbar big"><span id="res-xp" style="width:' + (r.before.level === r.after.level ? r.before.progress * 100 : 0).toFixed(1) + '%"></span></div>' +
          (r.after.level > r.before.level ? '<p class="level-up">' + ART.icon('crown', 18) + esc(t('result.levelUp', { n: r.after.level })) + '</p>' : '') + '</div>' +
        (r.newAch.length ? '<div class="new-ach">' + r.newAch.map(function (id) { return '<span class="badge-chip">' + ART.icon('star', 16) + esc(t('ach.' + id)) + '</span>'; }).join('') + '</div>' : '') +
        (r.mode === 'daily' ? '<p class="muted small">' + esc(t('result.dailyShare', { correct: r.correct, total: r.total, score: r.score })) + '</p>' : '') +
        '<div class="row-btns">' +
          (nextStage ? '<button type="button" class="btn primary" id="res-next" data-autofocus>' + esc(t('result.nextStage')) + '</button>' : '') +
          (r.mode !== 'daily' ? '<button type="button" class="btn ' + (nextStage ? '' : 'primary') + '" id="res-again"' + (nextStage ? '' : ' data-autofocus') + '>' + esc(t('again')) + '</button>' : '') +
          '<button type="button" class="btn ghost" id="res-menu">' + esc(t('menu')) + '</button>' +
        '</div>' +
        '<details class="review"><summary>' + esc(t('result.review')) + '</summary><ol>' + r.history.map(function (h) {
          var q = r.bank.get(h.id); if (!q) return '';
          return '<li class="' + (h.skipped ? 'skip' : h.correct ? 'ok' : 'bad') + '"><span class="rv-ic">' + ART.icon(h.skipped ? 'skip' : h.correct ? 'check' : 'cross', 16) + '</span><div><p>' + esc(q.q) + '</p><small>' +
            (h.skipped ? esc(t('play.skipped')) : (!h.correct && h.choice !== null ? '<s>' + esc(q.choices[h.choice]) + '</s> · ' : '') + '<b>' + esc(q.choices[q.answer]) + '</b>' + (h.points ? ' · +' + esc(num(h.points)) : '')) + '</small></div></li>';
        }).join('') + '</ol></details>' +
      '</div>';
    FX.countUp($('res-score'), 0, r.score, 1100, num);
    setTimeout(function () { var x = $('res-xp'); if (x) x.style.width = (r.after.progress * 100).toFixed(1) + '%'; }, 300);
    if (r.mode === 'career') el.querySelectorAll('.big-stars i').forEach(function (s, i) { if (i < r.stars) setTimeout(function () { s.classList.add('on'); A.play('star', i); }, 500 + i * 380); });
    if (ratio === 1 && r.total >= 5) { A.play('fanfare'); FX.confetti(160); } else if (ratio >= 0.6 || (r.mode === 'career' && r.cleared)) A.play('fanfare'); else A.play('lose');
    var a = $('res-again'); if (a) a.addEventListener('click', function () { A.play('tap'); replay(r); });
    var n = $('res-next'); if (n) n.addEventListener('click', function () { A.play('tap'); selectedStage = r.stage + 1; startCareer(r.stage + 1); });
    $('res-menu').addEventListener('click', function () { A.play('tap'); show(r.mode === 'career' ? 'career' : 'home'); });
  };
  function pct(r) { return G.i18n.number(r, { style: 'percent', maximumFractionDigits: 0 }); }
  function stat(label, value) { return '<div class="stat"><b>' + esc(String(value)) + '</b><span>' + esc(label) + '</span></div>'; }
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
    el.innerHTML = '<div class="sec-head"><h2>' + esc(t('board.title')) + '</h2></div>' +
      '<div class="tabs" role="tablist">' + BOARDS.map(function (b) { return '<button type="button" role="tab" aria-selected="' + (b[0] === boardTab) + '" data-b="' + b[0] + '">' + esc(t(b[1])) + '</button>'; }).join('') + '</div>' +
      '<div class="card board-list" id="board-list"><div class="loader small"><span></span><span></span><span></span></div></div>';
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
    el.innerHTML = '<div class="sec-head"><h2>' + esc(t('stats.title')) + '</h2></div>' +
      '<div class="stat-grid card">' + stat(t('stats.games'), num(S.games)) + stat(t('stats.answered'), num(S.answered)) + stat(t('stats.correct'), num(S.correct)) + stat(t('stats.accuracy'), pct(accuracy() / 100)) + stat(t('stats.bestCombo'), S.bestCombo) + stat(t('stats.dailyStreak'), P.daily.streak || 0) + '</div>' +
      '<div class="card"><h3>' + esc(t('stats.byCategory')) + '</h3>' + (S.answered ? ART.radar(E.CATEGORIES, vals, labels) +
        '<ul class="cat-bars">' + E.CATEGORIES.map(function (c) { var x = S.byCat[c] || [0, 0]; return '<li style="--cc:' + ART.catColor(c) + '">' + ART.catIcon(c, 16) + '<span>' + esc(catName(c)) + '</span><i><b style="width:' + (vals[c] * 100).toFixed(0) + '%"></b></i><em>' + x[0] + '/' + x[1] + '</em></li>'; }).join('') + '</ul>'
        : '<p class="muted">' + esc(t('stats.noData')) + '</p>') + '</div>' +
      '<div class="card"><h3>' + esc(t('stats.achievements')) + ' · ' + Object.keys(P.ach).filter(function (k) { return ACH.indexOf(k) >= 0; }).length + '/' + ACH.length + '</h3><ul class="ach-grid">' + ACH.map(function (id) {
        var on = Boolean(P.ach[id]); var hide = !on && HIDDEN_ACH.indexOf(id) >= 0;
        return '<li class="' + (on ? 'on' : '') + '"><span class="ach-ic">' + ART.icon(on ? 'star' : hide ? 'lock' : 'star', 22) + '</span><div><b>' + esc(hide ? t('stats.hidden') : t('ach.' + id)) + '</b><small>' + esc(hide ? '???' : t('ach.' + id + '.d')) + '</small></div></li>';
      }).join('') + '</ul></div>';
  };

  // ================================================================= AYARLAR
  RENDER.settings = function () {
    var el = $('s-settings');
    var packs = userPacks();
    el.innerHTML = '<div class="sec-head"><h2>' + esc(t('settings.title')) + '</h2></div>' +
      '<div class="card form">' +
        '<label class="field"><span class="field-label">' + esc(t('settings.language')) + '</span><select id="set-lang">' + G.i18n.languages.map(function (l) { return '<option value="' + l + '"' + (l === G.i18n.lang ? ' selected' : '') + '>' + esc(G.i18n.name(l)) + '</option>'; }).join('') + '</select></label>' +
        '<div class="field"><span class="field-label">' + esc(t('settings.name')) + '</span>' + (G.player.signedIn ? '<p class="muted small">' + esc(G.player.name || '') + ' · ' + esc(t('settings.nameLocked')) + '</p>'
          : '<div class="inline"><input id="set-name" maxlength="24" autocomplete="nickname" value="' + esc(G.player.name || '') + '" placeholder="' + esc(t('settings.namePlaceholder')) + '"><button type="button" class="btn" id="set-name-save">' + esc(t('settings.nameSave')) + '</button></div>') + '</div>' +
        seg('sound', [[1, t('on')], [0, t('off')]], P.prefs.sound ? 1 : 0, t('settings.sound')) +
        '<label class="field"><span class="field-label">' + esc(t('settings.volume')) + '</span><input type="range" id="set-vol" min="0" max="100" value="' + Math.round(P.prefs.volume * 100) + '"></label>' +
        seg('motion', [['system', t('settings.motionSystem')], ['on', t('on')], ['off', t('off')]], P.prefs.motion, t('settings.motion')) +
      '</div>' +
      '<div class="card form"><h3>' + esc(t('settings.packs')) + '</h3><p class="muted small">' + esc(t('settings.packsHelp')) + '</p>' +
        (packs.length ? '<ul class="packs">' + packs.map(function (p, i) { return '<li><b>' + esc(p.name) + '</b><span class="muted">' + esc(t('questionsN', { n: p.questions.length })) + '</span><button type="button" class="btn small ghost" data-rm="' + i + '">' + esc(t('settings.packRemove')) + '</button></li>'; }).join('') + '</ul>' : '<p class="muted small">' + esc(t('settings.noPacks')) + '</p>') +
        '<label class="btn file-btn">' + ART.icon('upload', 18) + '<span>' + esc(t('settings.packUpload')) + '</span><input type="file" id="set-pack" accept="application/json,.json" hidden></label>' +
      '</div>' +
      '<div class="card form danger-zone"><button type="button" class="btn danger" id="set-reset">' + esc(t('settings.reset')) + '</button></div>';
    $('set-lang').addEventListener('change', function () { G.i18n.set($('set-lang').value); });
    var sv = $('set-name-save'); if (sv) sv.addEventListener('click', function () { var n = $('set-name').value.trim(); if (!n) return; G.player.setName(n).then(function () { toast(t('settings.nameSaved')); }).catch(function () {}); });
    bindSeg(el, 'sound', function (v) { P.prefs.sound = Boolean(v); A.setMuted(!P.prefs.sound); renderSoundBtn(); saveProfile(); A.play('tap'); });
    $('set-vol').addEventListener('input', function () { P.prefs.volume = Number($('set-vol').value) / 100; A.setVolume(P.prefs.volume); saveProfile(); });
    $('set-vol').addEventListener('change', function () { A.play('correct', 0); });
    bindSeg(el, 'motion', function (v) { P.prefs.motion = v; applyMotion(); saveProfile(); });
    el.querySelectorAll('[data-rm]').forEach(function (b) { b.addEventListener('click', function () { var list = userPacks(); list.splice(Number(b.dataset.rm), 1); G.storage.set('packs', list); rebuildFull(); RENDER.settings({ noFocus: true }); }); });
    $('set-pack').addEventListener('change', onPackFile);
    $('set-reset').addEventListener('click', function () { confirmBox(t('settings.resetConfirm'), function () { var prefs = P.prefs; P = defaultProfile(); P.prefs = prefs; saveProfile(true); toast(t('settings.resetDone')); show('home'); }); });
  };
  function onPackFile(e) {
    var f = e.target.files && e.target.files[0]; if (!f) return;
    if (f.size > E.LIMITS.packBytes) return toast(t('settings.packTooBig'), 'bad');
    f.text().then(function (txt) {
      var json; try { json = JSON.parse(txt); } catch (err) { return toast(t('settings.packInvalid', { reason: 'JSON' }), 'bad'); }
      var res = E.validatePack(json, { lang: G.i18n.lang });
      if (!res.questions.length) return toast(t('settings.packInvalid', { reason: res.errors[0] || '?' }), 'bad');
      // Paket soruları temel paketle çakışmasın diye kimliğin başına paket adı eklenir
      var prefix = 'u-' + res.pack.id + '-';
      var qs = res.questions.map(function (q) { return Object.assign({}, q, { id: (prefix + q.id).slice(0, 60) }); });
      var list = userPacks().filter(function (p) { return p.id !== res.pack.id; });
      list.push({ id: res.pack.id, name: res.pack.name, questions: qs });
      if (JSON.stringify(list).length > 900000) return toast(t('settings.packTooBig'), 'bad');
      G.storage.set('packs', list); rebuildFull();
      toast(t('settings.packAdded', { name: res.pack.name, n: qs.length }));
      if (res.errors.length) toast(t('settings.packErrors', { n: res.errors.length, first: res.errors[0] }), 'bad');
      RENDER.settings({ noFocus: true });
    });
  }

  // ================================================================= ÇOK OYUNCULU
  /*
   * Akış: oda -> 'match' durumu (host yazar). Host cevapları toplar, süre dolunca ya da herkes cevaplayınca açar.
   * Her oyuncu soruyu kendi dilinde görür (soru kimlikleri iki dilde aynı); seçenek sırası maç tohumundan gelir.
   */
  var mp = { m: null, hostTimer: 0, lastKey: '', recordedRound: null, seen: {} };
  function mpMatch() { return G.rooms.state.match || null; }
  function mpSeat() { var m = play && play.kind === 'mp' ? play.m : mpMatch(); return m && m.seats ? m.seats[G.rooms.me] : null; }
  function activePlayers() { return G.rooms.players.filter(function (p) { return !p.spectator; }); }
  function connectedIds() { return activePlayers().filter(function (p) { return p.connected !== false; }).map(function (p) { return p.id; }); }
  function playerById(id) { return G.rooms.players.filter(function (p) { return p.id === id; })[0] || null; }
  function hostBank(m) { return m && m.settings.pack === 'all' ? fullBank : coreBank; }
  function qOf(m, id) { return (m && m.extra && m.extra[id]) || fullBank.get(id) || null; }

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
    var bank = hostBank(m);
    var s = E.startMatch(m, bank, activePlayers(), seed, avoidMap());
    var extra = {}; s.qids.forEach(function (id) { if (!coreBank.has(id)) { var q = bank.get(id); if (q) extra[id] = q; } });
    s.extra = Object.keys(extra).length ? extra : null;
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

  /** Sitede sitenin lobisi açılır; tek başına kipte (yerelde geliştirirken) aynı tarayıcının sekmeleri arasında bir deneme odası kurulur. */
  function openOnline() {
    var fail = function () { toast(t('room.lobbyFail'), 'bad'); };
    if (G.env === 'hub') return G.rooms.openLobby().catch(fail);
    G.rooms.create({}).then(onRoomJoined).catch(fail);
  }
  function onRoomJoined() {
    endPlay(); mp.lastKey = ''; mp.m = null;
    A.play('join');
    hostEnsureMatch();
    // Odaya sonradan girenler güncel maç durumunu host'tan ister
    if (!G.rooms.isHost) G.rooms.send({ t: 'sync' }, { to: 'host' }).catch(function () {});
    var m = mpMatch(); if (m) onMatch(m); else show('room');
  }
  G.on('room', onRoomJoined);
  G.on('state', function (e) { if (e.key === 'match' && e.value) { if (!G.rooms.isHost) mp.m = null; onMatch(e.value); } });
  G.on('message', function (msg) {
    if (!G.rooms.isHost || !msg.data) return;
    if (msg.data.t === 'ans') hostHandleAnswer(msg.from, msg.data);
    else if (msg.data.t === 'sync') { var m = hostCurrent(); if (m) hostSet(m.phase === 'final' || m.phase === 'lobby' ? m : E.syncSeats(m, activePlayers())); }
  });
  G.on('player-join', function (p) {
    if (!G.rooms.inRoom) return;
    if (p && p.id !== G.rooms.me && p.name && !mp.seen[p.id]) { mp.seen[p.id] = 1; toast(t('room.joined', { name: p.name })); A.play('join'); }
    if (G.rooms.isHost) { var m = hostCurrent(); if (m && m.phase !== 'final') hostSet(E.syncSeats(m, activePlayers())); }
    if (screen === 'room') RENDER.room();
  });
  G.on('player-leave', function (p) {
    if (!G.rooms.inRoom) return;
    toast(t('room.left', { name: (p && p.name) || '?' }));
    if (p) delete mp.seen[p.id];
    var m = hostCurrent();
    if (G.rooms.isHost && m && m.phase === 'question' && E.everyoneAnswered(m, connectedIds())) { clearTimeout(mp.hostTimer); mp.hostTimer = setTimeout(hostReveal, 500); }
    if (screen === 'room') RENDER.room(); else if (play && play.kind === 'mp') renderLive();
  });
  G.on('host', function (hostId) {
    if (!G.rooms.inRoom) return;
    if (hostId === G.rooms.me) {
      toast(t('room.youHost'));
      mp.m = mpMatch(); hostEnsureMatch(); hostSchedule(mp.m);
    } else { var hp = playerById(hostId); if (hp) toast(t('room.newHost', { name: hp.name })); clearTimeout(mp.hostTimer); mp.m = null; }
    if (screen === 'room') RENDER.room();
  });
  G.on('room-closed', function () { if (inMp()) { leaveLocal(); toast(t('room.closed')); } });
  G.on('kicked', function () { if (inMp()) { leaveLocal(); toast(t('room.kicked'), 'bad'); } });
  G.on('net', function (e) { if (!inMp()) return; var up = e && (e.online || e.connected || e.state === 'online'); toast(t(up ? 'room.online' : 'room.offline'), up ? '' : 'bad'); });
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

  RENDER.room = function () {
    var el = $('s-room'); var m = mpMatch() || E.newMatch(E.defaultMatchSettings(), 0);
    var s = m.settings; var host = G.rooms.isHost; var players = G.rooms.players;
    var max = (G.rooms.info && G.rooms.info.maxPlayers) || E.MP.maxPlayers;
    var can = activePlayers().length >= 2;
    el.innerHTML = '<div class="sec-head"><h2>' + esc(t('room.title')) + '</h2>' + (G.rooms.code ? '<span class="pill code">' + esc(t('room.code', { code: G.rooms.code })) + '</span>' : '') + '</div>' +
      '<p class="muted small">' + esc(t('room.invite')) + ' ' + esc(t('room.mixedLang')) + '</p>' +
      '<div class="room-grid">' +
        '<div class="card"><h3>' + esc(t('room.players', { n: players.length, max: max })) + '</h3><ul class="plist">' + players.map(function (p) {
          return '<li class="' + (p.connected === false ? 'off' : '') + '"><img src="' + esc(avatarOf(p)) + '" alt="" width="40" height="40"><span class="nm">' + esc(p.name || '?') + (p.id === G.rooms.me ? ' <em>(' + esc(t('board.you')) + ')</em>' : '') + '</span>' + (p.id === G.rooms.hostId ? '<span class="host-tag" title="' + esc(t('room.host')) + '">' + ART.icon('crown', 18) + '</span>' : '') + '</li>';
        }).join('') + '</ul></div>' +
        '<div class="card form"><h3>' + esc(t('room.settings')) + '</h3>' + (host ? '' : '<p class="muted small">' + esc(t('room.hostOnly')) + '</p>') +
          '<div class="field"><span class="field-label">' + esc(t('quick.categories')) + '</span>' + catChips(s.cats, !host) + '</div>' +
          (host ? seg('m-diff', [['mixed', t('diff.mixed')], [1, t('diff.1')], [2, t('diff.2')], [3, t('diff.3')], ['ramp', t('diff.ramp')]], s.diff, t('diff.label')) +
            seg('m-count', [[5, '5'], [10, '10'], [15, '15'], [20, '20']], s.count, t('quick.count')) +
            seg('m-time', [[10, t('seconds', { n: 10 })], [15, t('seconds', { n: 15 })], [20, t('seconds', { n: 20 })], [30, t('seconds', { n: 30 })]], s.timeSec, t('quick.time')) +
            seg('m-jokers', [[1, t('on')], [0, t('off')]], s.jokers ? 1 : 0, t('quick.jokers')) +
            (userPacks().length ? seg('m-pack', [['core', t('quick.packCore')], ['all', t('quick.packAll')]], s.pack || 'core', t('quick.pack')) : '')
          : '<p class="summary">' + esc(diffName(s.diff)) + ' · ' + esc(t('questionsN', { n: s.count })) + ' · ' + esc(t('seconds', { n: s.timeSec })) + ' · ' + esc(t('quick.jokers')) + ': ' + esc(t(s.jokers ? 'on' : 'off')) + '</p>') +
        '</div>' +
      '</div>' +
      '<div class="row-btns">' + (host ? '<button type="button" class="btn primary big" id="room-start"' + (can ? ' data-autofocus' : ' disabled') + '>' + esc(t('room.start')) + '</button>' : '<p class="muted waiting">' + esc(t('room.waitingHost')) + '</p>') +
        '<button type="button" class="btn ghost" id="room-leave">' + esc(t('room.leave')) + '</button></div>' +
      (host && !can ? '<p class="muted small center">' + esc(t('room.needPlayers')) + '</p>' : '');
    if (host) {
      var upd = function (patch) { var cur = hostCurrent(); if (!cur || cur.phase !== 'lobby') return; var ns = E.sanitizeSettings(Object.assign({}, cur.settings, patch)); P.prefs.room = ns; saveProfile(); hostSet(Object.assign({}, cur, { settings: ns })); };
      bindChips(el, function () { return (hostCurrent() || m).settings.cats; }, function (v) { upd({ cats: v }); });
      bindSeg(el, 'm-diff', function (v) { upd({ diff: v }); });
      bindSeg(el, 'm-count', function (v) { upd({ count: v }); });
      bindSeg(el, 'm-time', function (v) { upd({ timeSec: v }); });
      bindSeg(el, 'm-jokers', function (v) { upd({ jokers: Boolean(v) }); });
      bindSeg(el, 'm-pack', function (v) { upd({ pack: v }); });
      $('room-start').addEventListener('click', function () { A.play('go'); hostStart(); });
    }
    $('room-leave').addEventListener('click', function () { A.play('tap'); leaveRoom(); });
  };

  function mpQuestion(m, silent) {
    timerStop(); clearTimeout(play && play.nextT);
    var q = qOf(m, m.qids[m.idx]);
    if (!q) { console.warn('[Bilgi Yarışı] soru bulunamadı', m.qids[m.idx]); return false; }
    play = { kind: 'mp', m: m, q: q, order: E.choiceOrder(m.seed, q.id), locked: true, answered: false, mpJoker: null, fiftyUsedNow: false, qStart: 0, nextT: 0 };
    if (screen !== 'play') { $('hud-score').dataset.v = (mpSeat() || {}).score || 0; show('play'); }
    $('live').hidden = false; $('keys-hint').hidden = true;
    renderQuestion(q, play.order, {});
    renderHud(); renderJokers(); renderLive(); setAnswersLocked(true);
    $('timer-num').textContent = m.settings.timeSec; $('timer-bar').style.strokeDashoffset = 0; $('timebar').style.transform = 'scaleX(1)';
    if (silent) return;
    readyCountdown(E.MP.readyMs, function () {
      if (!play || play.kind !== 'mp' || play.m.seq !== m.seq || play.m.phase !== 'question') return;
      play.locked = false; setAnswersLocked(false); renderJokers();
      timerStart(m.settings.timeSec * 1000, function () { mpPick(null, null, true); });
    });
  }
  function mpPick(i, btn, timeout) {
    if (!play || play.kind !== 'mp' || play.answered) return;
    play.answered = true; play.locked = true;
    var ms = timeout ? play.m.settings.timeSec * 1000 : timerElapsed();
    timerFreeze(); setAnswersLocked(true);
    if (btn) { btn.classList.add('chosen'); A.play('lock'); }
    var payload = { t: 'ans', seq: play.m.seq, choice: timeout ? null : i, ms: Math.round(ms), joker: play.mpJoker, fifty: play.fiftyUsedNow };
    if (G.rooms.isHost) hostHandleAnswer(G.rooms.me, payload); else G.rooms.send(payload, { to: 'host' }).catch(function () {});
    renderJokers(); renderLive();
    var el = $('reveal'); el.hidden = false; el.innerHTML = '<p class="locked-line">' + ART.icon('lock', 18) + esc(t('play.locked')) + '</p>';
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
      return '<li class="' + (s.id === G.rooms.me ? 'me' : '') + (p.connected === false ? ' off' : '') + '"><span class="rk">' + s.rank + '</span><img src="' + esc(avatarOf(p)) + '" alt="" width="28" height="28"><span class="nm">' + esc(p.name || s.name || '?') + '</span>' +
        (answered ? '<span class="ok-dot" title="' + esc(t('room.answered')) + '">' + ART.icon('check', 14) + '</span>' : '') +
        (r ? '<span class="delta ' + (r.correct ? 'up' : 'zero') + '">' + (r.correct ? '+' + num(r.points) : '0') + '</span>' : '') +
        (s.streak >= 2 ? '<span class="streak">' + ART.icon('flame', 12) + s.streak + '</span>' : '') +
        '<b>' + esc(num(s.score)) + '</b></li>';
    }).join('');
    if (m.phase === 'question' && play.answered) {
      var ids = connectedIds(); var n = ids.filter(function (id) { return m.answers && m.answers[id]; }).length;
      var lp = $('reveal').querySelector('.locked-line'); if (lp) lp.innerHTML = ART.icon('lock', 18) + esc(t('play.waiting', { n: n, total: ids.length }));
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
      S.games++; S.answered += m.qids.length; S.correct += meRow.correct; S.bestCombo = Math.max(S.bestCombo, meRow.best);
      P.xp += E.xpForGame(meRow.score, meRow.correct);
      if (meRow.rank === 1 && list.length >= 2) { S.onlineWins++; grant('online-win', res); G.scores.submit('online-wins', S.onlineWins).catch(function () {}); }
      commonAchievements(res, meRow.best, null, meRow.correct, m.qids.length, true);
      G.scores.submit('correct', S.correct).catch(function () {});
      P.recent = P.recent.concat(m.qids).slice(-140);
      saveProfile(true);
    }
    show('podium', { m: m, list: list, me: meRow });
  }
  RENDER.podium = function (o) {
    var m = o.m || mpMatch(); if (!m) return;
    var list = o.list || E.standings(m); var meRow = o.me || list.filter(function (s) { return s.id === G.rooms.me; })[0];
    var top = list.slice(0, 3); var spots = [top[1], top[0], top[2]];
    var el = $('s-podium');
    var head = meRow && meRow.rank === 1 ? t('room.youWon') : top[0] ? t('room.winner', { name: top[0].name || '?' }) : t('room.podium');
    el.innerHTML = '<div class="sec-head center"><h2>' + esc(head) + '</h2>' + (meRow ? '<p class="muted">' + esc(t('room.yourRank', { n: meRow.rank })) + '</p>' : '') + '</div>' +
      '<div class="podium">' + spots.map(function (s, i) {
        if (!s) return '<div class="spot empty"></div>';
        var place = [2, 1, 3][i]; var p = playerById(s.id) || { id: s.id, name: s.name };
        return '<div class="spot p' + place + '" style="--d:' + ([2, 3, 1][i] * 260) + 'ms"><img src="' + esc(avatarOf(p)) + '" alt="" width="64" height="64">' + (place === 1 ? '<span class="crown">' + ART.icon('crown', 26) + '</span>' : '') +
          '<b class="nm">' + esc(s.name || p.name || '?') + '</b><span class="sc">' + esc(t('points', { n: s.score })) + '</span><div class="block"><span>' + place + '</span></div></div>';
      }).join('') + '</div>' +
      (list.length > 3 ? '<ol class="rows card" start="4">' + list.slice(3).map(function (s) { var p = playerById(s.id) || s; return '<li class="' + (s.id === G.rooms.me ? 'me' : '') + '"><span class="rk">' + s.rank + '</span><img src="' + esc(avatarOf(p)) + '" alt="" width="28" height="28"><span class="nm">' + esc(s.name || '?') + '</span><b>' + esc(num(s.score)) + '</b></li>'; }).join('') + '</ol>' : '') +
      '<div class="row-btns">' + (G.rooms.isHost ? '<button type="button" class="btn primary" id="pod-again" data-autofocus>' + esc(t('room.rematch')) + '</button>' : '<p class="muted waiting">' + esc(t('room.waitingHost')) + '</p>') +
      '<button type="button" class="btn ghost" id="pod-leave">' + esc(t('room.leave')) + '</button></div>';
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
  try { await loadBanks(G.i18n.lang); }
  catch (e) { $('loading-text').textContent = t('loadFailed'); G.ready(); return; }
  G.i18n.apply();
  G.ready();
  if (G.rooms.inRoom) { hostEnsureMatch(); var m0 = mpMatch(); if (m0) onMatch(m0); else show('room'); }
  else show('home');
})();
