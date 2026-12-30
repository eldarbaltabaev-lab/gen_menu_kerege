/* Правила базы напрямую, без сайта: что может сотрудник, чужой и разработчик. Запуск: node tests/cloud/run.js rules */
const N = require('./net.js');
const t = require('../../../eldarbaltabaev-lab.github.io/tests/lib.js').score('правила доступа');
(async () => {
  await N.fresh();
  const B = 'http://127.0.0.1:' + N.FS + '/v1/projects/gen-menu/databases/(default)/documents/',
    tok = {};
  for (const e of ['one', 'dev', 'stranger'])
    tok[e] =
      'Bearer ' +
      (
        await (
          await fetch('http://127.0.0.1:' + N.AUTH + '/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=x', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ email: e + '@example.com', password: 'pass-' + e, returnSecureToken: true }),
          })
        ).json()
      ).idToken;
  tok.owner = 'Bearer owner';
  const doc = (o) => JSON.stringify({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { stringValue: v }])) }),
    h = (w) => ({ 'content-type': 'application/json', ...(tok[w] ? { authorization: tok[w] } : {}) });
  const go = async (w, m, p, o) => {
    const r = await fetch(B + p, { method: m, headers: h(w), body: o && doc(o) });
    return r.status === 403 ? 'нет' : r.status < 300 || r.status === 404 ? 'да' : 'код ' + r.status;
  };
  const T = async (name, want, w, m, p, o) => {
    const g = await go(w, m, p, o);
    t(name, g === want, g);
  };
  const one = 'one@example.com',
    dv = 'dev@example.com';
  for (const c of ['menus', 'fails', 'edits', 'usage', 'copies', 'parts', 'set', 'dict']) await go('owner', 'PATCH', c + '/old', { by: one, v: '1' });
  for (const w of ['никто', 'stranger'])
    for (const c of ['dict', 'set', 'menus', 'fails', 'edits', 'usage', 'copies', 'parts', 'dev', 'canary', 'другое']) {
      await T(w + ' читает ' + c, 'нет', w, 'GET', c + '/old');
      await T(w + ' список ' + c, 'нет', w, 'GET', c);
      await T(w + ' пишет ' + c, 'нет', w, 'PATCH', c + '/n', { by: one });
      await T(w + ' удаляет ' + c, 'нет', w, 'DELETE', c + '/old');
    }
  for (const c of ['menus', 'fails', 'edits', 'usage']) {
    await T('сотрудник читает ' + c, 'нет', 'one', 'GET', c + '/old');
    await T('сотрудник список ' + c, 'нет', 'one', 'GET', c);
    await T('сотрудник удаляет ' + c, 'нет', 'one', 'DELETE', c + '/old');
    await T('сотрудник добавляет ' + c, 'да', 'one', 'PATCH', c + '/a', { by: one, v: '1' });
    await T('сотрудник пишет от чужого имени ' + c, 'нет', 'one', 'PATCH', c + '/b', { by: dv, v: '1' });
  }
  for (const c of ['menus', 'fails', 'edits']) await T('сотрудник меняет запись ' + c, 'нет', 'one', 'PATCH', c + '/old', { by: one, v: '2' });
  for (const c of ['menus', 'fails']) await T('повторная отправка той же записи ' + c, 'да', 'one', 'PATCH', c + '/a', { by: one, v: '1' });
  await T('сотрудник читает настройки', 'да', 'one', 'GET', 'set/old');
  await T('сотрудник меняет ключ', 'нет', 'one', 'PATCH', 'set/ai', { by: one, key: 'x' });
  await T('сотрудник меняет копию', 'нет', 'one', 'PATCH', 'copies/old', { by: one, v: '9' });
  await T('сотрудник портит часть копии', 'нет', 'one', 'PATCH', 'parts/old', { v: '9' });
  await T('сотрудник удаляет копию', 'нет', 'one', 'DELETE', 'copies/old');
  await T('сотрудник: я разработчик?', 'нет', 'one', 'GET', 'dev/me');
  await T('сотрудник пишет dev', 'нет', 'one', 'PATCH', 'dev/me', { by: one });
  await T('сотрудник правит словарь', 'да', 'one', 'PATCH', 'dict/n', { ru: 'x' });
  await T('сотрудник удаляет блюдо', 'да', 'one', 'DELETE', 'dict/n');
  for (const c of ['dict', 'set', 'menus', 'fails', 'edits', 'usage', 'copies', 'parts']) {
    await T('разработчик список ' + c, 'да', 'dev', 'GET', c);
    await T('разработчик удаляет ' + c, 'да', 'dev', 'DELETE', c + '/old');
  }
  await T('разработчик: dev', 'да', 'dev', 'GET', 'dev/me');
  await T('разработчик меняет настройки', 'да', 'dev', 'PATCH', 'set/ai', { by: dv });
  await T('canary закрыт и для разработчика', 'нет', 'dev', 'GET', 'canary/x');
  t.done();
})().catch(t.done);
