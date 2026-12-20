/* Bilgi Yarışı: ses efektleri. Hiç ses dosyası yok; hepsi WebAudio ile o anda üretilir. */
(function (root) {
  'use strict';
  var ctx = null; var master = null; var muted = false; var volume = 0.7;

  function ensure() {
    if (muted) return null;
    if (!ctx) {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
      master = ctx.createGain(); master.gain.value = volume * 0.5;
      var comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(function () {});
    return ctx;
  }

  /** Tek nota: dalga biçimi, frekans (ya da kayan frekans), süre, zarf. */
  function tone(o) {
    var c = ensure(); if (!c) return;
    var t0 = c.currentTime + (o.at || 0);
    var osc = c.createOscillator(); var g = c.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t0);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t0 + o.d);
    if (o.detune) osc.detune.value = o.detune;
    var peak = (o.v === undefined ? 0.4 : o.v);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + (o.a || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.d);
    var out = g;
    if (o.lp) { var f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; g.connect(f); out = f; }
    osc.connect(g); out.connect(master);
    osc.start(t0); osc.stop(t0 + o.d + 0.05);
  }
  /** Kısa gürültü patlaması (vuruş, hışırtı). */
  function noise(o) {
    var c = ensure(); if (!c) return;
    var t0 = c.currentTime + (o.at || 0);
    var len = Math.floor(c.sampleRate * o.d);
    var buf = c.createBuffer(1, len, c.sampleRate); var ch = buf.getChannelData(0);
    for (var i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = c.createBufferSource(); src.buffer = buf;
    var f = c.createBiquadFilter(); f.type = o.hp ? 'highpass' : 'bandpass'; f.frequency.value = o.freq || 2000; f.Q.value = o.q || 0.8;
    var g = c.createGain(); g.gain.value = o.v || 0.2;
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0);
  }
  var NOTE = function (n) { return 440 * Math.pow(2, (n - 69) / 12); };

  var sfx = {
    tap: function () { tone({ type: 'triangle', f: 660, f2: 520, d: 0.06, v: 0.18 }); },
    hover: function () { tone({ type: 'sine', f: 980, d: 0.03, v: 0.05 }); },
    tick: function (urgent) { tone({ type: 'square', f: urgent ? 1320 : 880, d: 0.035, v: urgent ? 0.12 : 0.06, lp: 3000 }); },
    go: function () { [0, 0.09].forEach(function (at, i) { tone({ type: 'triangle', f: NOTE(72 + i * 7), d: 0.18, v: 0.3, at: at }); }); },
    lock: function () { tone({ type: 'sine', f: 520, f2: 780, d: 0.09, v: 0.22 }); noise({ d: 0.04, freq: 4000, v: 0.05, hp: true }); },
    correct: function (streak) {
      var root = 72 + Math.min(streak || 0, 6);
      [0, 4, 7, 12].forEach(function (s, i) { tone({ type: 'triangle', f: NOTE(root + s), d: 0.22, v: 0.28, at: i * 0.065 }); tone({ type: 'sine', f: NOTE(root + s + 12), d: 0.16, v: 0.08, at: i * 0.065 }); });
    },
    wrong: function () {
      tone({ type: 'sawtooth', f: 220, f2: 110, d: 0.35, v: 0.18, lp: 900 });
      tone({ type: 'sawtooth', f: 233, f2: 116, d: 0.35, v: 0.12, lp: 900, detune: 12 });
    },
    timeout: function () { tone({ type: 'square', f: 300, f2: 150, d: 0.45, v: 0.14, lp: 1200 }); },
    combo: function (level) { for (var i = 0; i < 3; i++) tone({ type: 'square', f: NOTE(79 + level + i * 5), d: 0.08, v: 0.1, at: i * 0.05, lp: 4000 }); },
    joker: function () { tone({ type: 'sine', f: 400, f2: 1600, d: 0.25, v: 0.22 }); noise({ d: 0.25, freq: 6000, v: 0.06, hp: true }); },
    life: function () { tone({ type: 'triangle', f: 330, f2: 196, d: 0.4, v: 0.25 }); },
    star: function (i) { tone({ type: 'triangle', f: NOTE(76 + i * 4), d: 0.3, v: 0.25 }); tone({ type: 'sine', f: NOTE(88 + i * 4), d: 0.4, v: 0.08 }); },
    count: function () { tone({ type: 'sine', f: 1200, d: 0.025, v: 0.05 }); },
    fanfare: function () {
      var seq = [[67, 0], [72, 0.12], [76, 0.24], [79, 0.36], [84, 0.56]];
      seq.forEach(function (s) { tone({ type: 'triangle', f: NOTE(s[0]), d: 0.32, v: 0.26, at: s[1] }); tone({ type: 'square', f: NOTE(s[0] - 12), d: 0.2, v: 0.05, at: s[1], lp: 1800 }); });
      noise({ d: 0.5, freq: 7000, v: 0.05, hp: true, at: 0.56 });
    },
    lose: function () { [64, 60, 57].forEach(function (n, i) { tone({ type: 'triangle', f: NOTE(n), d: 0.3, v: 0.2, at: i * 0.18 }); }); },
    join: function () { tone({ type: 'sine', f: NOTE(76), d: 0.1, v: 0.15 }); tone({ type: 'sine', f: NOTE(83), d: 0.14, v: 0.15, at: 0.08 }); },
  };

  root.QuizAudio = {
    play: function (name, arg) { if (muted || !sfx[name]) return; try { sfx[name](arg); } catch (e) { /* ses yoksa oyun sürer */ } },
    unlock: function () { ensure(); },
    get muted() { return muted; },
    setMuted: function (m) { muted = Boolean(m); if (master) master.gain.value = muted ? 0 : volume * 0.5; },
    setVolume: function (v) { volume = Math.max(0, Math.min(1, v)); if (master && !muted) master.gain.value = volume * 0.5; },
    get volume() { return volume; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
