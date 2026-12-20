/* Bilgi Yarışı: görsel efektler. Arka plan, konfeti, sayı sayma. Hareket azaltılınca hepsi durgun çizilir. */
(function (root) {
  'use strict';
  var reduced = false;
  var paused = false;

  // ------------------------------------------------------------ arka plan: süzülen soru işaretleri ve ışık kümeleri
  var bg = { el: null, ctx: null, w: 0, h: 0, dpr: 1, items: [], orbs: [], raf: 0, last: 0, tint: '#ea580c' };
  var GLYPHS = ['?', '!', '?', '★', '?', '∑', 'π', '?', 'A', 'B', 'C', 'D'];
  function bgResize() {
    if (!bg.el) return;
    bg.dpr = Math.min(2, root.devicePixelRatio || 1);
    bg.w = root.innerWidth; bg.h = root.innerHeight;
    bg.el.width = Math.round(bg.w * bg.dpr); bg.el.height = Math.round(bg.h * bg.dpr);
    bg.ctx.setTransform(bg.dpr, 0, 0, bg.dpr, 0, 0);
    var n = Math.round(Math.min(34, (bg.w * bg.h) / 42000));
    bg.items = [];
    for (var i = 0; i < n; i++) {
      bg.items.push({ x: Math.random() * bg.w, y: Math.random() * bg.h, s: 12 + Math.random() * 26, vy: -(4 + Math.random() * 10), vx: (Math.random() - 0.5) * 4,
        r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.25, g: GLYPHS[i % GLYPHS.length], a: 0.035 + Math.random() * 0.06 });
    }
    bg.orbs = [{ x: 0.15, y: 0.1, r: 0.55, c: 'rgba(234,88,12,.16)' }, { x: 0.9, y: 0.25, r: 0.5, c: 'rgba(59,130,246,.12)' }, { x: 0.5, y: 1.05, r: 0.6, c: 'rgba(220,38,38,.12)' }];
    drawBg(0);
  }
  function drawBg(dt) {
    var c = bg.ctx; if (!c) return;
    c.clearRect(0, 0, bg.w, bg.h);
    var t = performance.now() / 1000;
    bg.orbs.forEach(function (o, i) {
      var ox = (o.x + (reduced ? 0 : Math.sin(t * 0.07 + i) * 0.04)) * bg.w; var oy = (o.y + (reduced ? 0 : Math.cos(t * 0.05 + i * 2) * 0.04)) * bg.h;
      var rr = o.r * Math.max(bg.w, bg.h);
      var gr = c.createRadialGradient(ox, oy, 0, ox, oy, rr); gr.addColorStop(0, o.c); gr.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = gr; c.fillRect(0, 0, bg.w, bg.h);
    });
    c.textAlign = 'center'; c.textBaseline = 'middle';
    bg.items.forEach(function (p) {
      if (dt) { p.y += p.vy * dt; p.x += p.vx * dt; p.r += p.vr * dt; if (p.y < -40) { p.y = bg.h + 40; p.x = Math.random() * bg.w; } }
      c.save(); c.translate(p.x, p.y); c.rotate(p.r);
      c.font = '800 ' + p.s + 'px Geist, system-ui, sans-serif';
      c.fillStyle = 'rgba(255,255,255,' + p.a + ')'; c.fillText(p.g, 0, 0);
      c.restore();
    });
  }
  function bgLoop(ts) {
    var dt = bg.last ? Math.min(0.05, (ts - bg.last) / 1000) : 0; bg.last = ts;
    drawBg(dt);
    bg.raf = (!reduced && !paused) ? requestAnimationFrame(bgLoop) : 0;
  }
  function bgStart() { if (!bg.raf && !reduced && !paused) { bg.last = 0; bg.raf = requestAnimationFrame(bgLoop); } }

  // ------------------------------------------------------------ konfeti
  var cf = { el: null, ctx: null, parts: [], raf: 0, w: 0, h: 0 };
  var COLORS = ['#fb923c', '#ef4444', '#facc15', '#38bdf8', '#34d399', '#e879f9', '#ffffff'];
  function cfResize() { if (!cf.el) return; var d = Math.min(2, root.devicePixelRatio || 1); cf.w = root.innerWidth; cf.h = root.innerHeight; cf.el.width = cf.w * d; cf.el.height = cf.h * d; cf.ctx.setTransform(d, 0, 0, d, 0, 0); }
  function confetti(amount, origin) {
    if (reduced || !cf.ctx) return;
    amount = amount || 120;
    var ox = origin ? origin.x : cf.w / 2; var oy = origin ? origin.y : cf.h * 0.35;
    for (var i = 0; i < amount; i++) {
      var a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9; var sp = 380 + Math.random() * 520;
      cf.parts.push({ x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, w: 6 + Math.random() * 6, h: 8 + Math.random() * 10, r: Math.random() * 6, vr: (Math.random() - 0.5) * 14, c: COLORS[i % COLORS.length], life: 2.4 + Math.random() * 1.2 });
    }
    if (!cf.raf) { var last = 0; var step = function (ts) {
      var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016; last = ts;
      cf.ctx.clearRect(0, 0, cf.w, cf.h);
      cf.parts = cf.parts.filter(function (p) { return (p.life -= dt) > 0 && p.y < cf.h + 40; });
      cf.parts.forEach(function (p) {
        p.vy += 900 * dt; p.vx *= 0.985; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
        cf.ctx.save(); cf.ctx.translate(p.x, p.y); cf.ctx.rotate(p.r); cf.ctx.globalAlpha = Math.min(1, p.life);
        cf.ctx.fillStyle = p.c; cf.ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 0.7))); cf.ctx.restore();
      });
      cf.raf = cf.parts.length ? requestAnimationFrame(step) : 0;
      if (!cf.raf) cf.ctx.clearRect(0, 0, cf.w, cf.h);
    }; cf.raf = requestAnimationFrame(step); }
  }

  // ------------------------------------------------------------ yardımcılar
  /** Bir sayıyı akıcı sayar; hareket azaltılmışsa hemen yazar. */
  function countUp(el, from, to, ms, fmt) {
    fmt = fmt || function (v) { return String(v); };
    if (reduced || from === to) { el.textContent = fmt(to); return; }
    var t0 = performance.now(); ms = ms || 700;
    (function step(now) {
      var k = Math.min(1, (now - t0) / ms); var e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(from + (to - from) * e));
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }
  /** Bir öğenin üstünden yükselen kısa yazı (+250 gibi). */
  function floatText(anchor, text, cls) {
    var r = anchor.getBoundingClientRect();
    var s = document.createElement('div'); s.className = 'float-text ' + (cls || ''); s.textContent = text;
    s.style.left = (r.left + r.width / 2) + 'px'; s.style.top = (r.top + r.height / 2) + 'px';
    document.body.appendChild(s);
    setTimeout(function () { s.remove(); }, reduced ? 900 : 1300);
  }
  function shake(el) { if (reduced || !el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
  function pop(el) { if (reduced || !el) return; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }

  root.QuizFx = {
    init: function () {
      bg.el = document.getElementById('bg'); bg.ctx = bg.el && bg.el.getContext('2d');
      cf.el = document.getElementById('confetti'); cf.ctx = cf.el && cf.el.getContext('2d');
      bgResize(); cfResize();
      root.addEventListener('resize', function () { bgResize(); cfResize(); });
      bgStart();
    },
    setReduced: function (r) { reduced = Boolean(r); document.documentElement.classList.toggle('rm', reduced); if (reduced) { cf.parts = []; } else bgStart(); drawBg(0); },
    get reduced() { return reduced; },
    setPaused: function (p) { paused = Boolean(p); if (!paused) bgStart(); },
    confetti: confetti, countUp: countUp, floatText: floatText, shake: shake, pop: pop,
  };
})(typeof window !== 'undefined' ? window : globalThis);
