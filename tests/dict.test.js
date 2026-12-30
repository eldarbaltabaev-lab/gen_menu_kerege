/* Правила словаря (dict-core.js) на вымышленных блюдах. Запуск: node tests/dict.test.js */
'use strict';
const assert = require('assert'), C = require('../dict-core.js');
const store = () => { const m = {}; return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; };
let n = 0; const t = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };
/* загрузили файл, и ИИ всё подтвердил: только так новое попадает в словарь */
const known = (d, rows) => { const n = d.absorb(rows), q = d.ask(d.pending()); d.answer(q, q.map((x) => ({ n: x.q.n, kk: 'ok', en: 'ok' }))); return n; };
const file = (ru, kk, en) => [kk && { ru, lang: 'kk', v: kk }, en && { ru, lang: 'en', v: en }].filter(Boolean);

t('повторы: регистр, ё, точка, порядок слов, латинская буква', () => {
  for (const [a, b] of [['Плов с говядиной', ' плов  С говядиной.'], ['Рыба запечённая', 'рыба запеченная'], ['Каша рисовая', 'Рисовая каша'], ['Суп «Рассольник»', 'Суп Рассольник'], ['Омлет', 'Oмлeт']]) assert.equal(C.keyOf(a), C.keyOf(b), a + ' / ' + b);
  for (const [a, b] of [['Кефир 1%', 'Кефир 2%'], ['Рис с курицей', 'Курица с рисом'], ['Чай', 'Чай с молоком'], ['Кефир 2,5%', 'Кефир 25%']]) assert.notEqual(C.keyOf(a), C.keyOf(b), a + ' / ' + b);
});
t('в словарь не попадает не блюдо и не перевод', () => {
  const d = C.create(store());
  assert.equal(d.absorb([...file('250 г', 'А', 'B'), ...file('—', 'Б', 'C'), ...file('Борщ', '', 'Борщ'), ...file('Гречка', 'Buckwheat', '')]), 0);
  assert.equal(d.size(), 0);
});
t('новое из файла ждёт проверки, готовое в словаре не меняется', () => {
  const d = C.create(store()); d.set('Компот', 'en', 'Compote', { s: 'h', o: 'hand' });
  assert.equal(d.absorb(file('компот', 'Компот', 'Fish soup')), 1);
  assert.equal(d.value('Компот', 'en'), 'Compote'); assert.equal(d.cell('Компот', 'kk').s, 'n'); assert.equal(d.size(), 1);
  assert.equal(d.absorb(file('Плов', 'Палау', 'Pilaf')), 1); assert.equal(d.size(), 1); assert(!d.has('Плов')); assert.equal(d.waiting(), 2); assert.equal(d.value('Плов', 'en'), 'Pilaf'); assert.equal(d.list()[0].kk, undefined);
  assert.equal(d.absorb(file('Плов', 'Палау', 'Pilau')), 1); assert.equal(d.value('Плов', 'en'), 'Pilau'); assert.equal(d.absorb(file('Плов', 'Палау', 'Pilau')), 0);
});
t('«перевода нет»: пусто, русский в английском, повтор русского из файла', () => {
  assert(C.missing('en', { v: 'Борщ', s: 'n', o: 'file' }, 'Борщ')); assert(C.missing('kk', { v: '' }, 'Борщ')); assert(C.missing('kk', { v: 'Борщ', s: 'n', o: 'file' }, 'Борщ'));
  assert(!C.missing('kk', { v: 'Борщ', s: 'a', o: 'file' }, 'Борщ')); assert(!C.missing('kk', { v: 'Борщ', s: 'n', o: 'ai' }, 'Борщ')); assert(!C.missing('en', { v: 'Borscht', s: 'n', o: 'file' }, 'Борщ'));
});
t('ИИ: верное отмечено, ошибка исправлена, прежнее сохранено', () => {
  const d = C.create(store()); d.absorb([...file('Компот', 'Компот', 'Fish soup'), ...file('Гречка', 'Қарақұмық', 'Buckwheat')]);
  const q = d.ask(d.pending()); assert.equal(q.length, 2);
  const by = (ru) => q.find((x) => x.q.ru === ru).q.n;
  const r = d.answer(q, [{ n: by('Компот'), kk: 'ok', en: 'Fruit compote', why: 'другое блюдо' }, { n: by('Гречка'), kk: 'OK', en: 'ok.' }]);
  assert.equal(r.ok, 3); assert.equal(r.added, 2); assert.equal(d.size(), 2); assert.equal(d.waiting(), 0); assert.equal(r.fixed.length, 1); assert.equal(d.pending().length, 0);
  assert.deepEqual(d.cell('Компот', 'en'), { v: 'Fruit compote', s: 'a', o: 'file', was: 'Fish soup', why: 'другое блюдо' });
});
t('ИИ промолчал или ответил ерунду: остаётся непроверенным', () => {
  const d = C.create(store()); d.absorb([...file('Компот', '', 'Fish soup'), ...file('Гречка', 'Қарақұмық', ''), ...file('Чай', '', 'Tea')]);
  const q = d.ask(d.pending()), by = (ru) => q.find((x) => x.q.ru === ru).q.n;
  const r = d.answer(q, [{ n: by('Компот'), en: 'Компот' }, { n: by('Гречка'), kk: 'Х'.repeat(500) }, null, 'мусор']);
  assert.equal(r.left, 3); assert.equal(d.size(), 0); assert.equal(d.waiting(), 3); assert.equal(r.fixed.length, 0); assert.equal(d.pending().length, 3); assert.equal(d.value('Компот', 'en'), 'Fish soup');
  assert.equal(d.answer(q, { error: 1 }).left, 3);
});
t('ИИ не трогает проверенное вами и правку, сделанную во время проверки', () => {
  const d = C.create(store()); d.set('Плов', 'kk', 'Палау', { s: 'h', o: 'hand' }); d.absorb(file('Чай', 'Шәй', ''));
  assert.equal(d.pending().length, 1);
  let q = d.ask(d.pending()); d.set('Чай', 'kk', 'Қара шай', { s: 'h', o: 'hand' }); d.answer(q, [{ n: 1, kk: 'Шай' }]); assert.equal(d.value('Чай', 'kk'), 'Қара шай');
  q = d.ask(d.list().map((e) => e.k), true); const x = q.find((i) => i.q.ru === 'Плов');
  assert.equal(d.answer([x], [{ n: x.q.n, kk: 'Еттен палау', why: 'точнее' }]).hints, 1);
  assert.equal(d.value('Плов', 'kk'), 'Палау'); d.takeHint(x.k, 'kk', true); assert.equal(d.value('Плов', 'kk'), 'Еттен палау'); assert.equal(d.cell('Плов', 'kk').s, 'h');
});
t('новый перевод ставится только туда, где его нет', () => {
  const d = C.create(store()); known(d, file('Гречка', '', 'Buckwheat'));
  assert.equal(d.fill([{ ru: 'Гречка', lang: 'kk', v: 'Қарақұмық', o: 'ai' }, { ru: 'Гречка', lang: 'en', v: 'Другое', o: 'ai' }]), 1); assert.equal(d.value('Гречка', 'en'), 'Buckwheat');
  assert.equal(d.list()[0].kk, undefined); assert(d.holds('гречка', 'kk'));
});
t('пустые, лишние и похожие находятся', () => {
  const d = C.create(store()); known(d, [...file('Чай', 'Шәй', 'Tea'), ...file('Кофе', '', 'Coffee'), ...file('Котлета куриная', 'Тауық котлеті', 'Chicken cutlet'), ...file('Котлета курнная', '', 'Cutlet'), ...file('Кефир жирный 1%', '', 'Kefir 1%'), ...file('Кефир жирный 2%', '', 'Kefir 2%')]);
  d.set('Чай', 'kk', ''); d.set('Чай', 'en', ''); const i = d.issues();
  assert.deepEqual(i.junk, [C.keyOf('Чай')]); assert(i.empty.includes(C.keyOf('Кофе'))); assert.equal(i.twins.length, 1);
});
t('удаление, возврат и вторая вкладка', () => {
  const s = store(), a = C.create(s), b = C.create(s); known(a, [...file('Чай', 'Шәй', 'Tea'), ...file('Кофе', 'Кофе', 'Coffee')]);
  b.set('Плов', 'kk', 'Палау', { s: 'h', o: 'hand' }); a.set('Сок', 'en', 'Juice', { s: 'h', o: 'hand' }); a.reload(); assert.equal(a.size(), 4);
  assert.equal(a.remove([C.keyOf('Чай'), C.keyOf('Кофе')]), 2); assert.equal(a.size(), 2); assert.equal(a.trash(), 2); assert.equal(a.undo(), 2); assert.equal(a.size(), 4); assert.equal(a.trash(), 0);
});
t('память браузера заполнена: словарь честно говорит, что не сохранился', () => {
  const s = store(), d = C.create(s); s.setItem = () => { throw new Error('quota'); }; d.absorb(file('Чай', 'Шәй', 'Tea')); assert.equal(d.saved(), false); assert.equal(d.value('Чай', 'en'), 'Tea');
  d.absorb(file('Сок', '', 'Juice')); assert.equal(d.waiting(), 2);
});

/* ---------- опечатки в русских названиях ---------- */
t('опечатка: исправление принимается, другое блюдо — нет', () => {
  for (const [a, b] of [['Суп горохвый', 'Суп гороховый'], ['Гречька отварнная', 'Гречка отварная'], ['Сок яблочынй', 'Сок яблочный'], ['Борщь', 'Борщ'], ['Беф строганов', 'Бефстроганов'], ['Котлета курная 100 г', 'Котлета куриная 100 г']]) assert(C.slip(a, b), a);
  for (const [a, b] of [['Суп гороховый', 'Гороховый суп'], ['Чай', 'Сок'], ['Рис', 'Плов'], ['Кефир 1%', 'Кефир 2%'], ['Рыба жареная', 'Мясо жареное'], ['Компот', ''], ['Компот', 'Compote'], ['Суп гороховый', 'Суп гороховый с копчёностями']]) assert(!C.slip(a, b), a + ' / ' + b);
});
t('опечатка: верный вариант из словаря, в следующий раз сразу', () => {
  const d = C.create(store()); d.set('Суп гороховый', 'kk', 'Бұршақ сорпасы', { s: 'h', o: 'hand' }); d.set('Суп гороховый', 'en', 'Pea soup', { s: 'h', o: 'hand' });
  d.absorb(file('Горохвый суп', 'Бұршақ', 'Peas')); const r = d.answer(d.ask(d.pending()), [{ n: 1, kk: 'ok', en: 'ok', ru: 'Гороховый суп' }]);
  assert.deepEqual(r.names.map((x) => [x.was, x.to]), [['Горохвый суп', 'Суп гороховый']]); assert.equal(r.added, 0); assert.equal(d.size(), 1); assert.equal(d.waiting(), 0);
  assert.equal(d.right('горохвый  суп'), 'Суп гороховый'); assert.equal(d.right('Гороховый суп'), 'Гороховый суп'); assert.equal(d.value(d.right('Горохвый суп'), 'en'), 'Pea soup');
  d.absorb(file('Суп горховый', '', 'Pea')); d.answer(d.ask(d.pending()), [{ n: 1, en: 'ok', ru: 'Суп гороховый' }]); assert.equal(d.right('Суп горховый'), 'Суп гороховый'); assert.equal(d.typos().length, 2); assert.equal(d.size(), 1);
});
t('опечатка: блюда ещё нет в словаре — записывается под верным названием', () => {
  const d = C.create(store()); d.absorb(file('Винигрет', 'Винегрет', 'Vinegret')); const r = d.answer(d.ask(d.pending()), [{ n: 1, kk: 'ok', en: 'Beetroot salad', why: 'непонятно', ru: 'Винегрет' }]);
  assert.equal(r.added, 1); assert(d.has('Винегрет') && !d.has('Винигрет')); assert.equal(d.cell('Винегрет', 'en').was, 'Vinegret'); assert.equal(r.fixed[0].ru, 'Винегрет');
});
t('опечатка в самом словаре исправляется, лучше проверенный перевод остаётся', () => {
  const d = C.create(store()); known(d, file('Расольник', 'Рассольник', 'Rassolnik')); d.set('Рассольник', 'en', 'Pickle soup', { s: 'h', o: 'hand' });
  assert.equal(d.fixNames([{ k: C.keyOf('Расольник'), ru: 'Рассольник' }, { k: 'нет такого', ru: 'Чай' }]).length, 1);
  assert.equal(d.size(), 1); assert.deepEqual([d.value('Рассольник', 'kk'), d.value('Рассольник', 'en')], ['Рассольник', 'Pickle soup']);
});
t('опечатка: «Вернуть» запоминается, ИИ больше не исправляет', () => {
  const d = C.create(store()); known(d, file('Суп пити', 'Пити', 'Piti')); d.fixNames([{ k: C.keyOf('Суп пити'), ru: 'Суп питы' }]); assert.equal(d.right('Суп пити'), 'Суп питы');
  d.keepName('Суп пити'); assert.equal(d.right('Суп пити'), 'Суп пити'); assert.equal(d.value('Суп пити', 'en'), 'Piti'); assert.equal(d.typos().length, 0);
  assert.equal(d.fixNames([{ k: C.keyOf('Суп пити'), ru: 'Суп питы' }]).length, 0);
});
t('опечатка: два исправления по кругу не зацикливают сайт', () => {
  const d = C.create(store()), k = (x) => C.keyOf(x), a = (was, to) => ({ was, to, at: 1, s: 'a' }); d.meetNames({ m: { [k('Борщ')]: a('Борщ', 'Борщь'), [k('Борщь')]: a('Борщь', 'Борщ'), мусор: 5, [k('Чай')]: a('Сок', 'Чай') } });
  assert.equal(d.right('Борщ'), 'Борщ'); assert.equal(d.right('Борщь'), 'Борщь'); assert.equal(d.right('Чай'), 'Чай');
});

/* ---------- общий словарь: сервер понарошку, отправка как в dict-cloud.js ---------- */
const copy = (x) => JSON.parse(JSON.stringify(x));
const pc = (server) => {
  const p = { d: C.create(store()), base: {} };
  p.meet = () => {
    const nm = p.d.meetNames(copy(server['~names'] || {})); if (nm.n || nm.done) { const x = server['~names'] = server['~names'] || { m: {} }; Object.assign(x.m, copy(nm.m)); if (nm.done) x.done = nm.done; }
    const cloud = {}; Object.keys(server).filter((k) => k !== '~names').forEach((k) => { cloud[k] = C.tidy(k, copy(server[k])); });
    const r = p.d.meet(cloud, p.base); p.base = r.base;
    for (const [k, e] of Object.entries(r.push)) {
      if (!e) { delete server[k]; delete p.base[k]; continue; }
      const x = server[k] = server[k] || {}; for (const f in e) { if (e[f] === null) delete x[f]; else x[f] = copy(e[f]); } p.base[k] = r.next[k];
    }
    r.names = nm.n; return r;
  };
  return p;
};
const hand = { s: 'h', o: 'hand' }, look = (d) => d.list().map((e) => [e.k, e.kk, e.en].map((x) => JSON.stringify(x && x.v ? [x.v, x.s] : x && x.length ? x : 0)).join()).sort().join('\n');
t('общий: первый отдаёт, второй получает, повторная сверка ничего не шлёт', () => {
  const s = {}, a = pc(s), b = pc(s); known(a.d, [...file('Чай', 'Шәй', 'Tea'), ...file('Кофе', 'Кофе', 'Coffee')]);
  assert.equal(a.meet().added, 2); assert.equal(b.meet().got, 2); for (const x of [a, b]) { const r = x.meet(); assert.deepEqual([r.push, r.got, r.gone], [{}, 0, 0]); }
});
t('общий: непроверенное не уходит на сервер, проверенное доходит', () => {
  const s = {}, a = pc(s), b = pc(s); a.d.set('Компот', 'en', 'Fruit compote', hand); a.meet(); b.d.absorb(file('Компот', 'Компот', 'Fish soup')); b.meet(); a.meet(); assert.equal(s[C.keyOf('Компот')].kk, undefined); assert.equal(a.d.value('Компот', 'kk'), '');
  const q = b.d.ask(b.d.pending()); assert.equal(q[0].q.en, undefined); b.d.answer(q, [{ n: 1, kk: 'ok' }]); b.meet(); a.meet();
  for (const x of [a, b]) { assert.equal(x.d.value('Компот', 'en'), 'Fruit compote'); assert.equal(x.d.value('Компот', 'kk'), 'Компот'); }
});
t('общий: правки двух языков одного блюда складываются', () => {
  const s = {}, a = pc(s), b = pc(s); known(a.d, file('Плов', 'Палау', 'Pilaf')); a.meet(); b.meet(); a.d.set('Плов', 'kk', 'Еттен палау', hand); b.d.set('Плов', 'en', 'Plov', hand); a.meet(); b.meet(); a.meet();
  for (const x of [a, b]) assert.deepEqual([x.d.value('Плов', 'kk'), x.d.value('Плов', 'en')], ['Еттен палау', 'Plov']);
});
t('общий: удаление доходит и возвращается, изменённое в это время не теряется', () => {
  const s = {}, a = pc(s), b = pc(s); known(a.d, [...file('Чай', 'Шәй', 'Tea'), ...file('Сок', 'Шырын', 'Juice')]); a.meet(); b.meet();
  a.d.remove([C.keyOf('Чай'), C.keyOf('Сок')]); b.d.set('Сок', 'en', 'Fresh juice', hand); a.meet(); const r = b.meet(); a.meet();
  assert.equal(r.gone, 1); assert.equal(b.d.trash(), 1); assert(!a.d.has('Чай') && !b.d.has('Чай')); assert.equal(a.d.value('Сок', 'en'), 'Fresh juice'); b.d.undo(); b.meet(); a.meet(); assert.equal(a.d.value('Чай', 'en'), 'Tea');
});
t('общий: очищенный перевод пропадает у всех', () => {
  const s = {}, a = pc(s), b = pc(s); known(a.d, file('Чай', 'Шәй', 'Tea')); a.meet(); b.meet(); b.d.set('Чай', 'en', ''); b.meet(); a.meet(); assert.equal(a.d.value('Чай', 'en'), ''); assert.equal(a.d.value('Чай', 'kk'), 'Шәй');
});
t('копия словаря: сравнение, замена и возврат удалённых', () => {
  const d = C.create(store()); known(d, [...file('Чай', 'Шәй', 'Tea'), ...file('Сок', 'Шырын', 'Juice'), ...file('Плов', 'Палау', 'Pilaf')]); const rows = copy(d.list());
  d.remove([C.keyOf('Чай')]); d.set('Сок', 'en', 'Wrong', hand); known(d, file('Борщ', 'Борщ', 'Borscht')); const r = d.compare(rows); assert.deepEqual([r.add, r.edit, r.del], [1, 1, 1]);
  d.replace(r.to); assert.equal(d.value('Сок', 'en'), 'Juice'); assert(d.has('Чай') && !d.has('Борщ')); assert.equal(d.trash(), 1); const z = d.compare(rows); assert.deepEqual([z.add, z.edit, z.del], [0, 0, 0]);
  assert.equal(d.bring([{ ru: 'Борщ', en: { v: 'Borscht', s: 'a', o: 'ai' } }, { ru: 'Чай', en: { v: 'x', s: 'n' } }, { ru: 5 }]), 1); assert.equal(d.value('Чай', 'en'), 'Tea');
});
t('общий: опечатка, исправленная на одном компьютере, исправлена на всех', () => {
  const s = {}, a = pc(s), b = pc(s); known(a.d, file('Суп горохвый', 'Бұршақ сорпасы', 'Pea soup')); a.meet(); b.meet(); assert(b.d.has('Суп горохвый'));
  a.d.fixNames([{ k: C.keyOf('Суп горохвый'), ru: 'Суп гороховый' }]); a.d.setNamesDone(); a.meet(); const r = b.meet(); a.meet();
  assert.equal(b.d.right('Суп горохвый'), 'Суп гороховый'); assert(b.d.namesDone() > 0); assert.equal(r.gone, 0); assert.equal(b.d.trash(), 0); for (const x of [a, b]) assert.deepEqual(x.d.list().map((e) => e.ru), ['Суп гороховый']);
  b.d.keepName('Суп горохвый'); b.meet(); a.meet(); for (const x of [a, b]) { assert.equal(x.d.right('Суп горохвый'), 'Суп горохвый'); assert.equal(x.d.size(), 2); } assert.equal(a.meet().names, 0);
});
t('общий: чужие и испорченные записи сервера не ломают словарь', () => {
  assert.equal(C.tidy('x', null), null); assert.equal(C.tidy('x', { ru: 5 }), null); assert.equal(C.tidy('другое', { ru: 'Чай' }), null);
  const e = C.tidy(C.keyOf('Чай'), { ru: 'Чай', at: 'вчера', kk: 'строка', en: { v: 'Tea', s: 'zzz', o: '<b>', why: 7, extra: 1 } }); assert.deepEqual(e, { ru: 'Чай', at: 0, en: { v: 'Tea', s: 'n', o: 'hand' } });
});
t('общий: 3 компьютера, 4000 случайных правок и сверок — у всех одно и то же', () => {
  let x = 7; const rnd = (m) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor(x / 65536) % m; };
  for (let g = 0; g < 8; g++) {
    const s = {}, P = [pc(s), pc(s), pc(s)], N = ['Чай', 'Сок', 'Плов', 'Борщ', 'Рагу овощное', 'Каша рисовая'];
    for (let i = 0; i < 500; i++) {
      const p = P[rnd(3)], ru = N[rnd(N.length)], l = ['kk', 'en'][rnd(2)], v = l === 'en' ? 'word' + rnd(50) : 'сөз' + rnd(50);
      [() => p.meet(), () => p.meet(), () => p.d.set(ru, l, v, hand), () => p.d.absorb([{ ru, lang: l, v }]), () => p.d.remove([C.keyOf(ru)]), () => p.d.undo(), () => p.d.set(ru, l, ''), () => p.d.approve(C.keyOf(ru)),
        () => { const q = p.d.ask(p.d.pending()); p.d.answer(q, q.map((z) => ({ n: z.q.n, kk: 'ok', en: 'fixed', ru: rnd(3) ? undefined : z.q.ru + 'а' }))); }, () => p.d.keepName(ru), () => p.d.fixNames([{ k: C.keyOf(ru), ru: ru + 'о' }])][rnd(11)]();
    }
    for (let i = 0; i < 3; i++) P.forEach((p) => p.meet());
    P.forEach((p) => { const r = p.meet(); assert.deepEqual([Object.keys(r.push).length, r.got, r.gone, r.names], [0, 0, 0, 0]); }); assert.equal(look(P[0].d), look(P[1].d)); assert.equal(look(P[1].d), look(P[2].d));
  }
});
console.log('словарь: пройдено проверок ' + n);
