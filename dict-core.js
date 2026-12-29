/* =====================================================================
   dict-core.js — словарь переводов: хранение и правила (без кнопок и окон).
   Подключать ДО script.js. Проверка: node tests/dict.test.js

   Запись словаря:
     { ru: 'Компот', kk: {v, s, o, was, why, hint}, en: {…}, at }
       v    — перевод
       s    — отметка: 'n' не проверено, 'a' проверил ИИ, 'h' проверили вы
       o    — откуда взялся: 'file' файл меню, 'ai', 'google', 'hand' вручную
       was  — что было до исправления ИИ, why — почему исправил
       hint — предложение ИИ к переводу, который проверили вы (сам ИИ его не меняет)
   Хранится в браузере, ключ menu_dict_v2. Удалённое лежит 30 дней в menu_dict_trash.
   ===================================================================== */
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.DictCore = api; root.DICT = api.create(root.localStorage); }
})(typeof window === 'object' ? window : this, () => {
  'use strict';
  const KEY = 'menu_dict_v2', TRASH = 'menu_dict_trash', KEEP = 30 * 864e5, LANGS = ['kk', 'en'];
  const CYR = /[А-Яа-яЁёӘәІіҢңҒғҮүҰұҚқӨөҺһ]/;
  const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

  /* ---------- сравнение названий ----------
     Не мешают: регистр, «ё» и «е», лишние пробелы, кавычки и точки, порядок слов,
     латинская буква вместо такой же русской (частая беда файлов Excel). */
  const TWIN = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', i: 'і', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у' };
  function words(s) {
    const t = clean(s).normalize('NFC').toLowerCase().replace(/ё/g, 'е').match(/\d+(?:[.,]\d+)?%?|[a-zа-яәіңғүұқөһ]+/g) || [];
    return t.map((w) => (/[а-яәіңғүұқөһ]/.test(w) ? w.replace(/[a-z]/g, (c) => TWIN[c] || c) : w.replace(',', '.')));
  }
  const memo = new Map();
  function keyOf(ru) {
    let k = memo.get(ru);
    if (k === undefined) { k = words(ru).sort().join(' '); if (memo.size > 5000) memo.clear(); memo.set(ru, k); }
    return k;
  }
  const same = (a, b) => words(a).join(' ') === words(b).join(' ');       // переводы: порядок слов важен
  const isDish = (ru) => (clean(ru).match(/[А-Яа-яЁё]/g) || []).length >= 2;   // «—», «250 г», «Menu» — не блюда

  /* Перевода нет: пусто, русский текст в английском или казахское название целиком повторяет русское из файла.
     То, что проверили вы, под сомнение не ставится. */
  function missing(lang, c, ru) {
    const v = clean(c && c.v);
    if (!v) return true;
    if (c.s === 'h') return false;
    if (lang === 'en') return CYR.test(v);
    return !CYR.test(v) || (c.s === 'n' && c.o === 'file' && same(v, ru));
  }

  /* похоже ли это на перевод: нужные буквы и разумная длина (ИИ иногда отвечает рассуждением) */
  const fits = (lang, v, ru) => !!clean(v) && clean(v).length <= 40 + clean(ru).length * 4 && (lang === 'en' ? !CYR.test(v) && /[a-z]/i.test(v) : CYR.test(v));

  /* Одна опечатка: одинаковая длина с одной заменой либо одна лишняя буква. Числа должны совпадать. */
  function typo(a, b) {
    if (a === b || Math.min(a.length, b.length) < 7 || Math.abs(a.length - b.length) > 1) return false;
    if ((a.match(/\d+/g) || []).join() !== (b.match(/\d+/g) || []).join()) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    let x = a.length - 1, y = b.length - 1; while (x >= i && y >= i && a[x] === b[y]) { x--; y--; }
    return x - i <= 0 && y - i <= 0;
  }

  function create(store) {
    const read = (k, d) => { try { return JSON.parse(store.getItem(k)) || d; } catch (e) { return d; } };
    let data = read(KEY, {}), subs = [], broken = false;
    const reload = () => { data = read(KEY, {}); };
    /* читаем свежую копию, меняем, пишем: вторая открытая вкладка не затрёт чужие правки */
    function change(fn) {
      if (!broken) reload();
      const r = fn(data);
      try { store.setItem(KEY, JSON.stringify(data)); broken = false; } catch (e) { broken = true; }
      subs.forEach((f) => f());
      return r;
    }
    const cell = (ru, lang) => { const e = data[keyOf(ru)]; return (e && e[lang]) || null; };
    const put = (d, ru, lang, v, m) => {
      const k = keyOf(ru); if (!k) return;
      const e = d[k] = d[k] || { ru: clean(ru) };
      if (clean(v)) e[lang] = Object.assign({ v: clean(v) }, m); else delete e[lang];
      e.at = Date.now();
    };
    const waits = (e) => LANGS.some((l) => e[l] && e[l].v && e[l].s === 'n');

    return {
      reload, LANGS, onChange: (f) => { subs.push(f); }, saved: () => !broken,
      fresh: () => store.getItem(KEY) === null,
      list: () => Object.keys(data).map((k) => Object.assign({ k }, data[k])),
      size: () => Object.keys(data).length,
      has: (ru) => !!data[keyOf(ru)],
      cell, value: (ru, lang) => { const c = cell(ru, lang); return c ? c.v : ''; },

      set: (ru, lang, v, m) => change((d) => put(d, ru, lang, v, m)),
      /* человек подтвердил всё, что есть у блюда */
      approve: (k) => change((d) => { const e = d[k]; if (e) { LANGS.forEach((l) => { if (e[l]) e[l] = { v: e[l].v, s: 'h', o: e[l].o }; }); e.at = Date.now(); } }),

      /* Переводы из файла: пустые места словаря заполняются, готовое не меняется. Возвращает, сколько добавлено блюд. */
      absorb: (rows) => change((d) => {
        const added = new Set();
        for (const { ru, lang, v, o } of rows) {
          if (!isDish(ru) || !clean(v) || (lang === 'en' && CYR.test(v)) || (lang === 'kk' && !CYR.test(v))) continue;
          const k = keyOf(ru), e = d[k];
          if (e && e[lang] && e[lang].v) continue;
          put(d, ru, lang, v, { s: 'n', o: o || 'file' }); added.add(k);
        }
        return added.size;
      }),

      /* Переводы Google и ИИ: пишутся только туда, где перевода нет. Готовый перевод они не заменяют. */
      fill: (rows) => change((d) => {
        let n = 0;
        for (const { ru, lang, v, o } of rows) {
          const e = d[keyOf(ru)];
          if (!clean(v) || (e && e[lang] && !missing(lang, e[lang], e.ru))) continue;
          put(d, ru, lang, v, { s: 'n', o }); n++;
        }
        return n;
      }),

      /* ---------- проверка ИИ ---------- */
      pending: () => Object.keys(data).filter((k) => waits(data[k])),
      /* что отправить: номер, название и только те переводы, которые надо проверить */
      ask: (keys, all) => keys.map((k, i) => {
        const e = data[k]; if (!e) return null;
        const q = { n: i + 1, ru: e.ru }, sent = {};
        LANGS.forEach((l) => { if (e[l] && e[l].v && (all || e[l].s === 'n')) { q[l] = e[l].v; sent[l] = e[l].v; } });
        return Object.keys(sent).length ? { k, q, sent } : null;
      }).filter(Boolean),
      /* Ответ ИИ. Верное получает отметку, ошибочное исправляется, прежний текст остаётся в was.
         Не ответил или ответил ерунду — перевод остаётся непроверенным. Правку, сделанную во время проверки, не трогаем. */
      answer: (asked, reply) => change((d) => {
        const by = new Map((Array.isArray(reply) ? reply : []).filter((x) => x && typeof x === 'object').map((x) => [Number(x.n), x]));
        const out = { ok: 0, fixed: [], hints: 0, left: 0 };
        for (const { k, q, sent } of asked) {
          const e = d[k], r = by.get(q.n); if (!e) continue;
          for (const l of Object.keys(sent)) {
            const c = e[l]; if (!c || c.v !== sent[l]) continue;
            const a = r && typeof r[l] === 'string' ? clean(r[l]) : '';
            if (/^ok[.!]?$/i.test(a) || (a && a === c.v)) {
              if (c.s === 'h') delete c.hint; else { c.s = 'a'; }
              out.ok++; continue;
            }
            if (!fits(l, a, e.ru)) { out.left++; continue; }
            const why = clean(r.why).slice(0, 160);
            if (c.s === 'h') { c.hint = { v: a, why }; out.hints++; continue; }
            out.fixed.push({ k, ru: e.ru, lang: l, was: c.v, now: a, why });
            e[l] = { v: a, s: 'a', o: c.o, was: c.v, why }; e.at = Date.now();
          }
        }
        return out;
      }),
      takeHint: (k, lang, yes) => change((d) => {
        const c = d[k] && d[k][lang]; if (!c || !c.hint) return;
        if (yes) d[k][lang] = { v: c.hint.v, s: 'h', o: 'ai' }; else delete c.hint;
      }),

      /* ---------- что в словаре не так ---------- */
      issues: () => {
        const keys = Object.keys(data), r = { empty: [], wrong: [], twins: [], junk: [], fixed: [], hints: [], wait: [] };
        keys.forEach((k) => {
          const e = data[k], has = LANGS.filter((l) => e[l] && e[l].v);
          if (!has.length || !isDish(e.ru)) r.junk.push(k);
          else if (has.length < LANGS.length) r.empty.push(k);
          if (has.some((l) => missing(l, e[l], e.ru))) r.wrong.push(k);
          if (has.some((l) => e[l].was)) r.fixed.push(k);
          if (has.some((l) => e[l].hint)) r.hints.push(k);
          if (waits(e)) r.wait.push(k);
        });
        const byLen = {}; keys.forEach((k) => (byLen[k.length] = byLen[k.length] || []).push(k));
        keys.forEach((k) => [k.length, k.length + 1].forEach((n) => (byLen[n] || []).forEach((m) => { if ((n > k.length || m > k) && typo(k, m)) r.twins.push([k, m]); })));
        return r;
      },

      /* ---------- удаление с возвратом ---------- */
      remove: (keys) => {
        const gone = change((d) => { const g = {}; keys.forEach((k) => { if (d[k]) { g[k] = d[k]; delete d[k]; } }); return g; });
        if (!Object.keys(gone).length) return 0;
        const t = read(TRASH, []).filter((x) => Date.now() - x.at < KEEP); t.push({ at: Date.now(), gone });
        try { store.setItem(TRASH, JSON.stringify(t)); } catch (e) { /* возврат станет недоступен, словарь цел */ }
        return Object.keys(gone).length;
      },
      trash: () => { const t = read(TRASH, []).filter((x) => Date.now() - x.at < KEEP); return t.length ? Object.keys(t[t.length - 1].gone).length : 0; },
      undo: () => {
        const t = read(TRASH, []).filter((x) => Date.now() - x.at < KEEP), last = t.pop(); if (!last) return 0;
        const n = change((d) => { let c = 0; for (const k in last.gone) if (!d[k]) { d[k] = last.gone[k]; c++; } return c; });
        try { store.setItem(TRASH, JSON.stringify(t)); } catch (e) { /* ignore */ }
        return n;
      }
    };
  }
  return { create, keyOf, same, isDish, missing, fits, typo, clean, KEY, TRASH };
});
