/* =====================================================================
   dict-cloud.js — общий словарь на сервере (Firebase, проект gen-menu).
   Подключать ПОСЛЕ dict.js.

   • Сайт открывается после входа (#gate в index.html). Вход помнится, выйти можно кнопкой в шапке.
   • Словарь один на всех: каждая правка уходит на сервер, чужие правки приходят сами.
   • Сервер не отвечает — работать можно: словарь и общий ключ ИИ лежат в этом браузере, правки уйдут потом.
     Не вошли, а сервер молчит — в окне входа появляется «Продолжить без сервера».
   На сервере: коллекция dict, один документ на блюдо, номер документа — DictCore.keyOf(название).
   Как решаются расхождения — meet() в dict-core.js.
   Входы создаёт владелец в консоли Firebase, доступ открывают правила Firestore (см. README).
   Кто разработчик, тоже решают правила: сайт пробует прочитать документ, открытый только разработчику.

   Остальные коллекции:
     set    — общие настройки: ai (ключ и лимит ИИ), note (объявление). Меняет только разработчик
     menus, fails, usage — журнал и история действий (journal.js), edits — правки словаря: было, стало, кто
     copies, parts — копии словаря, одна в день: описание и содержимое частями
   ===================================================================== */
window.dictCloud = (() => {
  'use strict';
  /* Эти значения не секретные: они только называют проект. Закрывают словарь вход и правила Firestore. */
  const CFG = { apiKey: 'AIzaSyCAPh4WTxKFKlDRUdSJsaX61oLtbPscoTo', authDomain: 'gen-menu.firebaseapp.com', projectId: 'gen-menu', storageBucket: 'gen-menu.firebasestorage.app', messagingSenderId: '674207060509', appId: '1:674207060509:web:00f6a7662fa394ebadecf4' };
  const SDK = (n) => 'https://www.gstatic.com/firebasejs/13.5.1/firebase-' + n + '.js', COL = 'dict', BASE = 'menu_dict_base', ON = 'menu_dict_login', TYPOS = '~names';
  const D = window.DICT, C = window.DictCore, get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* память браузера заполнена */ } };

  const DAYCOPY = 'menu_dict_copy', SEEN = 'menu_note_seen', ASK = 'menu_who_ask', AIK = 'menu_ai_shared', ISSUER = 'Gen-Menu';      // ASK — вошли заново, имя ещё не подтвердили; AIK — общий ключ ИИ на случай, если сервер не ответит; ISSUER — имя сайта в приложении с кодами
  let role = 'user', shared = {}, stopSet = null, turn = 0, ready = false;      // role: dev — разработчик, user — сотрудник, old — правила на сервере старые
  let A, S, auth, db, loading = null, stop = null, cloud = null, first = true, byHand = false, stuck = false, own = false, typos = {}, noTypos = false, refuse = '', free = false, timer = 0, waiting = [];
  /* free — работаем без входа, потому что сервер не отвечает */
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
      A.onAuthStateChanged(auth, (u) => { if (u) { free = false; put(ON, '1'); listen(); } else nobody(); });
    })().catch((e) => { loading = null; throw e; });
  }
  const cut = () => { turn++; nameOver(); if (stop) stop(); if (stopSet) stopSet(); stop = stopSet = null; cloud = null; ready = false; first = true; stuck = noTypos = false; typos = {}; fly.clear(); window.journal.connect(null); };
  const leave = () => { cut(); role = 'user'; takeSet({}); set('off'); };
  /* Выйти самому: ключ ИИ из браузера убираем. text — причина для окна входа */
  const bye = (text = '') => { refuse = text; put(ON, null); put(AIK, null); return A.signOut(auth); };
  /* Вошедшего нет: первый раз на этом компьютере, вышли или вход отозвали. При сбое сервера Firebase вход не сбрасывает */
  function nobody() {
    if (free && !gated()) { leave(); return; }                                     // «Продолжить без сервера»: работу не прерываем
    const lost = !!get(ON) && !gated(), text = refuse || (lost ? 'Вход на этом компьютере больше не действует. Войдите заново.' : ''); refuse = '';
    put(ON, null); if (lost) put(AIK, null); openGate(text); leave();
  }
  const mail = () => (auth && auth.currentUser && auth.currentUser.email) || '', sign = () => ({ by: mail(), who: role === 'dev' ? 'Разработчик' : window.journal.who() });

  /* Права. canary закрыт для всех: если он открылся, на сервере ещё старые правила, и отличить разработчика нельзя */
  async function rights() {
    const can = (...p) => S.getDoc(S.doc(db, ...p)).then(() => true, (e) => { if (e.code === 'permission-denied') return false; throw e; });
    const [old, dev] = await Promise.all([can('canary', 'x'), can('dev', 'me')]);
    role = old ? 'old' : dev ? 'dev' : 'user';
  }
  /* Общие настройки: ключ ИИ и объявление. Приходят сразу и обновляются сами */
  const key = () => (shared.ai && typeof shared.ai.key === 'string' && shared.ai.key) || get(AIK) || '';
  function takeSet(x, server) {
    const was = key(); shared = x;
    if (server) put(AIK, (x.ai && typeof x.ai.key === 'string' && x.ai.key) || null);      // ключ остаётся в браузере: ИИ работает и без сервера
    if (key() !== was) document.dispatchEvent(new CustomEvent('menu:key'));
    showNote();
  }
  const listenSet = () => new Promise((ok) => {
    stopSet = S.onSnapshot(S.collection(db, 'set'), { includeMetadataChanges: true }, (snap) => { if (snap.metadata.fromCache) return; const x = {}; snap.forEach((d) => { x[d.id] = d.data(); }); takeSet(x, true); ok(true); }, (e) => { console.warn('настройки:', e); ok(false); });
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
    if (open) pass();                                                              // сервер подтвердил доступ: открываем сайт
    if (role === 'dev') put(ASK, null); else if (open && !stuck && (get(ASK) || !window.journal.who())) { await askName(true); if (my !== turn) return; }
    ready = true; go();
  }
  function listen() {
    cut(); set('wait'); const my = turn;
    meetUser(my);
    stop = S.onSnapshot(S.collection(db, COL), { includeMetadataChanges: true }, (snap) => {
      if (snap.metadata.fromCache) { if (!ready) cloud = null; if (!stuck) set('lost'); return; }      // ответ не от сервера: по нему ничего не меняем
      cloud = {}; typos = {}; snap.forEach((d) => { if (d.id === TYPOS) { typos = d.data(); return; } const e = C.tidy(d.id, d.data()); if (e) cloud[d.id] = e; });
      if (!ready && state === 'lost') set('wait');                                 // сервер ответил, ждём права или имя
      go();
    }, (e) => {
      if (my !== turn) return; stop = null;
      if (gated() && e.code === 'permission-denied') { console.error(e); bye('Этой почте доступ не открыт. Разработчику: впишите её в правила Firestore.'); return; }      // причину покажет окно входа
      fail(e, e.code === 'permission-denied' ? 'этой почте доступ не открыт. Разработчику: проверьте правила Firestore' : e.code === 'unauthenticated' ? 'вход устарел, выйдите и войдите заново' : '');      // уже работали: сайт не закрываем
    });
  }
  /* есть и словарь с сервера, и права: сверяем */
  function go() {
    if (!cloud || !ready || stuck) return;
    pass();
    const start = first, hand = byHand; state = 'on'; step(); if (stuck) return; set('on');
    if (!start) { window.journal.flush(); return; }                               // связь вернулась: досылаем журнал
    window.journal.connect(sendLog, () => sign().who); window.journal.came(hand); copyToday();
    if (role === 'dev') loadPanel();
  }
  function fail(e, why) {
    console.error(e); stuck = true; pass(); nameOver(); window.journal.fail('общий словарь', e.code || e.message);
    set('err', why || (e.code === 'permission-denied' ? 'сервер не принял правку, проверьте правила Firestore' : 'сервер ответил ошибкой: ' + (e.code || e.message)));
  }

  /* ---------- сверка: взять чужое, отправить своё ---------- */
  function step() {
    clearTimeout(timer); timer = 0;
    if (state !== 'on' || !cloud || stuck) return;
    own = true; let more = meetTypos(), r = D.meet(cloud, base(), fly);
    if (first) {
      /* пока вы не были в сети, здесь удалили много блюд: молча убирать их у всех нельзя */
      const del = Object.keys(r.push).filter((k) => r.push[k] === null);
      if (del.length > 5 && (role === 'user' || !confirm('На этом компьютере из словаря удалено блюд: ' + del.length + ', а в общем словаре они есть.\n\nОК — удалить их и в общем словаре, у всех.\nОтмена — вернуть их сюда.'))) {
        const b = base(); del.forEach((k) => { delete b[k]; }); r = D.meet(cloud, b, fly); r.back = del.length;
      }
    }
    own = false; keep(r.base); tell(r); first = false;
    const keys = Object.keys(r.push);
    for (let i = 0; i < keys.length; i += 100) { send(keys.slice(i, i + 100), r, more); more = null; }
    if (more) sendTypos(more);                                                     // в словаре менять нечего: только опечатки
  }
  /* опечатки в русских названиях: один документ рядом со словарём, те же права. Старые версии сайта его не замечают */
  function meetTypos() { const r = D.meetNames(typos); return (r.n || r.done) && !noTypos ? Object.assign({ m: r.m }, r.done ? { done: r.done } : {}) : null; }
  function sendTypos(x) {
    S.setDoc(S.doc(db, COL, TYPOS), x, { merge: true }).catch((e) => { noTypos = true; console.warn('опечатки:', e); window.journal.fail('общий словарь', 'опечатки: ' + (e.code || e.message)); });
  }
  /* запись в журнал правок: что было на сервере и что стало */
  function edits(keys, r) {
    const items = []; let ok = 0;
    keys.forEach((k) => {
      const e = r.push[k], x = cloud[k] || {};
      if (!e) { if (x.ru) items.push(Object.assign({ ru: x.ru, del: true, kk: x.kk || null, en: x.en || null }, D.right(x.ru) !== x.ru ? { to: D.right(x.ru) } : {})); return; }
      D.LANGS.forEach((l) => {
        if (!(l in e)) return; const a = x[l] || {}, b = e[l] || {};
        if ((a.v || '') !== (b.v || '')) items.push(Object.assign({ ru: e.ru, l, was: a.v || b.was || '', now: b.v || '', s: b.s || '', o: b.o || '' }, b.was && b.why ? { why: b.why } : {}));
        else if (a.s !== b.s) ok++;
      });
    });
    return items.length || ok ? Object.assign({ at: Date.now(), n: items.length, ok, items: JSON.parse(JSON.stringify(items)) }, sign()) : null;
  }
  async function send(keys, r, more) {
    const batch = S.writeBatch(db), note = edits(keys, r);
    if (more) batch.set(S.doc(db, COL, TYPOS), more, { merge: true });               // вместе с переименованным блюдом: на другом компьютере всё сменится разом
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
        const h = Math.ceil(keys.length / 2); send(keys.slice(0, h), r, more); send(keys.slice(h), r); return;
      }
      keys.forEach((k) => fly.delete(k)); fail(e);
    }
  }
  /* журнал с этого компьютера (journal.js) */
  async function sendLog(rows, use) {
    if (state !== 'on') throw new Error('нет связи');
    const b = S.writeBatch(db), me = sign();
    rows.forEach((x) => b.set(S.doc(db, x.col, x.id), Object.assign({}, x.x, me, x.x.who ? { who: x.x.who } : {})));      // имя — чьё было в момент действия
    use.forEach((x) => b.set(S.doc(db, 'usage', x.id), Object.assign({}, x.x, me)));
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
    if (first && byHand) { if (n) parts.push('отправлено: ' + n); window.say('Вы вошли.' + (parts.length ? ' Общий словарь: ' + parts.join(', ') + '.' : '')); }
    else if (parts.length && !window.menuDict.busy()) window.say((first ? 'Общий словарь: ' : 'В общем словаре правки с другого компьютера: ') + parts.join(', ') + '.');
    byHand = false;
  }

  /* ---------- окно входа: закрывает весь сайт, пока не вошли ----------
     Разметка в index.html (#gate). Класс gated на <html> ставит ещё до загрузки скриптов сам index.html: вход помнится,
     поэтому тот, кто уже входил, окна не видит и может работать даже без связи. */
  const root = document.documentElement, form = document.querySelector('#gate form'), err = form.querySelector('.gt-err'), enter = form.querySelector('.btn'), skip = form.querySelector('.gt-skip'), back = form.querySelector('.gt-back');
  const gated = () => root.classList.contains('gated');
  const DOWN = 'Сервер не отвечает. Меню и переводы можно делать и без него.';
  let hang = 0, asked = null;                                                      // asked — пароль верный, Firebase ждёт код с телефона
  const rest = (text = '', free = false) => { clearTimeout(hang); err.textContent = text; skip.hidden = !free; enter.disabled = false; enter.textContent = asked ? 'Подтвердить' : 'Войти'; };
  const wait = (text) => { rest(); enter.disabled = true; enter.textContent = text; hang = setTimeout(down, 8000); };
  /* Второй шаг входа: вместо почты и пароля поле для кода. r — ответ Firebase «нужен код», null — вернуть первый шаг */
  function codeStep(r) {
    asked = r; form.email.hidden = form.pass.hidden = !!r; form.code.hidden = back.hidden = !r; form.code.value = form.pass.value = '';
    form.querySelector('h2').textContent = r ? 'Код с телефона' : 'Вход в систему';
    form.querySelector('p').textContent = r ? 'Откройте приложение-аутентификатор и введите 6 цифр для «' + ISSUER + '».' : 'Введите почту и пароль. Вход запомнится на этом компьютере.';
  }
  back.onclick = () => { byHand = false; put(ASK, null); codeStep(null); rest(); toForm(); };
  function openGate(text = '', free = false) {
    if (gated() && !text) return;                                                  // окно уже открыто: не мешаем печатать
    root.classList.add('gated'); codeStep(null); rest(text, free); toForm();
  }
  function pass() { root.classList.remove('gated'); if (asked) codeStep(null); rest(); }
  const down = () => { err.textContent = DOWN; skip.hidden = false; };
  /* «Продолжить без сервера»: словарь с этого компьютера, правки уйдут после входа */
  skip.onclick = () => { pass(); if (auth && auth.currentUser) set(state); else { free = true; set(auth ? 'off' : 'lost'); } };
  const toForm = () => { if (matchMedia('(hover: hover)').matches) (form.email.value ? form.pass : form.email).focus(); };      // на телефоне не открываем клавиатуру сами
  /* Код с телефона проверяет сервер: пока он неверный, Firebase вход не выдаёт */
  async function sendCode() {
    const code = form.code.value.replace(/\D/g, ''); if (code.length !== 6) { err.textContent = 'Код состоит из 6 цифр.'; form.code.focus(); return; }
    wait('Проверяю…');
    try { await asked.resolveSignIn(A.TotpMultiFactorGenerator.assertionForSignIn(asked.hints.find((h) => h.factorId === 'totp').uid, code)); }      // окно закроет meetUser
    catch (x) {
      const c = x.code || '';
      if (/invalid-verification-code|missing-code/.test(c)) { rest('Неверный код. Подождите новый и введите его. Время на телефоне должно быть точным.'); form.code.value = ''; form.code.focus(); }
      else if (/too-many/.test(c)) rest('Слишком много попыток. Подождите несколько минут.');
      else if (/timeout|expired|multi-factor-session/.test(c)) { back.click(); err.textContent = 'Время вышло. Войдите ещё раз.'; }
      else { console.warn('код:', x); rest(DOWN, true); }
    }
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); if (asked) { sendCode(); return; } const mail = form.email.value.trim(), pw = form.pass.value;
    if (!mail || !pw) { err.textContent = 'Введите почту и пароль.'; return; }
    wait('Вхожу…');
    try { await load(); byHand = true; put(ASK, '1'); const u = auth.currentUser; await A.signInWithEmailAndPassword(auth, mail, pw); form.pass.value = ''; if (u && u.uid === auth.currentUser.uid) listen(); }      // окно закроет meetUser, когда сервер подтвердит доступ
    catch (x) {
      const c = x.code || ''; if (c === 'auth/multi-factor-auth-required') { codeStep(A.getMultiFactorResolver(auth, x)); rest(); form.code.focus(); return; }
      byHand = false; put(ASK, null);
      const text = /invalid-credential|wrong-password|user-not-found|invalid-email|INVALID/.test(c) ? 'Неверная почта или пароль.' : /too-many/.test(c) ? 'Слишком много попыток. Подождите несколько минут.' : /user-disabled/.test(c) ? 'Этот вход отключён в Firebase.' :
        /operation-not-allowed|configuration-not-found/.test(c) ? 'В Firebase не включён вход по почте и паролю (Authentication → Sign-in method).' : '';
      rest(text || DOWN, !text); if (!text) console.warn('вход:', x);
    }
  });

  /* ---------- телефон разработчика: подключить и отключить (окно — в dev.js) ----------
     Ключ хранит Firebase, на сайте и в браузере он не остаётся. Перед любой переменой Firebase требует пароль заново. */
  const factor = () => (auth && auth.currentUser && A.multiFactor(auth.currentUser).enrolledFactors.find((f) => f.factorId === 'totp')) || null;
  async function again(pw, code) {
    const u = auth.currentUser;
    try { await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, pw)); }
    catch (x) { if (x.code !== 'auth/multi-factor-auth-required') throw x; const r = A.getMultiFactorResolver(auth, x); await r.resolveSignIn(A.TotpMultiFactorGenerator.assertionForSignIn(r.hints.find((h) => h.factorId === 'totp').uid, code)); }
    return u;
  }
  const phone = {
    mail, since: () => { const f = factor(); return f ? Date.parse(f.enrollmentTime) || 0 : null; },
    async start(pw) {
      const u = await again(pw, ''), s = await A.TotpMultiFactorGenerator.generateSecret(await A.multiFactor(u).getSession());
      return { key: s.secretKey, url: s.generateQrCodeUrl(encodeURIComponent(u.email), ISSUER), done: (code) => A.multiFactor(u).enroll(A.TotpMultiFactorGenerator.assertionForEnrollment(s, code), 'Телефон') };
    },
    async off(pw, code) {
      const u = await again(pw, code); refuse = 'Телефон отключён. Войдите заново.';      // после отключения Firebase может завершить вход: причину покажет окно входа
      try { await A.multiFactor(u).unenroll(factor()); } finally { if (auth.currentUser) refuse = ''; }
    }
  };

  /* ---------- шапка сайта: «Вы» (сменить имя, само имя в подсказке) и «Выйти». Разработчику «Вы» не показываем ---------- */
  const dock = document.querySelector('nav.dock'), mk = (id, html, f) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn alt'; b.id = id; b.hidden = true; b.innerHTML = html; b.onclick = f; dock.append(b); return b; };
  const icon = (d) => '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const who$ = mk('whoBtn', 'Вы' + icon('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'), () => askName()); who$.classList.add('dc-who');
  const out$ = mk('outBtn', icon('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>') + '<span>Выйти</span>', () => { if (state !== 'lost' || confirm('Сейчас нет связи с сервером. Если выйти, общий ключ ИИ из этого браузера удалится, а войти снова получится, только когда связь появится.\n\nВсё равно выйти?')) goOut(); }); out$.title = 'Выйти на этом компьютере';

  /* Выход попадает в историю: ждём, пока запись уйдёт, но не дольше полутора секунд. Не ушла — отправится при следующем входе */
  async function goOut() {
    out$.disabled = true; window.journal.act('out');
    if (state === 'on') await Promise.race([window.journal.flush().then(window.journal.flush), new Promise((ok) => setTimeout(ok, 1500))]);
    try { await bye(); } finally { out$.disabled = false; }
  }

  /* ---------- сообщение под шапкой: только когда что-то не так ---------- */
  const warn$ = document.createElement('div'); warn$.className = 'dc-annc bad'; warn$.id = 'cloudNote'; warn$.hidden = true; warn$.setAttribute('role', 'status');
  warn$.innerHTML = '<div><span></span></div><button type="button" class="tl-btn">Повторить</button>';
  document.querySelector('main > header').after(warn$);
  warn$.querySelector('button').onclick = () => {
    if (state === 'off') openGate('', true);
    else if (state === 'lost' && auth && auth.currentUser) { window.say('Соединяюсь с сервером…'); S.disableNetwork(db).then(() => S.enableNetwork(db)).catch((e) => console.warn('связь:', e)); }      // Firebase пробует и сам, но всё реже: просим сейчас
    else if (auth && auth.currentUser) listen(); else start();
  };
  let slow = 0, long = false;                                                      // связь моргнула — молчим, нет её дольше трёх секунд — говорим
  const status = () => ({ off: 'Вы работаете без входа: словарь только на этом компьютере. Войдите, когда сервер ответит, и правки уйдут в общий словарь.', wait: named ? 'Введите имя, и словарь загрузится.' : 'Соединяюсь с сервером…', on: fly.size ? 'Отправляю в общий словарь: ' + fly.size + '…' : 'Все правки сохранены на сервере.', lost: 'Нет связи с сервером. Работать можно: словарь' + (key() ? ' и ключ ИИ' : '') + ' есть на этом компьютере, правки уйдут, когда связь появится.', err: 'Общий словарь не работает: ' + note + '. Правки сохраняются на этом компьютере.' }[state] +
    (state === 'on' && role === 'old' ? ' Разработчику: на сервере старые правила Firestore, поэтому панель выключена. Вставьте новые.' : ''));
  function show() {
    if (state !== 'lost') { clearTimeout(slow); slow = 0; long = false; } else if (!slow && !long) slow = setTimeout(() => { slow = 0; long = true; show(); }, 3000);
    warn$.hidden = gated() || !(state === 'off' || state === 'err' || (state === 'lost' && long) || (state === 'on' && role === 'old')); warn$.querySelector('span').textContent = status();
    warn$.querySelector('button').hidden = state === 'on'; warn$.querySelector('button').textContent = state === 'off' ? 'Войти' : 'Повторить';
    if (gated() && enter.disabled && state === 'lost' && long) down();
    const w = window.journal.who(); who$.hidden = role === 'dev' || !(ready || (w && (state === 'lost' || state === 'err'))); who$.title = (w ? 'Вы: ' + w + '. Нажмите, чтобы сменить имя. ' : 'Ввести имя. ') + status();
    out$.hidden = !auth || !auth.currentUser;
    window.menuDict.paint();
  }
  let told = '';                                                                   // о входе и правах сообщаем только при смене, а не на каждый ответ сервера
  function set(s, n = '') {
    state = s; note = n; show();
    const now = (s === 'off') + role; if (now !== told) { told = now; document.dispatchEvent(new CustomEvent('menu:role')); }
    if (s !== 'wait' && !gated()) { waiting.forEach((f) => f()); waiting = []; }
  }
  const start = () => { if (!gated()) set('wait'); return load().catch((e) => { console.error(e); if (gated()) down(); else set('lost'); }); };

  /* ---------- имя: сразу после входа, до загрузки словаря ----------
     must — обязательное окно: закрыть его нельзя, можно ввести имя или выйти. Без must имя меняют кнопкой в шапке сайта. */
  let named = null;                                                                // ждёт ответа обязательного окна
  const nameOver = () => { const m = document.getElementById('dcName'); if (m && m.dataset.must) { delete m.dataset.must; window.menuDict.shut(m); } if (named) named(); named = null; show(); };
  function askName(must) {
    const m = window.menuDict.modal('dcName', 'Как вас зовут?'), body = m.querySelector('.modal-body');
    if (must) m.dataset.must = '1'; else delete m.dataset.must;
    m.querySelector('.modal-close').hidden = !!must;
    body.innerHTML = '<p class="dc-note">' + (must ? 'Вход общий, поэтому введите своё имя, и сайт загрузит словарь.' : 'Имя запоминается на этом компьютере.') + ' Разработчик сайта видит историю: кто, что и когда сделал на сайте. В ней вход и выход, загруженные файлы, скачанные меню, правки словаря и сбои.</p><form class="dc-add"><input name="who" maxlength="40" placeholder="Ваше имя" autocomplete="name" aria-label="Ваше имя"><button class="tl-btn dc-hot">' + (must ? 'Продолжить' : 'Сохранить') + '</button>' + (must ? '<button type="button" class="tl-btn">Выйти</button>' : '') + '</form>';
    const f = body.querySelector('form'), out = body.querySelector('[type=button]'); f.who.value = window.journal.who();
    f.onsubmit = (e) => {
      e.preventDefault(); if (!f.who.value.trim()) { f.who.focus(); return; }
      const was = window.journal.who(); window.journal.setWho(f.who.value); put(ASK, null);
      if (!must && was !== window.journal.who()) window.journal.act('name', was ? 'было «' + was + '»' : '');
      if (must) nameOver(); else { window.menuDict.shut(m); show(); window.say('Имя сохранено: ' + window.journal.who() + '.'); }
    };
    if (out) out.onclick = () => bye();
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

  window.addEventListener('online', () => { if (!loading && (gated() || state === 'lost')) { rest(); start(); } });
  setInterval(() => { if (!auth && !loading && !gated()) load().catch(() => {}); }, 60000);      // файлы Firebase не загрузились: пробуем сами раз в минуту

  show();
  rest();                                                                          // форма готова: включаем кнопку «Войти» (см. index.html)
  if (gated()) toForm(); start();
  if (get(AIK)) setTimeout(() => document.dispatchEvent(new CustomEvent('menu:key')), 0);      // ключ с прошлого раза: кнопка ключа узнаёт о нём сразу

  return {
    state: () => (gated() ? 'wait' : state), status, phone, role: () => (state === 'off' ? 'user' : role), key, panel,
    /* для dev.js: на сервере эти действия всё равно разрешены только разработчику */
    api: () => ({ S, db, shared, sign, saveCopy, today }),
    /* меню загружено: сначала дождаться общего словаря, чтобы не проверять заново уже проверенное */
    wait: () => (state !== 'wait' && !gated() ? Promise.resolve() : new Promise((ok) => { waiting.push(ok); const late = () => (named || gated() ? setTimeout(late, 1000) : ok()); setTimeout(late, 8000); }))
  };
})();
