/* =====================================================================
   dict-cloud.js — общий словарь на сервере (Firebase, проект gen-menu).
   Подключать ПОСЛЕ dict.js.

   • Без входа сайт работает как раньше: словарь лежит только в этом браузере.
   • После входа словарь один на всех: каждая правка уходит на сервер, чужие правки приходят сами.
   • Нет связи — правки копятся здесь и уйдут, когда она появится.
   На сервере: коллекция dict, один документ на блюдо, номер документа — DictCore.keyOf(название).
   Как решаются расхождения — meet() в dict-core.js.
   Входы создаёт владелец в консоли Firebase, доступ открывают правила Firestore (см. README).
   Кто разработчик, тоже решают правила: сайт пробует прочитать документ, открытый только разработчику.

   Остальные коллекции:
     set    — общие настройки: ai (ключ и лимит ИИ), note (объявление). Меняет только разработчик
     menus, fails, usage — журнал (journal.js), edits — правки словаря: было, стало, кто
     copies, parts — копии словаря, одна в день: описание и содержимое частями
   ===================================================================== */
window.dictCloud = (() => {
  'use strict';
  /* Эти значения не секретные: они только называют проект. Закрывают словарь вход и правила Firestore. */
  const CFG = { apiKey: 'AIzaSyCAPh4WTxKFKlDRUdSJsaX61oLtbPscoTo', authDomain: 'gen-menu.firebaseapp.com', projectId: 'gen-menu', storageBucket: 'gen-menu.firebasestorage.app', messagingSenderId: '674207060509', appId: '1:674207060509:web:00f6a7662fa394ebadecf4' };
  const SDK = (n) => 'https://www.gstatic.com/firebasejs/13.5.1/firebase-' + n + '.js', COL = 'dict', BASE = 'menu_dict_base', ON = 'menu_dict_login';
  const D = window.DICT, C = window.DictCore, get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* память браузера заполнена */ } };

  const DAYCOPY = 'menu_dict_copy', SEEN = 'menu_note_seen', ASK = 'menu_who_ask';      // ASK — вошли заново, имя ещё не подтвердили
  let role = 'user', shared = {}, stopSet = null, turn = 0, ready = false;      // role: dev — разработчик, user — сотрудник, old — правила на сервере старые
  let A, S, auth, db, loading = null, stop = null, cloud = null, first = true, byHand = false, stuck = false, own = false, timer = 0, waiting = [];
  let state = 'off', note = '';                 // off — не вошли, wait — соединяюсь, on — общий, lost — нет связи, err — ошибка
  const fly = new Set();                        // блюда, которые сейчас отправляются

  /* ---------- что совпадало с сервером в прошлый раз ---------- */
  let kept = {};
  const base = () => { if (D.fresh()) return {}; try { return JSON.parse(get(BASE)) || kept; } catch (e) { return kept; } };
  const keep = (b) => { kept = b; put(BASE, JSON.stringify(b)); };

  /* ---------- связь ---------- */
  function load() {
    return loading = loading || (async () => {
      const [app, a, s] = await Promise.all([import(SDK('app')), import(SDK('auth')), import(SDK('firestore'))]);
      A = a; S = s; const x = app.initializeApp(CFG);
      auth = A.initializeAuth(x, { persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence] });      // вход помнится на этом компьютере
      db = S.getFirestore(x);
      A.onAuthStateChanged(auth, (u) => { if (u) { put(ON, '1'); listen(); } else { put(ON, null); leave(); } });
    })().catch((e) => { loading = null; throw e; });
  }
  const cut = () => { turn++; nameOver(); if (stop) stop(); if (stopSet) stopSet(); stop = stopSet = null; cloud = null; ready = false; first = true; stuck = false; fly.clear(); window.journal.connect(null); };
  const leave = () => { cut(); role = 'user'; takeSet({}); set('off'); };
  const mail = () => (auth && auth.currentUser && auth.currentUser.email) || '', sign = () => ({ by: mail(), who: role === 'dev' ? 'Разработчик' : window.journal.who() });

  /* Права. canary закрыт для всех: если он открылся, на сервере ещё старые правила, и отличить разработчика нельзя */
  async function rights() {
    const can = (...p) => S.getDoc(S.doc(db, ...p)).then(() => true, (e) => { if (e.code === 'permission-denied') return false; throw e; });
    const [old, dev] = await Promise.all([can('canary', 'x'), can('dev', 'me')]);
    role = old ? 'old' : dev ? 'dev' : 'user';
  }
  /* Общие настройки: ключ ИИ и объявление. Приходят сразу и обновляются сами */
  function takeSet(x) {
    const key = (shared.ai || {}).key; shared = x;
    if (key !== (x.ai || {}).key) document.dispatchEvent(new CustomEvent('menu:key'));
    showNote();
  }
  const listenSet = () => new Promise((ok) => {
    stopSet = S.onSnapshot(S.collection(db, 'set'), (snap) => { if (snap.metadata.fromCache) return; const x = {}; snap.forEach((d) => { x[d.id] = d.data(); }); takeSet(x); ok(true); }, (e) => { console.warn('настройки:', e); ok(false); });
    setTimeout(ok, 6000, true);
  });
  /* Кто вошёл: права, затем имя. Пока имени нет, словарь не загружаем. Чужую почту (настройки закрыты) об имени не спрашиваем */
  async function meetUser(my) {
    const mine = listenSet();
    for (;;) {
      try { await rights(); break; } catch (e) { console.warn('права:', e); if (e.code !== 'unavailable') break; }
      await new Promise((ok) => setTimeout(ok, 3000)); if (my !== turn) return;    // нет связи: кто вошёл, узнаем, когда она появится
    }
    const open = await mine; if (my !== turn) return;
    if (role === 'dev') put(ASK, null); else if (open && !stuck && (get(ASK) || !window.journal.who())) { await askName(true); if (my !== turn) return; }
    ready = true; go();
  }
  function listen() {
    cut(); set('wait'); const my = turn;
    meetUser(my);
    stop = S.onSnapshot(S.collection(db, COL), { includeMetadataChanges: true }, (snap) => {
      if (snap.metadata.fromCache) { if (!ready) cloud = null; if (!stuck) set('lost'); return; }      // ответ не от сервера: по нему ничего не меняем
      cloud = {}; snap.forEach((d) => { const e = C.tidy(d.id, d.data()); if (e) cloud[d.id] = e; });
      go();
    }, (e) => { if (my === turn) { stop = null; fail(e); } });
  }
  /* есть и словарь с сервера, и права: сверяем */
  function go() {
    if (!cloud || !ready || stuck) return;
    const start = first; state = 'on'; step(); if (stuck) return; set('on');
    if (!start) { window.journal.flush(); return; }                               // связь вернулась: досылаем журнал
    window.journal.connect(sendLog); copyToday();
    if (role === 'dev') loadPanel();
  }
  function fail(e) {
    console.error(e); stuck = true; nameOver(); window.journal.fail('общий словарь', e.code || e.message);
    set('err', e.code === 'permission-denied' ? 'этому входу не открыт доступ к словарю. Впишите его почту в правила Firestore' : e.code === 'unauthenticated' ? 'вход устарел, войдите заново' : 'сервер ответил ошибкой: ' + (e.code || e.message));
  }

  /* ---------- сверка: взять чужое, отправить своё ---------- */
  function step() {
    clearTimeout(timer); timer = 0;
    if (state !== 'on' || !cloud || stuck) return;
    own = true; let r = D.meet(cloud, base(), fly);
    if (first) {
      /* пока вы не были в сети, здесь удалили много блюд: молча убирать их у всех нельзя */
      const del = Object.keys(r.push).filter((k) => r.push[k] === null);
      if (del.length > 5 && (role === 'user' || !confirm('На этом компьютере из словаря удалено блюд: ' + del.length + ', а в общем словаре они есть.\n\nОК — удалить их и в общем словаре, у всех.\nОтмена — вернуть их сюда.'))) {
        const b = base(); del.forEach((k) => { delete b[k]; }); r = D.meet(cloud, b, fly); r.back = del.length;
      }
    }
    own = false; keep(r.base); tell(r); first = false;
    const keys = Object.keys(r.push);
    for (let i = 0; i < keys.length; i += 100) send(keys.slice(i, i + 100), r);
  }
  /* запись в журнал правок: что было на сервере и что стало */
  function edits(keys, r) {
    const items = []; let ok = 0;
    keys.forEach((k) => {
      const e = r.push[k], x = cloud[k] || {};
      if (!e) { if (x.ru) items.push({ ru: x.ru, del: true, kk: x.kk || null, en: x.en || null }); return; }
      D.LANGS.forEach((l) => {
        if (!(l in e)) return; const a = x[l] || {}, b = e[l] || {};
        if ((a.v || '') !== (b.v || '')) items.push(Object.assign({ ru: e.ru, l, was: a.v || b.was || '', now: b.v || '', s: b.s || '', o: b.o || '' }, b.was && b.why ? { why: b.why } : {}));
        else if (a.s !== b.s) ok++;
      });
    });
    return items.length || ok ? Object.assign({ at: Date.now(), n: items.length, ok, items: JSON.parse(JSON.stringify(items)) }, sign()) : null;
  }
  async function send(keys, r) {
    const batch = S.writeBatch(db), note = edits(keys, r);
    if (note) batch.set(S.doc(S.collection(db, 'edits')), note);                   // вместе со словарём: либо запишется всё, либо ничего
    keys.forEach((k) => {
      fly.add(k); const ref = S.doc(db, COL, k), e = r.push[k];
      if (!e) { batch.delete(ref); return; }
      const x = JSON.parse(JSON.stringify(e)); D.LANGS.forEach((l) => { if (x[l] === null) x[l] = S.deleteField(); });
      batch.set(ref, x, { mergeFields: Object.keys(x) });                          // только изменившийся язык: чужую правку второго не затрём
    });
    try {
      await batch.commit();                                                        // ждём подтверждения сервера
      const b = base();
      keys.forEach((k) => {
        fly.delete(k); const e = r.push[k]; if (!e) { delete b[k]; if (cloud) delete cloud[k]; return; }
        b[k] = r.next[k];
        if (cloud) { const x = cloud[k] = Object.assign({}, cloud[k], { ru: e.ru, at: e.at }); D.LANGS.forEach((l) => { if (l in e) { if (e[l]) x[l] = e[l]; else delete x[l]; } }); }
      });
      keep(b); show(); later();
    } catch (e) {
      if (!auth.currentUser) return;
      if (e.code === 'permission-denied' && keys.length > 10 && !stuck) {           // у правил есть предел на один запрос: делим пачку и повторяем
        const h = Math.ceil(keys.length / 2); send(keys.slice(0, h), r); send(keys.slice(h), r); return;
      }
      keys.forEach((k) => fly.delete(k)); fail(e);
    }
  }
  /* журнал с этого компьютера (journal.js) */
  async function sendLog(rows, use) {
    if (state !== 'on') throw new Error('нет связи');
    const b = S.writeBatch(db), me = sign();
    rows.forEach((x) => b.set(S.doc(db, x.col, x.id), Object.assign({}, x.x, me))); use.forEach((x) => b.set(S.doc(db, 'usage', x.id), Object.assign({}, x.x, me)));
    await b.commit();
  }

  /* ---------- копия словаря: одна в день, её делает первый вошедший ---------- */
  const today = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  async function saveCopy(id) {
    const rows = D.list().map((e) => { const x = Object.assign({}, e); delete x.k; return x; }), s = JSON.stringify(rows), n = Math.ceil(s.length / 25e4), b = S.writeBatch(db);
    for (let i = 0; i < n; i++) b.set(S.doc(db, 'parts', id + '~' + i), { s: s.slice(i * 25e4, (i + 1) * 25e4) });
    b.set(S.doc(db, 'copies', id), Object.assign({ at: Date.now(), n: rows.length, parts: n }, sign())); await b.commit();
  }
  async function copyToday() {
    const id = today(); if (get(DAYCOPY) === id || !D.size()) return;
    try { if (!(await S.getDoc(S.doc(db, 'copies', id))).exists()) await saveCopy(id); put(DAYCOPY, id); }
    catch (e) { console.warn('копия словаря:', e); }                               // другой компьютер успел раньше или нет связи
  }

  const later = () => { if (!timer) timer = setTimeout(step, 400); };
  D.onChange(() => { if (!own && state === 'on') later(); });

  function tell(r) {
    const n = Object.keys(r.push).filter((k) => r.push[k]).length, parts = [];
    if (r.got) parts.push((first ? 'получено блюд: ' : 'изменено блюд: ') + r.got);
    if (r.back && role === 'user') parts.push('из них вернулись удалённые здесь без связи: ' + r.back);
    if (r.gone) parts.push('удалено: ' + r.gone + ' (можно вернуть в окне словаря)');
    if (first && byHand) { if (n) parts.push('отправлено: ' + n); window.say('Вы вошли, словарь теперь общий.' + (parts.length ? ' Из него ' + parts.join(', ') + '.' : '')); }
    else if (parts.length && !window.menuDict.busy()) window.say((first ? 'Общий словарь: ' : 'В общем словаре правки с другого компьютера: ') + parts.join(', ') + '.');
    byHand = false;
  }

  /* ---------- строка в окне словаря ---------- */
  const box = document.createElement('div'); box.className = 'dc-cloud';
  box.innerHTML = '<div class="dc-bar" role="status"><i class="dc-dot"></i><span class="dc-text"></span><button type="button" class="tl-btn dc-hot" data-x="in">Войти</button><button type="button" class="tl-btn" data-x="again">Повторить</button><button type="button" class="tl-btn dc-hot" data-x="dev">Панель разработчика</button><button type="button" class="tl-btn" data-x="out">Выйти</button></div>' +
    '<form class="dc-add hide"><input name="email" type="email" placeholder="Почта" autocomplete="username" aria-label="Почта"><input name="pass" type="password" placeholder="Пароль" autocomplete="current-password" aria-label="Пароль"><button class="tl-btn dc-hot">Войти</button><p class="dc-err" role="alert"></p></form>';
  document.querySelector('#dictModal .dict-search-wrapper').before(box);
  /* имя сотрудника в шапке сайта: видно, кто работает, и его можно сменить. Разработчику и без входа не показываем */
  const who$ = document.createElement('button'); who$.type = 'button'; who$.className = 'btn alt dc-who'; who$.id = 'whoBtn'; who$.hidden = true; who$.onclick = () => askName();
  who$.innerHTML = '<b></b><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  document.querySelector('nav.dock').append(who$);
  const q = (s) => box.querySelector(s), form = q('form'), err = q('.dc-err');
  function show() {
    const TEXT = { off: 'Словарь только на этом компьютере. Войдите, чтобы он был общим.', wait: named ? 'Введите имя, и словарь загрузится.' : 'Соединяюсь с общим словарём…', on: fly.size ? 'Отправляю в общий словарь: ' + fly.size + '…' : 'Общий словарь: все правки сохранены на сервере.', lost: 'Нет связи с общим словарём. Правки сохраняются здесь и уйдут сами, когда она появится.', err: 'Общий словарь не работает: ' + note + '. Правки сохраняются на этом компьютере.' };
    q('.dc-text').textContent = TEXT[state] + (state === 'on' && role === 'old' ? ' Разработчику: на сервере старые правила Firestore, поэтому панель выключена. Вставьте новые.' : '');
    q('.dc-bar').className = 'dc-bar ' + ({ on: fly.size ? 'busy' : 'good', wait: 'busy' }[state] || 'warn');
    q('[data-x=in]').hidden = state !== 'off' || !form.classList.contains('hide');
    q('[data-x=again]').hidden = state !== 'err' && !(state === 'lost' && !loading);
    q('[data-x=dev]').hidden = role !== 'dev';
    const w = window.journal.who(); who$.hidden = !ready || role === 'dev'; who$.querySelector('b').textContent = w ? 'Вы: ' + w : 'Как вас зовут?'; who$.title = w ? w + '. Нажмите, чтобы сменить имя' : 'Ввести имя';
    q('[data-x=out]').hidden = !auth || !auth.currentUser;
    if (state !== 'off') form.classList.add('hide');
    window.menuDict.paint();
  }
  let told = '';                                                                   // о входе и правах сообщаем только при смене, а не на каждый ответ сервера
  function set(s, n = '') {
    state = s; note = n; show();
    const now = (s === 'off') + role; if (now !== told) { told = now; document.dispatchEvent(new CustomEvent('menu:role')); }
    if (s !== 'wait') { waiting.forEach((f) => f()); waiting = []; }
  }

  const start = () => { set('wait'); return load().catch((e) => { console.error(e); set('lost'); }); };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-x]'); if (!b) return;
    if (b.dataset.x === 'in') { form.classList.remove('hide'); show(); form.email.focus(); }
    else if (b.dataset.x === 'dev') panel();
    else if (b.dataset.x === 'again') { if (auth && auth.currentUser) listen(); else start(); }
    else A.signOut(auth).then(() => window.say('Вы вышли. Словарь остался на этом компьютере, новые правки уйдут в общий после входа.'));
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); const mail = form.email.value.trim(), pass = form.pass.value, btn = form.querySelector('button');
    if (!mail || !pass) { err.textContent = 'Введите почту и пароль.'; return; }
    err.textContent = ''; btn.disabled = true;
    try { await load(); byHand = true; put(ASK, '1'); await A.signInWithEmailAndPassword(auth, mail, pass); form.reset(); }
    catch (x) {
      byHand = false; put(ASK, null); const c = x.code || '';
      err.textContent = /invalid-credential|wrong-password|user-not-found|invalid-email|INVALID/.test(c) ? 'Неверная почта или пароль.' : /too-many/.test(c) ? 'Слишком много попыток. Подождите несколько минут.' : /user-disabled/.test(c) ? 'Этот вход отключён в Firebase.' :
        /operation-not-allowed|configuration-not-found/.test(c) ? 'В Firebase не включён вход по почте и паролю (Authentication → Sign-in method).' : /network/.test(c) || !c ? 'Нет связи с сервером. Проверьте интернет.' : 'Войти не удалось: ' + c;
    }
    btn.disabled = false;
  });
  /* ---------- имя: сразу после входа, до загрузки словаря ----------
     must — обязательное окно: закрыть его нельзя, можно ввести имя или выйти. Без must имя меняют кнопкой в шапке сайта. */
  let named = null;                                                                // ждёт ответа обязательного окна
  const nameOver = () => { const m = document.getElementById('dcName'); if (m && m.dataset.must) { delete m.dataset.must; window.menuDict.shut(m); } if (named) named(); named = null; show(); };
  function askName(must) {
    const m = window.menuDict.modal('dcName', 'Как вас зовут?'), body = m.querySelector('.modal-body');
    if (must) m.dataset.must = '1'; else delete m.dataset.must;
    m.querySelector('.modal-close').hidden = !!must;
    body.innerHTML = '<p class="dc-note">' + (must ? 'Вход общий, поэтому введите своё имя, и сайт загрузит словарь.' : 'Имя запоминается на этом компьютере.') + ' Разработчик сайта видит имя рядом со скачанными меню, правками словаря и сбоями.</p><form class="dc-add"><input name="who" maxlength="40" placeholder="Ваше имя" autocomplete="name" aria-label="Ваше имя"><button class="tl-btn dc-hot">' + (must ? 'Продолжить' : 'Сохранить') + '</button>' + (must ? '<button type="button" class="tl-btn">Выйти</button>' : '') + '</form>';
    const f = body.querySelector('form'), out = body.querySelector('[type=button]'); f.who.value = window.journal.who();
    f.onsubmit = (e) => {
      e.preventDefault(); if (!f.who.value.trim()) { f.who.focus(); return; }
      window.journal.setWho(f.who.value); put(ASK, null);
      if (must) nameOver(); else { window.menuDict.shut(m); show(); window.say('Имя сохранено: ' + window.journal.who() + '.'); }
    };
    if (out) out.onclick = () => A.signOut(auth);
    m.classList.remove('hide'); f.who.focus(); f.who.select();
    return new Promise((ok) => { if (must) named = ok; show(); });
  }
  window.addEventListener('storage', (e) => { if (e.key === ASK && !e.newValue && named) nameOver(); else if (e.key === 'menu_who') show(); });      // имя ввели в соседней вкладке

  /* ---------- объявление разработчика ---------- */
  const note$ = document.createElement('div'); note$.className = 'dc-annc'; note$.hidden = true; note$.setAttribute('role', 'status');
  note$.innerHTML = '<div><b>Объявление</b><span></span></div><button type="button" class="tl-btn">Понятно</button>';
  document.querySelector('main > header').after(note$);
  note$.querySelector('button').onclick = () => { put(SEEN, String((shared.note || {}).at || 0)); showNote(); };
  function showNote() {
    const n = shared.note || {}, t = typeof n.text === 'string' ? n.text.trim() : '';
    note$.hidden = !t || get(SEEN) === String(n.at || 0); note$.querySelector('span').textContent = t;
  }

  /* ---------- панель разработчика: файлы загружаются только разработчику ---------- */
  let panelReady = null;
  const loadPanel = () => (panelReady = panelReady || new Promise((ok, no) => {
    const v = (/\?v=\d+/.exec(document.querySelector('script[src^="dict-cloud.js"]').getAttribute('src')) || [''])[0], l = document.createElement('link'), s = document.createElement('script');
    l.rel = 'stylesheet'; l.href = 'dev.css' + v; s.src = 'dev.js' + v; s.onload = ok; s.onerror = () => { panelReady = null; no(new Error('панель не загрузилась')); }; document.head.append(l, s);
  }));
  const panel = (tab) => { if (role !== 'dev') return false; loadPanel().then(() => window.devPanel.open(tab), (e) => window.say('Не удалось открыть панель: ' + e.message, true)); return true; };

  window.addEventListener('online', () => { if (state === 'lost' && !loading) start(); });

  show();
  if (get(ON)) start();                          // уже входили на этом компьютере

  return {
    state: () => state, role: () => (state === 'off' ? 'user' : role), key: () => (shared.ai && typeof shared.ai.key === 'string' && shared.ai.key) || '', panel,
    /* для dev.js: на сервере эти действия всё равно разрешены только разработчику */
    api: () => ({ S, db, shared, sign, saveCopy, today }),
    /* меню загружено: сначала дождаться общего словаря, чтобы не проверять заново уже проверенное */
    wait: () => (state !== 'wait' ? Promise.resolve() : new Promise((ok) => { waiting.push(ok); const late = () => (named ? setTimeout(late, 1000) : ok()); setTimeout(late, 8000); }))
  };
})();
