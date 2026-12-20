/* Bilgi Yarışı: oyunun kendi çizdiği SVG simgeler ve görseller. Hepsi bu dosyada, dış varlık yok. */
(function (root) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';

  var CAT = {
    science: { color: '#38bdf8', icon: '<circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/><ellipse cx="12" cy="12" rx="9" ry="3.6"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(120 12 12)"/>' },
    history: { color: '#f59e0b', icon: '<path d="M4 20h16M5 17h14M6 8h12M5 8l7-4.5L19 8"/><path d="M7.5 8.5v8M10.5 8.5v8M13.5 8.5v8M16.5 8.5v8"/>' },
    geography: { color: '#3b82f6', icon: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5S14.6 18.1 12 20.5M12 3.5C9.4 5.9 8.2 8.7 8.2 12s1.2 6.1 3.8 8.5"/>' },
    nature: { color: '#10b981', icon: '<path d="M5 19c0-8 5.5-13.5 14-14-.2 8.6-5.8 14-14 14z"/><path d="M5 19l8-8"/>' },
    arts: { color: '#e879f9', icon: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-.9 1.6-2-.5-1.3.3-2.6 1.8-2.6h1.8c2 0 3.3-1.4 3.3-3.6 0-4.9-3.8-8.8-8.5-8.8z"/><circle cx="7.6" cy="11" r="1.1" fill="currentColor"/><circle cx="10" cy="7.3" r="1.1" fill="currentColor"/><circle cx="14.6" cy="7.6" r="1.1" fill="currentColor"/>' },
    tech: { color: '#a78bfa', icon: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx=".8"/><path d="M9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3"/>' },
    sports: { color: '#ef4444', icon: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 5.5H5.2c0 2.6 1.2 4.1 3.1 4.4M16 5.5h2.8c0 2.6-1.2 4.1-3.1 4.4M12 13v3.5M8.5 20h7M9.5 20l.8-3.5h3.4l.8 3.5"/>' },
    logic: { color: '#facc15', icon: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 8.5h3M9.5 7v3M13.5 8.5h3M8 15.5l3-3M8 12.5l3 3M13.5 14h3M13.5 16h3"/>' },
    mixed: { color: '#fb923c', icon: '<path d="M12 3l2.2 5.6 6 .4-4.6 3.9 1.5 5.9L12 15.6l-5.1 3.2 1.5-5.9L3.8 9l6-.4z"/>' },
  };

  var ICON = {
    fifty: '<circle cx="12" cy="12" r="8.5"/><text x="12" y="15.6" text-anchor="middle" font-size="9.5" font-weight="800" fill="currentColor" stroke="none" font-family="inherit">50</text>',
    time: '<circle cx="12" cy="13.5" r="7"/><path d="M12 9.8v3.9l2.4 1.6M10 3.5h4M18.3 6.8l1.4-1.4"/>',
    double: '<path d="M4.5 8l5.5 8M10 8l-5.5 8"/><path d="M13.5 9.4c.4-1.4 1.6-2.2 3-2.2 1.7 0 3 1.1 3 2.7 0 2.4-3.7 3.8-6 6.1h6.2"/>',
    shield: '<path d="M12 3.2l7 2.6v5.4c0 4.6-3 8-7 9.6-4-1.6-7-5-7-9.6V5.8z"/><path d="M8.8 12l2.3 2.3 4.2-4.4"/>',
    skip: '<path d="M4.5 6.5l6.5 5.5-6.5 5.5zM12 6.5l6.5 5.5L12 17.5z"/><path d="M20 6v12"/>',
    career: '<path d="M5 20.5V4M5 4.5h11l-2.4 3.5L16 11.5H5"/><circle cx="18" cy="19" r="1.6"/><path d="M8 19h4.5c1.5 0 1.5-3 3-3"/>',
    quick: '<path d="M13.5 2.8L5 13.5h6l-1 7.7 8.5-10.7h-6z"/>',
    survival: '<path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z"/><path d="M7.5 12.5h2.6l1.2-2.4 1.8 4.4 1.3-2h2.2"/>',
    daily: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 9.5h16M8.5 3v4M15.5 3v4"/><path d="M12 11.6l1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z"/>',
    online: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5c.4-3.3 2.6-5.3 5.5-5.3s5.1 2 5.5 5.3"/><circle cx="16.8" cy="9.3" r="2.6"/><path d="M15.4 14.4c2.8-.4 4.8 1.4 5.1 4.6"/>',
    trophy: CAT.sports.icon,
    stats: '<path d="M12 3.5l7.4 4.25v8.5L12 20.5l-7.4-4.25v-8.5z"/><path d="M12 7.5l3.6 2.6-1 5-4.8.6-1.5-4.8z" fill="currentColor" fill-opacity=".25"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2L5.5 5.5"/>',
    sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.3 4.3 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
    mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
    back: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    heart: '<path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z" fill="currentColor"/>',
    star: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z" fill="currentColor"/>',
    flame: '<path d="M12 21c-3.6 0-6-2.4-6-5.8 0-3 2-4.7 3.2-6.6.4 1.6 1.2 2.4 2.1 2.6-.3-3.4 1.1-6.2 3.4-7.7-.2 2.8 1 4.3 2.3 6 1 1.3 1.6 2.9 1.6 4.9C18.6 18.2 15.8 21 12 21z" fill="currentColor"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    cross: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    lock: '<rect x="5.5" y="10.5" width="13" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    upload: '<path d="M12 15.5V4.5M7.5 9L12 4.5 16.5 9M4.5 15v3.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V15"/>',
    crown: '<path d="M4 17.5l-1-9 5 4 4-7 4 7 5-4-1 9z" fill="currentColor" fill-opacity=".2"/><path d="M4 20h16"/>',
    signal: '<path d="M5 18.5v-3M9.7 18.5v-6M14.3 18.5v-9M19 18.5v-12"/>',
    share: '<circle cx="6.5" cy="12" r="2.3"/><circle cx="17.5" cy="6" r="2.3"/><circle cx="17.5" cy="18" r="2.3"/><path d="M8.5 11l7-3.8M8.5 13l7 3.8"/>',
    pen: '<path d="M4.5 19.5l1-4.2L15.8 5a2.1 2.1 0 0 1 3 3L8.6 18.3z"/><path d="M13.8 7l3 3M4.5 19.5h6"/>',
    book: '<path d="M4.5 5.5c2.6-1 5-1 7.5.6 2.5-1.6 4.9-1.6 7.5-.6v13c-2.6-1-5-1-7.5.6-2.5-1.6-4.9-1.6-7.5-.6z"/><path d="M12 6.1v13"/>',
  };

  function svg(inner, size, cls) {
    return '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" width="' + (size || 24) + '" height="' + (size || 24) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
  }
  function icon(name, size, cls) { return svg(ICON[name] || CAT.mixed.icon, size, cls); }
  function catIcon(cat, size) { var c = CAT[cat] || CAT.mixed; return svg(c.icon, size, 'cat-ic'); }
  function catColor(cat) { return (CAT[cat] || CAT.mixed).color; }

  /** Profil resmi olmayan oyuncular için baş harfli, addan türeyen renkli bir rozet (data: adresi). */
  function initialsAvatar(name, seed) {
    var n = String(name || '?').trim();
    var parts = n.split(/\s+/).filter(Boolean);
    var letters = (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : n.slice(0, 2)).toLocaleUpperCase();
    var h = 0; var s = String(seed || n); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    var hue = h % 360;
    var esc = letters.replace(/[&<>"']/g, '');
    var body = '<svg xmlns="' + NS + '" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(' + hue + ',70%,58%)"/><stop offset="1" stop-color="hsl(' + ((hue + 40) % 360) + ',65%,38%)"/></linearGradient></defs>' +
      '<rect width="64" height="64" rx="32" fill="url(#g)"/><text x="32" y="41" text-anchor="middle" font-family="system-ui,Segoe UI,sans-serif" font-size="24" font-weight="700" fill="#fff">' + esc + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(body);
  }

  /** Kategori isabet oranları için radar grafiği (8 eksen). values: { cat: 0..1 }, labels: { cat: 'ad' } */
  function radar(cats, values, labels) {
    var cx = 230, cy = 140, R = 96; var n = cats.length;
    var pt = function (i, r) { var a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
    var out = '<svg class="radar" viewBox="0 0 460 280" role="img">';
    [0.25, 0.5, 0.75, 1].forEach(function (k) {
      out += '<polygon class="grid" points="' + cats.map(function (c, i) { return pt(i, R * k).join(','); }).join(' ') + '"/>';
    });
    cats.forEach(function (c, i) { var p = pt(i, R); out += '<line class="axis" x1="' + cx + '" y1="' + cy + '" x2="' + p[0] + '" y2="' + p[1] + '"/>'; });
    var poly = cats.map(function (c, i) { return pt(i, R * Math.max(0.04, values[c] || 0)).join(','); }).join(' ');
    out += '<polygon class="area" points="' + poly + '"/>';
    cats.forEach(function (c, i) {
      var p = pt(i, R * Math.max(0.04, values[c] || 0)); out += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.5" fill="' + catColor(c) + '"/>';
      var l = pt(i, R + 22); var anchor = Math.abs(l[0] - cx) < 8 ? 'middle' : l[0] > cx ? 'start' : 'end';
      out += '<text x="' + l[0] + '" y="' + (l[1] + 4) + '" text-anchor="' + anchor + '" fill="' + catColor(c) + '">' + escapeXml(labels[c] || c) + '</text>';
    });
    return out + '</svg>';
  }
  function escapeXml(s) { return String(s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }

  /** Kariyer haritası: durakları kıvrımlı bir yol üzerinde dizer. Döner: { svg, points } */
  function careerPath(n, width) {
    var cols = width < 520 ? 3 : 4; var gapX = (width - 80) / (cols - 1); var gapY = 120;
    var pts = [];
    for (var i = 0; i < n; i++) {
      var row = Math.floor(i / cols); var col = i % cols; if (row % 2) col = cols - 1 - col;
      pts.push([40 + col * gapX, 60 + row * gapY]);
    }
    var d = 'M' + pts[0].join(' ');
    for (var k = 1; k < pts.length; k++) {
      var a = pts[k - 1], b = pts[k];
      if (a[1] === b[1]) d += ' L' + b.join(' ');
      else { var side = a[0] > width / 2 ? 1 : -1; var cxp = a[0] + side * 70; d += ' C' + cxp + ' ' + a[1] + ' ' + cxp + ' ' + b[1] + ' ' + b.join(' '); }
    }
    var h = 60 + (Math.ceil(n / cols) - 1) * gapY + 70;
    return { d: d, points: pts, height: h };
  }

  root.QuizArt = { CAT: CAT, icon: icon, catIcon: catIcon, catColor: catColor, initialsAvatar: initialsAvatar, radar: radar, careerPath: careerPath, escape: escapeXml };
})(typeof window !== 'undefined' ? window : globalThis);
