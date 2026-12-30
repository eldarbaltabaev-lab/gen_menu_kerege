/* Новое проходит ИИ до записи в словарь; опечатки в названиях исправляются и запоминаются. ИИ подставной, данные вымышленные. Запуск: node tests/wait.e2e.js (рядом нужна папка «Главной», см. README) */
const L = require('../../eldarbaltabaev-lab.github.io/tests/lib.js'),
  A = require('./ai.js'),
  fs = require('fs'),
  cp = require('child_process');
const t = L.score('«Ждут проверки» и опечатки');
const R = '1 нед рус',
  st = (p) => p.evaluate(() => DICT.size() + '/' + DICT.waiting()),
  names = (p) => p.evaluate(() => DICT.list().map((e) => e.ru)),
  ru = (p, orig) =>
    p.evaluate((o) => {
      const r = [...document.querySelectorAll('#weekContainer .item')].find((x) => x.dataset.orig === o);
      return r && [r._inp.ru.value, r._inp.kk.value, r._inp.en.value, r._inp.ru.title].join(' | ');
    }, orig);
const word = async (p) => {
  await p.all();
  const get = p.waitForEvent('download', { timeout: 20000 });
  await p.click('#weekDocx');
  p.waitForSelector('#dcGate:not(.hide)', { timeout: 900 })
    .then(() => p.click('[data-g=go]'))
    .catch(() => 0);
  const d = await get;
  const f = await d.path(),
    dir = f + '_x';
  fs.mkdirSync(dir, { recursive: true });
  cp.spawnSync('unzip', ['-oq', f, '-d', dir]);
  let all = '';
  const walk = (q) =>
    fs.readdirSync(q, { withFileTypes: true }).forEach((e) => {
      const g = q + '/' + e.name;
      if (e.isDirectory()) walk(g);
      else if (/\.docx$/.test(g)) {
        fs.mkdirSync(g + '_x', { recursive: true });
        cp.spawnSync('unzip', ['-oq', g, '-d', g + '_x']);
        walk(g + '_x');
      } else if (/document\.xml$/.test(g)) all += fs.readFileSync(g, 'utf8');
    });
  walk(dir);
  return all;
};
Object.assign(A.SPELL, { Борщь: 'Борщ', Борш: 'Борщ', Винигрет: 'Винегрет', Сырнеки: 'Сырники', 'Плов с говядиной': 'Рыба с рисом' });
(async () => {
  const s = await L.serve(L.NEW),
    b = await L.launch();
  const typos = async () => {
    const { c, p, log } = await A.open(b, s);
    await p.load(
      A.menu([
        [R, 'Борщ', 'Борщь'],
        [R, 'Винегрет', 'Винигрет'],
      ]),
    );
    await p.till('Исправлено опечаток');
    t(
      'сообщение: сколько нового, исправлено, опечатки',
      /Новых блюд в файле: 18.*в словарь добавлено: 18.*Исправлено опечаток в названиях: 2/.test(await p.msg()),
      await p.msg(),
    );
    const n1 = await names(p);
    t(
      'в словаре верные названия, опечаток и отвергнутой замены нет',
      n1.includes('Борщ') &&
        n1.includes('Винегрет') &&
        n1.includes('Плов с говядиной') &&
        !n1.some((x) => /Борщь|Винигрет|Рыба с рисом/.test(x)) &&
        n1.length === 18,
      n1,
    );
    t(
      'карточка: верное название, перевод на месте, подсказка',
      (await ru(p, 'Борщь')) === 'Борщ | Борщ | Borscht | Исправлена опечатка. В файле: «Борщь»',
      await ru(p, 'Борщь'),
    );
    const x = await word(p);
    t('Word: верное название', /Борщ</.test(x) && !/Борщь|Винигрет/.test(x) && /Винегрет/.test(x), x.length);
    await p.click('[data-b=diff]');
    const rows = await p.$$eval('#dcChanges tbody tr', (r) => r.map((y) => y.innerText.replace(/\s+/g, ' ')));
    t(
      '«Что изменилось»: опечатка видна',
      rows.some((y) => /Борщ.*русское название.*Борщь.*в файле.*Исправлена опечатка/.test(y)),
      rows,
    );
    await p.keyboard.press('Escape');
    // тот же файл и другой файл, ИИ выключен: всё сразу
    const n0 = log.length;
    await c.unroute('**/generativelanguage.googleapis.com/**');
    await c.route('**/generativelanguage.googleapis.com/**', (r) => {
      log.push({ kind: 'лишний' });
      r.abort();
    });
    await p.click('#sessEnd');
    await p.waitForTimeout(200);
    await p.load(
      A.menu([
        [R, 'Борщ', 'Борщь'],
        ['1 нед анг', 'Borscht', 'Borsch soup'],
      ]),
    );
    await p.waitForTimeout(600);
    t(
      'та же опечатка снова: исправлена сразу, без ИИ',
      (await ru(p, 'Борщь')).startsWith('Борщ | Борщ | Borscht') && log.length === n0 && (await st(p)) === '18/0',
      [await ru(p, 'Борщь'), log.length - n0, await st(p)],
    );
    // другая опечатка того же блюда
    await c.unroute('**/generativelanguage.googleapis.com/**');
    const log2 = await A.route(c);
    await p.click('#sessEnd');
    await p.waitForTimeout(200);
    await p.load(
      A.menu([
        [R, 'Борщ', 'Борш'],
        [R, 'Омлет', 'ОМЛЕТ.'],
      ]),
    );
    await p.till('Исправлено опечаток');
    t(
      'другая опечатка: подставлено блюдо из словаря, новое не заводится',
      (await ru(p, 'Борш')).startsWith('Борщ | Борщ | Borscht') && (await st(p)) === '18/0' && !/добавлено/.test(await p.msg()),
      [await ru(p, 'Борш'), await st(p), await p.msg()],
    );
    t(
      'в ИИ ушло только незнакомое',
      log2.filter((y) => y.kind === 'проверка').every((y) => y.a.length === 1),
      log2,
    );
    // вернуть только в этой карточке
    const inp = await p.evaluateHandle(() => [...document.querySelectorAll('#weekContainer .item')].find((y) => y.dataset.orig === 'Борш')._inp.ru);
    await inp.asElement().fill('Борш');
    await inp.evaluate((e) => e.blur());
    await p.waitForTimeout(120);
    t('вписали своё название: осталось ваше', (await ru(p, 'Борш')).startsWith('Борш | '), await ru(p, 'Борш'));
    await inp.asElement().fill('Борщ');
    await inp.evaluate((e) => e.blur());
    await p.waitForTimeout(120);
    t('вернули верное: правки нет', (await p.evaluate(() => Object.keys(overrides).filter((k) => /^rn@/.test(k)).length)) === 0);
    // вкладка «Опечатки» и «Вернуть»
    await p.click('#dictBtn');
    await p.click('[data-v=names]');
    t(
      'вкладка «Опечатки» в словаре',
      (await p.$$('#dictBody tr[data-n]')).length === 3 && /Борш → Борщ/.test((await p.innerText('#dictBody')).replace(/\s+/g, ' ')),
      await p.innerText('#dictBody'),
    );
    await p.fill('#dictSearch', 'борш');
    t('поиск по опечаткам', (await p.$$('#dictBody tr[data-n]')).length === 1);
    await p.click('#dictBody [data-name]');
    await p.waitForTimeout(120);
    t(
      '«Вернуть»: название из файла, ИИ больше не трогает',
      (await p.evaluate(() => DICT.right('Борш'))) === 'Борш' &&
        /больше его не исправляем/.test(await p.msg()) &&
        (await ru(p, 'Борш')).startsWith('Борш | Борщ | Borscht'),
      [await p.msg(), await ru(p, 'Борш')],
    );
    await p.fill('#dictSearch', '');
    await p.click('#closeDict');
    await p.click('#sessEnd');
    await p.waitForTimeout(200);
    await p.load(A.menu([[R, 'Борщ', 'Борш']]));
    await p.waitForTimeout(500);
    t('после «Вернуть» в новом файле остаётся ваше', (await ru(p, 'Борш')).startsWith('Борш | Борщ | Borscht'), await ru(p, 'Борш'));
    t('без ошибок страницы', !c.er.length, c.er);
    await c.close();
  };
  // словарь прежней версии: опечатки внутри и непроверенное
  const old = async () => {
    const e = (r, kk, en, q) => [r.toLowerCase(), { ru: r, kk: { v: kk, s: q, o: 'file' }, en: { v: en, s: q, o: 'file' }, at: 1 }],
      d = Object.fromEntries([
        e('Сырнеки', 'Ірімшік құймақ', 'Cottage cheese pancakes', 'a'),
        e('Борщь', 'Борщ', 'Borscht', 'a'),
        e('Компот', 'Компот', 'Fish soup', 'n'),
      ]);
    const { c, p, log } = await A.open(b, s, { ls: { menu_dict_v2: JSON.stringify(d) } });
    await p.evaluate(() => {
      dictCloud.state = () => 'off';
    });
    await p.load(A.menu([[R, 'Борщ', 'Борщь']]));
    await p.till('Исправлено опечаток');
    const n = await names(p);
    t(
      'прежний словарь: опечатки исправлены, непроверенное проверено',
      n.includes('Сырники') &&
        n.includes('Борщ') &&
        !n.some((x) => /Сырнеки|Борщь/.test(x)) &&
        (await p.dict())['Компот'] === 'Компот:a / Fruit compote:a' &&
        (await ru(p, 'Борщь')).startsWith('Борщ | '),
      [n, await p.dict(), await ru(p, 'Борщь')],
    );
    t(
      'названия словаря проверены один раз',
      log.filter((x) => x.kind === 'названия').length === 1,
      log.map((x) => x.kind),
    );
    const k = log.length;
    await p.click('#sessEnd');
    await p.waitForTimeout(200);
    await p.load(A.menu());
    await p.waitForTimeout(500);
    t('второй раз названия не проверяются', log.length === k, log.slice(k));
    await c.close();
  };
  // ИИ нет: новое ждёт, меню делать можно; ИИ появился — всё в словаре
  const wait = async () => {
    const { c, p, log } = await A.open(b, s, { ai: { fail: () => log0.down } });
    log0.down = true;
    await p.load(A.menu([[R, 'Борщ', 'Борщь']]));
    await p.till('Не закончено');
    t('ИИ не отвечает: словарь пуст, 18 ждут, сказано', (await st(p)) === '0/18' && /Ждут проверки: 18 блюд/.test(await p.msg()), [await st(p), await p.msg()]);
    const x = await word(p);
    t('меню скачивается и без ИИ', /Борщь/.test(x));
    await p.click('#dictBtn');
    await p.click('[data-v=wait]');
    t(
      'вкладка «Ждут проверки»',
      (await p.$$('#dictBody tr[data-k]')).length === 18 && /Ждёт проверки/.test(await p.innerText('#dictBody')) && /Все 0/.test(await p.innerText('#dcChips')),
      await p.innerText('#dcChips'),
    );
    for (const [q, th, w] of [
      ['strict', 'light', 1280],
      ['aurora', 'dark', 1280],
      ['sea', 'light', 390],
    ]) {
      await p.setViewportSize({ width: w, height: 820 });
      await p.evaluate(
        ([a, z]) => {
          document.documentElement.dataset.s = a;
          document.documentElement.dataset.theme = z;
        },
        [q, th],
      );
      await p.waitForTimeout(150);
    }
    await p.setViewportSize({ width: 1280, height: 860 });
    const row = (n) => p.locator('#dictBody tr[data-k]', { has: p.locator('.dc-ru', { hasText: new RegExp('^' + n + '$') }) });
    await row('Чай').locator('[data-ok]').click();
    await p.waitForTimeout(120);
    t('✓: ваше решение, сразу в словарь', (await p.dict())['Чай'] === 'Шәй:h / Tea:h' && (await st(p)) === '1/17', [await p.dict(), await st(p)]);
    await row('Омлет').locator('[data-del]').click();
    await p.waitForTimeout(120);
    t('убрать из списка: словарь не меняется', (await st(p)) === '1/16' && /убрано из списка/.test(await p.msg()), await p.msg());
    const en = row('Компот').locator('input').nth(1);
    await en.fill('Fruit compote');
    await en.blur();
    await p.waitForTimeout(120);
    t(
      'вписали перевод: он в словаре, второй ждёт',
      (await p.dict())['Компот'] === ' / Fruit compote:h' && (await p.evaluate(() => DICT.holds('Компот', 'kk'))),
      await p.dict(),
    );
    await p.click('[data-v=all]');
    await p.fill('#dictSearch', 'гуляш');
    t('поиск находит и то, что ждёт', (await p.$$('#dictBody tr[data-k]')).length === 1);
    await p.fill('#dictSearch', '');
    await p.click('#closeDict');
    await p.reload();
    await p.till('Не закончено');
    t('обновили страницу: список цел, попытка повторилась', (await st(p)) === '2/16', await st(p));
    log0.down = false;
    await p.evaluate(() => window.dispatchEvent(new Event('online')));
    await p.till('в словарь добавлено');
    t('ИИ ответил: всё в словаре, опечатка исправлена', (await st(p)) === '17/0' && (await ru(p, 'Борщь')).startsWith('Борщ | '), [
      await st(p),
      await ru(p, 'Борщь'),
      await p.msg(),
    ]);
    t('без ошибок страницы', !c.er.length, c.er);
    await c.close();
  };
  const log0 = { down: false };
  await Promise.all([typos(), old(), wait()]);
  t.done();
})().catch(t.done);
