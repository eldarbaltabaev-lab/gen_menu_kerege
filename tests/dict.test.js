/* Правила словаря (dict-core.js) на вымышленных блюдах. Запуск: node tests/dict.test.js */
'use strict';
const assert = require('assert'), C = require('../dict-core.js');
const store = () => { const m = {}; return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; };
let n = 0; const t = (name, fn) => { fn(); n++; console.log('  ✓ ' + name); };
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
t('перевод из файла заполняет пустое и не меняет готовое', () => {
  const d = C.create(store()); d.set('Компот', 'en', 'Compote', { s: 'h', o: 'hand' });
  assert.equal(d.absorb(file('компот', 'Компот', 'Fish soup')), 1);
  assert.equal(d.value('Компот', 'en'), 'Compote'); assert.equal(d.cell('Компот', 'kk').s, 'n'); assert.equal(d.size(), 1);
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
  assert.equal(r.ok, 3); assert.equal(r.fixed.length, 1); assert.equal(d.pending().length, 0);
  assert.deepEqual(d.cell('Компот', 'en'), { v: 'Fruit compote', s: 'a', o: 'file', was: 'Fish soup', why: 'другое блюдо' });
});
t('ИИ промолчал или ответил ерунду: остаётся непроверенным', () => {
  const d = C.create(store()); d.absorb([...file('Компот', '', 'Fish soup'), ...file('Гречка', 'Қарақұмық', ''), ...file('Чай', '', 'Tea')]);
  const q = d.ask(d.pending()), by = (ru) => q.find((x) => x.q.ru === ru).q.n;
  const r = d.answer(q, [{ n: by('Компот'), en: 'Компот' }, { n: by('Гречка'), kk: 'Х'.repeat(500) }, null, 'мусор']);
  assert.equal(r.left, 3); assert.equal(r.fixed.length, 0); assert.equal(d.pending().length, 3); assert.equal(d.value('Компот', 'en'), 'Fish soup');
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
  const d = C.create(store()); d.absorb(file('Гречка', '', 'Buckwheat'));
  assert.equal(d.fill([{ ru: 'Гречка', lang: 'kk', v: 'Қарақұмық', o: 'ai' }, { ru: 'Гречка', lang: 'en', v: 'Другое', o: 'ai' }]), 1); assert.equal(d.value('Гречка', 'en'), 'Buckwheat');
});
t('пустые, лишние и похожие находятся', () => {
  const d = C.create(store()); d.absorb([...file('Чай', 'Шәй', 'Tea'), ...file('Кофе', '', 'Coffee'), ...file('Котлета куриная', 'Тауық котлеті', 'Chicken cutlet'), ...file('Котлета курнная', '', 'Cutlet'), ...file('Кефир жирный 1%', '', 'Kefir 1%'), ...file('Кефир жирный 2%', '', 'Kefir 2%')]);
  d.set('Чай', 'kk', ''); d.set('Чай', 'en', ''); const i = d.issues();
  assert.deepEqual(i.junk, [C.keyOf('Чай')]); assert(i.empty.includes(C.keyOf('Кофе'))); assert.equal(i.twins.length, 1);
});
t('удаление, возврат и вторая вкладка', () => {
  const s = store(), a = C.create(s), b = C.create(s); a.absorb([...file('Чай', 'Шәй', 'Tea'), ...file('Кофе', 'Кофе', 'Coffee')]);
  b.set('Плов', 'kk', 'Палау', { s: 'h', o: 'hand' }); a.set('Сок', 'en', 'Juice', { s: 'h', o: 'hand' }); a.reload(); assert.equal(a.size(), 4);
  assert.equal(a.remove([C.keyOf('Чай'), C.keyOf('Кофе')]), 2); assert.equal(a.size(), 2); assert.equal(a.trash(), 2); assert.equal(a.undo(), 2); assert.equal(a.size(), 4); assert.equal(a.trash(), 0);
});
t('память браузера заполнена: словарь честно говорит, что не сохранился', () => {
  const s = store(), d = C.create(s); s.setItem = () => { throw new Error('quota'); }; d.absorb(file('Чай', 'Шәй', 'Tea')); assert.equal(d.saved(), false); assert.equal(d.value('Чай', 'en'), 'Tea');
  d.absorb(file('Сок', '', 'Juice')); assert.equal(d.size(), 2);
});
console.log('словарь: пройдено проверок ' + n);
