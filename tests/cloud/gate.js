/* Окно входа и работа, когда сервер недоступен. Запуск: node tests/cloud/run.js gate */
const P = require('./pc.js'),
  N = require('./net.js'),
  A = require('../ai.js'),
  fs = require('fs');
const t = require('../../../eldarbaltabaev-lab.github.io/tests/lib.js').score('вход и работа без сервера'),
  zz = (n) => new Promise((r) => setTimeout(r, n));
const DOC = 'http://127.0.0.1:' + N.FS + '/v1/projects/gen-menu/databases/(default)/documents/',
  own = { authorization: 'Bearer owner', 'content-type': 'application/json' };
const setKey = (key) =>
  fetch(DOC + 'set/ai', { method: 'PATCH', headers: own, body: JSON.stringify({ fields: { key: { stringValue: key } } }) }).then((r) => r.status);
const { rules } = N;
const HOST = /(identitytoolkit|securetoken|firestore)\.googleapis\.com/;
const sick = (c) =>
    c.route(HOST, (r) =>
      r.fulfill({
        status: 503,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
        json: { error: { code: 503, message: 'Service unavailable', status: 'UNAVAILABLE' } },
      }),
    ),
  well = (c) => c.unroute(HOST);
(async () => {
  const W = await P.boot();
  await setKey('KEY-1');
  const mk = async (who, o = {}) => {
    const x = await P.pc(W, { key: false, ...o });
    x.keys = [];
    x.p.on('request', (r) => {
      if (/generativelanguage.*generateContent/.test(r.url())) x.keys.push(r.headers()['x-goog-api-key']);
    });
    x.k = () => x.p.evaluate(() => localStorage.getItem('menu_ai_shared'));
    x.btn = () => x.p.textContent('#aiKeyBtn');
    if (who) {
      await x.p.login(who);
      await x.p.state('on');
    }
    return x;
  };
  const make = async (x) => {
    await x.p.load(A.menu());
    await x.p.till('ИИ проверил');
    await x.p.all();
    const [d] = await Promise.all([
      x.p.waitForEvent('download', { timeout: 15000 }),
      (async () => {
        await x.p.evaluate(() => document.querySelector('#weekDocx').click());
        await x.p.waitForSelector('#dcGate:not(.hide)', { timeout: 2500 }).then(
          () => x.p.click('#dcGate [data-g=go]'),
          () => 0,
        );
      })(),
    ]);
    return d.suggestedFilename();
  };

  // --- обычный вход ---
  const one = await mk('one'),
    a = one.p;
  t('после входа: общий ключ сохранён в браузере, кнопка это знает', (await one.k()) === 'KEY-1' && /общий/.test(await one.btn()), [
    await one.k(),
    await one.btn(),
  ]);
  t('в шапке имя и «Выйти», предупреждений нет', (await a.isVisible('#whoBtn')) && (await a.isVisible('#outBtn')) && !(await a.isVisible('#cloudNote')));
  await a.addInitScript(() => {
    window.__g = 0;
    const f = () => {
      if (document.documentElement && document.documentElement.classList.contains('gated')) window.__g++;
      requestAnimationFrame(f);
    };
    f();
  });
  await a.reload();
  await a.state('on');
  t('обновил страницу: окно входа даже не мелькнуло, имя не спросили', (await a.evaluate(() => window.__g)) === 0 && !(await a.isVisible('#dcName')));
  t('в окне словаря нет ничего о входе', !/ойти|вход|сервер/i.test(await a.textContent('#dictModal')));
  await setKey('KEY-2');
  await a.waitForFunction(() => localStorage.getItem('menu_ai_shared') === 'KEY-2', null, { timeout: 8000 }).catch(() => 0);
  t('разработчик сменил ключ: в браузере новый', (await one.k()) === 'KEY-2');

  await Promise.all([
    (async () => {
      // файлы Firebase и сервер недоступны совсем
      const x = await mk('two'),
        p = x.p;
      let down = true;
      await x.c.unroute('https://www.gstatic.com/firebasejs/**');
      const g = (r) =>
        down
          ? r.abort()
          : r.fulfill({
              contentType: 'text/javascript',
              headers: { 'access-control-allow-origin': '*' },
              body: fs.readFileSync(N.TMP + '/sdk/firebase-' + /firebase-(\w+)\.js/.exec(r.request().url())[1] + '.js'),
            });
      await x.c.route('https://www.gstatic.com/firebasejs/**', g);
      await p.reload();
      await zz(500);
      t('сервер лежит, вход помнится: сайт открыт', !(await p.gated()) && /общий/.test(await x.btn()), await x.btn());
      const f = await make(x);
      t('без сервера: переводы проверил ИИ по сохранённому ключу, Word скачан', x.keys.length > 0 && x.keys.every((k) => k === 'KEY-2') && /^Меню_/.test(f), [
        x.keys,
        f,
      ]);
      await zz(3000);
      t('сказано, что связи нет и работать можно', /Нет связи с сервером.*ключ ИИ/.test(await p.innerText('#cloudNote')), await p.innerText('#cloudNote'));
      await p.edit('Чай', 'en', 'Tea without link');
      down = false;
      await p.click('#cloudNote button');
      await p.state('on');
      t('сервер вернулся: «Повторить», правка ушла другим', await a.has('Чай', 'Tea without link:h'));
      t('предупреждение убрано', !(await p.isVisible('#cloudNote')));
      x.c.er.length && console.log(x.c.er);
    })(),
    (async () => {
      // сервер отвечает ошибкой 503: Firebase при этом сбрасывает вход
      const x = await mk('one'),
        p = x.p;
      await sick(x.c);
      await p.reload();
      await zz(1500);
      t('сервер отвечает ошибкой 503: сайт открыт, ключ цел', !(await p.gated()) && (await x.k()) === 'KEY-2', [await p.gated(), await x.k(), await p.strip()]);
      const f = await make(x);
      t('и меню сделано с ИИ', x.keys.length > 0 && /^Меню_/.test(f), [x.keys, f]);
      await zz(2500);
      t('сказано, что связи нет', /Нет связи с сервером/.test(await p.innerText('#cloudNote')), await p.innerText('#cloudNote'));
      await p.reload();
      await zz(1200);
      t('обновил страницу во время сбоя: сайт всё ещё открыт', !(await p.gated()) && (await x.k()) === 'KEY-2');
      await p.edit('Кофе', 'en', 'Coffee 503');
      await zz(3000);
      await well(x.c);
      await p.click('#cloudNote button');
      await p.state('on');
      t('сервер ожил, «Повторить»: правка ушла другим', await a.has('Кофе', 'Coffee 503:h'));
    })(),
    (async () => {
      // новый компьютер, сервер лежит
      const x = await mk(''),
        p = x.p;
      await sick(x.c);
      await p.reload();
      await p.gate();
      t('новый компьютер: кнопки «без сервера» нет, пока не ясно, что он лежит', !(await p.isVisible('.gt-skip')));
      await p.fill('#gate [name=email]', 'one@example.com');
      await p.fill('#gate [name=pass]', 'pass-one');
      await p.click('#gate .btn');
      await p.waitForSelector('.gt-skip', { state: 'visible', timeout: 9000 });
      t('войти нельзя: сказано почему, предложено продолжить', /Сервер не отвечает/.test(await p.err()), await p.err());
      await p.click('.gt-skip');
      await p.setInputFiles('#file', A.menu());
      await p.waitForSelector('.day-card');
      await zz(500);
      t('меню загружено, ключа нет, об этом сказано', !(await x.k()) && /Ключ ИИ не введён/.test(await p.msg()), await p.msg());
      t('под шапкой: работа без входа и «Войти»', /без входа[^]*Войти/.test(await p.innerText('#cloudNote')));
      await p.click('#cloudNote button');
      t('«Войти»: окно входа, можно и вернуться', (await p.gated()) && (await p.isVisible('.gt-skip')));
      await p.click('.gt-skip');
      t('вернулся к меню', !(await p.gated()) && (await p.isVisible('.day-card')));
      await p.edit('Новое блюдо', 'en', 'New dish');
      await well(x.c);
      await p.login('one');
      await p.state('on');
      t('сервер ожил, вошёл: правка ушла другим, ключ пришёл', (await a.has('Новое блюдо', 'New dish:h')) && (await x.k()) === 'KEY-2');
    })(),
    (async () => {
      // сервер молчит
      const x = await mk(''),
        p = x.p;
      const held = [];
      await x.c.route(HOST, (r) => {
        held.push(r);
      });
      await p.fill('#gate [name=email]', 'two@example.com');
      await p.fill('#gate [name=pass]', 'pass-two');
      const t0 = Date.now();
      await p.click('#gate .btn');
      await p.waitForSelector('.gt-skip', { state: 'visible', timeout: 12000 });
      const s = (Date.now() - t0) / 1000;
      t('сервер молчит: через 8 секунд можно продолжить без него', s > 6 && s < 10, s);
      await p.click('.gt-skip');
      t('сайт открыт', !(await p.gated()));
      await well(x.c);
      for (const r of held) await r.continue().catch(() => 0);
      await p.waitForSelector('#dcName:not(.hide)', { timeout: 15000 });
      await p.fill('#dcName [name=who]', 'Дана');
      await p.keyboard.press('Enter');
      await p.state('on');
      t('сервер ответил позже: вход завершился сам, спросили имя', !(await p.isVisible('#cloudNote')));
    })(),
  ]);

  // --- выход ---
  const tab = await one.c.newPage();
  await tab.goto(a.url());
  await tab.waitForFunction(() => dictCloud.state() === 'on', null, { timeout: 9000 });
  await a.click('#outBtn');
  await a.gate();
  t('«Выйти»: окно входа, общего ключа в браузере нет', !(await one.k()));
  await tab.waitForSelector('#gate', { state: 'visible', timeout: 9000 }).then(
    () => t('соседняя вкладка тоже закрылась окном входа', true),
    () => t('соседняя вкладка тоже закрылась окном входа', false),
  );
  await tab.close();
  await a.reload();
  await a.gate();
  t('обновил после выхода: снова просит войти', true);
  await a.login('one');
  await a.state('on');
  t('вошёл: ключ снова есть', (await one.k()) === 'KEY-2');
  await one.c.setOffline(true);
  await a.waitForFunction(() => dictCloud.state() === 'lost', null, { timeout: 20000 }).catch(() => 0);
  a.dlg.length = 0;
  a.removeAllListeners('dialog');
  one.c.removeAllListeners('page');
  let q = '';
  a.on('dialog', (d) => {
    q = d.message();
    d.dismiss().catch(() => 0);
  });
  await a.click('#outBtn');
  await zz(300);
  t('«Выйти» без связи: предупреждает, отмена оставляет в системе', /ключ ИИ/.test(q) && !(await a.gated()) && (await one.k()) === 'KEY-2', q);
  await one.c.setOffline(false);
  await a.state('on');

  // --- правила сломались ---
  const good = N.GOOD;
  await rules("rules_version = '2'; service cloud.firestore { match /databases/{d}/documents { match /{x=**} { allow read, write: if false; } } }");
  await a.reload();
  await a.waitForSelector('#cloudNote', { state: 'visible', timeout: 15000 });
  t(
    'правила закрыли доступ: работавшего не выгоняем, сказано прямо',
    !(await a.gated()) && /доступ не открыт/.test(await a.innerText('#cloudNote')) && (await one.k()) === 'KEY-2',
    await a.innerText('#cloudNote'),
  );
  await rules(good);
  await a.click('#cloudNote button');
  await a.state('on');
  t('правила вернули, «Повторить»: работает', !(await a.isVisible('#cloudNote')));
  await fetch(DOC + 'set/ai', { method: 'DELETE', headers: own });
  await a.waitForFunction(() => !localStorage.getItem('menu_ai_shared'), null, { timeout: 8000 }).catch(() => 0);
  t('разработчик убрал общий ключ: из браузера он тоже исчез', !(await one.k()) && !/общий/.test(await one.btn()), await one.btn());
  await setKey('KEY-3');
  await zz(500);
  // --- вход отозвали ---
  await fetch('http://127.0.0.1:' + N.AUTH + '/emulator/v1/projects/gen-menu/accounts', { method: 'DELETE', headers: { authorization: 'Bearer owner' } });
  await a.reload();
  await a.gate();
  t('вход удалили в Firebase: просит войти заново, ключ убран', /больше не действует/.test(await a.err()) && !(await one.k()), [await a.err(), await one.k()]);
  t('ошибок страницы нет', !one.c.er.length, one.c.er);
  t.done();
})().catch(t.done);
