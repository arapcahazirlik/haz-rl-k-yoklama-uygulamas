import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';

const LIFE = { teacher: 180 * 86400e3, admin: 12 * 3600e3 };
const COOKIE = { teacher: 'yk_t', admin: 'yk_a' };
const sha = (s) => createHash('sha256').update(s).digest('hex');

export function hashCode(code) {
  const salt = randomBytes(16);
  return `scrypt:${salt.toString('hex')}:${scryptSync(code, salt, 32).toString('hex')}`;
}
export function checkCode(code, stored) {
  const [, salt, hash] = stored.split(':');
  return timingSafeEqual(scryptSync(code, Buffer.from(salt, 'hex'), 32), Buffer.from(hash, 'hex'));
}

const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((c) => c.length === 2));

export function tokenHash(req, role) {
  const token = cookies(req)[COOKIE[role]];
  return token ? sha(token) : null;
}
export function isRole(db, req, role) {
  const h = tokenHash(req, role);
  return !!h && !!db.prepare('SELECT 1 FROM logins WHERE token_hash=? AND role=? AND expires>?').get(h, role, Date.now());
}
export function openLogin(db, req, res, role) {
  const token = randomBytes(32).toString('hex');
  db.prepare('DELETE FROM logins WHERE expires<=?').run(Date.now());
  db.prepare('INSERT INTO logins VALUES(?,?,?)').run(sha(token), role, Date.now() + LIFE[role]);
  res.cookie(COOKIE[role], token, { httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge: LIFE[role], path: '/' });
}
export function closeLogin(db, req, res, role) {
  const h = tokenHash(req, role);
  if (h) db.prepare('DELETE FROM logins WHERE token_hash=?').run(h);
  res.clearCookie(COOKIE[role], { path: '/' });
}

/** Allows 10 wrong codes per address and role in 10 minutes. */
export function limiter(max = 10, windowMs = 600e3) {
  const hits = new Map();
  const live = (k) => { const h = hits.get(k); if (h && h.until <= Date.now()) { hits.delete(k); return; } return h; };
  return {
    blocked: (k) => (live(k)?.n ?? 0) >= max,
    fail(k) {
      if (hits.size > 5000) for (const key of [...hits.keys()]) live(key);
      const h = live(k); if (h) h.n++; else hits.set(k, { n: 1, until: Date.now() + windowMs });
    },
  };
}
