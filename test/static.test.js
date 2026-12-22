'use strict';
// Dosyalar arası tutarlılık: cayagame.json, çeviriler, HTML öğeleri ve SDK çağrıları. node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
const manifest = JSON.parse(read('cayagame.json'));
const game = read('js/game.js');
const html = read('index.html');
const flatten = (o, pre = '', out = {}) => { for (const [k, v] of Object.entries(o)) { const key = pre ? pre + '.' + k : k; if (typeof v === 'string') out[key] = v; else flatten(v, key, out); } return out; };
const tr = flatten(JSON.parse(read('locales/tr.json')));
const en = flatten(JSON.parse(read('locales/en.json')));

// GameCaYaDev-System deposu yanındaysa onun cayagame.json denetleyicisini kullan
function findSystem() {
  const cands = [process.env.GAMECAYADEV_SYSTEM, path.join(ROOT, '..', 'gamecayadev-system'), path.join(ROOT, '..', 'GameCaYaDev-System')].filter(Boolean);
  return cands.find((p) => fs.existsSync(path.join(p, 'src', 'games', 'manifest.js'))) || null;
}
const SYSTEM = findSystem();

test('cayagame.json game.cayadev.com denetiminden hatasız geçer', { skip: !SYSTEM && 'GameCaYaDev-System bulunamadı (GAMECAYADEV_SYSTEM ile yolu ver)' }, () => {
  const { validate } = require(path.join(SYSTEM, 'src', 'games', 'manifest.js'));
  const r = validate(manifest, { hasFile: exists, readText: (p) => (exists(p) ? read(p) : null) });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.manifest.id, 'bilgi-yarisi');
  assert.equal(r.manifest.leaderboards.length, 4);
  assert.equal(r.manifest.achievements.length, 14);
});

test('manifestte adı geçen dosyalar var', () => {
  for (const p of [manifest.entry, manifest.media.icon, manifest.media.cover, manifest.identity.defaultAvatar, ...Object.values(manifest.descriptionFiles)]) assert.ok(exists(p), p);
  for (const l of manifest.languages.supported) assert.ok(exists(manifest.languages.files.replace('{lang}', l)), l);
  const packs = JSON.parse(read('data/packs.json'));
  for (const p of packs.packs) for (const f of Object.values(p.files)) assert.ok(exists(f), f);
});

test('kapak ve ekran görüntüleri doğru boyutta', () => {
  const webp = (f) => { const b = fs.readFileSync(path.join(ROOT, f)); assert.equal(b.toString('ascii', 8, 16), 'WEBPVP8X'); return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]; };
  assert.deepEqual(webp(manifest.media.cover), [1200, 630]);
  assert.ok(manifest.media.screenshots.length >= 3);
  for (const f of manifest.media.screenshots) assert.deepEqual(webp(f), [1600, 900], f);
});

test('tr ve en çeviri dosyalarında aynı anahtarlar var', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(tr).sort());
  for (const [k, v] of Object.entries(tr)) assert.ok(v.trim() && en[k].trim(), k);
});

test('kodda kullanılan çeviri anahtarlarının hepsi var', () => {
  const keys = new Set();
  for (const m of game.matchAll(/\bt\('([a-zA-Z0-9.\-]+)'/g)) if (!m[1].endsWith('.')) keys.add(m[1]); // 'cat.' + c gibi önekler aşağıda
  for (const m of html.matchAll(/data-i18n="([^"]+)"/g)) keys.add(m[1]);
  // dinamik olarak kurulanlar
  const E = require('../js/engine.js');
  for (const c of E.CATEGORIES.concat(['mixed', 'all'])) keys.add('cat.' + c);
  for (const d of [1, 2, 3, 'mixed', 'ramp']) keys.add('diff.' + d);
  for (const r of ['rookie', 'curious', 'scholar', 'master', 'sage', 'legend']) keys.add('rank.' + r);
  for (const j of E.JOKERS) { keys.add('joker.' + j); keys.add('joker.' + j + 'Desc'); }
  for (const c of E.CAREER) keys.add('career.names.' + c.id);
  for (const a of manifest.achievements) { keys.add('ach.' + a.id); keys.add('ach.' + a.id + '.d'); }
  for (const m of ['career', 'quick', 'survival', 'daily']) keys.add('mode.' + m);
  const missing = [...keys].filter((k) => !(k in tr) || !(k in en));
  assert.deepEqual(missing, []);
});

test('rozetler oyun, manifest ve çeviriler arasında aynı', () => {
  const list = game.match(/var ACH = \[([^\]]+)\]/)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1));
  assert.deepEqual(list.slice().sort(), manifest.achievements.map((a) => a.id).sort());
  for (const m of game.matchAll(/grant\('([a-z0-9-]+)'/g)) assert.ok(list.includes(m[1]), m[1]);
  const hidden = game.match(/var HIDDEN_ACH = \[([^\]]+)\]/)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1));
  assert.deepEqual(hidden.sort(), manifest.achievements.filter((a) => a.hidden).map((a) => a.id).sort());
  // çeviri dosyasındaki adlar manifestteki adlarla aynı
  for (const a of manifest.achievements) { assert.equal(tr['ach.' + a.id], a.name.tr); assert.equal(en['ach.' + a.id], a.name.en); }
});

test('skor tabloları oyun ve manifestte aynı', () => {
  const ids = new Set(manifest.leaderboards.map((b) => b.id));
  for (const m of game.matchAll(/scores\.submit\('([a-z0-9-]+)'/g)) assert.ok(ids.has(m[1]), m[1]);
});

test('kodda kullanılan her öğe kimliği HTML\'de ya da şablonlarda var', () => {
  const ids = new Set();
  for (const m of html.matchAll(/id="([^"]+)"/g)) ids.add(m[1]);
  for (const m of game.matchAll(/id="([^"']+)"/g)) ids.add(m[1]);
  for (const m of game.matchAll(/selectField\('([a-z0-9-]+)'/g)) ids.add(m[1]);
  for (const m of game.matchAll(/\$\('([a-z][a-z0-9-]*)'\)/g)) {
    const id = m[1];
    if (id.startsWith('s-')) continue; // ekran kimlikleri aşağıda
    assert.ok(ids.has(id), id);
  }
  for (const s of game.match(/var SCREENS = \[([^\]]+)\]/)[1].match(/'([^']+)'/g)) assert.ok(ids.has('s-' + s.slice(1, -1)), s);
});

test('index.html\'in yüklediği dosyalar var', () => {
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (m[1].startsWith('/sdk/')) continue;
    assert.ok(exists(m[1]), m[1]);
  }
  const css = read('base.css') + read('style.css');
  for (const m of css.matchAll(/url\("([^"#]+)"\)/g)) assert.ok(exists(m[1]), m[1]);
});

test('kodun çağırdığı SDK işlevleri SDK\'da var', { skip: !SYSTEM && 'GameCaYaDev-System bulunamadı' }, () => {
  const sdk = require(path.join(SYSTEM, 'public', 'sdk', 'v1', 'cayagame.js'));
  const calls = new Set();
  for (const m of game.matchAll(/\bG\.([a-zA-Z]+(?:\.[a-zA-Z]+)?)\(/g)) calls.add(m[1]);
  const missing = [...calls].filter((c) => { const [a, b] = c.split('.'); return b ? !(sdk[a] && typeof sdk[a][b] === 'function') : typeof sdk[a] !== 'function'; });
  assert.deepEqual(missing, []);
  const props = new Set();
  for (const m of game.matchAll(/\bG\.(player|rooms|i18n)\.([a-zA-Z]+)\b(?!\()/g)) props.add(m[1] + '.' + m[2]);
  const missingProps = [...props].filter((c) => { const [a, b] = c.split('.'); return !(b in sdk[a]); });
  assert.deepEqual(missingProps, []);
});

test('çeviri metinleri SDK biçimleyicisiyle hatasız biçimlenir', { skip: !SYSTEM && 'GameCaYaDev-System bulunamadı' }, () => {
  const sdk = require(path.join(SYSTEM, 'public', 'sdk', 'v1', 'cayagame.js'));
  const vars = { n: 3, total: 10, name: 'Ayşe', code: 'ABC123', score: 1234, correct: 8, acc: 80, xp: 300, next: 1000, mult: 1.5, max: 36, answer: 'X', reason: 'JSON', first: 'x', mark: 'X' };
  for (const [lang, msgs] of [['tr', tr], ['en', en]]) for (const [k, v] of Object.entries(msgs)) {
    const out = sdk._internal.formatMessage(v, vars, lang);
    assert.ok(!/\{[a-z]+[,}]/i.test(out), `${lang}:${k} -> ${out}`);
  }
});

test('SDK 1.0.3 kopyası güncel ve rooms.report ile yeni olayları destekliyor', async () => {
  const vm = require('node:vm');
  const code = read('vendor/cayagame.js');
  const sandbox = {
    module: { exports: {} }, console, setTimeout, clearTimeout, setInterval, clearInterval, Promise, Intl, URLSearchParams,
    BroadcastChannel, fetch: async () => ({ ok: false }), navigator: { languages: ['tr'], language: 'tr' }, Date, Math, JSON, Object, Array, String, Number, Error,
  };
  vm.runInNewContext(code, sandbox, { filename: 'cayagame.js' });
  const sdk = sandbox.module.exports;
  assert.equal(sdk.version, '1.0.3');
  await sdk.init({ languages: { default: 'tr', supported: ['tr'] }, manifest: false });
  const res = await sdk.rooms.report('p2');
  assert.equal(res.ok, true);
  assert.ok(game.includes('G.rooms.report('), 'Bildir düğmesi G.rooms.report çağırıyor');
  assert.ok(game.includes('player-disconnect') && game.includes('room-sync'), 'kopma ve senkron olayları dinleniyor');
});
