/* Имя: спрашивается после входа, меняется кнопкой «Вы». Запуск: node tests/cloud/run.js names */
const P = require('./pc.js');
const t = require('../../../eldarbaltabaev-lab.github.io/tests/lib.js').score('имя после входа');
const zz = (n) => new Promise((r) => setTimeout(r, n));
(async () => {
  const W = await P.boot(),
    s = await P.pc(W, { key: false });
  await s.p.evaluate(() =>
    known([
      { ru: 'Борщ', lang: 'en', v: 'Borscht' },
      { ru: 'Плов', lang: 'en', v: 'Pilaf' },
    ]),
  );
  await s.p.login('dev');
  await s.p.state('on');
  t('разработчика об имени не спрашивают', !(await s.p.isVisible('#dcName')));

  const one = await P.pc(W, { key: false }),
    a = one.p,
    open = () => a.isVisible('#dcName'),
    size = () => a.evaluate(() => DICT.size()),
    state = () => a.evaluate(() => dictCloud.state());
  t(
    'в форме входа только почта и пароль',
    (await a.$$('#gate input:not([hidden])')).length === 2 && !(await a.$('#gate [name=who]')) && !/ойти|вход/i.test(await a.textContent('#dictModal')),
  );
  await a.login('one', 'не тот', '');
  await zz(300);
  t('неверный пароль: имя не спрашивают', !(await open()) && /Неверная/.test(await a.err()));

  await a.login('one', 'pass-one', '');
  await a.waitForSelector('#dcName:not(.hide)');
  await zz(1200);
  t('после входа окно с именем, словарь ещё не загружен', (await size()) === 0 && (await state()) === 'wait' && /Введите имя/.test(await a.strip()), [
    await size(),
    await a.strip(),
  ]);
  t('курсор в поле имени', (await a.evaluate(() => document.activeElement.name)) === 'who');
  await a.keyboard.press('Escape');
  await a.mouse.click(8, 400);
  t('Esc и нажатие мимо окно не закрывают, крестика нет', (await open()) && !(await a.isVisible('#dcName .modal-close')));
  await a.fill('#dcName [name=who]', '   ');
  await a.keyboard.press('Enter');
  await zz(200);
  t('пробелы вместо имени не проходят', (await open()) && (await size()) === 0);
  await a.reload();
  await a.waitForSelector('#dcName:not(.hide)', { timeout: 15000 });
  await zz(500);
  t('обновил страницу без имени: снова спрашивает', (await size()) === 0);
  await a.click('#dcName button[type=button].tl-btn');
  await a.gate();
  t('«Выйти» закрывает окно и выходит', !(await open()) && (await size()) === 0);

  await a.login('one', 'pass-one', ' Айгуль ');
  await a.state('on');
  t('имя ввели: словарь загрузился', (await size()) === 2 && !(await open()) && /получено блюд: 2/.test(await a.msg()), [await size(), await a.msg()]);
  await a.reload();
  await a.state('on');
  await zz(500);
  t('обновил страницу: больше не спрашивает', !(await open()) && (await size()) === 2);
  t('имя видно на главном экране, без открытия словаря', (await a.isVisible('#whoBtn')) && !(await a.isVisible('#dictModal')));
  await a.click('#whoBtn');
  t('«Вы: Айгуль» меняет имя, это окно можно закрыть', (await a.inputValue('#dcName [name=who]')) === 'Айгуль' && (await a.isVisible('#dcName .modal-close')));
  await a.keyboard.press('Escape');
  t(
    'закрылось, имя прежнее',
    !(await open()) && /^Вы$/.test((await a.innerText('#whoBtn')).trim()) && /Вы: Айгуль/.test(await a.getAttribute('#whoBtn', 'title')),
  );
  await a.click('#whoBtn');
  await a.fill('#dcName [name=who]', 'Айгуль Очень-Длинная-Фамилия-Для-Проверки');
  await a.keyboard.press('Enter');
  await zz(200);
  const w = await a.evaluate(() => [
    document.querySelector('#whoBtn').offsetWidth,
    document.documentElement.scrollWidth <= innerWidth,
    document.querySelector('#whoBtn').getBoundingClientRect().top === document.querySelector('#dictBtn').getBoundingClientRect().top,
  ]);
  t(
    'сменил имя из шапки, длинное не ломает её',
    w[2] && /^Вы$/.test((await a.innerText('#whoBtn')).trim()) && /Вы: Айгуль Очень/.test(await a.getAttribute('#whoBtn', 'title')) && w[0] < 240 && w[1],
    w,
  );
  await a.click('#whoBtn');
  await a.fill('#dcName [name=who]', 'Айгуль');
  await a.keyboard.press('Enter');

  await a.click('#outBtn');
  await a.gate();
  t('вышел: кнопки с именем нет', !(await a.isVisible('#whoBtn')));
  await a.login('one', 'pass-one', '');
  await a.waitForSelector('#dcName:not(.hide)');
  t('новый вход: спрашивает снова, прежнее имя подставлено', (await a.inputValue('#dcName [name=who]')) === 'Айгуль');
  const tab = await one.c.newPage();
  await tab.goto(a.url());
  await tab.waitForSelector('#dcName:not(.hide)', { timeout: 15000 });
  await tab.fill('#dcName [name=who]', 'Марат');
  await tab.keyboard.press('Enter');
  await a.waitForFunction(() => dictCloud.state() === 'on', null, { timeout: 8000 }).catch(() => 0);
  t(
    'имя ввели в соседней вкладке: здесь окно закрылось',
    !(await open()) && /^Вы$/.test((await a.innerText('#whoBtn')).trim()) && /Вы: Марат/.test(await a.getAttribute('#whoBtn', 'title')),
  );
  await tab.close();

  // вход запомнен, имя пустое, связь пропала на окне имени
  await a.evaluate(() => localStorage.setItem('menu_who', '""'));
  await s.p.evaluate(() => known([{ ru: 'Уха', lang: 'en', v: 'Fish soup' }]));
  await zz(700);
  await a.reload();
  await a.waitForSelector('#dcName:not(.hide)', { timeout: 15000 });
  await one.c.setOffline(true);
  await zz(2500);
  await a.fill('#dcName [name=who]', 'Дана');
  await a.keyboard.press('Enter');
  await zz(400);
  const st = await state();
  await one.c.setOffline(false);
  await a.waitForFunction(() => dictCloud.state() === 'on' && DICT.size() === 3, null, { timeout: 25000 }).catch(() => 0);
  t('связь пропала на окне имени: потом всё загрузилось', (await state()) === 'on' && (await size()) === 3, [st, await state(), await size()]);

  const three = await P.pc(W, { key: false }),
    z = three.p;
  await z.login('stranger');
  await zz(1500);
  t('чужую почту об имени не спрашивают', !(await z.isVisible('#dcName')) && (await z.gated()));
  const er = [...s.c.er, ...one.c.er, ...three.c.er];
  t('ошибок страницы нет', !er.length, er);
  t.done();
})().catch(t.done);
