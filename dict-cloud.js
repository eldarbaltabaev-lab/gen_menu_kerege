/* =====================================================================
   dict-cloud.js — общий словарь на сервере (Firebase, проект gen-menu).
   Подключать ПОСЛЕ dict.js.

   • Без входа сайт работает как раньше: словарь лежит только в этом браузере.
   • После входа словарь один на всех: каждая правка уходит на сервер, чужие правки приходят сами.
   • Нет связи — правки копятся здесь и уйдут, когда она появится.
   На сервере: коллекция dict, один документ на блюдо, номер документа — DictCore.keyOf(название).
   Как решаются расхождения — meet() в dict-core.js.
   Входы создаёт владелец в консоли Firebase, доступ открывают правила Firestore (см. README).
   ===================================================================== */
window.dictCloud = (() => {
  'use strict';
  /* Эти значения не секретные: они только называют проект. Закрывают словарь вход и правила Firestore. */
  const CFG = { apiKey: 'AIzaSyCAPh4WTxKFKlDRUdSJsaX61oLtbPscoTo', authDomain: 'gen-menu.firebaseapp.com', projectId: 'gen-menu', storageBucket: 'gen-menu.firebasestorage.app', messagingSenderId: '674207060509', appId: '1:674207060509:web:00f6a7662fa394ebadecf4' };
  const SDK = (n) => 'https://www.gstatic.com/firebasejs/13.5.1/firebase-' + n + '.js', COL = 'dict', BASE = 'menu_dict_base', ON = 'menu_dict_login';
  const D = window.DICT, C = window.DictCore, get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* память браузера заполнена */ } };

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
  const leave = () => { if (stop) stop(); stop = null; cloud = null; fly.clear(); set('off'); };
  function listen() {
    if (stop) stop();
    first = true; stuck = false; cloud = null; fly.clear(); set('wait');
    stop = S.onSnapshot(S.collection(db, COL), { includeMetadataChanges: true }, (snap) => {
      if (snap.metadata.fromCache) { if (!stuck) set('lost'); return; }           // ответ не от сервера: по нему ничего не меняем
      cloud = {}; snap.forEach((d) => { const e = C.tidy(d.id, d.data()); if (e) cloud[d.id] = e; });
      if (stuck) return;
      state = 'on'; step(); if (!stuck) set('on');
    }, (e) => { stop = null; fail(e); });
  }
  function fail(e) {
    console.error(e); stuck = true;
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
      if (del.length > 5 && !confirm('На этом компьютере из словаря удалено блюд: ' + del.length + ', а в общем словаре они есть.\n\nОК — удалить их и в общем словаре, у всех.\nОтмена — вернуть их сюда.')) {
        const b = base(); del.forEach((k) => { delete b[k]; }); r = D.meet(cloud, b, fly);
      }
    }
    own = false; keep(r.base); tell(r); first = false;
    const keys = Object.keys(r.push);
    for (let i = 0; i < keys.length; i += 400) send(keys.slice(i, i + 400), r);
  }
  async function send(keys, r) {
    const batch = S.writeBatch(db);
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
    } catch (e) { keys.forEach((k) => fly.delete(k)); if (auth.currentUser) fail(e); }
  }
  const later = () => { if (!timer) timer = setTimeout(step, 400); };
  D.onChange(() => { if (!own && state === 'on') later(); });

  function tell(r) {
    const n = Object.keys(r.push).filter((k) => r.push[k]).length, parts = [];
    if (r.got) parts.push((first ? 'получено блюд: ' : 'изменено блюд: ') + r.got);
    if (r.gone) parts.push('удалено: ' + r.gone + ' (можно вернуть в окне словаря)');
    if (first && byHand) { if (n) parts.push('отправлено: ' + n); window.say('Вы вошли, словарь теперь общий.' + (parts.length ? ' Из него ' + parts.join(', ') + '.' : '')); }
    else if (parts.length && !window.menuDict.busy()) window.say((first ? 'Общий словарь: ' : 'В общем словаре правки с другого компьютера: ') + parts.join(', ') + '.');
    byHand = false;
  }

  /* ---------- строка в окне словаря ---------- */
  const box = document.createElement('div'); box.className = 'dc-cloud';
  box.innerHTML = '<div class="dc-bar" role="status"><i class="dc-dot"></i><span class="dc-text"></span><button type="button" class="tl-btn dc-hot" data-x="in">Войти</button><button type="button" class="tl-btn" data-x="again">Повторить</button><button type="button" class="tl-btn" data-x="out">Выйти</button></div>' +
    '<form class="dc-add hide"><input name="email" type="email" placeholder="Почта" autocomplete="username" aria-label="Почта"><input name="pass" type="password" placeholder="Пароль" autocomplete="current-password" aria-label="Пароль"><button class="tl-btn dc-hot">Войти</button><p class="dc-err" role="alert"></p></form>';
  document.querySelector('#dictModal .dict-search-wrapper').before(box);
  const q = (s) => box.querySelector(s), form = q('form'), err = q('.dc-err');
  function show() {
    const TEXT = { off: 'Словарь только на этом компьютере. Войдите, чтобы он был общим.', wait: 'Соединяюсь с общим словарём…', on: fly.size ? 'Отправляю в общий словарь: ' + fly.size + '…' : 'Общий словарь: все правки сохранены на сервере.', lost: 'Нет связи с общим словарём. Правки сохраняются здесь и уйдут сами, когда она появится.', err: 'Общий словарь не работает: ' + note + '. Правки сохраняются на этом компьютере.' };
    q('.dc-text').textContent = TEXT[state];
    q('.dc-bar').className = 'dc-bar ' + ({ on: fly.size ? 'busy' : 'good', wait: 'busy' }[state] || 'warn');
    q('[data-x=in]').hidden = state !== 'off' || !form.classList.contains('hide');
    q('[data-x=again]').hidden = state !== 'err' && !(state === 'lost' && !loading);
    q('[data-x=out]').hidden = !auth || !auth.currentUser;
    if (state !== 'off') form.classList.add('hide');
    window.menuDict.paint();
  }
  function set(s, n = '') { state = s; note = n; show(); if (s !== 'wait') { waiting.forEach((f) => f()); waiting = []; } }

  const start = () => { set('wait'); return load().catch((e) => { console.error(e); set('lost'); }); };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-x]'); if (!b) return;
    if (b.dataset.x === 'in') { form.classList.remove('hide'); show(); form.email.focus(); }
    else if (b.dataset.x === 'again') { if (auth && auth.currentUser) listen(); else start(); }
    else A.signOut(auth).then(() => window.say('Вы вышли. Словарь остался на этом компьютере, новые правки уйдут в общий после входа.'));
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); const mail = form.email.value.trim(), pass = form.pass.value, btn = form.querySelector('button');
    if (!mail || !pass) { err.textContent = 'Введите почту и пароль.'; return; }
    err.textContent = ''; btn.disabled = true;
    try { await load(); byHand = true; await A.signInWithEmailAndPassword(auth, mail, pass); form.reset(); }
    catch (x) {
      byHand = false; const c = x.code || '';
      err.textContent = /invalid-credential|wrong-password|user-not-found|invalid-email|INVALID/.test(c) ? 'Неверная почта или пароль.' : /too-many/.test(c) ? 'Слишком много попыток. Подождите несколько минут.' : /user-disabled/.test(c) ? 'Этот вход отключён в Firebase.' :
        /operation-not-allowed|configuration-not-found/.test(c) ? 'В Firebase не включён вход по почте и паролю (Authentication → Sign-in method).' : /network/.test(c) || !c ? 'Нет связи с сервером. Проверьте интернет.' : 'Войти не удалось: ' + c;
    }
    btn.disabled = false;
  });
  window.addEventListener('online', () => { if (state === 'lost' && !loading) start(); });

  show();
  if (get(ON)) start();                          // уже входили на этом компьютере

  return {
    state: () => state,
    /* меню загружено: сначала дождаться общего словаря, чтобы не проверять заново уже проверенное */
    wait: () => (state !== 'wait' ? Promise.resolve() : new Promise((ok) => { waiting.push(ok); setTimeout(ok, 8000); }))
  };
})();
