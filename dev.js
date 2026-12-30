/* =====================================================================
   dev.js — панель разработчика. Загружает её dict-cloud.js и только тому входу, который правила Firestore
   считают разработчиком. Сотруднику сервер этих данных не отдаст, даже если открыть файл вручную.
   ===================================================================== */
window.devPanel = (() => {
  'use strict';
  const M = window.menuDict, J = window.journal, D = window.DICT, C = window.DictCore, api = () => window.dictCloud.api();
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], DAY = 864e5, KEEP = 60, NAME = { kk: 'казахский', en: 'английский' };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const p2 = (n) => String(n).padStart(2, '0'), when = (t) => { const d = new Date(t); return p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.' + d.getFullYear() + ', ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); };
  const many = (n, one, few, lot) => (n % 10 === 1 && n % 100 !== 11 ? one : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? few : lot);
  const dm = (s) => s.slice(8, 10) + '.' + s.slice(5, 7), who = (x) => x.who || x.by || 'без имени', big = (n) => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+$)/g, '\u202f');
  const TABS = [['sum', 'Сводка'], ['hist', 'История'], ['menus', 'Меню'], ['edits', 'Правки словаря'], ['ai', 'ИИ'], ['copies', 'Копии'], ['fails', 'Сбои'], ['note', 'Объявление'], ['phone', 'Вход']];
  let tab = 'sum', data = null, trouble = '', person = '', word = '', more = 60, box = null;

  /* ---------- данные с сервера ---------- */
  async function load() {
    const { S, db } = api(), last = (col, n) => S.getDocs(S.query(S.collection(db, col), S.orderBy('at', 'desc'), S.limit(n))).then((r) => r.docs.map((d) => Object.assign({}, d.data(), { id: d.id })));
    const [menus, edits, fails, usage, copies, total] = await Promise.all([
      last('menus', 500), last('edits', more), last('fails', 100), S.getDocs(S.query(S.collection(db, 'usage'), S.where('day', '>=', J.day(Date.now() - 30 * DAY)))).then((r) => r.docs.map((d) => d.data())),
      last('copies', 200), S.getCountFromServer(S.query(S.collection(db, 'menus'), S.orderBy('at'))).then((r) => r.data().count)]);
    data = { menus, edits, fails, usage, copies: copies.slice(0, KEEP), total, at: Date.now() };
    if (copies.length > KEEP) drop(copies.slice(KEEP)).catch((e) => console.warn('старые копии:', e));
  }
  async function wipe(refs) { const { S, db } = api(); for (let i = 0; i < refs.length; i += 100) { const b = S.writeBatch(db); refs.slice(i, i + 100).forEach(([c, id]) => b.delete(S.doc(db, c, id))); await b.commit(); } }
  const drop = (list) => wipe(list.flatMap((x) => [['copies', x.id], ...Array.from({ length: x.parts || 0 }, (_, i) => ['parts', x.id + '~' + i])]));
  async function refresh() {
    trouble = ''; if (tab === 'hist') watch(); draw();
    try { await load(); } catch (e) { console.error(e); trouble = e.code === 'permission-denied' ? 'сервер не открыл журнал: проверьте правила Firestore' : 'не удалось загрузить: ' + (e.code || e.message); }
    if ((tab === 'phone' || tab === 'hist') && box && data) $('.dv-again', box).textContent = 'Обновить'; else draw();      // на вкладке «Вход» могут уже печатать пароль: не стираем. История обновляется сама
  }

  /* ---------- расход ИИ ---------- */
  function spend() {
    const today = J.day(), days = {}, models = {}, people = {}, lim = {};
    data.usage.forEach((u) => Object.entries(u.m || {}).forEach(([name, m]) => {
      const d = days[u.day] = days[u.day] || { req: 0, busy: 0, err: 0, tin: 0, tout: 0 }; for (const k in d) d[k] += Number(m[k]) || 0;
      const p = people[who(u)] = people[who(u)] || { req: 0, t: 0 }; p.req += m.req || 0; p.t += (m.tin || 0) + (m.tout || 0);
      if (m.lim && m.full > ((lim[name] || {}).at || 0)) lim[name] = { n: m.lim, at: m.full };
      if (u.day !== today) return;
      const t = models[name] = models[name] || { req: 0, busy: 0, full: 0 }; t.req += m.req || 0; t.busy += m.busy || 0; t.full = Math.max(t.full, m.full || 0);
    }));
    const hand = Number((api().shared.ai || {}).limit) || 0;
    Object.keys(models).forEach((n) => { const m = models[n]; m.lim = (lim[n] || {}).n || hand; m.left = m.full ? 0 : m.lim ? Math.max(0, m.lim - m.req) : null; });
    return { today: days[today] || { req: 0, busy: 0, err: 0, tin: 0, tout: 0 }, days, models, people, hand };
  }
  /* когда лимит обновится, по местному времени */
  function resets() { const d = J.day(); let t = Math.ceil(Date.now() / 36e5) * 36e5; for (let i = 0; i < 26 && J.day(t) === d; i++) t += 36e5; return p2(new Date(t).getHours()) + ':00'; }

  /* ---------- рисунки: один ряд столбиков, подпись при наведении ---------- */
  function bars(list, title) {
    const max = Math.max(1, ...list.map((x) => x.v)), step = Math.ceil(list.length / 6);
    return `<figure class="dv-fig"><figcaption>${title}</figcaption><div class="dv-plot"><span class="dv-max">${big(max)}</span>` + list.map((x) => `<i class="dv-col" tabindex="0" data-tip="${esc(x.tip)}" aria-label="${esc(x.tip)}"><b style="height:${x.v ? Math.max(3, x.v / max * 100) : 0}%"></b></i>`).join('') + '</div><div class="dv-axis">' + list.map((x, i) => `<span>${i % step === 0 ? esc(x.x) : ''}</span>`).join('') + '</div></figure>';
  }
  const table = (head, rows, empty) => (rows.length ? `<div class="dv-scroll"><table class="dict-table dc-tab dv-tab"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => '<tr>' + r.map((c, i) => `<td data-t="${head[i]}">${c}</td>`).join('') + '</tr>').join('')}</tbody></table></div>` : `<p class="dc-note">${empty}</p>`);
  const card = (name, value, sub) => `<div class="dv-card"><span>${name}</span><b>${value}</b><small>${sub}</small></div>`;
  const weekOf = (m) => esc(m.from + ' – ' + m.to);

  /* ---------- история: кто, что и когда сделал ----------
     Лента собирается из четырёх списков: действия, скачанные меню, правки словаря, сбои. Новое появляется само, пока вкладка открыта.
     Каждый список загружен до своей границы, поэтому показываем только время, за которое есть все четыре: пропусков в ленте нет. */
  const ACT = { in: ['come', 'Вход на сайт'], open: ['come', 'Сайт открыт'], out: ['come', 'Выход'], file: ['menu', 'Загружен файл'], close: ['menu', 'Сеанс завершён'], check: ['dict', 'Запущена проверка ИИ'], xls: ['dict', 'Словарь скачан в Excel'], copy: ['dict', 'Сделана копия словаря'], back: ['dict', 'Словарь возвращён из копии'],
    name: ['set', 'Имя изменено'], key: ['set', 'Ключ ИИ'], note: ['set', 'Объявление'], nofails: ['set', 'Список сбоев очищен'], phone: ['set', 'Вход по коду'] };
  const KINDS = [['', 'Все действия'], ['come', 'Входы и выходы'], ['menu', 'Файлы и меню'], ['dict', 'Словарь'], ['set', 'Настройки'], ['fail', 'Сбои']], LISTS = [['menus', 't'], ['menus', 'at'], ['edits', 'at'], ['fails', 'at']];
  let hist = null, hbad = '', hday = '', hkind = '', hwho = '', hmany = 150, hstop = [], hturn = 0;
  const unwatch = () => { hturn++; hstop.forEach((f) => f()); hstop = []; };
  function watch() {
    unwatch(); hist = null; hbad = ''; const { S, db } = api(), my = hturn, src = LISTS.map(() => null), d = hday ? new Date(hday + 'T00:00') : null, from = d && d.getTime(), to = d && d.setDate(d.getDate() + 1);
    hstop = LISTS.map(([col, f], i) => S.onSnapshot(S.query(S.collection(db, col), ...(d ? [S.where(f, '>=', from), S.where(f, '<', to)] : []), S.orderBy(f, 'desc'), S.limit(hmany)), { includeMetadataChanges: true }, (snap) => {
      if (my !== hturn) return; if (document.getElementById('devPanel').classList.contains('hide')) { unwatch(); return; }      // панель закрыли: больше не слушаем
      if (snap.metadata.fromCache) return;
      src[i] = snap.docs.map((x) => step(i, x.data())).filter((x) => x.t > 0); src[i].full = snap.size === hmany; if (src.some((x) => !x)) return;
      const cut = Math.max(0, ...src.map((a) => (a.full && a.length ? a[a.length - 1].t : 0)));
      hist = { rows: src.flat().filter((x) => x.t >= cut).sort((a, b) => b.t - a.t), cut }; paintHist();
    }, (e) => { if (my !== hturn) return; console.error(e); unwatch(); hbad = e.code === 'permission-denied' ? 'сервер не открыл журнал, проверьте правила Firestore' : 'сервер ответил ошибкой: ' + (e.code || e.message); paintHist(); }));
  }
  /* строка ленты: k — вид, what — что сделано, sub — подробности */
  function step(i, x) {
    const r = { t: Number(x[LISTS[i][1]]) || 0, who: String(who(x)) };
    if (i === 0) { const a = Object.hasOwn(ACT, x.act) ? ACT[x.act] : ['set', String(x.act)]; return Object.assign(r, { k: a[0], what: a[1], sub: String(x.d || '') }); }
    if (i === 1) return Object.assign(r, { k: 'menu', what: 'Скачано меню: ' + x.what + ', ' + x.fmt, sub: x.from + ' – ' + x.to + ', блюд: ' + x.n + (x.miss ? ', без перевода: ' + x.miss : '') + (x.wait ? ', не проверено: ' + x.wait : '') });
    if (i === 3) return Object.assign(r, { k: 'fail', what: 'Сбой: ' + x.where, sub: String(x.text || '') });
    const it = x.items || [], g = { hand: [], typo: [], del: [], ai: [], add: [] }; it.forEach((y) => g[y.to ? 'typo' : y.del ? 'del' : y.s === 'h' ? 'hand' : y.why ? 'ai' : 'add'].push(y));
    const names = (a) => { const u = [...new Set(a.map((y) => y.to ? y.ru + ' → ' + y.to : y.ru))]; return u.slice(0, 4).join(', ') + (u.length > 4 ? ' и ещё ' + (u.length - 4) : ''); };
    const one = (y) => y.ru + ' (' + (NAME[y.l] || '') + '): ' + (y.was ? y.was + ' → ' : '') + (y.now || 'убрано');
    const say = [['hand', 'Перевод изменён вручную', (a) => a.slice(0, 3).map(one).join('; ') + (a.length > 3 ? ' и ещё ' + (a.length - 3) : '')], ['del', 'Удалено из словаря', names], ['typo', 'Исправлена опечатка', names], ['ai', 'ИИ исправил перевод', names], ['add', 'Новое в словаре', names]].filter(([n]) => g[n].length);
    return Object.assign(r, { k: 'dict', what: say.map(([, s]) => s).join(', ').replace(/, ([А-Я])(?=[а-я])/g, (m, c) => ', ' + c.toLowerCase()) || 'Переводы проверены: ' + (x.ok || 0), sub: say.map(([n, , f]) => f(g[n])).join('; ') });
  }
  const hm = (t) => { const d = new Date(t); return p2(d.getHours()) + ':' + p2(d.getMinutes()); }, dayName = (t) => {
    const d = new Date(t), a = new Date(), s = d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: d.getFullYear() === a.getFullYear() ? undefined : 'numeric' }); a.setHours(0, 0, 0, 0);
    const b = new Date(a); b.setDate(b.getDate() - 1); return t >= a.getTime() ? 'Сегодня, ' + s : t >= b.getTime() ? 'Вчера, ' + s : s[0].toUpperCase() + s.slice(1);
  };
  function histList() {
    if (hbad) return `<div class="dc-line bad"><b>История: ${esc(hbad)}</b></div>`; if (!hist) return '<p class="dc-note">Загружаю историю…</p>';
    const list = hist.rows.filter((r) => (!hkind || r.k === hkind) && (!hwho || r.who === hwho)); let day = '', html = '';
    list.forEach((r) => { const d = dayName(r.t); if (d !== day) { html += (day ? '</ul>' : '') + `<h4>${esc(d)}</h4><ul>`; day = d; } html += `<li class="${r.k}"><time title="${when(r.t)}:${p2(new Date(r.t).getSeconds())}">${hm(r.t)}</time><b>${esc(r.who)}</b><span>${esc(r.what)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span></li>`; });
    return (html ? html + '</ul>' : '<p class="dc-note">' + (hkind || hwho || hday ? 'По этому выбору действий нет.' : 'Действий пока нет.') + '</p>') + (hist.cut ? `<p class="dc-note">Показано с ${when(hist.cut)}.</p><div class="dc-more"><button type="button" class="tl-btn" data-a="older">Показать раньше</button></div>` : '');
  }
  /* поля отбора не перерисовываем: их могут как раз менять */
  function paintHist() {
    const at = box && $('#dvHist', box), s = box && $('#dvWho', box); if (!at) return;
    const names = [...new Set([...(hist ? hist.rows.map((r) => r.who) : []), ...(hwho ? [hwho] : [])])].sort((a, b) => a.localeCompare(b)), html = '<option value="">Все</option>' + names.map((n) => `<option${n === hwho ? ' selected' : ''}>${esc(n)}</option>`).join('');
    if (s.innerHTML !== html) s.innerHTML = html; at.innerHTML = histList(); $('[data-a="allday"]', box).hidden = !hday;
  }

  const VIEW = {
    hist() {
      setTimeout(paintHist, 0);
      return `<div class="dc-add dv-form dv-filt"><label>День<input type="date" id="dvDay" value="${hday}" max="${api().today()}"></label><label>Что<select id="dvKind">${KINDS.map(([k, n]) => `<option value="${k}"${k === hkind ? ' selected' : ''}>${n}</option>`).join('')}</select></label><label>Кто<select id="dvWho"></select></label><button type="button" class="tl-btn" data-a="allday" hidden>Все дни</button></div><div id="dvHist" class="dv-hist"></div>`;
    },
    sum() {
      const s = spend(), now = new Date(), month = data.menus.filter((m) => { const d = new Date(m.at); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); }), L = data.menus[0];
      const uniq = (a) => new Set(a.map((m) => m.from)).size, is = D.issues(), recent = data.fails.filter((f) => f.at > Date.now() - 7 * DAY), ed = data.edits.filter((e) => e.at > Date.now() - 7 * DAY);
      const top = Object.entries(s.models).sort((a, b) => b[1].req - a[1].req)[0], left = !top ? (s.hand ? 'осталось около ' + s.hand : 'сегодня не использовался') : top[1].left === null ? 'лимит не указан, впишите его во вкладке «ИИ»' : top[1].full ? 'лимит модели ' + esc(top[0]) + ' исчерпан' : 'осталось около ' + top[1].left + ' из ' + top[1].lim;
      const days = Array.from({ length: 30 }, (_, i) => J.day(Date.now() - (29 - i) * DAY)), mon = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.getTime(); };
      const weeks = Array.from({ length: 12 }, (_, i) => { const d = new Date(mon(Date.now())); d.setDate(d.getDate() - (11 - i) * 7); return d; });
      return '<div class="dv-cards">' + card('Меню за месяц', uniq(month), many(uniq(month), 'неделя', 'недели', 'недель') + ' с готовым меню<br>скачиваний: ' + month.length + ', за всё время: ' + data.total) +
        card('Последнее меню', L ? esc(who(L)) : '—', L ? when(L.at) + '<br>' + weekOf(L) + ', ' + esc(L.what) + ', ' + esc(L.fmt) : 'меню ещё не скачивали') +
        card('ИИ сегодня', big(s.today.req) + ' <em>' + many(s.today.req, 'запрос', 'запроса', 'запросов') + '</em>', left + '<br>обновится в ' + resets()) +
        card('Словарь', big(D.size()), 'не проверено: ' + is.wait.length + ', без перевода: ' + is.empty.length + '<br>правок за неделю: ' + ed.reduce((n, e) => n + (e.n || 0), 0)) +
        card('Сбои за 7 дней', recent.length, recent.length ? esc(recent[0].where) + ', ' + when(recent[0].at) : 'всё спокойно') + '</div>' +
        bars(weeks.map((d) => { const a = data.menus.filter((m) => mon(m.at) === d.getTime()), n = uniq(a), x = p2(d.getDate()) + '.' + p2(d.getMonth() + 1); return { v: n, x, tip: 'Неделя с ' + x + ': меню ' + n + ', скачиваний ' + a.length }; }), 'Меню по неделям') +
        bars(days.map((d) => { const x = s.days[d] || { req: 0, busy: 0 }; return { v: x.req, x: dm(d), tip: dm(d) + ': запросов ' + x.req + (x.busy ? ', отказов по лимиту ' + x.busy : '') }; }), 'Запросы к ИИ за 30 дней');
    },
    menus() {
      const by = {}; data.menus.forEach((m) => { by[who(m)] = (by[who(m)] || 0) + 1; }); if (!by[person]) person = '';
      const list = data.menus.filter((m) => !person || who(m) === person);
      return '<div class="dc-chips">' + [['', 'Все', data.menus.length], ...Object.entries(by).map(([n, c]) => [n, n, c])].map(([v, n, c]) => `<button type="button" class="tl-chip${v === person ? ' on' : ''}" data-p="${esc(v)}">${esc(n)} ${c}</button>`).join('') + '</div>' +
        table(['Когда', 'Кто', 'Неделя', 'Что скачали', 'Блюд', 'Без перевода'], list.slice(0, 200).map((m) => [when(m.at), '<b>' + esc(who(m)) + '</b>', weekOf(m), esc(m.what) + ', ' + esc(m.fmt) + '<small>' + esc(m.file) + '</small>', m.n, m.miss || m.wait ? (m.miss || 0) + (m.wait ? '<small>не проверено: ' + m.wait + '</small>' : '') : '0']), 'Скачанных меню пока нет.') + (data.total > data.menus.length ? '<p class="dc-note">Показаны последние ' + data.menus.length + ' из ' + data.total + '.</p>' : '');
    },
    edits() { return `<div class="dc-add"><input id="dvWord" placeholder="Найти блюдо…" value="${esc(word)}" autocomplete="off" aria-label="Найти блюдо"></div><div id="dvEdits">${editList()}</div>`; },
    ai() {
      const s = spend(), a = api().shared.ai || {}, key = typeof a.key === 'string' ? a.key : '';
      return '<p class="dc-note">Google не сообщает остаток по ключу. Сайт считает свои запросы сам и вычитает их из лимита. Лимит действует на каждую модель отдельно и обновляется в ' + resets() + ' по вашему времени. Если этим ключом пользуются где-то ещё, те запросы здесь не видны.</p>' +
        `<form class="dc-add dv-form" id="dvKey"><label>Ключ ИИ для всех компьютеров<input name="key" type="password" autocomplete="off" placeholder="${key ? 'Задан, заканчивается на ' + esc(key.slice(-4)) : 'Не задан'}"></label><label>Запросов в день на модель<input name="limit" type="number" min="0" step="1" value="${Number(a.limit) || ''}" placeholder="Сколько даёт Google"></label><button class="tl-btn dc-hot">Сохранить</button>${key ? '<button type="button" class="tl-btn" data-a="nokey">Убрать ключ</button>' : ''}</form>` +
        '<h3>Сегодня по моделям</h3>' + table(['Модель', 'Запросов', 'Лимит', 'Осталось'], Object.entries(s.models).sort((x, y) => y[1].req - x[1].req).map(([n, m]) => [esc(n), m.req + (m.busy ? '<small>отказов по лимиту: ' + m.busy + '</small>' : ''), m.lim || 'не указан', m.full ? '<b>0</b><small>исчерпан в ' + when(m.full).slice(-5) + '</small>' : m.left === null ? '—' : 'около ' + m.left]), 'Сегодня ИИ не вызывали.') +
        '<h3>По дням</h3>' + table(['День', 'Запросов', 'Отказов по лимиту', 'Ошибок', 'Отправлено текста', 'Получено текста'], Object.entries(s.days).sort((x, y) => (x[0] < y[0] ? 1 : -1)).map(([d, x]) => [dm(d), x.req, x.busy, x.err, big(x.tin), big(x.tout)]), 'За 30 дней запросов не было.') +
        '<h3>Кто пользовался за 30 дней</h3>' + table(['Кто', 'Запросов', 'Текста всего'], Object.entries(s.people).sort((x, y) => y[1].req - x[1].req).map(([n, x]) => [esc(n), x.req, big(x.t)]), 'Пока никто.') + '<p class="dc-note">Текст посчитан в токенах: это единица, в которой Google считает расход, примерно несколько букв.</p>';
    },
    copies() {
      return '<p class="dc-note">Копия делается сама раз в день, когда первый человек входит в общий словарь. Хранятся последние ' + KEEP + ', более старые удаляются.</p><div class="dc-cmds"><button type="button" class="tl-btn dc-hot" data-a="copy">Сделать копию сейчас</button></div>' +
        table(['Копия', 'Блюд', 'Кто открыл', ''], data.copies.map((c) => [when(c.at), c.n, esc(who(c)), `<button type="button" class="tl-btn" data-back="${esc(c.id)}">Вернуть словарь</button> <button type="button" class="tl-btn" data-xls="${esc(c.id)}">Excel</button>`]), 'Копий пока нет.');
    },
    fails() { return (data.fails.length ? '<div class="dc-cmds"><button type="button" class="tl-btn" data-a="nofails">Очистить список</button></div>' : '') + table(['Когда', 'У кого', 'Где', 'Что случилось'], data.fails.map((f) => [when(f.at), '<b>' + esc(who(f)) + '</b>', esc(f.where), esc(f.text) + '<small>' + esc(f.page) + '</small>']), 'Сбоев нет.'); },
    note() {
      const n = api().shared.note || {};
      return '<p class="dc-note">Объявление появится вверху сайта у всех, кто вошёл в общий словарь, без обновления страницы. Каждый закроет его кнопкой «Понятно».</p>' +
        `<form class="dv-note" id="dvNote"><textarea name="text" maxlength="500" rows="4" placeholder="Например: в пятницу до 12:00 меню не загружайте" aria-label="Текст объявления">${esc(n.text || '')}</textarea><div class="dc-cmds"><button class="tl-btn dc-hot">Показать всем</button>${n.text ? '<button type="button" class="tl-btn" data-a="nonote">Убрать объявление</button>' : ''}</div></form>` + (n.text ? '<p class="dc-note">Сейчас показано с ' + when(n.at) + '.</p>' : '');
    }
  };

  /* ---------- вход по коду с телефона ----------
     Сам вход и запросы к Firebase — phone в dict-cloud.js. pair — идёт подключение: ключ, картинка и ввод первого кода */
  const P = () => window.dictCloud.phone; let pair = null, pmsg = '', setup = false, pbusy = false;
  const field = (name, label, code) => `<label>${label}<input name="${name}" ${code ? 'inputmode="numeric" maxlength="7" autocomplete="one-time-code" placeholder="6 цифр"' : 'type="password" autocomplete="current-password"'} required></label>`;
  VIEW.phone = () => {
    const at = P().since(), go = (n) => `<button class="tl-btn dc-hot"${pbusy ? ' disabled' : ''}>${pbusy ? 'Проверяю…' : n}</button>`, bad = pmsg ? `<p class="dc-err" role="alert">${esc(pmsg)}</p>` : '';
    const top = '<p class="dc-note">Кроме пароля сайт спросит 6 цифр из приложения на вашем телефоне (Google Authenticator, Microsoft Authenticator). Только для вас: у сотрудников вход не меняется. Код проверяет сервер, один раз при входе, до выхода.</p>';
    if (pair) return top + `<div class="dv-pair"><div class="dv-qr">${pair.qr || '<p class="dc-note">Картинка не загрузилась, введите ключ вручную.</p>'}</div><div><ol><li>Откройте приложение на телефоне, нажмите «+» и «Сканировать QR-код».</li><li>Не сканируется: введите ключ вручную.<br><code>${esc(pair.key)}</code></li><li><b>Запишите этот ключ на бумаге.</b> С ним коды можно получить на новом телефоне. Потом сайт его не покажет.</li><li>Введите код из приложения.</li></ol>
      <form class="dc-add dv-form" id="dvPair">${field('code', 'Код с телефона', true)}${go('Подключить')}<button type="button" class="tl-btn" data-a="nopair">Отмена</button>${bad}</form></div></div>`;
    if (at !== null) return top + `<div class="dc-line dv-ok"><b>Телефон подключён${at ? ' ' + when(at) : ''}</b><span>На других компьютерах, где вы вошли раньше, один раз нажмите «Выйти» и войдите с кодом.</span></div>
      <h3>Отключить или сменить телефон</h3><p class="dc-note">После отключения хватит одного пароля. Новый телефон подключается здесь же. Телефон потерян, а ключа на бумаге нет: в README раздел «Вход по коду».</p><form class="dc-add dv-form" id="dvOff">${field('pass', 'Пароль')}${field('code', 'Код с телефона', true)}${go('Отключить')}${bad}</form>`;
    return top + `<div class="dc-line"><b>Телефон не подключён</b><span>Для входа хватает пароля.</span></div><form class="dc-add dv-form" id="dvPhone">${field('pass', 'Ваш пароль от этого сайта')}${go('Подключить телефон')}${bad}</form>` + (setup ? `<h3>Сначала один раз включите коды в Firebase</h3><ol class="dv-steps">
      <li>Откройте <a href="https://console.firebase.google.com/project/gen-menu/authentication/settings" target="_blank" rel="noopener">Firebase → Authentication → Settings</a> и нажмите обновление до Identity Platform (Upgrade). Карта не нужна, бесплатно до 3000 входящих людей в день.</li>
      <li>Откройте <a href="https://shell.cloud.google.com/?project=gen-menu&show=terminal" target="_blank" rel="noopener">Google Cloud Shell</a> с того же аккаунта Google, где создан проект.</li>
      <li>Вставьте команду, нажмите Enter, в окне Google нажмите «Авторизовать». <button type="button" class="tl-btn" data-a="cmd">Скопировать команду</button><pre>${esc(command())}</pre></li>
      <li>Появилось «ГОТОВО»: вернитесь сюда и снова нажмите «Подключить телефон».</li></ol>` : '');
  };
  /* Команда для Cloud Shell: включает коды в проекте и отмечает почту разработчика проверенной, без этого Firebase телефон не подключит */
  const command = () => `P=gen-menu; E='${P().mail().replace(/'/g, '')}'; U=https://identitytoolkit.googleapis.com; T=$(gcloud auth print-access-token)
q() { curl -s -X "$1" "$U/$2" -H "Authorization: Bearer $T" -H "X-Goog-User-Project: $P" -H 'Content-Type: application/json' -d "$3"; }
A=$(q PATCH "admin/v2/projects/$P/config?updateMask=mfa" '{"mfa":{"providerConfigs":[{"state":"ENABLED","totpProviderConfig":{"adjacentIntervals":1}}]}}')
I=$(q POST "v1/projects/$P/accounts:lookup" "{\\"email\\":[\\"$E\\"]}" | grep -o '"localId": *"[^"]*"' | cut -d'"' -f4)
B=$(q POST "v1/projects/$P/accounts:update" "{\\"localId\\":\\"$I\\",\\"emailVerified\\":true}")
if echo "$A" | grep -q totpProviderConfig && echo "$B" | grep -q '"localId"'; then echo ГОТОВО; else echo "НЕ ПОЛУЧИЛОСЬ: $A $B"; fi`;
  const why = (e) => {
    const c = e.code || '';
    if (/wrong-password|invalid-credential/.test(c)) return 'Неверный пароль.';
    if (/invalid-verification-code|missing-code/.test(c)) return 'Неверный код. Подождите новый и введите его. Время на телефоне должно быть точным.';
    if (/operation-not-allowed|unverified-email/.test(c)) { setup = true; return 'Коды в Firebase ещё не включены.'; }
    if (/too-many/.test(c)) return 'Слишком много попыток. Подождите несколько минут.';
    if (/timeout|expired|session|recent-login/.test(c)) { pair = null; return 'Время вышло. Начните заново.'; }
    return /network/.test(c) ? 'Нет связи с сервером.' : 'Не получилось: ' + (c || e.message);
  };
  async function turn(f) { if (pbusy) return; pbusy = true; pmsg = ''; draw(); try { await f(); } catch (e) { console.warn('вход по коду:', e); pmsg = why(e); } pbusy = false; draw(); const i = $('#dvPair input, #dvPhone input, #dvOff input', box); if (i && tab === 'phone') i.focus(); }
  const qrLib = () => (window.qrcode ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'qr.js' + (/\?v=\d+/.exec($('script[src^="dict-cloud.js"]').getAttribute('src')) || [''])[0]; s.onload = ok; s.onerror = no; document.head.append(s); }));
  const connect = (pw) => turn(async () => {
    const p = await P().start(pw); setup = false;
    try { await qrLib(); const q = window.qrcode(0, 'M'); q.addData(p.url); q.make(); p.qr = q.createSvgTag({ cellSize: 4, margin: 16, scalable: true, alt: 'QR-код для приложения' }); } catch (e) { console.warn('QR-код:', e); }      // не нарисовался: ключ можно ввести вручную
    pair = p;
  });

  /* ---------- правки словаря ---------- */
  const FROM = { file: 'из файла', ai: 'ИИ', google: 'Google', hand: 'вручную' };
  const now = (it) => D.value(it.ru, it.l);
  function editList() {
    const q = word.trim().toLowerCase(), out = data.edits.map((e, i) => ({ e, i, items: (e.items || []).map((it, j) => ({ it, j })).filter(({ it }) => !q || it.ru.toLowerCase().includes(q)) })).filter((x) => (q ? x.items.length : x.items.length || x.e.ok));
    if (!out.length) return '<p class="dc-note">' + (q ? 'По этому блюду правок не найдено.' : 'Правок пока нет.') + '</p>';
    const rank = ({ it }) => (it.why ? 0 : it.del ? 1 : it.was ? 2 : 3);             // исправления ИИ, удаления и замены выше новых переводов
    return out.map(({ e, i, items }) => {
      items.sort((x, y) => rank(x) - rank(y));
      const row = ({ it, j }) => {
        const src = it.why ? 'исправил ИИ: ' + it.why : it.now ? (it.s === 'h' ? 'вручную' : FROM[it.o] || '') : '';
        const can = it.to ? D.right(it.ru) !== it.ru : it.del ? !D.has(it.ru) : now(it) !== it.was;
        return `<li><span><b>${esc(it.ru)}</b> ` + (it.to ? '→ ' + esc(it.to) + ' <small>исправлена опечатка</small>' : it.del ? 'удалено' : `<small>${NAME[it.l] || ''}</small> ` + (it.was ? '<s>' + esc(it.was) + '</s> → ' : '') + (it.now ? esc(it.now) : '<i>убрано</i>') + (src ? ` <small>${esc(src)}</small>` : '')) + `</span>${can && (it.del || it.was) ? `<button type="button" class="tl-btn" data-r="${i}.${j}">Вернуть</button>` : ''}</li>`;
      };
      const head = [items.length && 'правок: ' + items.length, e.ok && 'проверено: ' + e.ok].filter(Boolean).join(', '), body = '<ul>' + items.slice(0, 6).map(row).join('') + '</ul>' + (items.length > 6 ? `<details><summary>Ещё ${items.length - 6}</summary><ul>${items.slice(6).map(row).join('')}</ul></details>` : '');
      return `<section class="dv-edit"><h4>${when(e.at)} · ${esc(who(e))} <small>${head}</small></h4>${items.length ? body : ''}</section>`;
    }).join('') + (data.edits.length >= more ? '<div class="dc-more"><button type="button" class="tl-btn" data-a="more">Показать раньше</button></div>' : '');
  }
  function revert(it) {
    if (it.to) { D.bring([{ ru: it.ru, kk: it.kk, en: it.en }]); D.keepName(it.ru); }      // прежние переводы и запрет исправлять снова
    else if (it.del) D.bring([{ ru: it.ru, kk: it.kk, en: it.en }]); else D.set(it.ru, it.l, it.was, { s: 'h', o: 'hand' });
    window.say('«' + it.ru + '»: ' + (it.to ? 'название больше не исправляется.' : it.del ? 'возвращено в словарь.' : 'вернули «' + it.was + '».'));
  }

  /* ---------- копии ---------- */
  async function copyRows(id) {
    const { S, db } = api(), c = data.copies.find((x) => x.id === id), parts = await Promise.all(Array.from({ length: c.parts }, (_, i) => S.getDoc(S.doc(db, 'parts', id + '~' + i))));
    if (parts.some((p) => !p.exists())) throw new Error('копия повреждена'); return { c, rows: JSON.parse(parts.map((p) => p.data().s).join('')) };
  }

  /* ---------- окно ---------- */
  function draw() {
    if (!box) return;
    box.innerHTML = '<div class="dv-tabs" role="tablist">' + TABS.map(([k, n]) => `<button type="button" role="tab" aria-selected="${k === tab}" class="tl-chip${k === tab ? ' on' : ''}" data-tab="${k}">${n}</button>`).join('') + `<button type="button" class="tl-btn dv-again" data-a="again">${data ? 'Обновить' : 'Загружаю…'}</button></div>` +
      (trouble ? `<div class="dc-line bad"><b>Панель: ${esc(trouble)}</b></div>` : '') + (data || tab === 'phone' || tab === 'hist' ? `<div class="dv-body">${VIEW[tab]()}</div>` : trouble ? '' : '<p class="dc-note">Загружаю данные…</p>');
  }
  const save = async (id, x) => { const { S, db, sign } = api(); await S.setDoc(S.doc(db, 'set', id), Object.assign({}, x, { at: Date.now() }, sign())); };
  const settle = () => new Promise((r) => setTimeout(r, 300));                     // настройки приходят обратно через подписку
  async function act(f, done) { try { await f(); await settle(); if (done) window.say(done); } catch (e) { console.error(e); window.say('Не удалось: ' + (e.code || e.message), true); } draw(); }

  async function click(e) {
    const b = e.target.closest('button'); if (!b) return; const s = b.dataset;
    if (s.tab) { tab = s.tab; pmsg = ''; if (tab === 'hist') watch(); else unwatch(); draw(); } else if ('p' in s) { person = s.p; draw(); }
    else if (s.r) { const [i, j] = s.r.split('.'); revert(data.edits[i].items[j]); $('#dvEdits', box).innerHTML = editList(); }
    else if (s.xls) act(async () => { const { c, rows } = await copyRows(s.xls); M.excel(rows.sort((x, y) => x.ru.localeCompare(y.ru)).map((x) => [x.ru, x.kk ? x.kk.v : '', x.en ? x.en.v : '', M.mark(x)[1]]), 'Копия_словаря_от_' + c.id.slice(0, 10)); });
    else if (s.back) act(async () => {
      const { c, rows } = await copyRows(s.back), d = D.compare(rows);
      if (!d.add && !d.edit && !d.del) { window.say('Словарь и так совпадает с этой копией.'); return; }
      if (!confirm('Вернуть словарь на ' + when(c.at) + '?\n\nПоявится блюд: ' + d.add + '\nИзменится: ' + d.edit + '\nУдалится: ' + d.del + '\n\nЭто увидят все, кто работает в общем словаре.')) return;
      await api().saveCopy(api().today() + '_' + p2(new Date().getHours()) + p2(new Date().getMinutes()) + p2(new Date().getSeconds())); D.replace(d.to); J.act('back', 'на ' + when(c.at)); await load(); window.say('Словарь возвращён на ' + when(c.at) + '. Перед этим сделана копия.');
    });
    else if (s.a === 'older') { hmany += 300; watch(); } else if (s.a === 'allday') { hday = $('#dvDay', box).value = ''; hmany = 150; watch(); paintHist(); }
    else if (s.a === 'nopair') { pair = null; pmsg = ''; draw(); }
    else if (s.a === 'cmd') navigator.clipboard.writeText(command()).then(() => window.say('Команда скопирована.'), () => window.say('Не скопировалось: выделите текст команды вручную.', true));
    else if (s.a === 'again') refresh(); else if (s.a === 'more') { more += 100; refresh(); }
    else if (s.a === 'copy') act(async () => { const d = new Date(); await api().saveCopy(api().today() + '_' + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds())); J.act('copy', M.dishes(D.size())); await load(); }, 'Копия словаря сделана.');
    else if (s.a === 'nofails') { if (confirm('Удалить из журнала все сбои? Вернуть их будет нельзя.')) act(async () => { const { S, db } = api(), all = await S.getDocs(S.collection(db, 'fails')); await wipe(all.docs.map((d) => ['fails', d.id])); J.act('nofails', 'записей: ' + all.size); await load(); }, 'Список сбоев очищен.'); }
    else if (s.a === 'nonote') act(async () => { await save('note', { text: '' }); J.act('note', 'убрано'); }, 'Объявление убрано.');
    else if (s.a === 'nokey') { if (confirm('Убрать общий ключ ИИ? На других компьютерах ИИ перестанет работать, пока вы не зададите новый. Где сейчас нет связи с сервером, ключ исчезнет, когда она появится.')) act(async () => { await save('ai', { key: '', limit: Number((api().shared.ai || {}).limit) || 0 }); J.act('key', 'общий ключ убран'); }, 'Общий ключ убран.'); }
  }
  function submit(e) {
    e.preventDefault(); const f = e.target, code = f.code ? f.code.value.replace(/\D/g, '') : '';
    if (f.code && code.length !== 6) { pmsg = 'Код состоит из 6 цифр.'; draw(); return; }
    if (f.id === 'dvPhone') connect(f.pass.value);
    if (f.id === 'dvPair') turn(async () => { await pair.done(code); pair = null; J.act('phone', 'телефон подключён'); window.say('Телефон подключён. Со следующего входа сайт спросит код.'); });
    if (f.id === 'dvOff') { const pw = f.pass.value; if (confirm('Отключить вход по коду? Для входа снова хватит одного пароля.')) turn(async () => { await P().off(pw, code); J.act('phone', 'телефон отключён'); window.say('Телефон отключён.'); }); }
    if (f.id === 'dvNote') { const t = f.text.value.trim(); if (!t) { window.say('Напишите текст объявления.', true); return; } act(async () => { await save('note', { text: t }); J.act('note', t); }, 'Объявление показано всем.'); }
    if (f.id === 'dvKey') { const old = api().shared.ai || {}, key = f.key.value.trim(), limit = Math.max(0, Math.round(Number(f.limit.value) || 0)); act(async () => { await save('ai', { key: key || old.key || '', limit }); J.act('key', (key ? 'задан новый общий ключ, ' : '') + 'лимит в день: ' + (limit || 'не указан')); }, 'Настройки ИИ сохранены для всех компьютеров.'); }
  }
  function open(t) {
    const m = M.modal('devPanel', 'Панель разработчика', true);
    if (!box) {
      box = $('.modal-body', m); box.addEventListener('click', click); box.addEventListener('submit', submit);
      box.addEventListener('input', (e) => { if (e.target.id === 'dvWord') { word = e.target.value; $('#dvEdits', box).innerHTML = editList(); } });
      box.addEventListener('change', (e) => { const v = e.target.value, id = e.target.id; if (id === 'dvDay') { hday = v; hmany = v ? 1000 : 150; watch(); } else if (id === 'dvKind') hkind = v; else if (id === 'dvWho') hwho = v; else return; paintHist(); });
      const tip = document.createElement('div'); tip.className = 'dv-tip'; tip.hidden = true; m.append(tip);
      const on = (e) => { const c = e.target.closest && e.target.closest('.dv-col'); tip.hidden = !c; if (!c) return; tip.textContent = c.dataset.tip; const r = c.getBoundingClientRect(), w = tip.offsetWidth; tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; tip.style.top = r.top - tip.offsetHeight - 6 + 'px'; };
      box.addEventListener('mouseover', on); box.addEventListener('focusin', on); box.addEventListener('mouseleave', () => { tip.hidden = true; }); box.addEventListener('scroll', () => { tip.hidden = true; }, true);
    }
    if (t) tab = t; m.classList.remove('hide'); refresh();
  }

  /* кнопка в шапке сайта, видна только разработчику */
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn alt'; btn.id = 'devBtn'; btn.textContent = 'Разработчик'; btn.onclick = () => window.dictCloud.panel();
  document.getElementById('outBtn').before(btn);
  const gate = () => { const ok = window.dictCloud.role() === 'dev'; btn.hidden = !ok; if (!ok) { unwatch(); hist = null; hday = hkind = hwho = ''; hmany = 150; data = pair = null; pmsg = ''; const m = document.getElementById('devPanel'); if (m) { M.shut(m); if (box) box.innerHTML = ''; } } };
  document.addEventListener('menu:role', gate); gate();
  return { open };
})();
