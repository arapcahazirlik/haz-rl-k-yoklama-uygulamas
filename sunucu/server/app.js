import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSettings, setSettings, tx } from './db.js';
import { isDate, monday, weekStart } from './dates.js';
import { checkCode, closeLogin, hashCode, isRole, limiter, openLogin, tokenHash } from './auth.js';
import { byName, weekReport } from './report.js';
import { exportWeek, importStudents, template } from './xlsx.js';
import { backup, restore } from './backup.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public');
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const need = (ok, message) => { if (!ok) fail(400, message); };
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const str = (v, max, label, min = 1) => {
  need(typeof v === 'string', `${label} geçersiz.`);
  const s = v.replace(/\s+/g, ' ').trim();
  need(s.length >= min && s.length <= max, min && !s ? `${label} boş olamaz.` : `${label} en çok ${max} karakter olabilir.`);
  return s;
};

export function checkSettings(b) {
  const out = {};
  if ('orgName' in b) out.orgName = str(b.orgName, 80, 'Kurum adı', 0);
  if ('unitName' in b) out.unitName = str(b.unitName, 80, 'Birim adı');
  if ('termStart' in b) { need(isDate(b.termStart), 'Dönem başlangıcı geçersiz.'); out.termStart = b.termStart; }
  if ('firstWeek' in b) { need(int(b.firstWeek, 1, 60), 'Kayıt başlangıç haftası 1-60 arasında olmalı.'); out.firstWeek = b.firstWeek; }
  if ('absenceLimit' in b) { need(int(b.absenceLimit, 0, 2000), 'Devamsızlık sınırı 0-2000 arasında olmalı.'); out.absenceLimit = b.absenceLimit; }
  if ('logo' in b) {
    need(b.logo === '' || (typeof b.logo === 'string' && b.logo.length < 700000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(b.logo)), 'Logo PNG, JPEG veya WebP olmalı ve 500 KB altında kalmalı.');
    out.logo = b.logo;
  }
  return out;
}

export function createApp(db, { trustProxy = false, beforeRestore = () => {} } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.set({ 'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    if (req.path.toLowerCase().startsWith('/api/')) {
      res.set('Cache-Control', 'no-store');
      // Other sites cannot send this header, so they cannot act with a signed-in user's cookie.
      if (req.method !== 'GET' && req.get('x-yoklama') !== '1') return res.status(403).json({ error: 'İstek reddedildi.' });
    }
    next();
  });
  app.use(express.static(PUBLIC, { cacheControl: false }));

  const role = (r) => (req, res, next) => (isRole(db, req, 'admin') || (r === 'teacher' && isRole(db, req, 'teacher'))
    ? next() : res.status(401).json({ error: 'Oturum kapalı. Yeniden giriş yapın.' }));
  // Sign-in is checked before the body is read, so large bodies are accepted from admins only.
  app.use('/api/admin', role('admin'));
  const small = express.json({ limit: '1mb' });
  const attempts = limiter();

  app.get('/api/public', (req, res) => {
    const { orgName, unitName, logo } = getSettings(db);
    res.json({ orgName, unitName, logo, teacher: isRole(db, req, 'teacher') || isRole(db, req, 'admin'), admin: isRole(db, req, 'admin') });
  });
  app.post('/api/login', small, (req, res) => {
    const { role: r, code } = req.body ?? {};
    need(r === 'admin' || r === 'teacher', 'İstek geçersiz.');
    need(typeof code === 'string' && code.length <= 64, 'Kod geçersiz.');
    const key = `${r}|${req.ip}`;
    if (attempts.blocked(key)) fail(429, 'Çok fazla hatalı deneme. 10 dakika sonra yeniden deneyin.');
    if (!checkCode(code.trim(), db.prepare('SELECT code_hash h FROM secrets WHERE role=?').get(r).h)) {
      attempts.fail(key); fail(401, r === 'admin' ? 'PIN hatalı.' : 'Kod hatalı.');
    }
    openLogin(db, req, res, r);
    res.json({ ok: true });
  });
  app.post('/api/logout', (req, res) => { closeLogin(db, req, res, 'admin'); closeLogin(db, req, res, 'teacher'); res.json({ ok: true }); });

  // --- attendance ---
  app.get('/api/bootstrap', role('teacher'), (req, res) => {
    const s = getSettings(db);
    const students = db.prepare('SELECT id,class_id,no,name FROM students WHERE active=1').all().sort(byName);
    res.json({
      termStart: monday(s.termStart), firstWeek: s.firstWeek, firstDate: weekStart(s.termStart, s.firstWeek),
      lessons: db.prepare('SELECT id,name FROM lessons WHERE active=1 ORDER BY id').all(),
      classes: db.prepare('SELECT id,name FROM classes WHERE active=1').all().sort(byName)
        .map((c) => ({ ...c, students: students.filter((x) => x.class_id === c.id).map(({ id, no, name }) => ({ id, no, name })) })),
    });
  });
  const absencesOf = (id) => db.prepare('SELECT student_id studentId, hours FROM absences WHERE session_id=? ORDER BY student_id').all(id);
  app.get('/api/sessions', role('teacher'), (req, res) => {
    need(isDate(req.query.date), 'Tarih geçersiz.');
    res.json(db.prepare('SELECT id, lesson_id lessonId, hours, updated_at updatedAt FROM sessions WHERE class_id=? AND date=?')
      .all(Number(req.query.classId) || 0, req.query.date).map((x) => ({ ...x, absences: absencesOf(x.id) })));
  });
  app.put('/api/sessions', role('teacher'), small, (req, res) => {
    const { classId, lessonId, date, hours, absences, baseUpdatedAt } = req.body ?? {};
    const s = getSettings(db);
    need(isDate(date), 'Tarih geçersiz.');
    need(date >= weekStart(s.termStart, s.firstWeek), `Bu tarihe yoklama girilemez. Kayıtlar ${s.firstWeek}. haftada başlıyor.`);
    need(int(hours, 1, 8), 'Ders saati 1-8 arasında olmalı.');
    need(Array.isArray(absences), 'Devamsızlık listesi geçersiz.');
    res.json(tx(db, () => {
      need(int(classId, 1, 2 ** 40) && db.prepare('SELECT 1 FROM classes WHERE id=? AND active=1').get(classId), 'Sınıf bulunamadı.');
      need(int(lessonId, 1, 2 ** 40) && db.prepare('SELECT 1 FROM lessons WHERE id=? AND active=1').get(lessonId), 'Ders bulunamadı.');
      const current = new Set(db.prepare('SELECT id FROM students WHERE class_id=? AND active=1').all(classId).map((x) => x.id));
      const seen = new Set();
      for (const a of absences) {
        need(current.has(a?.studentId) && !seen.has(a.studentId), 'Öğrenci listesi değişmiş. Sayfayı yenileyin.');
        need(int(a.hours, 1, hours), 'Devamsızlık saati ders saatini aşamaz.');
        seen.add(a.studentId);
      }
      const old = db.prepare('SELECT id, updated_at u FROM sessions WHERE class_id=? AND lesson_id=? AND date=?').get(classId, lessonId, date);
      if ((old?.u ?? null) !== (baseUpdatedAt ?? null)) fail(409, 'Bu yoklama başka bir cihazda değişmiş.');
      // Always later than the old stamp, even for two saves in the same millisecond.
      const now = new Date(Math.max(Date.now(), old ? Date.parse(old.u) + 1 : 0)).toISOString();
      let id = old?.id;
      if (old) db.prepare('UPDATE sessions SET hours=?, updated_at=? WHERE id=?').run(hours, now, id);
      else id = Number(db.prepare('INSERT INTO sessions(class_id,lesson_id,date,hours,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(classId, lessonId, date, hours, now, now).lastInsertRowid);
      // Students who left the class are not on the teacher's screen; keep their record, capped to the lesson length.
      db.prepare('DELETE FROM absences WHERE session_id=? AND student_id IN (SELECT id FROM students WHERE class_id=? AND active=1)').run(id, classId);
      db.prepare('UPDATE absences SET hours=min(hours,?) WHERE session_id=?').run(hours, id);
      for (const a of absences) db.prepare('INSERT INTO absences VALUES(?,?,?)').run(id, a.studentId, a.hours);
      return { id, updatedAt: now };
    }));
  });

  // --- admin ---
  const report = (req) => {
    need(isDate(req.query.start), 'Tarih geçersiz.');
    return weekReport(db, req.query.start, req.query.classId ? Number(req.query.classId) || 0 : null);
  };
  const download = (res, name, type, data) => { res.attachment(name).type(type).send(data); };
  app.get('/api/admin/week', (req, res) => { res.json(report(req)); });
  app.get('/api/admin/export.xlsx', async (req, res) => {
    const r = report(req);
    download(res, `yoklama-${r.week}-hafta.xlsx`, XLSX, await exportWeek(r, getSettings(db)));
  });
  app.get('/api/admin/template.xlsx', async (req, res) => { download(res, 'ogrenci-listesi-sablonu.xlsx', XLSX, await template()); });
  app.get('/api/admin/backup.json', (req, res) => { download(res, `yoklama-yedek-${new Date().toISOString().slice(0, 10)}.json`, 'application/json', JSON.stringify(backup(db))); });
  app.post('/api/admin/restore', express.json({ limit: '50mb' }), (req, res) => {
    const summary = restore(db, req.body, checkSettings, true); // refuse a broken file before copying or changing anything
    if (req.query.preview !== '1') { beforeRestore(db); restore(db, req.body, checkSettings); }
    res.json(summary);
  });
  app.post('/api/admin/import', express.raw({ limit: '10mb', type: 'application/octet-stream' }), async (req, res) => {
    need(Buffer.isBuffer(req.body), 'Dosya gelmedi.');
    res.json(await importStudents(db, req.body, req.query.preview === '1'));
  });
  app.get('/api/admin/roster', (req, res) => {
    res.json({
      settings: getSettings(db),
      classes: db.prepare('SELECT * FROM classes').all().sort(byName),
      lessons: db.prepare('SELECT * FROM lessons ORDER BY id').all(),
      students: db.prepare('SELECT id, class_id classId, no, name, active FROM students').all().sort(byName),
    });
  });
  app.delete('/api/admin/sessions/:id', (req, res) => {
    if (!db.prepare('DELETE FROM sessions WHERE id=?').run(Number(req.params.id) || 0).changes) fail(404, 'Yoklama bulunamadı.');
    res.json({ ok: true });
  });
  app.delete('/api/admin/demo', (req, res) => { db.exec('DELETE FROM classes WHERE demo=1'); res.json({ ok: true }); });

  app.use('/api/admin', small);
  for (const [table, label] of [['classes', 'Sınıf'], ['lessons', 'Ders']]) {
    const unique = (name, id) => {
      const same = db.prepare(`SELECT * FROM ${table}`).all().find((x) => x.id !== id && x.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'));
      if (same) fail(409, `${label} zaten var: ${same.name}${same.active ? '' : ' (kapalı)'}`);
    };
    app.post(`/api/admin/${table}`, (req, res) => {
      const name = str(req.body?.name, 40, `${label} adı`); unique(name);
      res.json({ id: Number(db.prepare(`INSERT INTO ${table}(name) VALUES(?)`).run(name).lastInsertRowid) });
    });
    app.patch(`/api/admin/${table}/:id`, (req, res) => {
      const old = db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(Number(req.params.id) || 0) ?? fail(404, `${label} bulunamadı.`);
      const name = req.body?.name === undefined ? old.name : str(req.body.name, 40, `${label} adı`); unique(name, old.id);
      db.prepare(`UPDATE ${table} SET name=?, active=? WHERE id=?`).run(name, req.body?.active === undefined ? old.active : req.body.active ? 1 : 0, old.id);
      res.json({ ok: true });
    });
  }
  const checkStudent = (b, old) => {
    const s = { no: str(b.no ?? old?.no ?? '', 20, 'Öğrenci no', 0), name: str(b.name ?? old?.name, 80, 'Ad soyad'), classId: b.classId ?? old?.class_id };
    need(int(s.classId, 1, 2 ** 40) && db.prepare('SELECT 1 FROM classes WHERE id=?').get(s.classId), 'Sınıf bulunamadı.');
    const same = s.no && db.prepare('SELECT * FROM students WHERE no=? AND id<>?').get(s.no, old?.id ?? 0);
    if (same) fail(409, `Bu numara kayıtlı: ${same.name}${same.active ? '' : ' (listeden çıkarılmış)'}`);
    return s;
  };
  app.post('/api/admin/students', (req, res) => {
    const s = checkStudent(req.body ?? {});
    res.json({ id: Number(db.prepare('INSERT INTO students(class_id,no,name) VALUES(?,?,?)').run(s.classId, s.no, s.name).lastInsertRowid) });
  });
  app.patch('/api/admin/students/:id', (req, res) => {
    const old = db.prepare('SELECT * FROM students WHERE id=?').get(Number(req.params.id) || 0) ?? fail(404, 'Öğrenci bulunamadı.');
    const b = req.body ?? {}, s = checkStudent(b, old);
    db.prepare('UPDATE students SET class_id=?, no=?, name=?, active=? WHERE id=?').run(s.classId, s.no, s.name, b.active === undefined ? old.active : b.active ? 1 : 0, old.id);
    res.json({ ok: true });
  });
  app.patch('/api/admin/settings', (req, res) => { setSettings(db, checkSettings(req.body ?? {})); res.json({ ok: true }); });
  app.post('/api/admin/code', (req, res) => {
    const { role: r, code } = req.body ?? {};
    need(r === 'admin' || r === 'teacher', 'İstek geçersiz.');
    need(typeof code === 'string' && code.trim().length >= 6 && code.trim().length <= 32, 'En az 6, en çok 32 karakter olmalı.');
    if (checkCode(code.trim(), db.prepare('SELECT code_hash h FROM secrets WHERE role<>?').get(r).h)) fail(400, 'Hoca kodu ile yönetici PIN\'i aynı olamaz.');
    tx(db, () => {
      db.prepare('UPDATE secrets SET code_hash=? WHERE role=?').run(hashCode(code.trim()), r);
      db.prepare('DELETE FROM logins WHERE role=? AND token_hash<>?').run(r, tokenHash(req, r) ?? '');
      if (r === 'teacher') db.prepare("DELETE FROM logins WHERE role='teacher'").run();
    });
    res.json({ ok: true });
  });

  app.use('/api', (req, res) => { res.status(404).json({ error: 'Bulunamadı.' }); });
  app.use((err, req, res, next) => {
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    const message = status >= 500 ? 'Sunucu hatası.' : err.type === 'entity.too.large' ? 'Dosya çok büyük.' : err.type ? 'İstek okunamadı.' : err.message;
    res.status(status).json({ error: message });
  });
  return app;
}
