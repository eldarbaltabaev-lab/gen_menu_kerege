/* Общий словарь: первый вход без связи, третий компьютер. Запуск: node tests/cloud/run.js sync2 */
const P = require('./pc.js'),
  A = require('../ai.js'),
  N = require('./net.js');
const t = require('../../../eldarbaltabaev-lab.github.io/tests/lib.js').score('общий словарь, часть 2');
const zz = (n) => new Promise((r) => setTimeout(r, n));
(async () => {
  const W = await P.boot();
  // правила: без входа и с чужим входом напрямую
  const U = 'http://127.0.0.1:' + N.FS + '/v1/projects/gen-menu/databases/(default)/documents/dict';
  const tok = async (e) =>
    (
      await (
        await fetch('http://127.0.0.1:' + N.AUTH + '/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=x', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: e + '@example.com', password: 'pass-' + e, returnSecureToken: true }),
        })
      ).json()
    ).idToken;
  const st = async (h) =>
    [
      (await fetch(U, { headers: h })).status,
      (
        await fetch(U + '?documentId=x' + Math.random().toString(36).slice(2), {
          method: 'POST',
          headers: { ...h, 'content-type': 'application/json' },
          body: '{"fields":{}}',
        })
      ).status,
    ].join();
  t('правила: без входа нельзя ни читать, ни писать', (await st({})) === '403,403', await st({}));
  t('правила: чужая почта — нельзя', (await st({ authorization: 'Bearer ' + (await tok('stranger')) })) === '403,403');
  t('правила: своя почта — можно', (await st({ authorization: 'Bearer ' + (await tok('one')) })) === '200,200');
  const one = await P.pc(W),
    a = one.p,
    two = await P.pc(W),
    b = two.p;
  const mk = () => {
    const L = 'абвгдежзиклмнопрстуф';
    const r = [];
    for (let i = 0; i < 1200; i++) {
      const n = 'Блюдо ' + L[i % 20] + L[((i / 20) | 0) % 20] + L[((i / 400) | 0) % 20] + 'ша';
      r.push({ ru: n, lang: 'kk', v: 'Тағам ' + i }, { ru: n, lang: 'en', v: 'Dish ' + i });
    }
    return r;
  };
  await a.evaluate((r) => known(r), mk());
  let t0 = Date.now();
  await a.evaluate(() => 0);
  await a.login('one');
  await a.waitForFunction(() => dictCloud.state() === 'on' && !/Отправляю/.test(dictCloud.status()), null, { timeout: 40000 });
  console.log('    1200 блюд отправлены за', Date.now() - t0, 'мс');
  t('1200 блюд на сервере', Object.keys(await N.docs()).length === 1200, Object.keys(await N.docs()).length);
  t0 = Date.now();
  await b.login('dev');
  await b.waitForFunction(() => DICT.size() === 1200, null, { timeout: 15000 });
  console.log('    получены на втором за', Date.now() - t0, 'мс');
  t0 = Date.now();
  await a.edit('Блюдо аааша', 'en', 'Changed');
  t('правка среди 1200 доходит', await b.has('Блюдо аааша', 'Changed:h'));
  console.log('    за', Date.now() - t0, 'мс');
  await b.evaluate(() => {
    window.confirm = () => true;
  });
  await b.evaluate(() => document.querySelector('[data-c=clear]').click());
  await a.waitForFunction(() => DICT.size() === 0, null, { timeout: 30000 });
  t('«Очистить словарь» действует для всех, на первом можно вернуть', (await a.evaluate(() => DICT.trash())) >= 1);
  await b.waitForFunction(() => !/Отправляю/.test(dictCloud.status()), null, { timeout: 15000 });
  await b.evaluate(() => DICT.undo());
  await a
    .waitForFunction(() => DICT.size() === 1200, null, { timeout: 20000 })
    .then(
      () => t('вернули — вернулось у всех', true),
      async () => t('вернули — вернулось у всех', false, await a.evaluate(() => DICT.size())),
    );
  // нет интернета при открытии
  const three = await P.pc(W),
    c = three.p;
  await c.evaluate(() => {
    localStorage.setItem('menu_dict_login', '1');
  });
  await three.c.unroute('https://www.gstatic.com/firebasejs/**');
  let down = true;
  await three.c.route('https://www.gstatic.com/firebasejs/**', (r) =>
    down
      ? r.abort()
      : r.fulfill({
          contentType: 'text/javascript',
          headers: { 'access-control-allow-origin': '*' },
          body: require('fs').readFileSync(N.TMP + '/sdk/firebase-' + /firebase-(\w+)\.js/.exec(r.request().url())[1] + '.js'),
        }),
  );
  await c.reload();
  await c.waitForFunction(() => dictCloud.state() === 'lost', null, { timeout: 9000 });
  await c.load(A.menu());
  await c.till('ИИ проверил');
  t(
    'Firebase недоступен: меню и словарь работают, сказано прямо',
    /Нет связи/.test(await c.strip()) && (await c.evaluate(() => DICT.size())) === 18,
    await c.strip(),
  );
  down = false;
  await c.evaluate(() => document.querySelector('#cloudNote button').click());
  await c
    .waitForFunction(() => document.documentElement.classList.contains('gated'), null, { timeout: 15000 })
    .then(
      () => t('«Повторить» после сбоя: сайт просит войти', true),
      async () => t('«Повторить» после сбоя: сайт просит войти', false, await c.evaluate(() => dictCloud.state())),
    );
  t('ошибок страницы нет', ![...one.c.er, ...two.c.er, ...three.c.er].length, [one.c.er, two.c.er, three.c.er]);
  t.done();
})().catch(t.done);
