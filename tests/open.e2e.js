/* Открытие страницы на медленной связи: страница видна раньше скриптов, но до их загрузки ничего не отправляет и не нажимается.
   Запуск: node tests/open.e2e.js (рядом нужна папка «Главной», см. README). Данные вымышленные. */
const L = require('../../eldarbaltabaev-lab.github.io/tests/lib.js'),
  t = L.score('открытие страницы');
(async () => {
  const s = await L.serve(L.NEW),
    b = await L.launch(),
    U = s.url + '/gen_menu_kerege/';
  // библиотека Excel «грузится», пока не вызвали free()
  const slow = async (ls, o) => {
    const c = await L.ctx(b, o),
      p = await c.newPage();
    p.setDefaultTimeout(8000);
    let free;
    const held = new Promise((r) => (free = r));
    await c.route('**/lib/xlsx-*.js', async (r) => (await held, r.continue()));
    await p.addInitScript((o) => Object.assign(localStorage, o), ls);
    await p.goto(U, { waitUntil: 'commit' });
    return { c, p, free };
  };
  await Promise.all([
    (async () => {
      const { c, p, free } = await slow({ menu_dict_login: '' });
      await p.waitForSelector('#gate input[name=pass]');
      t('окно входа видно, пока скрипты грузятся', await p.isVisible('#gate .gt'));
      await p.fill('#gate input[name=email]', 'kto-to@primer.test');
      await p.fill('#gate input[name=pass]', 'ne-nastoyaschiy');
      await p.press('#gate input[name=pass]', 'Enter');
      await p.evaluate(() => document.querySelector('#gate form').requestSubmit());
      await p.waitForTimeout(300);
      t('Enter до загрузки: пароль не попал в адрес', p.url() === U, p.url());
      t('кнопка «Войти» ждёт скриптов', await p.isDisabled('#gate .btn:not(.alt)'), await p.textContent('#gate .btn:not(.alt)'));
      free();
      await p.waitForFunction(() => !document.querySelector('#gate .btn:not(.alt)').disabled);
      t('скрипты загрузились: можно войти, введённое на месте', (await p.textContent('#gate .btn:not(.alt)')) === 'Войти' && (await p.inputValue('#gate input[name=pass]')) === 'ne-nastoyaschiy');
      await p.click('#gate .btn:not(.alt)');
      await p.waitForFunction(() => document.querySelector('.gt-err').textContent || !document.documentElement.classList.contains('gated'));
      t('вход идёт через скрипт, адрес прежний', p.url() === U, p.url());
      await c.close();
    })(),
    (async () => {
      const { c, p, free } = await slow({ menu_dict_login: '1' }, { reducedMotion: 'no-preference' });
      await p.waitForSelector('main h1');
      t('страница видна раньше библиотек', await p.isVisible('main h1'));
      t('до загрузки скриптов не нажимается', await p.evaluate(() => document.querySelector('main').inert));
      free();
      await p.waitForFunction(() => !document.querySelector('main').inert);
      await p.waitForLoadState('load');
      await p.setInputFiles('input[type=file]', L.MENU);
      t('новогодней плашки нет', await p.evaluate(() => !document.querySelector('.ny-chip,#fw') && !/Нового года|Новым годом/.test(document.querySelector('.top').textContent)));
      await p.evaluate(() => SUITE.setStyle('sea'));
      const sail = () => p.evaluate(() => document.querySelector('suite-scene').shadowRoot.querySelector('.sail').getBoundingClientRect().x);
      await p.mouse.move(200, 200);
      await p.waitForFunction(() => document.querySelector('suite-scene').shadowRoot.querySelector('.sail').getBoundingClientRect().x < 200, null, { timeout: 15000 });
      const x = await sail();
      await p.mouse.move(1000, 200);
      await p.waitForFunction((v) => document.querySelector('suite-scene').shadowRoot.querySelector('.sail').getBoundingClientRect().x > v + 300, x, { timeout: 15000 });
      t('«Море»: парусник плывёт за мышкой, нарисованная лодка спрятана', await p.evaluate(() => getComputedStyle(document.querySelector('.waves'), '::before').backgroundImage.startsWith('none')));
      const y = () => p.evaluate(() => document.querySelector('suite-scene').shadowRoot.querySelector('.sc').style.getPropertyValue('--y'));
      const sea = await y();
      await p.evaluate(() => SUITE.setStyle('strict'));
      await p.waitForFunction(() => !document.querySelector('suite-scene').shadowRoot.querySelector('.sc').style.getPropertyValue('--y'));
      t('после «Моря» картинка другого стиля стоит на своём месте', /px$/.test(sea) && !(await y()), [sea, await y()]);
      await p.waitForSelector('.day-card');
      t('после загрузки меню читается', (await p.locator('.day-card').count()) > 0);
      t('ошибок на странице нет', !c.er.length, c.er);
      await c.close();
    })(),
    (async () => {
      const c = await L.ctx(b),
        p = await c.newPage();
      await c.route('**/dict-cloud.js*', (r) => r.abort());
      await p.addInitScript(() => localStorage.setItem('menu_dict_login', ''));
      await p.goto(U);
      t('скрипт входа не загрузился: об этом сказано', /Обновите страницу/.test(await p.innerText('.gt-err')) && (await p.isDisabled('#gate .btn:not(.alt)')), await p.innerText('.gt-err'));
      await c.close();
    })(),
  ]);
  await b.close();
  t.done();
})().catch(t.done);
