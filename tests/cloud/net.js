// подмена адресов Google на локальный эмулятор: TLS снаружи, http внутри
const https = require('https'),
  http = require('http'),
  fs = require('fs');
const FS = (exports.FS = Number(process.env.FS_PORT || 8085)),
  AUTH = (exports.AUTH = Number(process.env.AUTH_PORT || 9099)),
  TMP = (exports.TMP = process.env.CLOUD_TMP); // ставит run.js
if (!TMP) {
  console.error('Запускайте через node tests/cloud/run.js');
  process.exit(1);
}
// правила из репозитория с вымышленными почтами; rules() подменяет их на время проверки
exports.GOOD = fs.readFileSync(TMP + '/firestore.rules', 'utf8');
exports.rules = (text) =>
  fetch('http://127.0.0.1:' + FS + '/emulator/v1/projects/gen-menu:securityRules', {
    method: 'PUT',
    body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: text }] } }),
  });
exports.net = () =>
  new Promise((ok) => {
    const s = https.createServer({ key: fs.readFileSync(TMP + '/key.pem'), cert: fs.readFileSync(TMP + '/cert.pem') }, (q, r) => {
      if (q.url === '/__emu') {
        r.writeHead(200, { 'access-control-allow-origin': '*' });
        r.end('эмулятор');
        return;
      }
      if (/identitytoolkit/.test(q.headers.host) && require('./mfa.js').take(q, r)) return;
      const h = q.headers.host.split(':')[0],
        fire = h.startsWith('firestore');
      const p = http.request(
        { host: '127.0.0.1', port: fire ? FS : AUTH, method: q.method, path: (fire ? '' : '/' + h) + q.url, headers: { ...q.headers, host: '127.0.0.1' } },
        (a) => {
          r.writeHead(a.statusCode, a.headers);
          a.on('data', (d) => r.write(d));
          a.on('end', () => r.end());
        },
      );
      p.on('error', () => r.destroy());
      r.on('close', () => p.destroy());
      q.pipe(p);
    });
    s.listen(0, '127.0.0.1', () => ok(s.address().port));
  });
exports.fresh = async () => {
  await fetch('http://127.0.0.1:' + FS + '/emulator/v1/projects/gen-menu/databases/(default)/documents', { method: 'DELETE' });
  await fetch('http://127.0.0.1:' + AUTH + '/emulator/v1/projects/gen-menu/accounts', { method: 'DELETE', headers: { authorization: 'Bearer owner' } });
  for (const e of ['one', 'two', 'dev', 'stranger'])
    await fetch('http://127.0.0.1:' + AUTH + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: e + '@example.com', password: 'pass-' + e, returnSecureToken: true }),
    });
};
exports.docs = async () => {
  const o = {};
  let t = '';
  do {
    const j = await (
      await fetch('http://127.0.0.1:' + FS + '/v1/projects/gen-menu/databases/(default)/documents/dict?pageSize=300' + (t && '&pageToken=' + t), {
        headers: { authorization: 'Bearer owner' },
      })
    ).json();
    for (const d of j.documents || []) {
      const f = d.fields;
      if (!f || !f.ru) continue;
      const c = (l) => (f[l] ? f[l].mapValue.fields.v.stringValue + ':' + f[l].mapValue.fields.s.stringValue : '');
      o[f.ru.stringValue] = c('kk') + ' / ' + c('en');
    }
    t = j.nextPageToken || '';
  } while (t);
  return o;
};

// свой прокси: три адреса Google ведут в эмулятор, localhost напрямую, всё остальное отвергается
exports.gate = (port) =>
  new Promise((ok) => {
    const net = require('net'),
      HOSTS = ['firestore.googleapis.com', 'identitytoolkit.googleapis.com', 'securetoken.googleapis.com'];
    const s = http.createServer((q, r) => {
      r.writeHead(502);
      r.end();
    });
    s.on('connect', (q, sock, head) => {
      const h = q.url.split(':')[0];
      if (!HOSTS.includes(h)) {
        sock.end('HTTP/1.1 403 Forbidden\r\n\r\n');
        return;
      }
      const u = net.connect(port, '127.0.0.1', () => {
        sock.write('HTTP/1.1 200 OK\r\n\r\n');
        u.write(head);
        u.pipe(sock);
        sock.pipe(u);
      });
      u.on('error', () => sock.destroy());
      sock.on('error', () => u.destroy());
    });
    s.listen(0, '127.0.0.1', () => ok(s.address().port));
  });
