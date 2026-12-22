/* Bilgi Yarışı: görsel efektler. Konfeti, sayı sayma, küçük hareketler. Hareket azaltılınca hepsi durgun çizilir. */
(function (root) {
  'use strict';
  var reduced = false;
  var paused = false;

  // ------------------------------------------------------------ konfeti
  var cf = { el: null, ctx: null, parts: [], raf: 0, w: 0, h: 0 };
  var COLORS = ['#2f6fe4', '#7a45d6', '#c9357f', '#0e7c86', '#ffc42e', '#f6ecd8'];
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
      cf.el = document.getElementById('confetti'); cf.ctx = cf.el && cf.el.getContext('2d');
      cfResize();
      root.addEventListener('resize', cfResize);
    },
    setReduced: function (r) { reduced = Boolean(r); document.documentElement.classList.toggle('rm', reduced); if (reduced) cf.parts = []; },
    get reduced() { return reduced; },
    setPaused: function (p) { paused = Boolean(p); },
    confetti: confetti, countUp: countUp, floatText: floatText, shake: shake, pop: pop,
  };
})(typeof window !== 'undefined' ? window : globalThis);
