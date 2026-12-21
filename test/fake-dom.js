'use strict';
/*
 * Testler için küçük bir sahte tarayıcı: HTML ayrıştırma, basit seçiciler, olaylar, zamanlayıcılar ve fetch.
 * Gerçek bir tarayıcının yerini tutmaz; oyunun açılıp oynanırken hata vermediğini tarayıcısız denetlemek içindir.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const VOID = new Set(['img', 'input', 'br', 'hr', 'meta', 'link', 'source', 'area', 'col', 'embed', 'wbr']);
const decode = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[e]));
const camel = (s) => s.replace(/-([a-z])/g, (m, c) => c.toUpperCase());

class Node_ {
  constructor(doc) { this.ownerDocument = doc; this.childNodes = []; this.parentNode = null; }
  get children() { return this.childNodes.filter((n) => n instanceof Element); }
  appendChild(n) { if (n.parentNode) n.remove(); n.parentNode = this; this.childNodes.push(n); return n; }
  remove() { if (!this.parentNode) return; const a = this.parentNode.childNodes; const i = a.indexOf(this); if (i >= 0) a.splice(i, 1); this.parentNode = null; }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(v) { this.childNodes.forEach((n) => { n.parentNode = null; }); this.childNodes = []; if (v !== '' && v !== null && v !== undefined) this.appendChild(new Text(this.ownerDocument, String(v))); }
}
class Text extends Node_ {
  constructor(doc, data) { super(doc); this.data = data; }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); }
}
class ClassList {
  constructor(el) { this.el = el; }
  get list() { return (this.el.getAttribute('class') || '').split(/\s+/).filter(Boolean); }
  contains(c) { return this.list.includes(c); }
  add(...cs) { const l = this.list; cs.forEach((c) => { if (!l.includes(c)) l.push(c); }); this.el.setAttribute('class', l.join(' ')); }
  remove(...cs) { this.el.setAttribute('class', this.list.filter((c) => !cs.includes(c)).join(' ')); }
  toggle(c, force) { const on = force === undefined ? !this.contains(c) : Boolean(force); if (on) this.add(c); else this.remove(c); return on; }
}
class Element extends Node_ {
  constructor(doc, tag) {
    super(doc); this.tagName = tag.toUpperCase(); this.localName = tag.toLowerCase(); this.attrs = {}; this.listeners = {};
    this.classList = new ClassList(this); this.style = { setProperty() {}, removeProperty() {} };
    const el = this;
    this.dataset = new Proxy({}, {
      get(o, k) { return typeof k === 'string' ? el.getAttribute('data-' + k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())) ?? undefined : undefined; },
      set(o, k, v) { el.setAttribute('data-' + k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()), String(v)); return true; },
    });
    this._value = undefined; this.files = null; this.onclick = null;
  }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  hasAttribute(k) { return k in this.attrs; }
  get id() { return this.getAttribute('id') || ''; }
  set id(v) { this.setAttribute('id', v); }
  get className() { return this.getAttribute('class') || ''; }
  set className(v) { this.setAttribute('class', v); }
  get hidden() { return this.hasAttribute('hidden'); }
  set hidden(v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
  get checked() { return this._checked !== undefined ? this._checked : this.hasAttribute('checked'); }
  set checked(v) { this._checked = Boolean(v); }
  get type() { return (this.getAttribute('type') || (this.localName === 'input' ? 'text' : '')).toLowerCase(); }
  select() {}
  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(v) { if (v) this.setAttribute('disabled', ''); else this.removeAttribute('disabled'); }
  get value() {
    if (this.localName === 'select') { const o = this.querySelectorAll('option'); const s = o.find((x) => x.hasAttribute('selected')) || o[0]; return s ? (s.getAttribute('value') ?? s.textContent) : ''; }
    if (this._value !== undefined) return this._value;
    if (this.localName === 'textarea') return this.textContent;
    return this.getAttribute('value') || '';
  }
  set value(v) {
    if (this.localName === 'select') { this.querySelectorAll('option').forEach((o) => { if (o.getAttribute('value') === String(v)) o.setAttribute('selected', ''); else o.removeAttribute('selected'); }); return; }
    this._value = String(v);
  }
  set innerHTML(html) { this.childNodes.forEach((n) => { n.parentNode = null; }); this.childNodes = []; parseInto(this, String(html)); }
  get innerHTML() { return this.childNodes.map((n) => (n instanceof Text ? n.data : n.outerHTML)).join(''); }
  get outerHTML() { return '<' + this.localName + Object.entries(this.attrs).map(([k, v]) => ' ' + k + '="' + v + '"').join('') + '>' + this.innerHTML + '</' + this.localName + '>'; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] || []).filter((f) => f !== fn); }
  dispatchEvent(e) {
    e.target = e.target || this; let node = this; let stop = false;
    e.stopPropagation = () => { stop = true; }; e.preventDefault = () => { e.defaultPrevented = true; };
    while (node && !stop) {
      e.currentTarget = node;
      (node.listeners && node.listeners[e.type] || []).slice().forEach((f) => f.call(node, e));
      if (e.type === 'click' && node.onclick) node.onclick(e);
      node = node.parentNode;
    }
    return true;
  }
  click() {
    if (this.disabled) return;
    if (this.localName === 'input' && this.type === 'radio') {
      let root = this; while (root.parentNode && root.parentNode instanceof Element) root = root.parentNode;
      root.querySelectorAll('input').filter((x) => x.type === 'radio' && x.getAttribute('name') === this.getAttribute('name')).forEach((x) => { x.checked = false; });
      this.checked = true;
    }
    this.dispatchEvent({ type: 'click' });
    if (this.localName === 'input' && this.type === 'radio') this.dispatchEvent({ type: 'change' });
  }
  /** Bir alana yazı yazar ve 'input' olayını gönderir. */
  type_(text) { this.value = text; this.dispatchEvent({ type: 'input' }); }
  focus() { this.ownerDocument.activeElement = this; }
  blur() {}
  scrollIntoView() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 40, right: 100, bottom: 40 }; }
  get offsetWidth() { return 100; }
  get clientWidth() { return 640; }
  getContext() { return fakeCtx(); }
  closest(sel) { let n = this; while (n && n instanceof Element) { if (matches(n, sel)) return n; n = n.parentNode; } return null; }
  matches(sel) { return matches(this, sel); }
  querySelectorAll(sel) { const out = []; const walk = (n) => n.children.forEach((c) => { if (matches(c, sel)) out.push(c); walk(c); }); walk(this); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
function fakeCtx() {
  return new Proxy({}, { get(o, k) { if (k in o) return o[k]; if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} }); if (k === 'measureText') return () => ({ width: 10 }); return () => {}; }, set(o, k, v) { o[k] = v; return true; } });
}

// -------------------------------------------------------------- HTML ayrıştırma
function parseAttrs(s) {
  const out = {}; const re = /([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g; let m;
  while ((m = re.exec(s))) out[m[1].toLowerCase() === m[1] ? m[1] : m[1]] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  return out;
}
function parseInto(root, html) {
  const doc = root.ownerDocument; const stack = [root];
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/gi; let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[4] !== undefined) { top.appendChild(new Text(doc, decode(m[4]))); continue; }
    if (m[1]) { const tag = m[1].toLowerCase(); for (let i = stack.length - 1; i > 0; i--) if (stack[i].localName === tag) { stack.length = i; break; } continue; }
    if (!m[2]) continue;
    const tag = m[2].toLowerCase(); let attrStr = m[3] || ''; const selfClose = /\/\s*$/.test(attrStr); if (selfClose) attrStr = attrStr.replace(/\/\s*$/, '');
    const el = new Element(doc, tag); el.attrs = parseAttrs(attrStr);
    top.appendChild(el);
    if (!selfClose && !VOID.has(tag)) {
      if (tag === 'script' || tag === 'style') { const end = html.indexOf('</' + tag, re.lastIndex); re.lastIndex = end < 0 ? html.length : end; }
      stack.push(el);
    }
  }
}

// -------------------------------------------------------------- seçiciler (oyunun kullandığı kadarı)
function matchesCompound(el, part) {
  const re = /([a-zA-Z][a-zA-Z0-9-]*)|#([a-zA-Z0-9_-]+)|\.([a-zA-Z0-9_-]+)|\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]|:not\(([^)]+)\)|(:checked)/g; let m; let any = false;
  while ((m = re.exec(part))) {
    any = true;
    if (m[1] && el.localName !== m[1].toLowerCase()) return false;
    if (m[2] && el.id !== m[2]) return false;
    if (m[3] && !el.classList.contains(m[3])) return false;
    if (m[4] && (m[5] === undefined ? !el.hasAttribute(m[4]) : el.getAttribute(m[4]) !== m[5])) return false;
    if (m[6] && matchesCompound(el, m[6])) return false;
    if (m[7] && !el.checked) return false;
  }
  return any;
}
function matches(el, sel) {
  return sel.split(',').some((one) => {
    const parts = one.trim().split(/\s+/); if (!matchesCompound(el, parts[parts.length - 1])) return false;
    let node = el.parentNode;
    for (let i = parts.length - 2; i >= 0; i--) { while (node && node instanceof Element && !matchesCompound(node, parts[i])) node = node.parentNode; if (!node || !(node instanceof Element)) return false; node = node.parentNode; }
    return true;
  });
}

// -------------------------------------------------------------- pencere
function createWindow(root, opts = {}) {
  const doc = new Element(null, '#document'); doc.ownerDocument = doc;
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  parseInto(doc, html);
  const documentElement = doc.querySelector('html');
  const body = doc.querySelector('body');
  const store = (shared) => { const m = shared || new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null }; };
  const errors = [];
  const timers = new Set();
  const track = (fn, ms, repeat) => { const h = (repeat ? setInterval : setTimeout)(() => { if (!repeat) timers.delete(h); try { fn(); } catch (e) { errors.push(e); } }, ms); timers.add(h); return h; };
  const docListeners = {};
  const channels = new Set();
  class TrackedChannel extends BroadcastChannel { constructor(name) { super(name); channels.add(this); } close() { channels.delete(this); super.close(); } }
  const document = {
    documentElement, body, activeElement: null, title: '',
    getElementById: (id) => doc.querySelector('#' + id),
    querySelector: (s) => doc.querySelector(s), querySelectorAll: (s) => doc.querySelectorAll(s),
    createElement: (t) => new Element(document, t),
    addEventListener: (t, fn) => { (docListeners[t] = docListeners[t] || []).push(fn); },
    removeEventListener: (t, fn) => { docListeners[t] = (docListeners[t] || []).filter((f) => f !== fn); },
    dispatch: (type, extra) => { const e = Object.assign({ type, preventDefault() {}, target: document.activeElement || body }, extra); (docListeners[type] || []).slice().forEach((f) => f(e)); },
  };
  // Ayrıştırılmış öğelerin belgesi
  const fix = (n) => { n.ownerDocument = document; (n.childNodes || []).forEach(fix); }; fix(doc); doc.ownerDocument = document;
  const win = {
    document, console: opts.console || console, navigator: { language: opts.lang || 'tr-TR', languages: [opts.lang || 'tr-TR'] },
    location: { search: opts.search || '', href: 'http://localhost/' }, innerWidth: 1024, innerHeight: 768, devicePixelRatio: 1,
    localStorage: store(opts.sharedLocal), sessionStorage: store(opts.sharedSession),
    performance, setTimeout: (f, ms) => track(f, ms, false), clearTimeout: (h) => { clearTimeout(h); timers.delete(h); }, setInterval: (f, ms) => track(f, ms, true), clearInterval: (h) => { clearInterval(h); timers.delete(h); },
    requestAnimationFrame: (f) => track(() => f(performance.now()), 16, false), cancelAnimationFrame: (h) => { clearTimeout(h); timers.delete(h); },
    matchMedia: (q) => ({ matches: /pointer: fine/.test(q), addEventListener() {}, removeEventListener() {} }),
    addEventListener() {}, removeEventListener() {}, scrollTo() {},
    URLSearchParams, Intl, BroadcastChannel: TrackedChannel, Promise, JSON, Math, Date, Object, Array, Number, String, Boolean, Map, Set, Proxy, Error, encodeURIComponent,
    fetch: (url) => {
      const p = path.join(root, String(url).replace(/^\/+/, '').split('?')[0]);
      if (!fs.existsSync(p)) return Promise.resolve({ ok: false, status: 404, json: () => Promise.reject(new Error('404')), text: () => Promise.resolve('') });
      const body = fs.readFileSync(p, 'utf8');
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(body)), text: () => Promise.resolve(body) });
    },
  };
  win.window = win; win.self = win; win.parent = win; win.globalThis = win;
  const ctx = vm.createContext(win);
  ctx.addEventListener('unhandledrejection', () => {});
  return {
    win, document, ctx, errors,
    load(file) { const code = fs.readFileSync(file, 'utf8'); try { vm.runInContext(code, ctx, { filename: file }); } catch (e) { errors.push(e); throw e; } },
    $: (id) => document.getElementById(id),
    close() { for (const h of timers) { clearTimeout(h); clearInterval(h); } timers.clear(); for (const c of channels) c.close(); },
  };
}

module.exports = { createWindow, matches };
