/* Редкие случаи: правила закрыли, сервер пропал, вошли в двух вкладках. Запуск: node tests/cloud/run.js rare */
const P = require('./pc.js'),
  A = require('../ai.js'),
  N = require('./net.js'),
  fs = require('fs');
const t = require('../../../eldarbaltabaev-lab.github.io/tests/lib.js').score('редкие случаи');
const zz = (n) => new Promise((r) => setTimeout(r, n));
const rows = async (c) =>
  (
    (
      await (
        await fetch('http://127.0.0.1:' + N.FS + '/v1/projects/gen-menu/databases/(default)/documents/' + c + '?pageSize=300', {
          headers: { authorization: 'Bearer owner' },
        })
      ).json()
    ).documents || []
  ).filter((x) => c !== 'menus' || x.fields.at);
const { rules } = N;
(async () => {
  const W = await P.boot(),
    one = await P.pc(W),
    a = one.p;
  // без входа всё копится, после входа уходит
  await a.evaluate(() => document.querySelector('.gt-skip').click());
  await a.load(A.menu());
  await a.till('ИИ проверил');
  await a.all();
  await Promise.all([a.waitForEvent('download'), a.evaluate(() => document.querySelector('#weekDocx').click())]);
  await zz(300);
  t('без входа на сервер ничего не ушло', !(await rows('menus')).length);
  await a.login('one', 'pass-one', 'Марат');
  await a.state('on');
  await zz(1500);
  t('после входа журнал досылается', (await rows('menus')).length === 1 && (await rows('usage')).length === 1, [
    (await rows('menus')).length,
    (await rows('usage')).length,
  ]);
  t('копия дня сделана сама, одна', (await rows('copies')).length === 1 && (await rows('parts')).length === 1);
  // второй компьютер: Google отказал по лимиту и назвал его
  const two = await P.pc(W),
    b = two.p;
  await two.c.route('**/generativelanguage.googleapis.com/**', (r) =>
    r.request().method() === 'GET'
      ? r.fulfill({ json: { models: [{ name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] }] } })
      : r.fulfill({
          status: 429,
          json: {
            error: {
              message: 'quota',
              status: 'RESOURCE_EXHAUSTED',
              details: [
                {
                  '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
                  violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '20' }],
                },
              ],
            },
          },
        }),
  );
  await b.login('two', 'pass-two', '');
  await b.waitForSelector('#dcName:not(.hide)');
  await zz(1200);
  t('пока спрашиваем имя, журнал ждёт', (await rows('usage')).length === 1);
  await b.fill('#dcName [name=who]', 'Дана');
  await b.keyboard.press('Enter');
  await b.state('on');
  await b.evaluate(() => {
    DICT.absorb([{ ru: 'Уха', lang: 'en', v: 'Fish broth' }]);
    menuDict.check();
  });
  await b.till('Не закончено');
  await zz(3000);
  t('копия второй раз не делается', (await rows('copies')).length === 1);
  t('расход по компьютерам отдельно', (await rows('usage')).length === 2);
  const dv = await P.pc(W),
    d = dv.p;
  await d.login('dev');
  await d.state('on');
  await d.shut();
  await d.click('#devBtn');
  await d.waitForSelector('.dv-cards');
  await d.click('[data-tab=ai]');
  const ai = (await d.innerText('.dv-body')).replace(/\s+/g, ' ');
  t('лимит взят из отказа Google, показан ноль', /gemini-9-flash 2 отказов по лимиту: 1 20 0 исчерпан в/.test(ai), ai.slice(300, 900));
  t('видно, кто пользовался', /Марат 2/.test(ai) && /Дана 0/.test(ai), ai.slice(-260));
  await d.click('[data-tab=fails]');
  t(
    'сбой ИИ в журнале',
    /Дана ИИ модели ИИ перегружены или исчерпан лимит/.test((await d.innerText('.dv-body')).replace(/\s+/g, ' ')),
    await d.innerText('.dv-body'),
  );
  // связь пропала: журнал ждёт
  await two.c.setOffline(true);
  await b.evaluate(() => journal.add('menus', { week: 9, from: 'a', to: 'b', what: 'неделя', fmt: 'Word', n: 1 }));
  await zz(2500);
  const n0 = (await rows('menus')).length;
  await two.c.setOffline(false);
  for (let i = 0; i < 30 && (await rows('menus')).length === n0; i++) await zz(500);
  t('без связи запись ждёт и уходит потом, один раз', n0 === 1 && (await rows('menus')).length === 2, [n0, (await rows('menus')).length]);
  // разработчик удалил много без входа: вопрос
  await d.keyboard.press('Escape');
  await d.click('#outBtn');
  await d.gate();
  await d.evaluate(() =>
    DICT.remove(
      DICT.list()
        .slice(0, 8)
        .map((e) => e.k),
    ),
  );
  d.dlg.length = 0;
  await d.login('dev');
  await d.state('on');
  await zz(900);
  t('разработчика спрашивают, «ОК» удаляет у всех', d.dlg.length === 1 && (await a.evaluate(() => DICT.size())) === 10, [
    d.dlg,
    await a.evaluate(() => DICT.size()),
  ]);
  // старые правила
  await rules(
    "rules_version = '2'; service cloud.firestore { match /databases/{d}/documents { match /{x=**} { allow read, write: if request.auth != null && request.auth.token.email in ['one@example.com', 'two@example.com', 'dev@example.com']; } } }",
  );
  await d.reload();
  await d.waitForSelector('#dcName:not(.hide)', { timeout: 15000 });
  await d.fill('#dcName [name=who]', 'Проверка');
  await d.keyboard.press('Enter');
  await d.state('on');
  await zz(300);
  t('старые правила: панель выключена, сказано почему', !(await d.$('#devBtn')) && /старые правила Firestore/.test(await d.strip()), await d.strip());
  await rules(N.GOOD);
  t('ошибок страницы нет', ![...one.c.er, ...two.c.er, ...dv.c.er].length, [one.c.er, two.c.er, dv.c.er]);
  t.done();
})().catch(t.done);
