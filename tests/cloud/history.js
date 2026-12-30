/* История действий у разработчика. Запуск: node tests/cloud/run.js history */
const P = require('./pc.js'),
  A = require('../ai.js'),
  N = require('./net.js');
const t = require('../../../eldarbaltabaev-lab.github.io/tests/lib.js').score('история действий'),
  zz = (n) => new Promise((r) => setTimeout(r, n));
(async () => {
  const W = await P.boot(),
    [one, dv, two] = await Promise.all([P.pc(W, { key: true }), P.pc(W, { key: false }), P.pc(W, { key: false })]),
    a = one.p,
    d = dv.p,
    b = two.p;
  const L = () => d.evaluate(() => [...document.querySelectorAll('#dvHist li')].map((x) => x.innerText.replace(/\s+/g, ' '))),
    see = (re) =>
      d
        .waitForFunction((s) => [...document.querySelectorAll('#dvHist li')].some((x) => new RegExp(s).test(x.innerText.replace(/\s+/g, ' '))), re, {
          timeout: 9000,
        })
        .then(
          () => true,
          () => false,
        );
  await d.login('dev', 'pass-dev', '');
  await d.state('on');
  await d.waitForSelector('#devBtn');
  await d.shut();
  await d.click('#devBtn');
  await d.click('#devPanel [data-tab=hist]');
  t('свой вход виден сразу', await see('^\\d\\d:\\d\\d Разработчик Вход на сайт Linux, Chrome'), await L());
  await a.login('one', 'pass-one', 'Айгуль');
  await a.state('on');
  t('вход сотрудника появился сам, без «Обновить»', await see('^\\d\\d:\\d\\d Айгуль Вход на сайт'), await L());
  await a.shut();
  await a.load(A.menu());
  await a.till('ИИ проверил');
  await a.all();
  t('загрузка файла', await see('Айгуль Загружен файл Меню_вымышленное.*недель: \\d'), await L());
  t('новое в словаре', await see('Айгуль .*[Нн]овое в словаре'), await L());
  await a.evaluate(() => {
    window.saveTest = 1;
  });
  await Promise.all([
    a.waitForEvent('download', { timeout: 20000 }),
    a
      .evaluate(() => document.querySelector('#weekDocx').click())
      .then(async () => {
        await zz(150);
        const x = a.locator('#dcGate:not(.hide) [data-g=go]');
        if (await x.count()) await x.click();
      }),
  ]);
  t('скачанное меню', await see('Айгуль Скачано меню: неделя, Word 07\\.12\\.2026 – 13\\.12\\.2026, блюд: \\d+'), await L());
  await a.edit('Чай', 'en', 'Black tea');
  t('ручная правка: было и стало', await see('Айгуль Перевод изменён вручную Чай \\(английский\\): Tea → Black tea'), await L());
  await a.evaluate(() => DICT.remove([DictCore.keyOf('Омлет')]));
  t('удаление', await see('Айгуль Удалено из словаря Омлет'), await L());
  await a.evaluate(() => {
    setTimeout(() => {
      throw new Error('Проверка сбоя');
    }, 0);
  });
  t('сбой', await see('Айгуль Сбой: страница .*Проверка сбоя'), await L());
  await a.reload();
  await a.state('on');
  await zz(2200);
  let l = await L();
  t('обновление страницы: ни захода, ни файла в истории', l.filter((x) => /Сайт открыт|Загружен файл/.test(x)).length === 1, l);
  await a.click('#whoBtn');
  await a.fill('#dcName [name=who]', 'Айгуль С.');
  await a.keyboard.press('Enter');
  t('смена имени', await see('Айгуль С\\. Имя изменено было «Айгуль»'), await L());
  await b.login('two', 'pass-two', 'Марат');
  await b.state('on');
  await see('Марат Вход');
  await b.shut();
  a.on('dialog', () => {});
  await a.click('#sessEnd');
  t('сеанс завершён', await see('Айгуль С\\. Сеанс завершён'), await L());
  await a.click('#outBtn');
  await a.gate();
  t('выход', await see('Айгуль С\\. Выход'), await L());
  await a.login('one', 'pass-one', 'Дана');
  await a.state('on');
  await see('Дана Вход');
  l = await L();
  t('имя прежнего человека за тем же компьютером не поменялось', l.some((x) => /Айгуль С\. Выход/.test(x)) && l.filter((x) => /Дана/.test(x)).length === 1, l);
  const times = await d.evaluate(() => [...document.querySelectorAll('#dvHist time')].map((x) => x.title));
  t(
    'порядок: новое сверху, у каждого точное время',
    times.every((x) => /^\d\d\.\d\d\.\d{4}, \d\d:\d\d:\d\d$/.test(x)) && times.join() === [...times].sort().reverse().join(),
    times,
  );
  t('заголовок дня', /^Сегодня, /.test(await d.textContent('#dvHist h4')), await d.textContent('#dvHist h4'));
  // отбор
  await d.selectOption('#dvWho', 'Марат');
  l = await L();
  t('отбор по человеку', l.length === 1 && /Марат/.test(l[0]), l);
  await d.selectOption('#dvWho', '');
  await d.selectOption('#dvKind', 'come');
  l = await L();
  t('отбор по виду', l.length === 5 && l.every((x) => /Вход|Выход/.test(x)), l);
  await d.selectOption('#dvKind', '');
  await d.fill('#dvDay', '2026-01-05');
  await zz(900);
  t('другой день: пусто, и сказано об этом', /действий нет/.test(await d.textContent('#dvHist')), await d.textContent('#dvHist'));
  await d.click('[data-a=allday]');
  t('«Все дни»', (await see('Дана Вход')) && !(await d.isVisible('[data-a=allday]')));
  // много записей: граница и «Показать раньше»
  await d.evaluate(async () => {
    const { S, db, sign } = dictCloud.api(),
      now = Date.now();
    for (let k = 0; k < 2; k++) {
      const w = S.writeBatch(db);
      for (let i = 0; i < 100; i++)
        w.set(
          S.doc(db, 'menus', 'old' + k + '_' + i),
          Object.assign({ t: now - 864e5 * 2 - (k * 100 + i) * 6e4, act: 'file', d: 'старый ' + (k * 100 + i) }, sign()),
        );
      await w.commit();
    }
    await S.setDoc(
      S.doc(db, 'menus', 'far'),
      Object.assign({ at: now - 864e5 * 9, week: 1, from: '01.12.2026', to: '07.12.2026', what: 'неделя', fmt: 'Word', n: 3 }, sign()),
    );
  });
  await d.waitForSelector('[data-a=older]');
  l = await L();
  const far = l.some((x) => /01\.12\.2026/.test(x));
  t('пропусков нет: старше границы не показано', !far && /Показано с/.test(await d.textContent('#dvHist')), l.length);
  await d.click('[data-a=older]');
  t(
    '«Показать раньше» догружает всё',
    (await see('01\\.12\\.2026')) && !(await d.$('[data-a=older]')) && (await L()).filter((x) => /старый/.test(x)).length === 200,
  );
  // без связи и чужой текст
  await b.evaluate(() => window.journal.act('note', '<img src=x onerror=window.hacked=1>'));
  t('чужой текст не выполняется', (await see('Марат Объявление <img')) && !(await d.evaluate(() => window.hacked)));
  await d.click('#devPanel [data-tab=menus]');
  await d.click('#devPanel [data-a=again]');
  await zz(1200);
  const mm = await d.innerText('#devPanel tbody');
  t('в списке скачанных меню действий нет', !/старый|undefined|NaN/.test(mm) && /Айгуль/.test(mm), mm);
  await d.click('#devPanel [data-tab=sum]');
  await d.click('#devPanel [data-a=again]');
  await zz(1200);
  t('«за всё время» считает только меню', /за всё время: 2/.test(await d.innerText('.dv-cards')), await d.innerText('.dv-cards'));
  await d.click('#devPanel [data-tab=note]');
  await d.fill('#dvNote textarea', 'Обед в 12:00');
  await d.click('#dvNote button');
  await zz(900);
  await d.click('#devPanel [data-tab=hist]');
  t('объявление в истории', await see('Разработчик Объявление Обед в 12:00'), (await L()).slice(0, 4));
  // закрыли окно: слушатели сняты, открыли снова: лента свежая
  await d.keyboard.press('Escape');
  await b.evaluate(() => window.journal.act('close'));
  await zz(2500);
  await d.click('#devBtn');
  t('после повторного открытия лента свежая', await see('Марат Сеанс завершён'));
  const denied = await b.evaluate(async () => {
    const { S, db } = dictCloud.api();
    const no = (p) =>
      p.then(
        () => 'можно',
        (e) => e.code,
      );
    return [
      await no(S.getDocs(S.query(S.collection(db, 'menus'), S.orderBy('t', 'desc'), S.limit(5)))),
      await no(S.updateDoc(S.doc(db, 'menus', 'old0_1'), { d: 'подмена' })),
      await no(S.deleteDoc(S.doc(db, 'menus', 'old0_1'))),
    ];
  });
  t(
    'сотрудник историю не прочитает, не изменит и не удалит',
    denied.every((x) => x === 'permission-denied'),
    denied,
  );
  await d.keyboard.press('Escape');
  await d.click('#outBtn');
  await d.gate();
  t('после выхода разработчика истории на экране нет', !(await d.evaluate(() => (document.querySelector('#devPanel .modal-body') || {}).textContent)));
  const er = [...one.c.er, ...dv.c.er, ...two.c.er].filter((e) => !/Проверка сбоя/.test(e));
  t('ошибок страницы нет', !er.length, er);
  t.done();
})().catch(t.done);
