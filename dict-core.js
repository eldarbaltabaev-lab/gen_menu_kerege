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
   Новые переводы (из файла, Google, ИИ) сначала лежат отдельно, в menu_dict_wait — «Ждут проверки». В словарь они
   переходят, когда их проверил ИИ (answer) или вы (approve, set). Этот список не уходит на сервер.
   Опечатки в русских названиях: menu_dict_names, { m: { ключ с опечаткой: {to — как правильно, was — как было, at, s} }, done }.
     s: 'a' исправил ИИ, 'h' вы решили оставить как было. right() сразу ставит верное название, когда та же опечатка придёт снова.
   Общий словарь на сервере: сверка — meet() здесь, связь — dict-cloud.js.
   ===================================================================== */
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.DictCore = api; root.DICT = api.create(root.localStorage); }
})(typeof window === 'object' ? window : this, () => {
  'use strict';
  const KEY = 'menu_dict_v2', TRASH = 'menu_dict_trash', WAIT = 'menu_dict_wait', NAMES = 'menu_dict_names', KEEP = 30 * 864e5, LANGS = ['kk', 'en'];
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
  const nums = (s) => (s.match(/\d+/g) || []).join();
  function typo(a, b) {
    if (a === b || Math.min(a.length, b.length) < 7 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    let x = a.length - 1, y = b.length - 1; while (x >= i && y >= i && a[x] === b[y]) { x--; y--; }
    return (x - i <= 0 && y - i <= 0) && nums(a) === nums(b);                                    // числа сверяем последними: это самое долгое
  }

  /* Похоже ли b на исправленную опечатку в a: числа те же, отличие в одной-двух буквах (в длинном названии до четырёх) либо в пробеле.
     Если ИИ прислал другое блюдо, исправление не принимаем. */
  function apart(a, b) {
    let p = [], c = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) {
      const n = [i];
      for (let j = 1; j <= b.length; j++) {
        n[j] = Math.min(c[j] + 1, n[j - 1] + 1, c[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n[j] = Math.min(n[j], p[j - 2] + 1);      // две буквы поменялись местами
      }
      p = c; c = n;
    }
    return c[b.length];
  }
  function slip(a, b) {
    if (!isDish(b) || clean(b).length > 200 || keyOf(a) === keyOf(b) || nums(clean(a)) !== nums(clean(b))) return false;
    const x = words(a).join(''), y = words(b).join(''); return apart(x, y) <= Math.max(1, Math.min(4, Math.round(x.length * 0.2)));
  }
  /* список опечаток с сервера или из браузера: берём только понятное */
  function tidyNames(x) {
    const r = { m: {}, done: Number(x && x.done) || 0 }, m = x && x.m && typeof x.m === 'object' ? x.m : {};
    Object.keys(m).forEach((k) => { const a = m[k]; if (a && typeof a.to === 'string' && typeof a.was === 'string' && keyOf(a.was) === k && isDish(a.to)) r.m[k] = { to: clean(a.to).slice(0, 400), was: clean(a.was).slice(0, 400), at: Number(a.at) || 0, s: a.s === 'h' ? 'h' : 'a' }; });
    return r;
  }

  /* ---------- общий словарь: что считать одним и тем же ----------
     Отпечаток перевода вместе с отметкой; пустая строка — перевода нет. */
  const sig = (c) => (c && c.v ? JSON.stringify([c.v, c.s, c.o || '', c.was || '', c.why || '', c.hint ? [c.hint.v, c.hint.why || ''] : 0]) : '');
  const sigs = (e) => ({ kk: sig(e.kk), en: sig(e.en) }), alike = (a, b) => a.kk === b.kk && a.en === b.en;
  const RANK = { n: 1, a: 2, h: 3 };
  /* запись с сервера: берём только понятные поля */
  function tidy(id, x) {
    if (!x || typeof x.ru !== 'string' || keyOf(x.ru) !== id) return null;
    const str = (s, n) => (typeof s === 'string' ? clean(s).slice(0, n) : ''), e = { ru: str(x.ru, 400), at: Number(x.at) || 0 };
    LANGS.forEach((l) => {
      const c = x[l], v = c && str(c.v, 2000); if (!v) return;
      const r = e[l] = { v, s: RANK[c.s] ? c.s : 'n', o: ['file', 'ai', 'google', 'hand'].includes(c.o) ? c.o : 'hand' };
      if (str(c.was, 2000)) { r.was = str(c.was, 2000); r.why = str(c.why, 200); }
      if (c.hint && str(c.hint.v, 2000)) r.hint = { v: str(c.hint.v, 2000), why: str(c.hint.why, 200) };
    });
    return e;
  }

  function create(store) {
    const read = (k, d) => { try { return JSON.parse(store.getItem(k)) || d; } catch (e) { return d; } };
    let data = read(KEY, {}), queue = read(WAIT, {}), names = tidyNames(read(NAMES, {})), subs = [], broken = false;
    const reload = () => { data = read(KEY, {}); queue = read(WAIT, {}); names = tidyNames(read(NAMES, {})); };
    const write = () => { try { store.setItem(KEY, JSON.stringify(data)); store.setItem(WAIT, JSON.stringify(queue)); store.setItem(NAMES, JSON.stringify(names)); broken = false; } catch (e) { broken = true; } };
    /* перевод уже есть в словаре — ждать ему больше нечего */
    const good = (k, l) => { const e = data[k]; return !!(e && e[l] && !missing(l, e[l], e.ru)); };
    const tidyQueue = () => { for (const k in queue) { LANGS.forEach((l) => { if (queue[k][l] && good(k, l)) delete queue[k][l]; }); if (!LANGS.some((l) => queue[k][l])) delete queue[k]; } };
    /* читаем свежую копию, меняем, пишем: вторая открытая вкладка не затрёт чужие правки */
    function change(fn) {
      if (!broken) reload();
      const r = fn(data); tidyQueue(); write();
      subs.forEach((f) => f());
      return r;
    }
    /* что показывать: проверенное из словаря, а если его нет — то, что ждёт проверки */
    const see = (k, l) => (queue[k] && queue[k][l] && !good(k, l) ? queue[k][l] : (data[k] && data[k][l]) || null);
    const full = (k) => { const e = data[k] || queue[k]; if (!e) return null; const r = { k, ru: e.ru }; LANGS.forEach((l) => { const c = see(k, l); if (c) r[l] = c; }); return r; };
    const cell = (ru, lang) => see(keyOf(ru), lang);
    const hold = (ru, lang, v, o) => { const k = keyOf(ru), e = queue[k] = queue[k] || { ru: (data[k] || {}).ru || clean(ru) }; e[lang] = { v: clean(v), s: 'n', o }; return k; };
    const put = (d, ru, lang, v, m) => {
      const k = keyOf(ru); if (!k) return;
      if (queue[k]) delete queue[k][lang];
      if (!d[k] && !clean(v)) return;
      const e = d[k] = d[k] || { ru: clean(ru) };
      if (clean(v)) e[lang] = Object.assign({ v: clean(v) }, m); else delete e[lang];
      e.at = Date.now();
    };
    /* ---------- опечатки в русских названиях ---------- */
    /* верное название: если такое блюдо есть в словаре — как в словаре, иначе как исправил ИИ */
    function right(ru) {
      const from = clean(ru), seen = new Set(); let k = keyOf(from), r = from;
      for (let a = names.m[k]; a && keyOf(a.to) !== k; a = names.m[k]) { if (seen.has(k)) return from; seen.add(k); r = a.to; k = keyOf(r); }
      return seen.size && data[k] ? data[k].ru : r;
    }
    /* переносит всё, что известно о блюде, под верное название. Если там уже есть перевод, остаётся лучше проверенный */
    function move(d, k, ru) {
      const K = keyOf(ru), A = d[k], Q = queue[k]; if (K === k) return;
      if (A) {
        const B = d[K] = d[K] || { ru: clean(ru) };
        LANGS.forEach((l) => { const a = A[l], b = B[l]; if (a && a.v && (!b || !b.v || missing(l, b, ru) || (RANK[a.s] || 1) > (RANK[b.s] || 1))) B[l] = a; });
        B.at = Date.now(); delete d[k];
      }
      if (Q) { LANGS.forEach((l) => { if (Q[l] && !(queue[K] && queue[K][l])) (queue[K] = queue[K] || { ru: clean(ru) })[l] = Q[l]; }); delete queue[k]; }
    }
    function fixName(d, k, to) {
      const e = full(k), a = names.m[k]; if (!e || (a && a.s === 'h') || typeof to !== 'string' || !slip(e.ru, to)) return null;
      let good = right(to); if (keyOf(good) === k) return null; if (d[keyOf(good)]) good = d[keyOf(good)].ru;
      names.m[k] = { to: clean(to), was: e.ru, at: Date.now(), s: 'a' }; move(d, k, good); return { k: keyOf(good), was: e.ru, to: good };
    }
    const toTrash = (gone) => {
      const t = read(TRASH, []).filter((x) => Date.now() - x.at < KEEP); t.push({ at: Date.now(), gone });
      try { store.setItem(TRASH, JSON.stringify(t)); } catch (e) { /* возврат станет недоступен, словарь цел */ }
    };
    const waits = (e) => LANGS.some((l) => e[l] && e[l].v && e[l].s === 'n');

    return {
      reload, LANGS, onChange: (f) => { subs.push(f); }, saved: () => !broken,
      fresh: () => store.getItem(KEY) === null,
      list: () => Object.keys(data).map((k) => Object.assign({ k }, data[k])),
      size: () => Object.keys(data).length,
      has: (ru) => !!data[keyOf(ru)],
      right, typos: () => Object.keys(names.m).filter((k) => keyOf(names.m[k].to) !== k).map((k) => ({ k, was: names.m[k].was, to: right(names.m[k].was), at: names.m[k].at })).sort((a, b) => b.at - a.at),
      /* «Вернуть»: название правильное, больше его не исправлять. Переводы остаются у обоих */
      keepName: (ru) => change((d) => {
        const k = keyOf(ru), e = d[keyOf(right(ru))]; names.m[k] = { to: clean(ru), was: clean(ru), at: Date.now(), s: 'h' };
        if (!d[k] && e) { d[k] = { ru: clean(ru), at: Date.now() }; LANGS.forEach((l) => { if (e[l]) d[k][l] = Object.assign({}, e[l]); }); }
      }),
      /* разовая проверка названий, которые попали в словарь раньше: rows — [{ k, ru }] от ИИ */
      fixNames: (rows) => change((d) => rows.map((x) => fixName(d, x.k, x.ru)).filter(Boolean)),
      namesDone: () => names.done, setNamesDone: () => change(() => { names.done = Date.now(); }),
      /* сверка опечаток с сервером: ваше решение важнее решения ИИ, при равных — более позднее. Возвращает, что отправить */
      meetNames: (cloud) => {
        const X = tidyNames(cloud), out = { m: {}, n: 0, done: 0 }; let got = false; if (!broken) reload();
        const over = (a, b) => (a.s !== b.s ? a.s === 'h' : a.at !== b.at ? a.at > b.at : a.to > b.to);
        for (const k of new Set([...Object.keys(names.m), ...Object.keys(X.m)])) {
          const a = names.m[k], b = X.m[k]; if (a && b && a.s === b.s && a.at === b.at && a.to === b.to) continue;
          if (a && (!b || over(a, b))) { out.m[k] = a; out.n++; } else { names.m[k] = b; got = true; }
        }
        if (X.done > names.done) { names.done = X.done; got = true; } else if (names.done > X.done) out.done = names.done;
        for (const k in names.m) if (keyOf(names.m[k].to) !== k && (data[k] || queue[k])) { move(data, k, right(names.m[k].was)); got = true; }
        if (got) { tidyQueue(); write(); subs.forEach((f) => f()); }
        return out;
      },
      full, queued: (k) => !!queue[k], waiting: () => Object.keys(queue).length,
      cell, value: (ru, lang) => { const c = cell(ru, lang); return c ? c.v : ''; },

      set: (ru, lang, v, m) => change((d) => put(d, ru, lang, v, m)),
      /* человек подтвердил всё, что есть у блюда */
      approve: (k) => change((d) => { const q = queue[k]; if (q) LANGS.forEach((l) => { if (see(k, l) === q[l] && q[l]) put(d, q.ru, l, q[l].v, { s: 'h', o: q[l].o }); }); const e = d[k]; if (e) { LANGS.forEach((l) => { if (e[l]) e[l] = { v: e[l].v, s: 'h', o: e[l].o }; }); e.at = Date.now(); } }),

      /* Переводы из файла: чего нет в словаре, встаёт в список «Ждут проверки». Готовое не меняется.
         Файл загрузили заново с другим переводом — ждать будет новый. Возвращает, сколько блюд добавлено в список. */
      absorb: (rows) => change((d) => {
        const added = new Set(), seen = new Set();
        for (const { ru, lang, v, o } of rows) {
          if (!isDish(ru) || !clean(v) || (lang === 'en' && CYR.test(v)) || (lang === 'kk' && !CYR.test(v))) continue;
          const k = keyOf(ru), e = d[k];
          if (e && e[lang] && e[lang].v) continue;
          const q = queue[k] && queue[k][lang], id = k + '|' + lang; if (seen.has(id)) continue; seen.add(id);
          if (q && (q.v === clean(v) || (q.o !== 'file' && o !== 'hand'))) continue;
          hold(ru, lang, v, o || 'file'); added.add(k);
        }
        return added.size;
      }),

      /* Переводы Google и ИИ: только туда, где перевода нет, и тоже через «Ждут проверки» */
      fill: (rows) => change((d) => {
        let n = 0;
        for (const { ru, lang, v, o } of rows) {
          const c = cell(ru, lang);
          if (!clean(v) || (c && !missing(lang, c, ru))) continue;
          hold(ru, lang, v, o); n++;
        }
        return n;
      }),

      /* ---------- проверка ИИ ---------- */
      pending: () => [...new Set([...Object.keys(queue), ...Object.keys(data).filter((k) => waits(data[k]))])],      // ждут проверки и прежние непроверенные
      /* что отправить: номер, название и только те переводы, которые надо проверить */
      ask: (keys, all) => keys.map((k, i) => {
        const e = full(k); if (!e) return null;
        const q = { n: i + 1, ru: e.ru }, sent = {};
        LANGS.forEach((l) => { if (e[l] && e[l].v && (all || e[l].s === 'n')) { q[l] = e[l].v; sent[l] = e[l].v; } });
        return Object.keys(sent).length ? { k, q, sent } : null;
      }).filter(Boolean),
      /* Ответ ИИ. Верное получает отметку, ошибочное исправляется, прежний текст остаётся в was. Только здесь новый перевод
         переходит из «Ждут проверки» в словарь. Не ответил или ответил ерунду — остаётся ждать. Правку, сделанную во время проверки, не трогаем. */
      answer: (asked, reply) => change((d) => {
        const by = new Map((Array.isArray(reply) ? reply : []).filter((x) => x && typeof x === 'object').map((x) => [Number(x.n), x]));
        const out = { ok: 0, fixed: [], hints: 0, left: 0, added: 0, names: [] };
        for (const { k, q, sent } of asked) {
          const r = by.get(q.n); let was = !!d[k];
          for (const l of Object.keys(sent)) {
            const c = see(k, l), isNew = !!c && !!queue[k] && queue[k][l] === c; if (!c || c.v !== sent[l]) continue;
            const a = r && typeof r[l] === 'string' ? clean(r[l]) : '';
            if (/^ok[.!]?$/i.test(a) || (a && a === c.v)) {
              if (isNew) put(d, q.ru, l, c.v, { s: 'a', o: c.o }); else if (c.s === 'h') delete c.hint; else c.s = 'a';
              out.ok++; continue;
            }
            if (!fits(l, a, q.ru)) { out.left++; continue; }
            const why = clean(r.why).slice(0, 160);
            if (c.s === 'h') { c.hint = { v: a, why }; out.hints++; continue; }
            out.fixed.push({ k, ru: q.ru, lang: l, was: c.v, now: a, why });
            put(d, q.ru, l, a, { s: 'a', o: c.o, was: c.v, why });
          }
          const f = r && typeof r.ru === 'string' ? (was = was || !!d[keyOf(right(r.ru))], fixName(d, k, r.ru)) : null;
          if (f) { out.names.push(f); out.fixed.forEach((x) => { if (x.k === k) { x.k = f.k; x.ru = f.to; } }); }
          if (!was && d[f ? f.k : k]) out.added++;
        }
        return out;
      }),
      takeHint: (k, lang, yes) => change((d) => {
        const c = d[k] && d[k][lang]; if (!c || !c.hint) return;
        if (yes) d[k][lang] = { v: c.hint.v, s: 'h', o: 'ai' }; else delete c.hint;
        d[k].at = Date.now();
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
          if (waits(e) && !queue[k]) r.wait.push(k);
        });
        r.wait.push(...Object.keys(queue));
        const byLen = {}; keys.forEach((k) => (byLen[k.length] = byLen[k.length] || []).push(k));
        keys.forEach((k) => [k.length, k.length + 1].forEach((n) => (byLen[n] || []).forEach((m) => { if ((n > k.length || m > k) && typo(k, m)) r.twins.push([k, m]); })));
        return r;
      },

      /* убрать из «Ждут проверки», словарь не меняется */
      holds: (ru, l) => { const q = queue[keyOf(ru)]; return !!(q && q[l]); },
      drop: (k) => change(() => { delete queue[k]; }),
      /* ---------- удаление с возвратом ---------- */
      remove: (keys) => {
        const gone = change((d) => { const g = {}; keys.forEach((k) => { if (d[k]) { g[k] = d[k]; delete d[k]; delete queue[k]; } }); return g; });
        if (!Object.keys(gone).length) return 0;
        toTrash(gone);
        return Object.keys(gone).length;
      },
      trash: () => { const t = read(TRASH, []).filter((x) => Date.now() - x.at < KEEP); return t.length ? Object.keys(t[t.length - 1].gone).length : 0; },
      undo: () => {
        const t = read(TRASH, []).filter((x) => Date.now() - x.at < KEEP), last = t.pop(); if (!last) return 0;
        const n = change((d) => { let c = 0; for (const k in last.gone) if (!d[k]) { d[k] = last.gone[k]; c++; } return c; });
        try { store.setItem(TRASH, JSON.stringify(t)); } catch (e) { /* ignore */ }
        return n;
      },

      /* Вернуть удалённые блюда (из журнала разработчика): существующие не трогает */
      bring: (rows) => change((d) => {
        let n = 0; rows.forEach((x) => { const k = keyOf(x.ru), e = tidy(k, x); if (k && e && !d[k]) { e.at = Date.now(); d[k] = e; n++; } }); return n;
      }),
      /* Чем копия отличается от словаря и замена словаря копией. Лишние блюда уходят в «Вернуть удалённое» */
      compare: (rows) => {
        const to = {}, r = { add: 0, edit: 0, del: 0, to }; rows.forEach((x) => { const k = keyOf(x.ru), e = tidy(k, x); if (k && e) to[k] = e; });
        Object.keys(to).forEach((k) => { if (!data[k]) r.add++; else if (!alike(sigs(data[k]), sigs(to[k]))) r.edit++; });
        r.del = Object.keys(data).filter((k) => !to[k]).length; return r;
      },
      replace: (to) => {
        const gone = change((d) => {
          const g = {}; Object.keys(d).forEach((k) => { if (!to[k]) { g[k] = d[k]; delete d[k]; } });
          Object.keys(to).forEach((k) => { if (!d[k] || !alike(sigs(d[k]), sigs(to[k]))) d[k] = Object.assign({}, to[k], { at: Date.now() }); }); return g;
        });
        if (Object.keys(gone).length) toTrash(gone);
      },

      /* ---------- сверка с общим словарём ----------
         cloud — что на сервере, base — отпечатки того, что было одинаковым в прошлый раз, skip — что сейчас отправляется.
         Поменяли с одной стороны — берётся новое. Поменяли с обеих — важнее проверенное: вами, потом ИИ, потом непроверенное;
         при равных отметках — более позднее. Удалённое на другом компьютере попадает в «Вернуть удалённое». */
      meet: (cloud, base, skip) => {
        if (!broken) reload();
        const out = { push: {}, base: {}, next: {}, got: 0, gone: 0, added: 0 }, gone = {}; let dirty = false;
        for (const k of new Set([...Object.keys(data), ...Object.keys(cloud), ...Object.keys(base)])) {
          const L = data[k], X = cloud[k], B = base[k];
          if (skip && skip.has(k)) { if (B) out.base[k] = B; continue; }
          if (!X && !L) continue;
          if (!X) {
            if (B && alike(sigs(L), B)) { gone[k] = L; delete data[k]; out.gone++; dirty = true; continue; }
            out.push[k] = { ru: L.ru, at: L.at || 0, kk: L.kk || null, en: L.en || null }; out.next[k] = sigs(L); if (!B) out.added++;
            continue;
          }
          const x = sigs(X);
          if (!L) {
            if (B && alike(x, B)) { out.push[k] = null; out.base[k] = B; continue; }
            data[k] = JSON.parse(JSON.stringify(X)); out.base[k] = x; out.got++; dirty = true; continue;
          }
          const m = sigs(L), up = {}; let take = false;
          LANGS.forEach((l) => {
            const b = B ? B[l] : ''; if (m[l] === x[l]) return;
            const r = (c) => (c && c.v ? RANK[c.s] || 1 : 0), d = r(L[l]) - r(X[l]);
            if (m[l] !== b && (x[l] === b || d > 0 || (d === 0 && (L.at || 0) > X.at))) { up[l] = L[l] || null; return; }
            if (X[l]) L[l] = JSON.parse(JSON.stringify(X[l])); else delete L[l];
            take = true;
          });
          if (take) { L.at = Math.max(L.at || 0, X.at); out.got++; dirty = true; }
          if (Object.keys(up).length) { out.push[k] = Object.assign({ ru: X.ru, at: L.at || 0 }, up); out.next[k] = sigs(L); if (B) out.base[k] = B; } else out.base[k] = x;
        }
        if (out.gone) toTrash(gone);
        if (dirty) { tidyQueue(); write(); subs.forEach((f) => f()); }
        return out;
      }
    };
  }
  return { create, keyOf, same, isDish, missing, fits, typo, slip, clean, tidy, KEY, TRASH, WAIT, NAMES };
});
