/* Общий словарь на двух компьютерах: вход, правки, обрыв связи. Запуск: node tests/cloud/run.js sync */
const P = require('./pc.js'),
  A = require('../ai.js'),
  N = require('./net.js');
const t = require('../../../eldarbaltabaev-lab.github.io/tests/lib.js').score('общий словарь');
const zz = (n) => new Promise((r) => setTimeout(r, n));
(async () => {
  const W = await P.boot(),
    one = await P.pc(W),
    a = one.p;
  t(
    'сайт открылся окном входа, самого сайта не видно',
    (await a.gated()) && !(await a.isVisible('#fileLabel, #file, .drop-zone')) && !(await a.isVisible('nav.dock')),
  );
  await a.load(A.menu()).catch(() => 0);
  await a.evaluate(() => document.querySelector('.gt-skip').click());
  await a.till('ИИ проверил');
  t('«Продолжить без сервера»: словарь работает', (await a.evaluate(() => DICT.size())) === 18);
  await a.login('one', 'не тот');
  await a.waitForFunction(() => document.querySelector('.gt-err').textContent, null, { timeout: 9000 });
  t('неверный пароль: понятное сообщение', /Неверная почта или пароль/.test(await a.err()), await a.err());
  await a.login('one');
  await a.state('on');
  let d = await N.docs();
  t('вошли: словарь ушёл на сервер', Object.keys(d).length === 18 && d['Компот'] === 'Компот:a / Fruit compote:a', d);
  t('сообщение о входе', /Вы вошли\. Общий словарь: .*отправлено: 18/.test(await a.msg()), await a.msg());
  t('поле пароля очищено', (await a.inputValue('#gate [name=pass]')) === '');
  const two = await P.pc(W),
    b = two.p;
  await b.login('two');
  await b.state('on');
  t('второй компьютер получил всё', (await b.evaluate(() => DICT.size())) === 18 && /получено блюд: 18/.test(await b.msg()), await b.msg());
  await b.shut();
  await b.load(A.menu());
  await zz(900);
  t('меню на втором: ИИ не спрашивает уже проверенное', two.log.length === 0 && (await b.card('Компот')) === 'Компот / Fruit compote', [
    two.log.length,
    await b.card('Компот'),
  ]);
  let t0 = Date.now();
  await a.edit('Чай', 'en', 'Black tea');
  t('правка видна на втором без обновления', await b.has('Чай', 'Black tea:h'));
  console.log('    дошла за', Date.now() - t0, 'мс');
  await zz(100);
  t('и сразу в карточке', (await b.card('Чай')) === 'Шәй / Black tea', await b.card('Чай'));
  t('об этом сказано', /с другого компьютера: изменено блюд: 1/.test(await b.msg()), await b.msg());
  await b.evaluate(() => DICT.remove([DictCore.keyOf('Омлет')]));
  t('удалили на втором — исчезло на первом', await a.has('Омлет', null));
  t('на первом можно вернуть', (await a.evaluate(() => DICT.trash())) === 1);
  await a.state('on');
  await zz(300);
  t('на сервере удалено', !(await N.docs())['Омлет']);
  await a.evaluate(() => DICT.undo());
  t('вернули на первом — вернулось на втором', await b.has('Омлет', 'Omelette'));
  await Promise.all([a.edit('Кофе', 'kk', 'Кара кофе'), b.edit('Кофе', 'en', 'Strong coffee')]);
  t(
    'одно блюдо, два языка, одновременно: целы обе правки',
    (await a.has('Кофе', 'Кара кофе:h / Strong coffee:h')) && (await b.has('Кофе', 'Кара кофе:h / Strong coffee:h')),
    await a.dict(),
  );
  await two.c.setOffline(true);
  await b.edit('Борщ', 'en', 'Beetroot soup');
  await b.evaluate(() => DICT.remove([DictCore.keyOf('Гуляш')]));
  await a.edit('Сырники', 'en', 'Syrniki');
  await zz(1200);
  t(
    'без связи правка сохранена у себя, на первом её нет',
    (await b.dict())['Борщ'] === 'Борщ:a / Beetroot soup:h' && !/Beetroot/.test((await a.dict())['Борщ']),
  );
  await two.c.setOffline(false);
  t('связь вернулась: всё сошлось', (await a.has('Борщ', 'Beetroot soup:h')) && (await a.has('Гуляш', null)) && (await b.has('Сырники', 'Syrniki:h')), [
    await b.strip(),
    await a.dict(),
  ]);
  await b.evaluate(() => {
    DICT.set('Плов особый', 'en', 'Pilaf', { s: 'h', o: 'hand' });
  });
  await b.reload();
  await b.state('on');
  t('закрыли страницу сразу после правки: ушла при следующем открытии, вход помнится', await a.has('Плов особый', 'Pilaf:h'));
  await zz(300);
  t('после обновления ИИ лишний раз не вызван', two.log.length === 0, two.log.length);
  await a.shut();
  await a.reload();
  await a.state('on');
  t('обновление страницы ничего не теряет', JSON.stringify(Object.entries(await a.dict()).sort()) === JSON.stringify(Object.entries(await b.dict()).sort()), [
    await a.dict(),
    await b.dict(),
  ]);
  // выход, массовое удаление без связи, повторный вход
  await b.click('#outBtn');
  await b.gate();
  t('«Выйти» в шапке: снова окно входа, словарь остался', (await b.evaluate(() => DICT.size())) > 10);
  await b.evaluate(() => DICT.remove(DICT.list().map((e) => e.k)));
  b.dlg.length = 0;
  b.removeAllListeners('dialog');
  two.c.removeAllListeners('page');
  const said = [];
  b.on('dialog', (x) => {
    said.push(x.message().slice(0, 90));
    x.dismiss().catch(() => {});
  });
  await b.login('two');
  await b.state('on');
  await zz(400);
  t(
    'сотрудник удалил всё вне сети: общий словарь цел, об этом сказано',
    said.length === 0 && /вернулись удалённые/.test(await b.msg()) && (await b.evaluate(() => DICT.size())) === (await a.evaluate(() => DICT.size())),
    [said, await b.evaluate(() => DICT.size()), await b.msg()],
  );
  const x = await P.pc(W),
    z = x.p;
  await z.login('stranger');
  await z.waitForFunction(() => /доступ не открыт/.test(document.querySelector('.gt-err').textContent), null, { timeout: 15000 });
  t('чужая почта: окно входа не пускает и говорит почему', (await z.gated()) && (await z.evaluate(() => DICT.size())) === 0, await z.strip());
  await z.edit('Взлом', 'en', 'Hack');
  await zz(900);
  t('и ничего не записано', !(await N.docs())['Взлом']);
  t('ошибок страницы нет', ![...one.c.er, ...two.c.er, ...x.c.er].length, [one.c.er, two.c.er, x.c.er]);
  t.done();
})().catch(t.done);
