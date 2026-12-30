/* Вход разработчика по коду с телефона. Запуск: node tests/cloud/run.js code */
const P = require('./pc.js'),
  N = require('./net.js'),
  { F, code } = require('./mfa.js'),
  jsQR = require('jsqr'),
  fs = require('fs'),
  cp = require('child_process');
const t = require('../../../eldarbaltabaev-lab.github.io/tests/lib.js').score('вход по коду'),
  zz = (n) => new Promise((r) => setTimeout(r, n));
(async () => {
  const W = await P.boot(),
    one = await P.pc(W, { key: false }),
    d = one.p,
    err = () => d.textContent('#devPanel .dc-err').catch(() => ''),
    calm = () => d.waitForFunction(() => !/Проверяю/.test(document.querySelector('#devPanel').innerText)),
    tab = async (p = d) => {
      await p.waitForSelector('#devBtn');
      await p.click('#devBtn');
      await p.click('[data-tab=phone]');
    };
  const pics = async (n) => {
    for (const [st, th, w] of [
      ['strict', 'light', 1280],
      ['aurora', 'dark', 1280],
      ['sea', 'light', 390],
    ]) {
      await d.setViewportSize({ width: w, height: 820 });
      await d.evaluate(
        ([s, t]) => {
          document.documentElement.dataset.s = s;
          document.documentElement.dataset.theme = t;
        },
        [st, th],
      );
      await zz(150);
      const over = await d.evaluate(
        () =>
          document.documentElement.scrollWidth > innerWidth ||
          [...document.querySelectorAll('#devPanel .modal-body')].some((e) => e.scrollWidth > e.clientWidth + 1),
      );
      if (over) t(n + ' шире экрана: ' + st + w, false);
    }
    await d.setViewportSize({ width: 1280, height: 820 });
  };
  await d.login('dev', 'pass-dev', '');
  await d.state('on');
  await tab();
  t('пароля пока хватает, вкладка говорит об этом', /Телефон не подключён/.test(await d.innerText('.dv-body')));
  await d.fill('#dvPhone [name=pass]', 'не тот');
  await d.keyboard.press('Enter');
  await zz(100);
  await calm();
  t('чужой человек за компьютером: без пароля телефон не подключить', /Неверный пароль/.test(await err()), await err());
  await d.fill('#dvPhone [name=pass]', 'pass-dev');
  await d.keyboard.press('Enter');
  await d.waitForSelector('.dv-steps');
  t(
    'коды в Firebase не включены: показаны шаги и команда',
    /ещё не включены/.test(await err()) && /dev@example\.com/.test(await d.innerText('.dv-steps pre')),
    await err(),
  );
  await pics('setup');
  // команда для Cloud Shell: настоящий bash, вместо Google — заглушки
  const cmd = await d.evaluate(() => document.querySelector('.dv-steps pre').textContent),
    box = N.TMP + '/sh';
  fs.mkdirSync(box, { recursive: true });
  fs.writeFileSync(box + '/gcloud', '#!/bin/bash\necho TOKEN\n', { mode: 0o755 });
  fs.writeFileSync(box + '/log', '');
  const curl = (okk) =>
    fs.writeFileSync(
      box + '/curl',
      `#!/bin/bash\nprintf '%s\\n' "$*" >> ${box}/log\ncase "$*" in *config*) echo '${okk ? '{ "mfa": { "providerConfigs": [ { "state": "ENABLED", "totpProviderConfig": { "adjacentIntervals": 1 } } ] } }' : '{ "error": { "code": 400, "message": "нужен Identity Platform" } }'}';; *lookup*) echo '{ "kind": "x", "users": [ { "localId": "UID1", "email": "x" } ] }';; *update*) echo '{ "localId": "UID1" }';; esac\n`,
      { mode: 0o755 },
    );
  const sh = () =>
    cp.spawnSync('bash', ['-i'], { input: cmd + '\nexit\n', env: { PATH: box + ':/usr/bin:/bin', HOME: box, PS1: '' }, encoding: 'utf8' }).stdout;
  curl(true);
  const o1 = sh(),
    log = fs
      .readFileSync(box + '/log', 'utf8')
      .trim()
      .split('\n');
  const js = log.map((l) => JSON.parse(l.slice(l.indexOf(' -d ') + 4)));
  t(
    'команда: включает коды, находит разработчика и отмечает почту',
    /ГОТОВО/.test(o1) &&
      log.length === 3 &&
      js[0].mfa.providerConfigs[0].state === 'ENABLED' &&
      js[1].email[0] === 'dev@example.com' &&
      js[2].localId === 'UID1' &&
      js[2].emailVerified === true &&
      /updateMask=mfa/.test(log[0]) &&
      /gen-menu\/accounts:update/.test(log[2]),
    [o1, log],
  );
  curl(false);
  const o2 = sh();
  t('не обновили до Identity Platform: команда говорит, что не вышло', /НЕ ПОЛУЧИЛОСЬ/.test(o2) && !/\nГОТОВО/.test(o2), o2);
  F.on = true;
  await d.fill('#dvPhone [name=pass]', 'pass-dev');
  await d.keyboard.press('Enter');
  await zz(100);
  await calm();
  t('почта не отмечена проверенной: шаги остаются', await d.isVisible('.dv-steps'));
  F.verified.add('dev@example.com');
  await d.fill('#dvPhone [name=pass]', 'pass-dev');
  await d.keyboard.press('Enter');
  await d.waitForSelector('.dv-pair svg');
  const key = await d.textContent('.dv-pair code');
  await pics('pair');
  const png = (await d.locator('.dv-qr').screenshot()).toString('base64'),
    px = await d.evaluate(async (b) => {
      const i = new Image();
      i.src = 'data:image/png;base64,' + b;
      await i.decode();
      const c = document.createElement('canvas');
      c.width = i.width;
      c.height = i.height;
      const x = c.getContext('2d');
      x.drawImage(i, 0, 0);
      return { w: i.width, h: i.height, d: [...x.getImageData(0, 0, i.width, i.height).data] };
    }, png);
  const qr = (jsQR.default || jsQR)(Uint8ClampedArray.from(px.d), px.w, px.h);
  t(
    'QR-код читается и содержит тот же ключ',
    qr && qr.data === `otpauth://totp/Gen-Menu:dev%40example.com?secret=${key}&issuer=Gen-Menu&algorithm=SHA1&digits=6`,
    qr && qr.data,
  );
  await d.fill('#dvPair [name=code]', '000000');
  await d.keyboard.press('Enter');
  await zz(100);
  await calm();
  t('неверный код: сказано, картинка осталась', /Неверный код/.test(await err()) && (await d.textContent('.dv-pair code')) === key, await err());
  await d.fill('#dvPair [name=code]', '123');
  await d.keyboard.press('Enter');
  t('три цифры не отправляются', /из 6 цифр/.test(await err()));
  await d.fill('#dvPair [name=code]', code(key).replace(/(...)/, '$1 '));
  await d.keyboard.press('Enter');
  await d.waitForSelector('.dv-ok');
  t('верный код (с пробелом): телефон подключён', /Телефон подключён \d\d\.\d\d\.\d{4}/.test(await d.innerText('.dv-body')), await d.innerText('.dv-body'));
  await pics('on');
  t(
    'ключа не осталось ни на странице, ни в браузере',
    !(await d.evaluate((k) => document.documentElement.outerHTML.includes(k) || JSON.stringify({ ...localStorage, ...sessionStorage }).includes(k), key)),
  );
  await d.reload();
  await d.state('on');
  t('обновил страницу: код не спрашивают', !(await d.gated()));

  // вход на новом компьютере
  const two = await P.pc(W, { key: false }),
    n = two.p,
    put = async (p, e, w) => {
      await p.fill('#gate [name=email]', e);
      await p.fill('#gate [name=pass]', w);
      await p.click('#gate .btn');
    };
  await put(n, 'dev@example.com', 'не тот');
  await n.waitForFunction(() => document.querySelector('.gt-err').textContent);
  t('неверный пароль: до кода не доходит', /Неверная почта/.test(await n.err()) && !(await n.isVisible('#gate [name=code]')));
  await put(n, 'dev@example.com', 'pass-dev');
  await n.waitForSelector('#gate [name=code]', { state: 'visible' });
  await zz(600);
  t(
    'верный пароль без кода: сайт закрыт, входа на сервере нет',
    (await n.gated()) &&
      !(await n.isVisible('#gate [name=pass]')) &&
      !(await n.isVisible('nav.dock')) &&
      (await n.evaluate(() => !localStorage.getItem('menu_dict_login') && dictCloud.role() !== 'dev' && document.activeElement.name === 'code')),
    await n.err(),
  );
  t('поле пароля очищено', (await n.inputValue('#gate [name=pass]')) === '');
  await n.fill('#gate [name=code]', '12');
  await n.keyboard.press('Enter');
  t('две цифры не отправляются', /6 цифр/.test(await n.err()));
  await n.fill('#gate [name=code]', '000000');
  await n.keyboard.press('Enter');
  await n.waitForFunction(() => /Неверный код/.test(document.querySelector('.gt-err').textContent));
  t(
    'неверный код: не пускает, поле очищено, можно ввести снова',
    (await n.gated()) && (await n.inputValue('#gate [name=code]')) === '' && (await n.textContent('#gate .btn')) === 'Подтвердить',
  );
  await n.click('.gt-back');
  t(
    '«Назад»: снова почта и пароль',
    (await n.isVisible('#gate [name=pass]')) && !(await n.isVisible('#gate [name=code]')) && !(await n.evaluate(() => localStorage.getItem('menu_who_ask'))),
  );
  await put(n, 'dev@example.com', 'pass-dev');
  await n.waitForSelector('#gate [name=code]', { state: 'visible' });
  F.old = true;
  await n.fill('#gate [name=code]', code(key));
  await n.keyboard.press('Enter');
  await n.waitForFunction(() => /Время вышло/.test(document.querySelector('.gt-err').textContent));
  t('долго думал: сказано, вернулся к паролю', await n.isVisible('#gate [name=pass]'));
  F.old = false;
  await put(n, 'dev@example.com', 'pass-dev');
  await n.waitForSelector('#gate [name=code]', { state: 'visible' });
  let hold = true;
  await two.c.route(/mfaSignIn/, async (r) => {
    while (hold) await zz(100);
    await r.continue().catch(() => 0);
  });
  const t0 = Date.now();
  await n.fill('#gate [name=code]', code(key));
  await n.keyboard.press('Enter');
  await n.waitForSelector('.gt-skip', { state: 'visible', timeout: 11000 });
  t('сервер молчит на коде: через 8 секунд можно продолжить без него', Date.now() - t0 > 6000);
  hold = false;
  await n.state('on');
  await n.waitForSelector('#devBtn');
  t(
    'верный код: вошёл, это разработчик, имя не спросили',
    !(await n.gated()) && (await n.evaluate(() => dictCloud.role())) === 'dev' && !(await n.isVisible('#dcName')),
  );
  await n.click('#outBtn');
  await n.gate();
  t(
    'вышел: снова почта и пароль, а не код',
    (await n.isVisible('#gate [name=pass]')) && !(await n.isVisible('#gate [name=code]')) && /Вход в систему/.test(await n.innerText('#gate')),
  );
  await n.login('two');
  await n.state('on');
  t('сотрудника код не спрашивают', !(await n.isVisible('#devBtn')) && (await n.isVisible('#whoBtn')));

  // отключение
  d.removeAllListeners('dialog');
  one.c.removeAllListeners('page');
  d.on('dialog', (x) => x.accept().catch(() => 0));
  const off = async (pw, c) => {
    await d.fill('#dvOff [name=pass]', pw);
    await d.fill('#dvOff [name=code]', c);
    await d.keyboard.press('Enter');
    await zz(150);
    await calm().catch(() => 0);
  };
  await tab();
  await off('не тот', code(key));
  t('отключить без пароля нельзя', /Неверный пароль/.test(await err()) && F.enrolled.size === 1, await err());
  await off('pass-dev', '000000');
  t('отключить без телефона нельзя', /Неверный код/.test(await err()) && F.enrolled.size === 1, await err());
  await off('pass-dev', code(key));
  await d.waitForSelector('#dvPhone');
  t('пароль и код: отключён, остался в системе', F.enrolled.size === 0 && !(await d.gated()));
  await d.fill('#dvPhone [name=pass]', 'pass-dev');
  await d.keyboard.press('Enter');
  await d.waitForSelector('.dv-pair code');
  const k2 = await d.textContent('.dv-pair code');
  t('новое подключение: ключ другой', k2 !== key);
  await d.fill('#dvPair [name=code]', code(k2));
  await d.keyboard.press('Enter');
  await d.waitForSelector('.dv-ok');
  F.kick = true;
  await off('pass-dev', code(k2));
  await d.gate();
  t('Firebase завершил вход после отключения: причина в окне входа', /Телефон отключён/.test(await d.err()), await d.err());
  t('ошибок страницы нет', ![...one.c.er, ...two.c.er].length, [one.c.er, two.c.er]);
  t.done();
})().catch(t.done);
