(function (global) {
'use strict';
/*
 * Küçük aksonometrik çizim yardımcısı (2D canvas): düz renkli, kalınlığı olan parçalar.
 * Işık sol üstten gelir; y ekseni logodaki 14 derecelik kesime paraleldir.
 */
const LX = 0.62; const LY = 0.3; // gölgenin yönü

class Iso {
  /** k: zeminin basıklığı, up: yüksekliğin ölçeği, turn: masanın dönüşü (verilmezse kesime paralel). */
  constructor(canvas, { k = 0.8, up = 0.62, turn = Math.atan(0.2493 * k) } = {}) {
    this.k = k; this.up = up; this.co = Math.cos(turn); this.si = Math.sin(turn);
    this.cv = canvas; this.c = canvas.getContext('2d'); this.ox = 0; this.oy = 0; this.s = 100;
  }
  resize() {
    const d = Math.min(2, window.devicePixelRatio || 1); const w = this.cv.clientWidth; const h = this.cv.clientHeight;
    if (this.w !== w || this.h !== h || this.d !== d) { this.w = w; this.h = h; this.d = d; this.cv.width = Math.round(w * d); this.cv.height = Math.round(h * d); }
  }
  clear(color) { const c = this.c; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = color; c.fillRect(0, 0, this.cv.width, this.cv.height); }
  /** Düzlem: O köşesi, U ve V eksenleri (üç boyutlu). */
  plane(O, U, V, sx = 0, sy = 0) {
    const s = this.s * this.d; const { co, si, k, up } = this; const X = (p) => (p[0] * co - p[1] * si) * s; const Y = (p) => ((p[0] * si + p[1] * co) * k - p[2] * up) * s;
    this.c.setTransform(X(U), Y(U), X(V), Y(V), this.ox * this.d + X(O) + sx, this.oy * this.d + Y(O) + sy);
  }
  fill(path, O, U, V, color, rule) { this.plane(O, U, V); this.c.fillStyle = color; this.c.fill(path, rule || 'nonzero'); }
  /** Kalın parça: kenar rengiyle alttan üste yığılır, en üstte yüz rengi. */
  solid(path, O, U, V, N, h, top, side, rule) {
    const n = Math.max(1, Math.ceil(h * Math.hypot(N[0], N[1], N[2]) * this.s * 0.75));
    const c = this.c; c.fillStyle = side;
    for (let i = 0; i < n; i++) { const t = (h * i) / n; this.plane([O[0] + N[0] * t, O[1] + N[1] * t, O[2] + N[2] * t], U, V); c.fill(path, rule || 'nonzero'); }
    this.fill(path, [O[0] + N[0] * h, O[1] + N[1] * h, O[2] + N[2] * h], U, V, top, rule);
  }
  /** Zemine düşen gölge (z0: gölgenin düştüğü yükseklik). */
  shadow(path, O, U, V, z0, alpha, rule) {
    const f = (p) => [p[0] + LX * p[2], p[1] + LY * p[2], 0]; const z = O[2] - z0;
    this.plane([O[0] + LX * z, O[1] + LY * z, z0], f(U), f(V));
    this.c.fillStyle = `rgba(8,8,20,${alpha})`; this.c.fill(path, rule || 'nonzero');
  }
}

/** Köşeleri yuvarlatılmış, ortası (0,0) olan dikdörtgen. */
function rrect(w, h, r) { const p = new Path2D(); p.roundRect(-w / 2, -h / 2, w, h, r); return p; }

const ease = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** Menü boyunca süren çizim döngüsü; gizliyken durur, hareket azaltmada tek kare çizer. */
function loop(canvas, draw, still) {
  let raf = 0; let last = 0; let on = false;
  const tick = (now) => { if (!on) return; raf = requestAnimationFrame(tick); if (now - last < 15) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; if (canvas.clientWidth) draw(now / 1000, dt); };
  return {
    start() { if (on) return; on = true; if (still()) { on = false; this.once(); return; } last = performance.now(); raf = requestAnimationFrame(tick); },
    stop() { on = false; cancelAnimationFrame(raf); },
    once() { if (canvas.clientWidth) draw(performance.now() / 1000, 0); },
    get running() { return on; },
  };
}

/** Sahnenin görünen kısmı: masaüstünde kesik yüzeyin sağı, telefonda üst bölüm. */
function region(w, h) {
  if (w <= 860 && h > 520) { const top = 70; const bot = h * 0.27 + w * 0.17; return { x: w / 2, y: (top + bot) / 2, w, h: bot - top, phone: true }; }
  const col = Math.min(96, Math.max(16, w * 0.06)); const cut = h <= 520 ? w * 0.54 : col + 500; const mid = cut;
  return { x: mid + (w - mid) / 2, y: h / 2, w: w - mid, h, phone: false };
}
global.Sahne3 = { Iso, rrect, ease, loop, region };
})(window);
