/* Панель разработчика: журналы, копии, ключ ИИ. Запуск: node tests/cloud/run.js dev */
const P = require('./pc.js'),
  A = require('../ai.js'),
  N = require('./net.js');
const t = require('../../../eldarbaltabaev-lab.github.io/tests/lib.js').score('панель разработчика');
const zz = (n) => new Promise((r) => setTimeout(r, n));
(async () => {
  const W = await P.boot(),
    one = await P.pc(W, { key: false }),
    a = one.p,
    dv = await P.pc(W, { key: false }),
    d = dv.p;
  const R = (q) =>
      d.evaluate((q) => {
        const e = document.querySelector('#devPanel ' + q);
        return e ? e.innerText.replace(/\s+/g, ' ') : null;
      }, q),
    tab = (k) => d.click(`#devPanel [data-tab=${k}]`),
    again = async () => {
      await d.click('#devPanel [data-a=again]');
      await zz(900);
    };
  await d.login('dev', 'pass-dev', '');
  await d.state('on');
  await d.waitForSelector('#devBtn');
  t('разработчик: кнопка в шапке, имя не спрашивают', !(await d.isVisible('#dcName')) && !(await d.isVisible('#whoBtn')));
  await d.shut();
  await a.login('one', 'pass-one', '');
  await a.waitForSelector('#dcName:not(.hide)');
  t('сотруднику кнопки нет, dev.js не загружен', !(await a.$('#devBtn')) && !(await a.evaluate(() => window.devPanel)));
  t('спросили имя и сказали зачем', /Разработчик сайта видит/.test(await a.innerText('#dcName')));
  await a.fill('#dcName [name=who]', 'Айгуль');
  await a.keyboard.press('Enter');
  await a.state('on');
  t('имя в шапке', /Вы: Айгуль/.test(await a.getAttribute('#whoBtn', 'title')));
  await a.evaluate(() => document.querySelector('[data-c=clear]').hidden).then((h) => t('«Очистить словарь» сотруднику не показано', h));
  await a.shut();
  // ключ и объявление
  await d.click('#devBtn');
  await d.waitForSelector('.dv-cards');
  t('сводка пустая не ломается', /меню ещё не скачивали/.test(await R('.dv-cards')), await R('.dv-cards'));
  await tab('ai');
  await d.fill('#dvKey [name=key]', 'test-KEY-1234');
  await d.fill('#dvKey [name=limit]', '20');
  await d.keyboard.press('Enter');
  await a.waitForFunction(() => window.aiKey() === 'test-KEY-1234', null, { timeout: 6000 });
  t('ключ разработчика сразу работает у сотрудника', /Ключ ИИ общий/.test(await a.textContent('#aiKeyBtn')));
  await zz(500);
  t('ключ на экране целиком не виден', !(await d.innerHTML('#devPanel')).includes('test-KEY') && /1234/.test(await d.innerHTML('#devPanel')));
  await tab('note');
  await d.fill('#dvNote textarea', 'В пятницу <b>до 12:00</b>\nменю не загружайте');
  await d.click('#dvNote button');
  await a.waitForSelector('.dc-annc:not([hidden])', { timeout: 6000 });
  t('объявление появилось у сотрудника как текст', (await a.textContent('.dc-annc span')) === 'В пятницу <b>до 12:00</b>\nменю не загружайте');
  await a.click('.dc-annc button');
  t('«Понятно» закрывает', !(await a.isVisible('.dc-annc')));
  await a.reload();
  await a.state('on');
  await zz(300);
  t('после обновления не возвращается, имя не спрашивают снова', !(await a.isVisible('.dc-annc')) && !(await a.isVisible('#dcName')));
  // работа сотрудника
  await a.load(A.menu());
  await a.till('ИИ проверил');
  await a.all();
  await a.evaluate(() => {
    window.saveTest = 1;
  });
  const save = async (sel) => {
    const g = Promise.all([
      a.waitForEvent('download', { timeout: 20000 }),
      a
        .evaluate((s) => document.querySelector(s).click(), sel)
        .then(async () => {
          await zz(150);
          const x = a.locator('#dcGate:not(.hide) [data-g=go]');
          if (await x.count()) await x.click();
        }),
    ]);
    await g;
  };
  await save('#weekDocx');
  await zz(500);
  await save('.day-card .dl-foot button:nth-child(2)');
  await a.edit('Чай', 'en', 'Black tea');
  await zz(700);
  await a.evaluate(() => DICT.remove([DictCore.keyOf('Омлет')]));
  await a.evaluate(() => {
    setTimeout(() => {
      throw new Error('Проверка сбоя с ключом AIzaSyTESTTESTTEST1234567');
    }, 0);
  });
  await zz(3200);
  await tab('sum');
  await again();
  const s = await R('.dv-cards');
  t(
    'сводка: меню, кто, ИИ, лимит, сбои',
    /Меню за месяц 1/.test(s) &&
      /неделя с готовым меню скачиваний: 2/.test(s) &&
      /Последнее меню Айгуль/.test(s) &&
      /ИИ сегодня 2 запроса осталось около 18 из 20/.test(s) &&
      /Сбои за 7 дней 1/.test(s),
    s,
  );
  t('графики есть', (await d.$$('#devPanel .dv-fig')).length === 2);
  await d.hover('#devPanel .dv-fig:last-child .dv-col:last-child');
  t('подпись столбика', /запросов 2/.test(await d.textContent('.dv-tip')), await d.textContent('.dv-tip'));
  await tab('menus');
  const mm = await R('tbody');
  t('журнал меню', /Айгуль 07\.12\.2026 – 13\.12\.2026 день, JPEG/.test(mm) && /неделя, Word/.test(mm) && /Меню_вымышленное/.test(mm), mm);
  await tab('fails');
  const ff = await R('tbody');
  t('сбой виден, ключ в нём скрыт', /Айгуль/.test(ff) && /Проверка сбоя/.test(ff) && !/AIza/.test(ff), ff);
  await tab('edits');
  const ee = await R('#dvEdits');
  t(
    'правки: было, стало, кто',
    /Айгуль/.test(ee) && /Чай английский Tea → Black tea вручную/.test(ee) && /Омлет удалено/.test(ee) && /исправил ИИ|Fruit compote/.test(ee),
    ee.slice(0, 500),
  );
  await d.fill('#dvWord', 'чай');
  t('поиск по блюду', !/Омлет/.test(await R('#dvEdits')) && (await d.evaluate(() => document.activeElement.id)) === 'dvWord');
  await d.locator('#dvEdits li', { hasText: 'Black tea' }).locator('button').click();
  t('«Вернуть» правку: видно у сотрудника', await a.has('Чай', 'Tea:h'));
  await d.fill('#dvWord', 'омлет');
  await d.locator('#dvEdits li', { hasText: 'удалено' }).locator('button').first().click();
  t('«Вернуть» удалённое', await a.has('Омлет', 'Omelette:a'), (await a.dict())['Омлет']);
  // копии
  await tab('copies');
  await d.click('[data-a=copy]');
  await zz(1200);
  t('копия сделана', /18/.test(await R('tbody')), await R('.dv-body'));
  await a.evaluate(() => {
    DICT.remove(
      DICT.list()
        .slice(0, 9)
        .map((e) => e.k),
    );
    DICT.set('Чай', 'en', 'Wrong', { s: 'h', o: 'hand' });
  });
  await d.waitForFunction(() => DICT.size() < 12, null, { timeout: 8000 });
  await d.locator('#devPanel [data-back]').first().click();
  await d.waitForFunction(() => DICT.size() === 18, null, { timeout: 8000 });
  await zz(900);
  t(
    'словарь возвращён из копии у всех',
    (await a.evaluate(() => DICT.size())) === 18 && !/Wrong/.test((await a.dict())['Чай']) && d.dlg.some((x) => /Вернуть словарь/.test(x)),
    [await a.evaluate(() => DICT.size()), d.dlg],
  );
  const x = await Promise.all([d.waitForEvent('download'), d.locator('#devPanel [data-xls]').first().click()]);
  t('копия в Excel', /^Копия_словаря_от_\d{4}-\d\d-\d\d/.test(x[0].suggestedFilename()), x[0].suggestedFilename());
  await tab('fails');
  await d.click('[data-a=nofails]');
  await zz(1000);
  t('список сбоев очищен', /Сбоев нет/.test(await R('.dv-body')), await R('.dv-body'));
  await tab('note');
  await d.click('[data-a=nonote]');
  await zz(700);
  t('объявление убрано', !/Сейчас показано/.test(await R('.dv-body')));
  // выход разработчика
  await d.keyboard.press('Escape');
  await d.click('#outBtn');
  await d.gate();
  t(
    'вышел: кнопки и данных панели нет',
    !(await d.isVisible('#devBtn')) && !(await d.evaluate(() => (document.querySelector('#devPanel .modal-body') || {}).textContent)),
  );
  await d.login('two');
  await d.state('on');
  await zz(300);
  t('сотрудник на том же компьютере панель не откроет', (await d.evaluate(() => dictCloud.panel())) === false && !(await d.isVisible('#devBtn')));
  t('ошибок страницы нет', ![...one.c.er, ...dv.c.er].filter((e) => !/Проверка сбоя/.test(e)).length, [one.c.er, dv.c.er]);
  t.done();
})().catch(t.done);
