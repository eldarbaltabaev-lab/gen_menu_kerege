/* gulls.js — чайки на нижних кнопках.
   Нажали «Скачать неделю» или «Перевести всё»: на кнопку сыплется корм, прилетают чайки,
   садятся на край и клюют, пока задача выполняется. Корм кончился — подсыпаем ещё.
   Задача готова — чайки улетают. Пока чайки на кнопке, повторно её не нажать.
   Подключать после всех скриптов (после session.js). Убери файл — сайт работает как раньше.
   При системной настройке «уменьшить анимацию» чайки не прилетают. */
(() => {
  'use strict';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const IDS = ['weekDocx', 'weekJpeg', 'translateBtn', 'translateAiBtn'];
  const MIN_STAY = 1800;   /* даже быстрая задача: чайки успевают сесть и клюнуть */
  const rnd = (a, b) => a + Math.random() * (b - a);

  const GULL = '<svg viewBox="0 0 40 32" width="100%" height="100%" aria-hidden="true">' +
    '<path d="M18 25v6M23 25v6" stroke="#e08a3a" stroke-width="1.8" stroke-linecap="round"/>' +
    '<path d="M7 18L0 14.5 3.5 21z" fill="#33434b"/>' +
    '<ellipse cx="18" cy="20" rx="12" ry="7" fill="#fff" stroke="#b9c7cc"/>' +
    '<path d="M23 14q5 3 4 8l-6-1z" fill="#fff"/>' +
    '<circle cx="29" cy="12" r="5.5" fill="#fff" stroke="#b9c7cc"/>' +
    '<path d="M24 15q4 3 3 7" fill="none" stroke="#fff" stroke-width="3"/>' +
    '<circle cx="30.6" cy="11" r="1.1" fill="#16262c"/>' +
    '<path d="M34 11.6L39.6 13.4 34 14.6z" fill="#f2b33d"/>' +
    '<g class="g-wing"><path d="M9 17q9-7 19 0-8 5-19 3z" fill="#9fb1b9"/><path d="M9 17.4L3 16.4 8.6 20z" fill="#26343a"/></g>' +
    '</svg>';

  /* стили в файле, чтобы его можно было просто убрать */
  const css = document.createElement('style');
  css.textContent = `
  .btn.g-busy:disabled{opacity:1;cursor:progress;filter:saturate(.85)}
  .g-stage{position:absolute;left:0;right:0;bottom:100%;height:0;pointer-events:none;z-index:5}
  .g-crumb{position:absolute;bottom:-1px;width:6px;height:5px;border-radius:45%;background:#c98d4a;
    box-shadow:1px 0 0 #a8713a;animation:gDrop .55s cubic-bezier(.5,0,.8,.4) backwards;transition:transform .25s,opacity .25s}
  .g-crumb.s{width:4px;height:3px;background:#d9a560}
  .g-crumb.eaten{transform:scale(0);opacity:0}
  @keyframes gDrop{from{transform:translateY(-70px);opacity:0}30%{opacity:1}}
  .g-gull{position:absolute;bottom:-2px;width:52px;height:42px;margin-left:-26px;
    transition:transform .8s cubic-bezier(.3,.7,.3,1),opacity .6s}
  .g-gull .g-in{display:block;width:100%;height:100%;transform-origin:50% 100%}
  .g-gull.left svg{transform:scaleX(-1)}
  .g-gull.peck .g-in{animation:gPeck var(--pt,1.5s) ease-in-out var(--pd,0s) infinite}
  @keyframes gPeck{0%,52%,100%{transform:rotate(0)}62%{transform:rotate(var(--pk,26deg))}70%{transform:rotate(0)}78%{transform:rotate(var(--pk,26deg))}86%{transform:rotate(0)}}
  .g-gull .g-wing{transform-box:fill-box;transform-origin:50% 0}
  .g-gull.fly .g-wing{animation:gFlap .16s ease-in-out infinite alternate}
  @keyframes gFlap{from{transform:scaleY(1)}to{transform:scaleY(-1.3)}}
  [data-theme="dark"] .g-crumb{background:#e0b070}`;
  document.head.append(css);

  /* «Скачать неделю» не блокирует себя сама: блокируем на время работы, чтобы чайки знали, когда улетать */
  ['weekDocx', 'weekJpeg'].forEach((id) => {
    const b = document.getElementById(id);
    if (!b || typeof b.onclick !== 'function') return;
    const orig = b.onclick;
    b.onclick = async function (e) {
      if (b.disabled) return;
      b.disabled = true;
      try { return await orig.call(this, e); } finally { b.disabled = false; }
    };
  });

  function sprinkle(st, n) {
    for (let i = 0; i < n; i++) {
      const c = document.createElement('i');
      c.className = 'g-crumb' + (Math.random() < .4 ? ' s' : '');
      c.style.left = rnd(8, 92).toFixed(1) + '%';
      c.style.animationDelay = rnd(0, .45).toFixed(2) + 's';
      st.el.append(c);
    }
  }

  function clear(st) { clearInterval(st.eat); st.timers.forEach(clearTimeout); }

  function start(btn) {
    if (btn._g) {
      if (!btn._g.leaving) return;
      clear(btn._g); btn._g.el.remove(); btn._g = null;   /* нажали снова, пока улетали: новая стая */
    }
    const el = document.createElement('span'); el.className = 'g-stage';
    btn.classList.add('g-busy'); btn.append(el);
    const st = btn._g = { el, t0: Date.now(), timers: [], gulls: [] };
    sprinkle(st, 9);

    const w = btn.offsetWidth, n = w > 420 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const g = document.createElement('span');
      const fromLeft = Math.random() < .5;
      g.className = 'g-gull fly' + (fromLeft ? '' : ' left');
      g.innerHTML = '<span class="g-in">' + GULL + '</span>';
      g.style.left = ((i + .5) / n * 100 + rnd(-8, 8)).toFixed(1) + '%';
      g.style.setProperty('--pk', (fromLeft ? 26 : -26) + 'deg');
      g.style.setProperty('--pt', rnd(1.2, 1.9).toFixed(2) + 's');
      g.style.setProperty('--pd', rnd(0, .8).toFixed(2) + 's');
      /* прилёт: из-за края экрана сбоку и сверху */
      g.style.transform = `translate(${fromLeft ? -rnd(160, 260) : rnd(160, 260)}px, ${-rnd(90, 150)}px)`;
      g.style.opacity = '0';
      el.append(g); st.gulls.push(g);
      st.timers.push(setTimeout(() => { g.style.transform = 'translate(0,0)'; g.style.opacity = '1'; }, 250 + i * 180));
      st.timers.push(setTimeout(() => { g.classList.remove('fly'); g.classList.add('peck'); }, 1100 + i * 180));
    }

    /* клюют: по крошке раз в полсекунды-секунду; кончился корм — подсыпаем */
    st.eat = setInterval(() => {
      const left = [...el.querySelectorAll('.g-crumb:not(.eaten)')];
      if (left.length < 2) { sprinkle(st, 7); return; }
      const c = left[(Math.random() * left.length) | 0];
      c.classList.add('eaten'); setTimeout(() => c.remove(), 300);
    }, 650);
  }

  function stop(btn) {
    const st = btn._g; if (!st || st.leaving) return;
    st.leaving = true;
    const wait = Math.max(0, MIN_STAY - (Date.now() - st.t0));
    setTimeout(() => {
      clear(st);
      if (btn._g !== st) return;
      btn.classList.remove('g-busy');
      st.gulls.forEach((g, i) => setTimeout(() => {
        const toRight = !g.classList.contains('left');
        g.classList.remove('peck'); g.classList.add('fly');
        g.style.transform = `translate(${toRight ? rnd(200, 320) : -rnd(200, 320)}px, ${-rnd(140, 220)}px)`;
        g.style.opacity = '0';
      }, i * 120));
      st.el.querySelectorAll('.g-crumb').forEach((c) => c.classList.add('eaten'));
      setTimeout(() => { st.el.remove(); if (btn._g === st) btn._g = null; }, 1100);
    }, wait);
  }

  /* кнопка заблокирована — работа идёт, чайки здесь; разблокирована — улетают */
  IDS.forEach((id) => {
    const b = document.getElementById(id); if (!b) return;
    new MutationObserver(() => (b.disabled ? start(b) : stop(b)))
      .observe(b, { attributes: true, attributeFilter: ['disabled'] });
  });
})();
