/* Опечатки и «Ждут проверки» между двумя компьютерами. Запуск: node tests/cloud/run.js typos */
const P = require('./pc.js'),
  A = require('../ai.js');
const t = require('../../../eldarbaltabaev-lab.github.io/tests/lib.js').score('опечатки между компьютерами'),
  zz = (n) => new Promise((r) => setTimeout(r, n));
Object.assign(A.SPELL, { Борщь: 'Борщ', Борш: 'Борщ' });
const R = '1 нед рус',
  till = (p, re) => p.waitForFunction((s) => new RegExp(s).test(document.querySelector('#msg').textContent), re, { timeout: 15000 }),
  load = async (p, f) => {
    await p.setInputFiles('#file', f);
    await p.waitForSelector('.day-card');
  };
const ru = (p, orig) =>
    p.evaluate((o) => {
      const r = [...document.querySelectorAll('#weekContainer .item')].find((x) => x.dataset.orig === o);
      return r && [r._inp.ru.value, r._inp.kk.value, r._inp.en.value].join(' | ');
    }, orig),
  has = (p, fn, a) =>
    p.waitForFunction(fn, a, { timeout: 9000 }).then(
      () => true,
      () => false,
    );
(async () => {
  const W = await P.boot(),
    one = await P.pc(W, { key: true }),
    two = await P.pc(W, { key: true }),
    a = one.p,
    b = two.p;
  const la = await A.route(one.c),
    lb = await A.route(two.c, { fail: () => lb0.down }),
    lb0 = { down: true };
  await a.login('one');
  await a.state('on');
  await b.login('two');
  await b.state('on');
  // у второго ИИ не отвечает: его новое никуда не уходит
  await load(b, A.menu([[R, 'Борщ', 'Борщь']]));
  await till(b, 'Не закончено');
  await zz(900);
  t('непроверенное не ушло на сервер', (await a.evaluate(() => DICT.size())) === 0 && (await b.evaluate(() => DICT.waiting())) === 18, [
    await a.evaluate(() => DICT.size()),
    await b.evaluate(() => DICT.waiting()),
  ]);
  await load(a, A.menu([[R, 'Борщ', 'Борщь']]));
  await till(a, 'в словарь добавлено: 18');
  t('первый: проверено, 18 в словаре', (await a.evaluate(() => DICT.size())) === 18);
  t(
    'второй получил проверенное, ждать больше нечего',
    await has(b, () => DICT.size() === 18 && DICT.waiting() === 0),
    await b.evaluate(() => [DICT.size(), DICT.waiting()]),
  );
  t(
    'второй: опечатка исправлена без своего ИИ',
    (await has(b, () => DICT.right('Борщь') === 'Борщ')) && (await zz(200), await ru(b, 'Борщь')) === 'Борщ | Борщ | Borscht',
    await ru(b, 'Борщь'),
  );
  t('отметка «названия проверены» общая', await has(b, () => DICT.namesDone() > 0));
  // «Вернуть» на втором видно на первом
  await b.evaluate(() => DICT.keepName('Борщь'));
  t('«Вернуть» дошло до первого', await has(a, () => DICT.right('Борщь') === 'Борщь' && DICT.size() === 19));
  await zz(500);
  // опечатка в общем словаре, исправляет первый
  await a.evaluate(() => {
    DICT.set('Сырнеки', 'en', 'Curd cakes', { s: 'a', o: 'file' });
  });
  await has(b, () => DICT.has('Сырнеки'));
  await a.evaluate(() => DICT.fixNames([{ k: DictCore.keyOf('Сырнеки'), ru: 'Сырники' }]));
  t(
    'запись переименована у обоих, в «удалённое» не попала',
    await has(b, () => !DICT.has('Сырнеки') && DICT.has('Сырники') && DICT.trash() === 0),
    await b.evaluate(() => [DICT.has('Сырнеки'), DICT.trash()]),
  );
  await zz(900);
  const n0 = await a.evaluate(() => DICT.meetNames({ m: {} }).n);
  t('список опечаток не гоняется по кругу', n0 >= 2 && (await a.evaluate(() => dictCloud.state())) === 'on', n0);
  await a.reload();
  await a.state('on');
  await zz(500);
  t('после обновления страницы всё на месте', await a.evaluate(() => DICT.right('Сырнеки') === 'Сырники' && DICT.right('Борщь') === 'Борщь'));
  // новый компьютер: без ИИ, всё с сервера
  const three = await P.pc(W, { key: false }),
    d = three.p;
  await d.login('dev', 'pass-dev', '');
  await d.state('on');
  await load(d, A.menu([[R, 'Сырники', 'Сырнеки']]));
  t(
    'новый компьютер: та же опечатка исправлена сразу',
    await has(d, () => [...document.querySelectorAll('#weekContainer .item')].some((r) => r.dataset.orig === 'Сырнеки' && r._inp.ru.value === 'Сырники')),
    await ru(d, 'Сырнеки'),
  );
  await d.click('#devBtn');
  await d.click('[data-tab=edits]');
  await d.waitForSelector('.dv-edit');
  const log = (await d.innerText('#dvEdits')).replace(/\s+/g, ' ');
  t('журнал разработчика: видно исправление опечатки', /Сырнеки → Сырники исправлена опечатка/.test(log), log.slice(0, 600));
  t('журнал: одно исправление — одна запись', (log.match(/Сырнеки → Сырники/g) || []).length === 1, (log.match(/Сырнеки → Сырники/g) || []).length);
  await d.locator('.dv-edit li', { hasText: 'Сырнеки' }).first().locator('button').click();
  t('журнал: «Вернуть» отменяет исправление у всех', await has(a, () => DICT.right('Сырнеки') === 'Сырнеки' && DICT.value('Сырнеки', 'en') === 'Curd cakes'));
  t('ошибок страницы нет', ![...one.c.er, ...two.c.er, ...three.c.er].length, [one.c.er, two.c.er, three.c.er]);
  t.done();
})().catch(t.done);
