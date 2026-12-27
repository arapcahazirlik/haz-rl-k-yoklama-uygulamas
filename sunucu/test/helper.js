import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';

export async function start(t, opts = {}) {
  const db = openDb(':memory:', { adminPin: '123456', teacherCode: 'hoca-kodu', demo: false });
  const server = createApp(db, opts).listen(0);
  await new Promise((r) => server.once('listening', r));
  t.after(() => { server.close(); server.closeAllConnections(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    const jar = {};
    const call = async (method, path, body, headers = {}) => {
      const raw = Buffer.isBuffer(body);
      const res = await fetch(base + path, {
        method,
        headers: {
          cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '),
          ...(method === 'GET' ? {} : { 'x-yoklama': '1' }),
          ...(body === undefined ? {} : { 'content-type': raw ? 'application/octet-stream' : 'application/json' }),
          ...headers,
        },
        body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      });
      for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); jar[k] = v; }
      const buf = Buffer.from(await res.arrayBuffer());
      let json; try { json = JSON.parse(buf); } catch { /* binary */ }
      return { status: res.status, json, buf, headers: res.headers };
    };
    return call;
  };
  const admin = client(), teacher = client(), guest = client();
  await admin('POST', '/api/login', { role: 'admin', code: '123456' });
  await teacher('POST', '/api/login', { role: 'teacher', code: 'hoca-kodu' });
  await admin('PATCH', '/api/admin/settings', { termStart: '2026-09-28', firstWeek: 5 });
  const classId = (await admin('POST', '/api/admin/classes', { name: 'A-1' })).json.id;
  const lessonId = (await admin('POST', '/api/admin/lessons', { name: 'Test Dersi' })).json.id;
  const add = async (name, no = '') => (await admin('POST', '/api/admin/students', { classId, name, no })).json.id;
  const s1 = await add('Ayşe Örnek', '100'), s2 = await add('Çınar Örnek', '101');
  const save = (over = {}, who = teacher) => who('PUT', '/api/sessions', {
    classId, lessonId, date: '2026-11-03', hours: 2, baseUpdatedAt: null, absences: [{ studentId: s1, hours: 1 }], ...over });
  return { db, base, client, admin, teacher, guest, classId, lessonId, s1, s2, save };
}
