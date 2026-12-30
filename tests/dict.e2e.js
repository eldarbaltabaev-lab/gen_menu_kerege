/* Словарь: проверка ИИ, повторы, возврат, копия в Excel, вопрос перед скачиванием. ИИ подставной, данные вымышленные. Запуск: node tests/dict.e2e.js (рядом нужна папка «Главной», см. README) */
const L = require('../../eldarbaltabaev-lab.github.io/tests/lib.js'),
  A = require('./ai.js');
const t = L.score('словарь в браузере');
(async () => {
  const s = await L.serve(L.NEW),
    b = await L.launch();
  const main = async () => {
    const { c, p, log } = await A.open(b, s, { ai: { dumb: true }, ls: { translation_memory: JSON.stringify({ Чай: { kk: 'СТАРЫЙ', en: 'OLD' } }) } });
    t('до загрузки словарь пуст', (await p.evaluate(() => DICT.size())) === 0);
    await p.load(A.menu());
    await p.till('ИИ проверил');
    t(
      'после загрузки: сообщение',
      /Новых блюд в файле: 18.*ИИ проверил 18 блюд, в словарь добавлено: 18.*Исправлено переводов: 2/.test(await p.msg()),
      await p.msg(),
    );
    t(
      'один запрос на перевод недостающего и один на проверку',
      log.map((x) => x.kind + x.a.length).join() === 'перевод3,проверка18',
      log.map((x) => [x.kind, x.a.length]),
    );
    t('ошибка исправлена в карточке', (await p.card('Компот')) === 'Компот / Fruit compote', await p.card('Компот'));
    t('русский текст в казахском переведён', (await p.card('Каша рисовая')) === 'Күріш ботқасы / Rice porridge', await p.card('Каша рисовая'));
    t('«Омлет» больше не «без перевода»', (await p.card('Омлет')) === 'Омлет / Omelette', await p.card('Омлет'));
    t('пустое осталось пустым', (await p.card('Борщ')) === 'Борщ / [нет]', await p.card('Борщ'));
    t('старый словарь не используется', (await p.card('Чай')) === 'Шәй / Tea', await p.card('Чай'));
    t(
      'панель',
      /без перевода 3/.test(await p.textContent('#dictBar')) && /Что изменилось: 2/.test(await p.textContent('#dictBar')),
      await p.textContent('#dictBar'),
    );
    // что изменилось и возврат
    await p.click('[data-b=diff]');
    const rows = await p.$$eval('#dcChanges tbody tr', (r) => r.map((x) => x.innerText.replace(/\s+/g, ' ')));
    t('список изменений', rows.length === 2 && /Fish soup.*Fruit compote.*Исправил ИИ/.test(rows.join('|')), rows);
    await p.locator('#dcChanges tr', { hasText: 'Fish soup' }).locator('button').click();
    await p.waitForTimeout(120);
    t(
      '«Вернуть» ставит прежний как ваш',
      (await p.dict())['Компот'] === 'Компот:a / Fish soup:h' && (await p.card('Компот')) === 'Компот / Fish soup',
      await p.dict(),
    );
    await p.keyboard.press('Escape');
    // вопрос перед скачиванием
    await p.all();
    let got = 0;
    p.on('download', () => got++);
    await p.click('#weekDocx');
    await p.waitForSelector('#dcGate:not(.hide)');
    t(
      'вопрос до скачивания называет блюда',
      /3 блюда без перевода/.test(await p.innerText('#dcGate')) && /Борщ/.test(await p.innerText('#dcGate')),
      await p.innerText('#dcGate'),
    );
    t('прогресс и файл не начались', got === 0 && !(await p.$('.tl-progress.show')));
    await p.click('[data-g=show]');
    t('«Показать» закрывает окно', !(await p.isVisible('#dcGate')));
    await p.locator('.day-card').first().locator('.dl-foot button').first().click();
    t('скачивание одного дня тоже спрашивает', await p.isVisible('#dcGate'));
    await p.keyboard.press('Escape');
    t('Esc закрывает окно', !(await p.isVisible('#dcGate')));
    await p.click('#weekDocx');
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click('[data-g=go]')]);
    t('«Скачать всё равно» скачивает', !!d);
    const d2 = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click('#weekDocx')]);
    t('второй раз то же самое не спрашивает', !!d2[0] && !(await p.isVisible('#dcGate')));
    await p.waitForTimeout(300);
    // перевод ИИ из окна
    log.dumb = false;
    await p.click('#translateAiBtn');
    await p.till('Переведено.*ИИ проверил');
    const tr = log.filter((x) => x.kind === 'перевод').slice(1);
    t(
      'переводится только недостающее',
      tr.length === 1 && JSON.stringify(tr[0].a.map((x) => [x.ru, x.need.join()])) === '[["Борщ","en"],["Гречка","kk"],["Кисель","en"]]',
      tr,
    );
    t('новые переводы проверены вторым запросом', log.at(-1).kind === 'проверка' && log.at(-1).a.length === 3, log.at(-1));
    const dd = await p.dict();
    t('верный перевод из файла цел', dd['Гречка'] === 'Қарақұмық:a / Buckwheat:a' && dd['Борщ'] === 'Борщ:a / Borscht:a', dd);
    t('панель: всё проверено', /Все переводы недели проверены/.test(await p.textContent('#dictBar')), await p.textContent('#dictBar'));
    await p.waitForTimeout(400);
    t('счётчик сайта согласен', /Все 70 отмеченных/.test(await p.textContent('#tlUntrText')), await p.textContent('#tlUntrText'));
    const day = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.locator('.day-card').first().locator('.dl-foot button').first().click()]);
    t('теперь скачивается без вопроса', !!day[0]);
    // правка в карточке
    const en = p.locator('#weekContainer .item', { hasText: '' }).filter({ has: p.locator('input') });
    const inp = await p.evaluateHandle(() => [...document.querySelectorAll('#weekContainer .item')].find((x) => x.dataset.orig === 'Чай')._inp.en);
    await inp.asElement().fill('Black tea');
    await inp.evaluate((e) => e.blur());
    await p.waitForTimeout(80);
    t('правка в карточке → словарь, «проверили вы»', (await p.dict())['Чай'] === 'Шәй:a / Black tea:h', (await p.dict())['Чай']);
    t(
      'правка видна на всех днях',
      await p.evaluate(() =>
        [...document.querySelectorAll('#weekContainer .item')].filter((x) => x.dataset.orig === 'Чай').every((x) => x._inp.en.value === 'Black tea'),
      ),
    );
    await inp.asElement().fill('');
    await inp.evaluate((e) => e.blur());
    await p.waitForTimeout(80);
    t('стёрли в карточке — убрано и из словаря', (await p.dict())['Чай'] === 'Шәй:a / ' && (await p.card('Чай')) === 'Шәй / [нет]', [
      await p.dict(),
      await p.card('Чай'),
    ]);
    await inp.asElement().fill('Tea');
    await inp.evaluate((e) => e.blur());
    // окно словаря
    const n0 = log.length;
    await p.click('#dictBtn');
    t('в окне все блюда', (await p.$$('#dictBody tr[data-k]')).length === 18, (await p.$$('#dictBody tr[data-k]')).length);
    t('прежний словарь предложен к скачиванию', /Прежний словарь \(1 блюдо\)/.test(await p.innerText('#dcOld')), await p.innerText('#dcOld'));
    await p.click('[data-c=add]');
    await p.fill('#dcAdd [name=ru]', 'Уха');
    await p.fill('#dcAdd [name=en]', 'Fish broth');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(80);
    t('блюдо добавлено вручную', (await p.dict())['Уха'] === ' / Fish broth:h', (await p.dict())['Уха']);
    await p.fill('#dcAdd [name=ru]', 'УХА.');
    await p.fill('#dcAdd [name=en]', 'x');
    await p.keyboard.press('Enter');
    t('повтор не добавляется', /уже есть/.test(await p.msg()) && (await p.evaluate(() => DICT.size())) === 19, await p.msg());
    await p.fill('#dictSearch', '');
    const cell = p.locator('#dictBody tr', { hasText: 'Уха' }).locator('input');
    await cell.nth(0).fill('Балық сорпасы');
    await p.keyboard.press('Tab');
    await p.waitForTimeout(90);
    t(
      'правка в окне, курсор не теряется',
      (await p.dict())['Уха'] === 'Балық сорпасы:h / Fish broth:h' && (await cell.nth(1).evaluate((e) => e === document.activeElement)),
      await p.dict(),
    );
    await cell.nth(0).fill('');
    await cell.nth(1).fill('');
    await cell.nth(1).blur();
    await p.waitForTimeout(90);
    await p.click('[data-c=junk]');
    t('«Удалить лишнее» находит пустое', /Уха/.test(await p.innerText('#dcJunk')) && /нет ни одного перевода/.test(await p.innerText('#dcJunk')));
    await p.click('#dcJunk [data-go]');
    await p.waitForTimeout(80);
    t('удалено', (await p.evaluate(() => DICT.size())) === 18);
    await p.click('[data-c=undo]');
    await p.waitForTimeout(80);
    t('возвращено', (await p.evaluate(() => DICT.size())) === 19);
    const x = await Promise.all([p.waitForEvent('download'), p.click('[data-c=xls]')]);
    const wb = L.XL.read(require('fs').readFileSync(await x[0].path()));
    t(
      'копия в Excel',
      L.XL.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]).length === 19 && /^Словарь_меню_\d{4}/.test(x[0].suggestedFilename()),
      x[0].suggestedFilename(),
    );
    await p.click('[data-c=check]');
    await p.till('Предложений к вашим');
    t(
      'полная перепроверка: ваше не меняется, есть предложение',
      (await p.dict())['Компот'] === 'Компот:a / Fish soup:h' && /ИИ предлагает/.test(await p.innerText('#dcChips')),
      [await p.msg(), await p.innerText('#dcChips')],
    );
    await p.locator('[data-hint=en]').first().click();
    await p.waitForTimeout(80);
    t('предложение принято', (await p.dict())['Компот'] === 'Компот:a / Fruit compote:h', (await p.dict())['Компот']);
    // обновление страницы и новый сеанс
    const before = await p.dict(),
      nn = log.length;
    await p.reload();
    await p.till('Сеанс восстановлен');
    await p.waitForTimeout(400);
    t('после обновления словарь тот же, лишних запросов нет', JSON.stringify(await p.dict()) === JSON.stringify(before) && log.length === nn, log.length - nn);
    await p.click('#sessEnd');
    await p.waitForTimeout(200);
    await p.load(A.menu());
    await p.waitForTimeout(700);
    t(
      'то же меню второй раз: всё из словаря, ИИ не нужен',
      log.length === nn && (await p.card('Борщ')) === 'Борщ / Borscht' && (await p.card('Компот')) === 'Компот / Fruit compote',
      [log.length - nn, await p.card('Борщ')],
    );
    t('без ошибок страницы', !c.er.length, c.er);
    await c.close();
  };
  const nokey = async () => {
    const { c, p, log } = await A.open(b, s, { key: false });
    await p.load(A.menu());
    await p.till('Ключ ИИ не введён');
    t(
      'без ключа: словарь не тронут, новое ждёт, сказано прямо',
      (await p.evaluate(() => DICT.size() + '/' + DICT.waiting())) === '0/18' && !log.length && /не проверено/.test(await p.textContent('#dictBar')),
      await p.textContent('#dictBar'),
    );
    await p.all();
    await p.click('#translateAiBtn');
    t('ИИ без ключа просит ключ', /вставьте ключ/.test(await p.msg()), await p.msg());
    await c.route('**/translate.googleapis.com/**', (r) => {
      const u = new URL(r.request().url());
      return r.fulfill({ json: [[[u.searchParams.get('tl') + '-' + (u.searchParams.get('tl') === 'kk' ? 'қаз' : 'eng')]]] });
    });
    await p.click('#translateBtn');
    await p.waitForFunction(() => /Переведено \(Google\)/.test(document.querySelector('#msg').textContent), null, { timeout: 20000 });
    t(
      'Google заполняет только пустое',
      (await p.evaluate(() => {
        const e = DICT.full(DictCore.keyOf('Гречка'));
        return [e.kk.v, e.kk.s, e.en.v, DICT.size()].join();
      })) === 'kk-қаз,n,Buckwheat,0',
    );
    t('ошибок нет', !c.er.length, c.er);
    await c.close();
  };
  const limit = async () => {
    const big = [['Блюдо', '', ...Array(7).fill(0)]];
    const { c, p, log } = await A.open(b, s, { ai: { fail: (l) => l.length > 2 } });
    await p.load(A.menu());
    await p.till('ИИ проверил');
    await p.evaluate(() => {
      DICT.absorb(
        [...Array(120)].map((_, i) => ({ ru: 'Блюдо особое ' + 'абвгдежзик'[i % 10] + 'лмнопрстуфхц'[Math.floor(i / 10)], lang: 'en', v: 'Dish ' + i })),
      );
      menuDict.check();
    });
    await p.till('Не закончено');
    t(
      'лимит кончился: сказано, непроверенное осталось',
      /исчерпан лимит/.test(await p.msg()) &&
        (await p.evaluate(() => DICT.pending().length)) === 120 &&
        (await p.evaluate(() => DICT.size() + '/' + DICT.waiting())) === '18/120' &&
        log.length === 3,
      [await p.msg(), log.length, await p.evaluate(() => DICT.pending().length)],
    );
    await c.close();
  };
  const live = async () => {
    const { c, p } = await A.open(b, s, { ai: { wait: 1200 } });
    await p.load(A.menu());
    await p.waitForSelector('#dictBar.busy');
    t('пока ИИ работает, это видно', /ИИ (переводит новые блюда|проверяет переводы)/.test(await p.textContent('#dictBar')));
    const i = await p.evaluateHandle(() => [...document.querySelectorAll('#weekContainer .item')].find((x) => x.dataset.orig === 'Компот')._inp.en);
    await i.asElement().fill('Stewed fruit');
    await i.evaluate((e) => e.blur());
    await p.till('ИИ проверил');
    t('правка во время проверки не потеряна', (await p.dict())['Компот'] === 'Компот:a / Stewed fruit:h', (await p.dict())['Компот']);
    await c.close();
  };
  await Promise.all([main(), nokey(), limit(), live()]);
  t.done();
})().catch(t.done);
