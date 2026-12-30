// «компьютер»: отдельный браузерный профиль с настоящим SDK Firebase
const L = require('../../../eldarbaltabaev-lab.github.io/tests/lib.js'),
  A = require('../ai.js'),
  N = require('./net.js'),
  fs = require('fs'),
  { chromium } = require('playwright');
exports.boot = async () => {
  const port = await N.net(),
    s = await L.serve(L.NEW),
    b = await chromium.launch({
      proxy: { server: 'http://127.0.0.1:' + (await N.gate(port)), bypass: '127.0.0.1,localhost' },
      args: ['--ignore-certificate-errors'],
    });
  await N.fresh();
  return { s, b };
};
exports.pc = async ({ s, b }, o = {}) => {
  const sdk = [];
  const { c, p, log } = await A.open(b, s, {
    libs: true,
    ...o,
    ls: { menu_dict_login: '', ...(o.ls || {}) },
    ctx: { ...(o.ctx || {}), ignoreHTTPSErrors: true },
  });
  await c.unroute(/firestore\.googleapis|identitytoolkit|securetoken|firebaseio|translate\.googleapis|mymemory/);
  await c.unroute('https://www.gstatic.com/firebasejs/**');
  await c.route('https://www.gstatic.com/firebasejs/**', (r) => {
    const n = /firebase-(\w+)\.js/.exec(r.request().url())[1];
    sdk.push(n);
    return r.fulfill({
      contentType: 'text/javascript',
      headers: { 'access-control-allow-origin': '*' },
      body: fs.readFileSync(N.TMP + '/sdk/firebase-' + n + '.js'),
    });
  });
  for (const h of ['identitytoolkit', 'firestore', 'securetoken']) {
    const x = await p.evaluate(
      (h) =>
        fetch('https://' + h + '.googleapis.com/__emu')
          .then((r) => r.text())
          .catch((e) => 'нет: ' + e.message),
      h,
    );
    if (x !== 'эмулятор') {
      console.log('СТОП: ' + h + ' ведёт не в эмулятор:', x.slice(0, 120));
      process.exit(3);
    }
  }

  await c.addInitScript(() => {
    window.known = (r) => {
      const n = DICT.absorb(r),
        q = DICT.ask(DICT.pending());
      DICT.answer(
        q,
        q.map((x) => ({ n: x.q.n, kk: 'ok', en: 'ok' })),
      );
      return n;
    };
  });
  await p.reload();
  p.err = () => p.textContent('.gt-err');
  p.out = () => p.evaluate(() => document.querySelector('#outBtn').click());
  p.login = async (e, pw = 'pass-' + e, who = 'Имя ' + e) => {
    if (!(await p.isVisible('#gate')) && (await p.isVisible('#cloudNote button'))) await p.click('#cloudNote button');
    await p.waitForSelector('#gate', { state: 'visible', timeout: 9000 });
    await p.fill('#gate [name=email]', e + '@example.com');
    await p.fill('#gate [name=pass]', pw);
    await p.keyboard.press('Enter');
    await p.waitForFunction(
      () => document.querySelector('#dcName:not(.hide)') || document.querySelector('.gt-err').textContent || ['on', 'err'].includes(dictCloud.state()),
      null,
      { timeout: 15000 },
    );
    if (who && (await p.isVisible('#dcName'))) {
      await p.fill('#dcName [name=who]', who);
      await p.keyboard.press('Enter');
    }
  };
  p.gated = () => p.isVisible('#gate');
  p.gate = () => p.waitForSelector('#gate', { state: 'visible', timeout: 15000 });
  p.state = (s) => p.waitForFunction((s) => dictCloud.state() === s && !/Отправляю/.test(dictCloud.status()), s, { timeout: 15000 });
  p.has = (ru, re) =>
    p
      .waitForFunction(
        ([ru, re]) => {
          const e = DICT.list().find((x) => x.ru === ru);
          return re === null ? !e : e && new RegExp(re).test([e.kk && e.kk.v + ':' + e.kk.s, e.en && e.en.v + ':' + e.en.s].join(' / '));
        },
        [ru, re],
        { timeout: 12000 },
      )
      .then(
        () => true,
        () => false,
      );
  p.strip = () => p.evaluate(() => dictCloud.status());
  p.shut = () => p.evaluate(() => document.querySelector('#closeDict').click());
  p.edit = (ru, l, v) => p.evaluate(([ru, l, v]) => DICT.set(ru, l, v, { s: 'h', o: 'hand' }), [ru, l, v]);
  return { c, p, log, sdk };
};
