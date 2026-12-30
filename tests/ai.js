// подставной ИИ: знает верные переводы вымышленного меню, отвечает на «проверь» и «переведи»
const L = require('../../eldarbaltabaev-lab.github.io/tests/lib.js'),
  XL = L.XL;
const GOOD = {
  Компот: ['Компот', 'Fruit compote'],
  Борщ: ['Борщ', 'Borscht'],
  Гречка: ['Қарақұмық', 'Buckwheat'],
  Кисель: ['Кисель', 'Kissel'],
  'Каша рисовая': ['Күріш ботқасы', 'Rice porridge'],
  Омлет: ['Омлет', 'Omelette'],
  Кофе: ['Кофе', 'Coffee'],
  Солянка: ['Солянка', 'Solyanka'],
  Гуляш: ['Гуляш', 'Goulash'],
  Винегрет: ['Винегрет', 'Vinaigrette'],
};
exports.SPELL = {};
exports.GOOD = GOOD;
exports.route = async (c, o = {}) => {
  const log = [];
  log.dumb = !!o.dumb;
  await c.route('**/generativelanguage.googleapis.com/**', async (r) => {
    const q = r.request();
    if (q.method() === 'GET') return r.fulfill({ json: { models: [{ name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] }] } });
    const t = JSON.parse(q.postData()).contents[0].parts[0].text,
      kind = /Ты проверяешь/.test(t) ? 'проверка' : /правописание/.test(t) ? 'названия' : 'перевод',
      a = JSON.parse(t.slice(t.search(/\[\{"n"/)));
    log.push({ kind, a });
    if (o.wait) await new Promise((x) => setTimeout(x, o.wait));
    if (o.fail && o.fail(log)) return r.fulfill({ status: 429, json: { error: { message: 'quota', status: 'RESOURCE_EXHAUSTED' } } });
    const sp = exports.SPELL,
      out =
        kind === 'названия'
          ? a.filter((x) => sp[x.ru]).map((x) => ({ n: x.n, ru: sp[x.ru] }))
          : a.map((x) => {
              const g = GOOD[sp[x.ru] || x.ru];
              if (kind === 'перевод' && log.dumb) return { n: x.n };
              if (kind === 'перевод') return Object.assign({ n: x.n }, ...x.need.map((l) => ({ [l]: g ? g[l === 'kk' ? 0 : 1] : 'ИИ ' + l })));
              const y = { n: x.n };
              if (sp[x.ru]) y.ru = sp[x.ru];
              ['kk', 'en'].forEach((l, i) => {
                if (x[l]) {
                  const ok = !g || g[i].toLowerCase() === x[l].toLowerCase();
                  y[l] = ok ? 'ok' : g[i];
                  if (!ok) y.why = 'другое блюдо или не переведено';
                }
              });
              return y;
            });
    await r.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] } });
  });
  return log;
};
exports.menu = (over = []) => {
  const wb = XL.read(L.MENU.buffer);
  for (const [sh, from, to] of [
    ['1 нед анг', 'Borscht', ''],
    ['1 нед анг', 'Kissel', ''],
    ['1 нед каз', 'Қарақұмық', ''],
    ['1 нед анг', 'Fruit drink', 'Fish soup'],
    ['1 нед каз', 'Күріш ботқасы', 'Каша рисовая'],
    ...over,
  ]) {
    const w = wb.Sheets[sh];
    for (const k in w)
      if (w[k] && w[k].v === from) {
        w[k].v = to;
        w[k].t = 's';
        delete w[k].w;
      }
  }
  return { ...L.MENU, buffer: Buffer.from(XL.write(wb, { type: 'array', bookType: 'xlsx' })) };
};
exports.open = async (b, s, { key = true, ls = {}, ctx = {}, ai = {} } = {}) => {
  const c = await L.ctx(b, ctx),
    log = await exports.route(c, ai),
    p = await c.newPage();
  p.setDefaultTimeout(9000);
  p.dlg = [];
  p.on('dialog', (d) => {
    p.dlg.push(d.message().slice(0, 70));
    d.accept().catch(() => {});
  });
  await p.addInitScript(
    ([k, ls]) => {
      if (sessionStorage.t) return;
      sessionStorage.t = 1;
      localStorage.setItem('snow', 'off');
      if (k) localStorage.setItem('gemini_api_key', 'test');
      for (const x in ls) localStorage.setItem(x, ls[x]);
    },
    [key, { menu_dict_login: '1', ...ls }],
  );
  await p.goto(s.url + '/gen_menu_kerege/');
  p.card = (ru) =>
    p.evaluate((ru) => {
      const r = [...document.querySelectorAll('#weekContainer .item')].find((x) => x.dataset.orig === ru);
      return ['kk', 'en']
        .map((l) => r._inp[l].value + (r._inp[l].classList.contains('dup') ? '[нет]' : r._inp[l].classList.contains('unv') ? '[?]' : ''))
        .join(' / ');
    }, ru);
  p.load = async (f) => {
    await p.setInputFiles('#file', f);
    await p.waitForSelector('.day-card');
  };
  p.all = () =>
    p.evaluate(() =>
      document.querySelectorAll('#weekContainer .item input[type=checkbox]').forEach((x) => {
        if (!x.checked) x.click();
      }),
    );
  p.msg = () => p.textContent('#msg');
  p.till = (re) => p.waitForFunction((s) => new RegExp(s).test(document.querySelector('#msg').textContent), re, { timeout: 12000 });
  p.dict = () =>
    p.evaluate(() => Object.fromEntries(DICT.list().map((e) => [e.ru, [e.kk && e.kk.v + ':' + e.kk.s, e.en && e.en.v + ':' + e.en.s].join(' / ')])));
  return { c, p, log };
};
