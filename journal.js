/* =====================================================================
   journal.js — что было сделано на этом компьютере: скачанные меню, сбои, расход ИИ.
   Подключать ДО script.js (чтобы поймать и ранние ошибки).

   Записи сначала ложатся в память браузера и уходят на сервер, когда есть вход и связь (dict-cloud.js).
   Прочитать их на сервере может только разработчик: так устроены правила Firestore (см. README).
     menus — скачанные меню: кто, когда, какая неделя, Word или JPEG, сколько блюд без перевода
     fails — сбои: что именно не сработало
     usage — запросы к ИИ по дням, отдельная запись на каждый компьютер
   ===================================================================== */
window.journal = (() => {
  'use strict';
  const WAIT = 'menu_log_wait', USE = 'menu_ai_use', WHO = 'menu_who', PC = 'menu_pc', KEEP_DAYS = 35;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* память браузера заполнена */ } };
  const rnd = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const text = (s, n) => String(s == null ? '' : s).replace(/AIza[\w-]{10,}|AQ\.[\w-]{10,}/g, '***').replace(/\s+/g, ' ').trim().slice(0, n);      // ключи в журнал не пишем
  let send = null, timer = 0, busy = false;

  /* День по времени Google: лимит ИИ обновляется в полночь по Калифорнии */
  const day = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
  const pc = () => { let id = read(PC, ''); if (!id) { id = rnd(); write(PC, id); } return id; };

  function add(col, x) {
    const q = read(WAIT, []); q.push({ id: rnd(), col, x: Object.assign({ at: Date.now() }, x) });
    write(WAIT, q.slice(-200)); soon();
  }
  const soon = () => { if (send && !timer) timer = setTimeout(flush, 1500); };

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
  async function flush() {
    clearTimeout(timer); timer = 0; if (!send || busy) return;
    const q = read(WAIT, []).slice(0, 40), all = read(USE, {}), days = Object.keys(all).filter((d) => !all[d].sent);
    if (!q.length && !days.length) return;
    busy = true;
    try {
      await send(q, days.map((d) => ({ id: d + '_' + pc(), x: { day: d, pc: pc(), at: all[d].at, m: all[d].m } })));
      const gone = new Set(q.map((x) => x.id)); write(WAIT, read(WAIT, []).filter((x) => !gone.has(x.id)));
      const now = read(USE, {}); days.forEach((d) => { if (now[d] && now[d].at === all[d].at) now[d].sent = true; }); write(USE, now);
    } catch (e) { console.warn('журнал:', e); busy = false; return; }      // останется здесь и уйдёт в следующий раз
    busy = false; if (read(WAIT, []).length) soon();
  }

  return { add, fail, ai, day, flush, connect: (f) => { send = f; if (f) flush(); }, who: () => read(WHO, ''), setWho: (s) => write(WHO, text(s, 40)), text };
})();
