/* Проверки входа, общего словаря и правил базы на локальном эмуляторе Firebase. Рабочая база не участвует: браузер ходит через свой прокси (net.js),
   который пускает только в эмулятор, а перед началом pc.js убеждается, что адреса Google ведут именно туда.
     node tests/cloud/run.js             все наборы по очереди
     node tests/cloud/run.js sync gate   только названные
   Нужны Java 21, пакеты firebase-tools, playwright, jsqr и рядом папка «Главной». Две копии сразу: задайте разные PORT_SHIFT. */
'use strict';
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  cp = require('child_process');
const ALL = ['rules', 'sync', 'sync2', 'dev', 'rare', 'names', 'gate', 'code', 'typos', 'history'],
  list = process.argv.slice(2).length ? process.argv.slice(2) : ALL;
const shift = Number(process.env.PORT_SHIFT || 0),
  FS = 8085 + shift,
  AUTH = 9099 + shift,
  TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-menu-')),
  SDK = '13.5.1';
const wrong = list.filter((x) => !ALL.includes(x));
if (wrong.length) {
  console.error('Нет такого набора: ' + wrong.join(', ') + '. Есть: ' + ALL.join(', '));
  process.exit(1);
}

// правила из репозитория, вместо настоящих почт — вымышленные
const rules = fs
  .readFileSync(path.join(__dirname, '../../firestore.rules'), 'utf8')
  .replace(/ПОЧТА_РАЗРАБОТЧИКА/g, 'dev@example.com')
  .replace(/ПОЧТА_ОСНОВНАЯ/g, 'one@example.com')
  .replace(/ПОЧТА_ЗАПАСНАЯ/g, 'two@example.com');
fs.writeFileSync(TMP + '/firestore.rules', rules);
fs.writeFileSync(
  TMP + '/firebase.json',
  JSON.stringify({
    firestore: { rules: 'firestore.rules' },
    emulators: {
      auth: { port: AUTH, host: '127.0.0.1' },
      firestore: { port: FS, host: '127.0.0.1', websocketPort: 9150 + shift },
      ui: { enabled: false },
      hub: { port: 4400 + shift },
      logging: { port: 4450 + shift },
      singleProjectMode: false,
    },
  }),
);
// ключ для местного https: свой на каждый запуск, в репозитории его нет
cp.execFileSync(
  'openssl',
  ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', TMP + '/key.pem', '-out', TMP + '/cert.pem'],
  { stdio: 'ignore' },
);
fs.mkdirSync(TMP + '/sdk');
for (const n of ['app', 'auth', 'firestore'])
  cp.execFileSync('curl', ['-fsS', '-o', `${TMP}/sdk/firebase-${n}.js`, `https://www.gstatic.com/firebasejs/${SDK}/firebase-${n}.js`], { stdio: 'inherit' });
if (!fs.readFileSync(path.join(__dirname, '../../dict-cloud.js'), 'utf8').includes('firebasejs/' + SDK + '/')) {
  console.error('На сайте другая версия Firebase: поправьте SDK в tests/cloud/run.js');
  process.exit(1);
}

const emu = cp.spawn(process.env.FIREBASE || 'firebase', ['emulators:start', '--only', 'auth,firestore', '--project', 'gen-menu'], {
  cwd: TMP,
  detached: true,
  env: { ...process.env, CI: '1' },
  stdio: ['ignore', fs.openSync(TMP + '/emu.log', 'w'), fs.openSync(TMP + '/emu.log', 'a')],
});
let bad = 0,
  over = false;
const stop = () => {
  if (!over) emu.kill('SIGINT');
};
emu.on('exit', () => {
  over = true;
});
emu.on('error', (e) => {
  over = true;
  console.error('Эмулятор не запустился: ' + e.message);
});
const zz = (n) => new Promise((r) => setTimeout(r, n)),
  up = (port) =>
    fetch('http://127.0.0.1:' + port).then(
      () => true,
      () => false,
    );
const end = async () => {
  stop();
  for (let i = 0; !over && i < 40; i++) await zz(250);
  try {
    process.kill(-emu.pid, 'SIGKILL');
  } catch (e) {
    /* всё уже остановлено */
  }
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
};
process.on('SIGINT', end);
process.on('SIGTERM', end);
(async () => {
  for (let i = 0; !((await up(FS)) && (await up(AUTH))); i++) {
    if (over || i > 240) {
      console.error('Эмулятор не запустился:\n' + fs.readFileSync(TMP + '/emu.log', 'utf8').slice(-1500));
      bad++;
      return end();
    }
    await zz(500);
  }
  for (const x of list) {
    const code = await new Promise((ok) =>
      cp
        .spawn(process.execPath, [path.join(__dirname, x + '.js')], { stdio: 'inherit', env: { ...process.env, FS_PORT: FS, AUTH_PORT: AUTH, CLOUD_TMP: TMP } })
        .on('exit', ok),
    );
    if (code !== 0) bad++;
  }
  await end();
})();
