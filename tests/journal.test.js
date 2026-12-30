/* Журнал и история действий (journal.js) на вымышленных данных. Запуск: node tests/journal.test.js */
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm'), CODE = fs.readFileSync(path.join(__dirname, '..', 'journal.js'), 'utf8');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name); };
/* «компьютер»: своя память браузера и свои часы */
function pc(ua = 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36') {
  const m = {}, clock = { now: Date.UTC(2026, 11, 30, 7) };
  class D extends Date { constructor(...a) { super(...(a.length ? a : [clock.now])); } static now() { return clock.now; } }
  const box = { localStorage: { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }, navigator: { userAgent: ua }, addEventListener() {}, setTimeout: () => 1, clearTimeout() {}, console: { warn() {} }, Intl, Date: D };
  box.window = box; vm.createContext(box); vm.runInContext(CODE, box);
  return { j: box.journal, clock, wait: () => JSON.parse(m.menu_log_wait || '[]').map((x) => Object.assign({ col: x.col }, x.x)) };
}
const plain = (x) => JSON.parse(JSON.stringify(x));

(async () => {
  await t('действие: время в поле t, у скачанного меню — в поле at', () => {
    const { j, clock, wait } = pc(); j.act('file', 'Меню.xlsx'); j.add('menus', { week: 1 }); const [a, b] = wait();
    assert.deepEqual([a.col, a.act, a.d, a.t, 'at' in a], ['menus', 'file', 'Меню.xlsx', clock.now, false]); assert.deepEqual([b.at, 't' in b], [clock.now, false]);
  });
  await t('ключ ИИ в историю не попадает', () => { const { j, wait } = pc(); j.act('note', 'ключ AIzaSyTESTTESTTEST1234567 новый'); assert.equal(wait()[0].d, 'ключ *** новый'); });
  await t('имя записано в момент действия, а не отправки', () => {
    const { j, wait } = pc(); let who = 'Айгуль'; j.connect(() => new Promise(() => {}), () => who); j.act('out'); who = 'Марат'; j.act('in'); assert.deepEqual(wait().map((x) => x.who), ['Айгуль', 'Марат']);
    j.connect(null); j.act('file'); assert.equal('who' in wait()[2], false);
  });
  await t('заход: вход с паролем всегда, обновление страницы за полчаса — нет', () => {
    const { j, clock, wait } = pc(), acts = () => wait().map((x) => x.act).join(' '); j.came(true); j.came(false); clock.now += 20 * 6e4; j.came(false); assert.equal(acts(), 'in');
    clock.now += 31 * 6e4; j.came(false); assert.equal(acts(), 'in open'); j.came(true); assert.equal(acts(), 'in open in');
  });
  await t('вид устройства и браузер', () => {
    const of = (ua) => { const p = pc(ua); p.j.came(true); return p.wait()[0].d; };
    assert.equal(of('Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537 Edg/140'), 'Windows, Edge'); assert.equal(of('Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Safari/537'), 'Android, Chrome');
    assert.equal(of('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604'), 'iPhone или iPad, Safari'); assert.equal(of('что-то своё'), '');
  });
  await t('нет связи: записи ждут, потом уходят один раз с прежним временем', async () => {
    const { j, clock, wait } = pc(), got = []; let down = true; const was = clock.now; j.act('file'); clock.now += 5e6;
    j.connect(async (rows) => { if (down) throw new Error('нет связи'); got.push(...rows); }, () => 'Айгуль'); await j.flush(); assert.equal(wait().length, 1);
    down = false; await j.flush(); await j.flush(); assert.equal(wait().length, 0); assert.deepEqual(plain(got.map((x) => [x.x.act, x.x.t])), [['file', was]]);
  });
  await t('действие во время отправки не теряется', async () => {
    const { j, wait } = pc(), got = []; let go; j.connect((rows) => { got.push(...rows); return new Promise((ok) => { go = ok; }); }, () => 'Айгуль');
    await j.flush(); j.act('file'); const a = j.flush(); j.act('out'); const b = j.flush().then(j.flush); await 0; go(); await a; await new Promise(setImmediate); go(); await b; assert.deepEqual(plain(got.map((x) => x.x.act)), ['file', 'out']); assert.equal(wait().length, 0);
  });
  console.log('журнал: пройдено проверок ' + n);
})().catch((e) => { console.error(e); process.exit(1); });
