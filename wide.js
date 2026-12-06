/* =====================================================================
   wide.js — панель вида для карточек дней и мелкие удобства.
   Подключать ПОСЛЕ blizzard.js и ПЕРЕД session.js:
     <link rel="stylesheet" href="wide.css">   (после newyear.css)
     <script src="wide.js"></script>

   Что добавляет:
   • Панель над днями: Лента / Сетка, число дней в ряду (Авто, 2…7),
     «На высоту экрана», размер текста A− A+, показ KK / EN, «Компактно»,
     «Только отмеченные», поиск по блюдам (клавиша «/»).
   • В шапке дня: счётчик «9/12» и кнопка «Все / Снять».
     В разделителе приёма пищи: счётчик, по нажатию отмечает или снимает весь приём.
   • Настройки запоминаются в браузере.
   Разметку и функции сайта не меняет. Убери файл — всё как раньше.
   ===================================================================== */
(() => {
  'use strict';
  const box = document.getElementById('weekContainer');
  const step2 = document.getElementById('step2');
  const wrap = document.querySelector('.carousel-wrapper');
  if (!box || !step2 || !wrap) return;

  /* ---------- настройки ---------- */
  const LS = 'wdPrefs';
  const DEF = { view: 'ribbon', cols: 0, fit: true, fs: 1, kk: true, en: true, compact: false, only: false };
  let P = Object.assign({}, DEF);
  try { Object.assign(P, JSON.parse(localStorage.getItem(LS) || '{}')); } catch (e) { /* ignore */ }
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(P)); } catch (e) { /* ignore */ } };
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  P.fs = clamp(+P.fs || 1, 0.8, 1.5);

  /* ---------- панель ---------- */
  const bar = document.createElement('div');
  bar.className = 'wd-bar'; bar.id = 'wdBar';
  const colBtns = [0, 2, 3, 4, 5, 7].map((n) => `<button type="button" data-a="cols" data-v="${n}">${n || 'Авто'}</button>`).join('');
  bar.innerHTML =
    '<div class="wd-g wd-desk"><span class="wd-l">Вид</span>' +
      '<button type="button" data-a="view" data-v="ribbon" title="Дни в одну ленту, листать вбок">Лента</button>' +
      '<button type="button" data-a="view" data-v="grid" title="Все дни сразу, без горизонтальной прокрутки">Сетка</button></div>' +
    '<div class="wd-g wd-desk"><span class="wd-l">Дней в ряду</span>' + colBtns + '</div>' +
    '<div class="wd-g wd-desk" id="wdFitG"><button type="button" data-a="fit" title="Каждый день прокручивается сам, шапка и кнопки скачивания всегда на виду">На высоту экрана</button></div>' +
    '<div class="wd-g"><span class="wd-l">Текст</span>' +
      '<button type="button" data-a="fs" data-v="-1" aria-label="Меньше">A−</button><span class="wd-fsv" id="wdFsV"></span>' +
      '<button type="button" data-a="fs" data-v="1" aria-label="Больше">A+</button></div>' +
    '<div class="wd-g"><span class="wd-l">Показывать</span>' +
      '<button type="button" disabled aria-pressed="true">RU</button>' +
      '<button type="button" data-a="kk" title="Казахский">KK</button>' +
      '<button type="button" data-a="en" title="Английский">EN</button></div>' +
    '<div class="wd-g"><button type="button" data-a="compact" title="Плотнее строки: больше блюд на экране">Компактно</button>' +
      '<button type="button" data-a="only" title="Скрыть блюда без галочки">Только отмеченные</button></div>' +
    '<div class="wd-g wd-find"><input id="wdFind" type="search" placeholder="Найти блюдо…  ( / )" autocomplete="off" aria-label="Поиск блюд">' +
      '<span class="wd-found" id="wdFound" role="status"></span></div>';
  wrap.before(bar);

  const find = bar.querySelector('#wdFind'), found = bar.querySelector('#wdFound'), fsV = bar.querySelector('#wdFsV');
  const press = (sel, on) => bar.querySelectorAll(sel).forEach((b) => b.setAttribute('aria-pressed', on(b) ? 'true' : 'false'));

  /* ---------- применение настроек ---------- */
  function autoCols() {
    const w = wrap.clientWidth || innerWidth;
    return clamp(Math.floor(w / 340), 1, 7);
  }
  function apply() {
    step2.classList.toggle('wd-grid', P.view === 'grid');
    step2.classList.toggle('wd-fit', !!P.fit);
    step2.classList.toggle('wd-compact', !!P.compact);
    step2.classList.toggle('wd-only', !!P.only);
    step2.classList.toggle('wd-nokk', !P.kk);
    step2.classList.toggle('wd-noen', !P.en);
    const root = document.documentElement.style;
    root.setProperty('--fs', P.fs.toFixed(2));
    root.setProperty('--cols', String(P.cols || autoCols()));
    fsV.textContent = Math.round(P.fs * 100) + '%';
    press('[data-a="view"]', (b) => b.dataset.v === P.view);
    press('[data-a="cols"]', (b) => +b.dataset.v === P.cols);
    press('[data-a="fit"]', () => P.fit);
    press('[data-a="kk"]', () => P.kk);
    press('[data-a="en"]', () => P.en);
    press('[data-a="compact"]', () => P.compact);
    press('[data-a="only"]', () => P.only);
    const fitG = bar.querySelector('#wdFitG');
    if (fitG) fitG.style.opacity = P.view === 'grid' ? '.45' : '';
  }
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]'); if (!b || b.disabled) return;
    const a = b.dataset.a, v = b.dataset.v;
    if (a === 'view') P.view = v;
    else if (a === 'cols') P.cols = +v;
    else if (a === 'fs') P.fs = clamp(Math.round((P.fs + (+v) * 0.1) * 10) / 10, 0.8, 1.5);
    else P[a] = !P[a];
    save(); apply();
  });
  if (window.ResizeObserver) new ResizeObserver(() => { if (!P.cols) apply(); }).observe(wrap);
  else addEventListener('resize', () => { if (!P.cols) apply(); });

  /* ---------- поиск по блюдам ---------- */
  let ft = 0;
  function applyFind() {
    const q = find.value.trim().toLowerCase();
    let hits = 0;
    box.querySelectorAll('.item').forEach((r) => {
      const hit = !q || [...r.querySelectorAll('input[type="text"]')].some((i) => i.value.toLowerCase().includes(q));
      r.classList.toggle('wd-miss', !hit);
      if (q && hit) hits++;
    });
    box.querySelectorAll('.day-card').forEach((c) => c.classList.toggle('wd-empty', !!q && !c.querySelector('.item:not(.wd-miss)')));
    box.classList.toggle('wd-finding', !!q);
    found.textContent = q ? (hits ? 'Найдено: ' + hits : 'Ничего нет') : '';
  }
  find.addEventListener('input', () => { clearTimeout(ft); ft = setTimeout(applyFind, 120); });
  find.addEventListener('keydown', (e) => { if (e.key === 'Escape') { find.value = ''; applyFind(); find.blur(); } });
  addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest && e.target.closest('input,select,textarea')) return;
    if (document.querySelector('.modal-overlay:not(.hide)') || step2.classList.contains('hide')) return;
    e.preventDefault(); find.focus(); find.select();
  });

  /* ---------- счётчики и «все / снять» ---------- */
  const cbs = (root) => [...root.querySelectorAll('.item > input[type="checkbox"]')];
  function count(card) {
    const all = cbs(card), on = all.filter((c) => c.checked).length;
    const n = card.querySelector('.dc-n'), b = card.querySelector('.dc-all');
    if (n) n.textContent = on + '/' + all.length;
    if (b) b.textContent = on === all.length ? 'Снять' : 'Все';
    card.classList.toggle('is-off', all.length > 0 && on === 0);
    card.querySelectorAll('.meal-section').forEach((s) => {
      const c = cbs(s), k = c.filter((x) => x.checked).length, e = s.querySelector('.wd-cnt');
      if (e) e.textContent = k + '/' + c.length;
    });
  }
  function setAll(list, val) {
    list.forEach((c) => { if (c.checked !== val) { c.checked = val; c.dispatchEvent(new Event('change', { bubbles: true })); } });
  }
  box.addEventListener('change', (e) => {
    if (e.target.matches && e.target.matches('.item > input[type="checkbox"]')) {
      const card = e.target.closest('.day-card'); if (card) count(card);
      if (P.only) applyFind();
    }
  });
  box.addEventListener('click', (e) => {
    const d = e.target.closest('.dc-all');
    if (d) {
      e.preventDefault(); e.stopPropagation();
      const card = d.closest('.day-card'), list = cbs(card);
      setAll(list, !list.every((c) => c.checked)); count(card); return;
    }
    const m = e.target.closest('.wd-cnt');
    if (m) {
      e.preventDefault(); e.stopPropagation();
      const sec = m.closest('.meal-section'), list = cbs(sec);
      setAll(list, !list.every((c) => c.checked)); count(sec.closest('.day-card'));
    }
  });

  /* ---------- дополняем карточки (после каждой перерисовки недели) ---------- */
  function enhance() {
    box.querySelectorAll('.day-card').forEach((card) => {
      if (!card.dataset.wd) {
        card.dataset.wd = 1;
        const hd = card.querySelector('.day-header');
        if (hd && !hd.querySelector('.dc-tools')) {
          hd.insertAdjacentHTML('beforeend',
            '<span class="dc-tools"><span class="dc-n"></span>' +
            '<button type="button" class="dc-all" title="Отметить все блюда дня или снять отметки"></button></span>');
        }
        card.querySelectorAll('.meal-header').forEach((h) => {
          if (h.querySelector('.wd-cnt')) return;
          const s = document.createElement('button');
          s.type = 'button'; s.className = 'wd-cnt'; s.title = 'Отметить весь приём пищи или снять отметки';
          const t = h.firstChild;
          if (t && t.nodeType === 3) t.after(s); else h.prepend(s);
        });
        card.querySelectorAll('.item .item-body').forEach((body) => {
          const ins = body.querySelectorAll('input[type="text"]');
          const meta = [['ru', 'Русский'], ['kk', 'Қазақша (казахский)'], ['en', 'English (английский)']];
          ins.forEach((inp, i) => { if (meta[i]) { inp.lang = meta[i][0]; inp.title = meta[i][1]; } });
        });
      }
      count(card);
    });
    if (find.value.trim() || P.only) applyFind();
  }
  new MutationObserver(() => requestAnimationFrame(enhance)).observe(box, { childList: true });

  apply();
  enhance();
})();
