/* Словарь: ИИ не отвечает, нет ключа, память браузера. ИИ подставной, данные вымышленные. Запуск: node tests/edge.e2e.js (рядом нужна папка «Главной», см. README) */
const L = require('../../eldarbaltabaev-lab.github.io/tests/lib.js'),
  A = require('./ai.js');
const t = L.score('словарь: редкие случаи');
(async () => {
  const s = await L.serve(L.NEW),
    b = await L.launch();
  const up = async () => {
    const { c, p, log } = await A.open(b, s);
    await p.load(A.menu());
    await p.till('ИИ проверил');
    await p.waitForTimeout(500);
    await p.evaluate(() => {
      localStorage.removeItem('menu_dict_v2');
      Object.assign(window.overrides, { 'en|Чай': 'Black tea', 'kk|Кофе': '' });
    });
    await p.reload();
    await p.waitForSelector('.day-card');
    await p.till('ИИ проверил');
    const d = await p.dict();
    t('сайт обновился при открытом меню: словарь собран, правка сохранена', d['Чай'] === 'Шәй:a / Black tea:a' && Object.keys(d).length === 18, d['Чай']);
    await p.evaluate(() =>
      DICT.remove(
        DICT.list()
          .filter((e) => e.ru === 'Омлет')
          .map((e) => e.k),
      ),
    );
    const n = log.length;
    await p.reload();
    await p.waitForSelector('.day-card');
    await p.waitForTimeout(500);
    t('удалённое не возвращается после обновления', !(await p.dict())['Омлет'] && log.length === n);
    const q = await c.newPage();
    await q.goto(s.url + '/gen_menu_kerege/');
    await q.waitForTimeout(500);
    await q.evaluate(() => DICT.set('Компот', 'en', 'Из другой вкладки', { s: 'h', o: 'hand' }));
    await p.waitForTimeout(300);
    t('две вкладки: перевод дошёл в открытое меню', /другой вкладки/.test(await p.card('Компот')), await p.card('Компот'));
    t('ошибок нет', !c.er.length, c.er);
    await c.close();
  };
  const evil = async () => {
    const { c, p } = await A.open(b, s, { ls: {} });
    await c.unroute('**/generativelanguage.googleapis.com/**');
    let n = 0;
    await c.route('**/generativelanguage.googleapis.com/**', (r) => {
      if (r.request().method() === 'GET')
        return r.fulfill({ json: { models: [{ name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] }] } });
      n++;
      const x = JSON.parse(r.request().postData()).contents[0].parts[0].text;
      const a = JSON.parse(x.slice(x.search(/\[\{"n"/)));
      return r.fulfill({
        json: {
          candidates: [
            {
              content: {
                parts: [
                  { text: JSON.stringify(a.map((y) => ({ n: y.n, kk: 'ok', en: '<img src=x onerror=window.bad=1>', why: '<b onclick=window.bad=1>x</b>' }))) },
                ],
              },
            },
          ],
        },
      });
    });
    await p.load(A.menu());
    await p.till('ИИ');
    await p.click('[data-b=diff]');
    await p.waitForTimeout(200);
    await p.keyboard.press('Escape');
    await p.click('#dictBtn');
    await p.waitForTimeout(300);
    t('разметка в ответе ИИ не выполняется', !(await p.evaluate(() => window.bad || document.querySelector('#dictBody img, #dcChanges img'))));
    await c.close();
  };
  const ren = async () => {
    const { c, p } = await A.open(b, s, { ctx: { viewport: { width: 390, height: 800 } } });
    await p.load(A.menu());
    await p.till('ИИ проверил');
    await p.waitForTimeout(400);
    const w = await p.evaluate(() => document.querySelector('#msg').getBoundingClientRect());
    t('телефон: сообщение во всю ширину', w.width > 350 && w.x >= 0 && w.x + w.width <= 391 && w.height < 130, w);
    const h = await p.evaluateHandle(() => [...document.querySelectorAll('#weekContainer .item')].find((x) => x.dataset.orig === 'Чай')._inp.ru);
    await h.evaluate((e) => {
      e.value = 'Кофе';
      e.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await p.waitForTimeout(200);
    const v = await p.evaluate(() => {
      const r = [...document.querySelectorAll('#weekContainer .item')].find((x) => x._inp.ru.value === 'Кофе');
      return [r._inp.kk.value, r._inp.en.value];
    });
    t('переименовали блюдо: перевод нового названия', v[0] === 'Кофе' && v[1] === 'Coffee', v);
    t('без ошибок', !c.er.length, c.er);
    await c.close();
  };
  await Promise.all([up(), evil(), ren()]);
  t.done();
})().catch(t.done);
