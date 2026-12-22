/* Bilgi Yarışı: menünün canlı sahnesi. Masadaki soru kartı ve dört cevap taşı kendi kendine oynanır; sorular oyunun kendi bankasından gelir. */
(function (global) {
  'use strict';
  const { Iso, rrect, ease, loop, region } = global.Sahne3;
  const TABLE = '#e8691c'; const PAPER = '#f6ecd8'; const EDGE = '#cdb68b'; const INK = '#241a10'; const T = 0.15;
  const ANS = [['#2f6fe4', '#1f4fae'], ['#7a45d6', '#5629a3'], ['#c9357f', '#94215a'], ['#0e7c86', '#07565e']]; const OK = ['#14803f', '#0b5a2a']; const BAD = ['#c22a27', '#8a1715'];
  const QW = 4.3; const QH = 1.9; const AW = 2.07; const AH = 0.86; const GAP = 0.16;
  const FIRST = [{ q: '7 × 8 = ?', choices: ['54', '56', '63', '48'], answer: 1 }];

  function create(canvas, still) {
    const I = new Iso(canvas); const qp = rrect(QW, QH, 0.12); const ap = rrect(AW, AH, 0.1); const kp = new Path2D(); kp.roundRect(-AW / 2, -AH / 2, 0.62, AH, [0.1, 0, 0, 0.1]);
    let list = FIRST; let n = 0; let shown = false; let s = null; const L = loop(canvas, draw, still);
    const once = () => { if (shown && !L.running) L.once(); }; global.addEventListener('resize', once); if (document.fonts && document.fonts.load) document.fonts.load('700 100px Geist').then(once, () => {});
    const next = () => { const q = list[n % list.length]; n++; return q; };
    function begin() { s = { t: 0, a: next(), b: null, right: 0, pick: -1, shut: false, plan: 0 }; plan(); }
    function plan() { s.t = 0; s.pick = Math.random() < 0.72 ? s.a.answer : (s.a.answer + 1 + Math.floor(Math.random() * 3)) % 4; s.at = 2.2 + Math.random() * 0.8; }
    /** Dönebilen düz parça: a 0 ön, 1 arka yüz. Yazı çizimi için üst yüzün düzlemini kurar. */
    function piece(path, x, y, z, a, hh, top, side, paint) {
      const r = a * Math.PI; const V = [0, Math.cos(r), Math.sin(r)]; let N = [0, -Math.sin(r), Math.cos(r)]; const front = N[1] * I.co + N[2] * I.k / I.up > 0; if (!front) N = N.map((v) => -v); const lift = Math.abs(Math.sin(r)) * hh / 2;
      const O = [x, y - N[1] * T / 2, z + T / 2 + lift - N[2] * T / 2]; const U = [1, 0, 0]; I.shadow(path, [x, y, z + lift + T], U, V, 0, 0.25); I.solid(path, O, U, V, N, T, top, side);
      I.plane(O.map((v, i) => v + N[i] * T), U, front ? V : V.map((v) => -v)); paint(I.c);
    }
    function lines(c, text, w) { const out = []; let cur = ''; for (const word of text.split(' ')) { const tr = cur ? cur + ' ' + word : word; if (c.measureText(tr).width > w && cur) { out.push(cur); cur = word; } else cur = tr; } out.push(cur); return out; }
    function write(c, text, x, y, w, h, size, color, center) {
      c.save(); c.scale(0.01, 0.01); c.fillStyle = color; c.textBaseline = 'middle'; c.textAlign = center ? 'center' : 'left'; let k = size; let ls;
      for (;;) { c.font = '700 ' + k + 'px Geist, sans-serif'; ls = lines(c, text, w * 100); if (k < 9 || (ls.length * k * 1.14 <= h * 100 && ls.every((l) => c.measureText(l).width <= w * 100))) break; k -= 1; }
      ls.forEach((l, i) => c.fillText(l, x * 100, y * 100 + (i - (ls.length - 1) / 2) * k * 1.14 + k * 0.05)); c.restore();
    }
    function mark(c, ok) { c.save(); c.translate(AW / 2 - 0.27, 0); c.strokeStyle = '#fff'; c.lineWidth = 0.065; c.lineCap = c.lineJoin = 'round'; c.beginPath(); if (ok) { c.moveTo(-0.12, 0.01); c.lineTo(-0.03, 0.1); c.lineTo(0.13, -0.1); } else { c.moveTo(-0.1, -0.1); c.lineTo(0.1, 0.1); c.moveTo(0.1, -0.1); c.lineTo(-0.1, 0.1); } c.stroke(); c.restore(); }
    const question = (q, x, y, z, a) => piece(qp, x, y, z, a, QH, PAPER, EDGE, (c) => write(c, q.q, -QW / 2 + 0.3, 0, QW - 0.6, QH - 0.45, 64, INK));
    function answer(q, i, x, y, z, a, state) {
      const col = state === 'ok' ? OK : state === 'bad' ? BAD : ANS[i];
      piece(ap, x, y, z, a, AH, col[0], col[1], (c) => { c.fillStyle = col[1]; c.fill(kp); write(c, 'ABCD'[i], -AW / 2 + 0.31, 0, 0.5, 0.6, 38, '#fff', true); write(c, q.choices[i], -AW / 2 + 0.78, 0, state ? 0.74 : 1.16, AH - 0.16, 32, '#fff'); if (state) mark(c, state === 'ok'); });
    }
    const slot = (i) => [(i % 2 ? 1 : -1) * (AW + GAP) / 2, (Math.floor(i / 2) - 0.5) * (AH + GAP) + (QH + GAP) / 2];
    const QY = -(AH * 2 + GAP * 2) / 2;
    function draw(now, dt) {
      if (!s) begin(); I.resize(); const R = region(I.w, I.h); s.t += dt;
      I.s = R.phone ? R.w / 5.1 : Math.min(R.w / 4.75, R.h / 4.9); I.ox = R.x + Math.sin(now * 0.21) * 4 + (R.phone ? 0 : I.s * 0.2); I.oy = R.y + Math.cos(now * 0.17) * 4 + (R.phone ? I.s * 0.2 : 0); I.clear(TABLE);
      const t = s.t; const rev = s.at + 0.75; const end = rev + 2.4; const flip = (k) => ease(Math.max(0, Math.min(1, (t - end - k * 0.13) / 0.62)));
      if (t > end + 0.05 && !s.b) s.b = next();
      const show = (k) => { const a = flip(k); return [a, a > 0.5 ? s.b : s.a, a > 0.5]; };
      const q = show(0); question(q[1], 0, QY, 0, q[0]);
      for (let i = 0; i < 4; i++) {
        const [a, d, fresh] = show(i + 1); const p = slot(i); let z = 0; let state = '';
        if (!fresh) { if (i === s.pick && t > s.at) z = Math.min(1, (t - s.at) / 0.12) * -0.07; if (t > rev) { if (i === s.a.answer) { state = 'ok'; const h = (t - rev) / 0.5; z = h < 1 ? Math.sin(h * Math.PI) * 0.4 : 0; } else if (i === s.pick) state = 'bad'; } }
        answer(d, i, p[0], p[1], z, a, state);
      }
      if (t > end + 1.35) { s.a = s.b; s.b = null; plan(); }
    }
    return { show(on) { shown = on; canvas.hidden = !on; if (on) L.start(); else L.stop(); }, set(qs) { const ok = qs.filter((q) => q.q.length <= 62 && q.choices.every((c) => c.length <= 14)); if (ok.length) { list = ok.sort(() => Math.random() - 0.5); n = 0; begin(); once(); } }, get iso() { return I; }, question, answer, piece, write, TABLE, PAPER, EDGE, INK, ANS, AW, AH, QW, QH };
  }
  global.QuizScene = { create };
})(window);
