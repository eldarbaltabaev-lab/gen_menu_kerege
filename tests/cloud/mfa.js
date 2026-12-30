// коды с телефона поверх эмулятора: в нём их нет. Ведём себя как Firebase: коды проверяем по-настоящему, без кода вход не выдаём
const crypto = require('crypto'),
  http = require('http');
const F = (exports.F = {
  on: false,
  verified: new Set(),
  enrolled: new Map(),
  wait: new Map(),
  start: new Map(),
  kick: false,
  dead: new Set(),
  calls: [],
  old: false,
});
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
exports.code = (key, shift = 0) => {
  let bits = '';
  for (const c of key) bits += B32.indexOf(c).toString(2).padStart(5, '0');
  const k = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2))),
    m = Buffer.alloc(8);
  m.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + shift));
  const h = crypto.createHmac('sha1', k).update(m).digest(),
    o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
};
const good = (key, c) => [-1, 0, 1].some((s) => exports.code(key, s) === c),
  uid = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url')).user_id,
  mail = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url')).email;
const info = (e) => ({ mfaEnrollmentId: e.id, displayName: e.name, enrolledAt: e.at, totpInfo: {} });
const ask = (path, body, headers) =>
  new Promise((ok, no) => {
    const p = http.request(
      {
        host: '127.0.0.1',
        port: Number(process.env.AUTH_PORT || 9099),
        method: 'POST',
        path: '/identitytoolkit.googleapis.com' + path,
        headers: { 'content-type': 'application/json', ...headers },
      },
      (a) => {
        let s = '';
        a.on('data', (d) => {
          s += d;
        });
        a.on('end', () => ok([a.statusCode, JSON.parse(s)]));
      },
    );
    p.on('error', no);
    p.end(JSON.stringify(body));
  });
exports.take = (q, r) => {
  const path = q.url.split('?')[0];
  if (!/accounts:(signInWithPassword|lookup)$|mfa(Enrollment|SignIn):/.test(path)) return false;
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*, authorization, content-type, x-client-version, x-firebase-gmpid, x-firebase-client, x-firebase-locale',
    'access-control-allow-methods': '*',
  };
  if (q.method === 'OPTIONS') {
    r.writeHead(204, cors);
    r.end();
    return true;
  }
  let s = '';
  q.on('data', (d) => {
    s += d;
  });
  q.on('end', async () => {
    const b = JSON.parse(s || '{}'),
      out = (c, j) => {
        r.writeHead(c, { ...cors, 'content-type': 'application/json' });
        r.end(JSON.stringify(j));
      },
      no = (m) => out(400, { error: { code: 400, message: m, errors: [{ message: m }] } });
    F.calls.push(path.split('/').pop());
    if (/signInWithPassword/.test(path)) {
      const [c, j] = await ask(q.url, b);
      if (c !== 200) return out(c, j);
      F.dead.delete(j.localId);
      const e = F.enrolled.get(j.localId);
      if (!e) return out(200, j);
      const id = crypto.randomUUID();
      F.wait.set(id, j);
      return out(200, { kind: j.kind, localId: j.localId, email: j.email, registered: true, mfaPendingCredential: id, mfaInfo: [info(e)] });
    }
    if (/lookup/.test(path)) {
      if (F.dead.has(uid(b.idToken))) return no('TOKEN_EXPIRED');
      const [c, j] = await ask(q.url, b);
      if (c === 200)
        j.users.forEach((u) => {
          const e = F.enrolled.get(u.localId);
          if (e) u.mfaInfo = [info(e)];
          u.emailVerified = F.verified.has(u.email);
        });
      return out(c, j);
    }
    if (/mfaSignIn:finalize/.test(path)) {
      const j = F.wait.get(b.mfaPendingCredential);
      if (!j || F.old) return no('INVALID_MFA_PENDING_CREDENTIAL');
      const e = F.enrolled.get(j.localId);
      if (!e || e.id !== b.mfaEnrollmentId) return no('MFA_ENROLLMENT_NOT_FOUND');
      if (!good(e.key, b.totpVerificationInfo.verificationCode)) return no('INVALID_CODE');
      F.wait.delete(b.mfaPendingCredential);
      return out(200, { idToken: j.idToken, refreshToken: j.refreshToken, totpAuthInfo: {} });
    }
    if (/mfaEnrollment:start/.test(path)) {
      if (!F.on) return no('OPERATION_NOT_ALLOWED : TOTP based MFA not enabled.');
      if (!F.verified.has(mail(b.idToken))) return no('UNVERIFIED_EMAIL : Need to verify email first before enrolling second factors.');
      const key = Array.from(crypto.randomBytes(32), (x) => B32[x & 31]).join(''),
        id = crypto.randomUUID();
      F.start.set(id, key);
      return out(200, {
        totpSessionInfo: {
          sharedSecretKey: key,
          verificationCodeLength: 6,
          hashingAlgorithm: 'SHA1',
          periodSec: 30,
          sessionInfo: id,
          finalizeEnrollmentTime: new Date(Date.now() + 3e5).toISOString(),
        },
      });
    }
    if (/mfaEnrollment:finalize/.test(path)) {
      const v = b.totpVerificationInfo,
        key = F.start.get(v.sessionInfo);
      if (!key) return no('SESSION_EXPIRED');
      if (!good(key, v.verificationCode)) return no('INVALID_CODE');
      F.enrolled.set(uid(b.idToken), { id: crypto.randomUUID(), key, name: b.displayName, at: new Date().toISOString() });
      return out(200, { idToken: b.idToken, refreshToken: undefined, totpAuthInfo: {} });
    }
    if (/withdraw/.test(path)) {
      const u = uid(b.idToken),
        e = F.enrolled.get(u);
      if (!e || e.id !== b.mfaEnrollmentId) return no('MFA_ENROLLMENT_NOT_FOUND');
      F.enrolled.delete(u);
      if (F.kick) {
        F.dead.add(u);
        return out(200, {});
      }
      return out(200, { idToken: b.idToken });
    }
    no('неизвестно: ' + path);
  });
  return true;
};
