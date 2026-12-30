/* =====================================================================
   journal.js — что было сделано на этом компьютере: действия по времени, скачанные меню, сбои, расход ИИ.
   Подключать ДО script.js (чтобы поймать и ранние ошибки).

   Записи сначала ложатся в память браузера и уходят на сервер, когда есть вход и связь (dict-cloud.js).
   Прочитать их на сервере может только разработчик: так устроены правила Firestore (см. README).
     menus — скачанные меню: кто, когда, какая неделя, Word или JPEG, сколько блюд без перевода
     fails — сбои: что именно не сработало
     действия (вход, файл, проверка, настройки) лежат там же, где menus, но время у них в поле t, а не at.
     Поэтому списки не смешиваются, а правила Firestore остались прежними
     usage — запросы к ИИ по дням, отдельная запись на каждый компьютер
   ===================================================================== */
window.journal = (() => {
  'use strict';
  const WAIT = 'menu_log_wait', USE = 'menu_ai_use', WHO = 'menu_who', PC = 'menu_pc', SEEN = 'menu_seen', KEEP_DAYS = 35, HALF = 18e5;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* память браузера заполнена */ } };
  const rnd = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const text = (s, n) => String(s == null ? '' : s).replace(/AIza[\w-]{10,}|AQ\.[\w-]{10,}/g, '***').replace(/\s+/g, ' ').trim().slice(0, n);      // ключи в журнал не пишем
  let send = null, me = null, timer = 0, busy = null;                                // me — кто сейчас работает, известно после входа

  /* День по времени Google: лимит ИИ обновляется в полночь по Калифорнии */
  const day = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
  const pc = () => { let id = read(PC, ''); if (!id) { id = rnd(); write(PC, id); } return id; };

  /* Имя ставим в момент действия: запись может уйти позже, когда за компьютером уже другой человек */
  function add(col, x) {
    const q = read(WAIT, []), w = me && me(); q.push({ id: rnd(), col, x: Object.assign(x.act ? { t: Date.now() } : { at: Date.now() }, w ? { who: w } : {}, x) });
    write(WAIT, q.slice(-200)); soon();
  }
  const soon = () => { if (send && !timer) timer = setTimeout(flush, 1500); };

  /* ---------- действия: что сделано и когда. Названия для кодов — ACT в dev.js ---------- */
  function act(what, detail = '') { add('menus', { act: what, d: text(detail, 200) }); write(SEEN, Date.now()); }
  function device() {
    const u = navigator.userAgent, of = (list) => (list.find(([re]) => re.test(u)) || [0, ''])[1];
    return [of([[/iPhone|iPad/, 'iPhone или iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS/, 'Mac'], [/Linux/, 'Linux']]),
      of([[/YaBrowser/, 'Яндекс Браузер'], [/Edg/, 'Edge'], [/OPR|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']])].filter(Boolean).join(', ');
  }
  /* Пришёл на сайт: hand — ввёл почту и пароль. Обновление страницы в течение получаса не записываем */
  function came(hand) { const was = Number(read(SEEN, 0)) || 0; if (hand || Date.now() - was > HALF) act(hand ? 'in' : 'open', device()); else write(SEEN, Date.now()); }

  /* ---------- сбои ---------- */
  const seen = new Map();
  function fail(where, what) {
    const t = text(what, 400), k = where + '|' + t, was = seen.get(k) || 0;
    if (!t || Date.now() - was < 6e5 || seen.size > 40) return;      // одно и то же не чаще раза в 10 минут
    seen.set(k, Date.now()); add('fails', { where, text: t, page: text(navigator.userAgent, 160) });
  }
  window.addEventListener('error', (e) => { if (e.message) fail('страница', e.message + (e.filename ? ' · ' + e.filename.split('/').pop().split('?')[0] + ':' + e.lineno : '')); });
  window.addEventListener('unhandledrejection', (e) => fail('страница', (e.reason && (e.reason.message || e.reason)) || 'неизвестная ошибка'));

  /* ---------- расход ИИ ----------
     what: 'ok' ответил, 'busy' отказ по лимиту, 'err' другая ошибка; use — сколько текста посчитал Google; limit — лимит из отказа */
  function ai(model, what, use, limit) {
    const all = read(USE, {}), d = day(), x = all[d] = all[d] || { m: {} }, m = x.m[model] = x.m[model] || { req: 0, busy: 0, err: 0, tin: 0, tout: 0 };
    if (what === 'busy') { m.busy++; m.full = Date.now(); if (limit) m.lim = limit; } else { m.req++; if (what === 'err') m.err++; }
    if (use) { m.tin += Number(use.promptTokenCount) || 0; m.tout += (Number(use.totalTokenCount) || 0) - (Number(use.promptTokenCount) || 0); }
    x.at = Date.now(); x.sent = false;
    const old = day(Date.now() - KEEP_DAYS * 864e5); Object.keys(all).forEach((k) => { if (k < old) delete all[k]; });
    write(USE, all); soon();
  }

  /* ---------- отправка: send даёт dict-cloud.js после входа ---------- */
  function flush() {
    clearTimeout(timer); timer = 0; if (busy) return busy; if (!send) return Promise.resolve();
    return busy = push().finally(() => { busy = null; });
  }
  async function push() {
    const q = read(WAIT, []).slice(0, 40), all = read(USE, {}), days = Object.keys(all).filter((d) => !all[d].sent);
    if (!q.length && !days.length) return;
    try {
      await send(q, days.map((d) => ({ id: d + '_' + pc(), x: { day: d, pc: pc(), at: all[d].at, m: all[d].m } })));
      const gone = new Set(q.map((x) => x.id)); write(WAIT, read(WAIT, []).filter((x) => !gone.has(x.id)));
      const now = read(USE, {}); days.forEach((d) => { if (now[d] && now[d].at === all[d].at) now[d].sent = true; }); write(USE, now);
    } catch (e) { console.warn('журнал:', e); return; }      // останется здесь и уйдёт в следующий раз
    if (read(WAIT, []).length) soon();
  }

  return { add, act, came, fail, ai, day, flush, connect: (f, who) => { send = f; me = f ? who : null; if (f) flush(); }, who: () => read(WHO, ''), setWho: (s) => write(WHO, text(s, 40)), text };
})();
