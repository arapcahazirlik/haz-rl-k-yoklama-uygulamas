const test = require('node:test'), assert = require('node:assert/strict'), load = require('./fake.js');
function start() {
  const x = load(); x.g.kurulum();
  const code = (l) => x.alerts[0].match(new RegExp(l + ': (\\w{10})'))[1];
  x.codes = { teacher: code('Hoca kodu'), admin: code("PIN'i") };
  x.admin = x.client(); x.teacher = x.client(); x.guest = x.client();
  x.admin('POST', '/login', { role: 'admin', code: x.codes.admin }); x.teacher('POST', '/login', { role: 'teacher', code: x.codes.teacher });
  x.cls = x.admin('POST', '/admin/classes', { name: 'A-1' }).data.id;
  x.s1 = x.admin('POST', '/admin/students', { classId: x.cls, name: 'Ayşe Örnek', no: '0012' }).data.id;
  x.s2 = x.admin('POST', '/admin/students', { classId: x.cls, name: 'Çınar Örnek', no: '0013' }).data.id;
  x.save = (o = {}, who = x.teacher) => who('PUT', '/sessions', { classId: x.cls, lessonId: 1, date: '2026-11-03', hours: 2, baseUpdatedAt: null, absences: [{ studentId: x.s1, hours: 1 }], ...o });
  return x;
}
test('only the intended functions are callable from the web, and menu actions refuse there', () => {
  const x = start();
  const open = Object.keys(x.g).filter((k) => typeof x.g[k] === 'function' && !k.endsWith('_')).sort();
  assert.deepEqual(open, ['api', 'doGet', 'doPost', 'hocaKodunuYenile', 'kurulum', 'onOpen', 'yoneticiPininiYenile']);
  const before = JSON.stringify(x.props); x.g.web = true;
  assert.equal(x.g.kurulum(), undefined);
  for (const f of ['hocaKodunuYenile', 'yoneticiPininiYenile', 'onOpen']) assert.throws(() => x.g[f]());
  assert.equal(JSON.stringify(x.props), before);
});
test('nothing is readable or writable without a valid token', () => {
  const x = start();
  for (const [m, p] of [['GET', '/bootstrap'], ['GET', '/sessions?classId=1&date=2026-11-03'], ['PUT', '/sessions'], ['GET', '/admin/roster'], ['GET', '/admin/backup'], ['POST', '/admin/restore']]) assert.equal(x.guest(m, p, {}).status, 401, p);
  assert.equal(x.teacher('GET', '/admin/roster').status, 401);
  assert.equal(x.teacher('GET', '//admin/roster').status, 404);
  const forged = x.client(); forged.tokens.admin = x.teacher.tokens.teacher.replace('teacher', 'admin'); assert.equal(forged('GET', '/admin/roster').status, 401);
  const late = x.client(); late.tokens.teacher = x.teacher.tokens.teacher.replace(/\.\d+\./, '.9999999999999.'); assert.equal(late('GET', '/bootstrap').status, 401);
  assert.equal(x.client()('GET', '/public').data.teacher, false);
});
test('wrong codes are limited; open logins keep working', () => {
  const x = start();
  for (let i = 0; i < 50; i++) assert.equal(x.guest('POST', '/login', { role: 'teacher', code: 'x' }).status, 401);
  assert.equal(x.guest('POST', '/login', { role: 'teacher', code: x.codes.teacher }).status, 429);
  assert.equal(x.teacher('GET', '/bootstrap').status, 200);
});
test('attendance round trip keeps leading zeros and dates', () => {
  const x = start();
  assert.equal(x.save().status, 200);
  assert.deepEqual(x.teacher('GET', `/sessions?classId=${x.cls}&date=2026-11-03`).data[0].absences, [{ studentId: x.s1, hours: 1 }]);
  assert.equal(x.teacher('GET', '/bootstrap').data.classes[0].students[0].no, '0012');
  x.save({ date: '2026-11-10', absences: [{ studentId: x.s1, hours: 2 }] });
  const w = x.admin('GET', '/admin/week?start=2026-11-12').data, r = w.rows.find((y) => y.studentId === x.s1);
  assert.deepEqual([w.week, r.weekTotal, r.termTotal, r.byLesson[1], w.sessions.length], [7, 2, 3, 2, 1]);
  assert.equal(x.g.held, 0);
});
test('invalid attendance is refused', () => {
  const x = start();
  for (const o of [{ date: '2026-02-31' }, { date: '2026-10-25' }, { hours: 9 }, { hours: 1.5 }, { classId: 99 }, { lessonId: 99 }, { absences: null }, { absences: [{ studentId: x.s1, hours: 3 }] }, { absences: [{ studentId: 99, hours: 1 }] }, { absences: [{ studentId: x.s1, hours: 1 }, { studentId: x.s1, hours: 1 }] }]) assert.equal(x.save(o).status, 400, JSON.stringify(o));
  assert.equal(x.save({ date: '2026-10-26' }).status, 200); assert.equal(x.g.held, 0);
});
test('stale save is refused; removed students keep their record', () => {
  const x = start(), first = x.save().data;
  assert.equal(x.save({ absences: [] }).status, 409);
  x.admin('PATCH', `/admin/students/${x.s1}`, { active: false });
  assert.equal(x.save({ absences: [], baseUpdatedAt: first.updatedAt }).status, 200);
  assert.equal(x.admin('GET', '/admin/backup').data.tables.absences[0].student_id, x.s1);
  assert.equal(x.admin('GET', '/admin/week?start=2026-11-02').data.rows.length, 1);
});
test('codes change, sessions close, the current admin stays', () => {
  const x = start(), other = x.client(); other('POST', '/login', { role: 'admin', code: x.codes.admin });
  assert.equal(x.admin('POST', '/admin/code', { role: 'teacher', code: 'kisa' }).status, 400);
  assert.equal(x.admin('POST', '/admin/code', { role: 'teacher', code: 'yeni-kod-1' }).status, 200);
  assert.equal(x.teacher('GET', '/bootstrap').status, 401);
  assert.equal(x.admin('POST', '/admin/code', { role: 'admin', code: 'yeni-pin-1' }).status, 200);
  assert.equal(x.admin('GET', '/admin/roster').status, 200); assert.equal(other('GET', '/admin/roster').status, 401);
});
test('names, limit, delete, formula text', () => {
  const x = start();
  assert.equal(x.admin('POST', '/admin/classes', { name: 'a-1' }).status, 409);
  assert.equal(x.admin('POST', '/admin/students', { classId: x.cls, name: '=IMPORTXML(1)' }).status, 400);
  assert.equal(x.admin('POST', '/admin/students', { classId: x.cls, name: 'Baş Ka', no: '0012' }).status, 409);
  x.admin('PATCH', '/admin/settings', { absenceLimit: 1 });
  const id = x.save().data.id; x.save({ date: '2026-11-04' });
  assert.equal(x.admin('GET', '/admin/week?start=2026-11-02').data.rows.find((r) => r.studentId === x.s1).status, 'over');
  assert.equal(x.admin('DELETE', `/admin/sessions/${id}`).status, 200);
  assert.deepEqual(x.admin('GET', '/admin/week?start=2026-11-02').data.sessions.map((s) => s.date), ['2026-11-04']);
});
test('pasted list: preview, then add, update, move', () => {
  const x = start(), text = 'SINIF\tÖĞRENCİ NO\tADI SOYADI\r\nB-1\t0012\tAyşe Yeni\r\nA-1\t200\tİpek Örnek\r\n\t5\tSınıfsız\r\nA-1\t200\tTekrar\r\nA-1\t7\t=1+1\r\n';
  const p = x.admin('POST', '/admin/import?preview=1', { text }).data;
  assert.deepEqual([p.added, p.updated, p.newClasses, p.errors.length], [1, 1, ['B-1'], 3]);
  assert.equal(x.admin('GET', '/admin/roster').data.students.length, 2);
  x.admin('POST', '/admin/import', { text });
  const r = x.admin('GET', '/admin/roster').data, s = r.students.find((y) => y.id === x.s1);
  assert.deepEqual([r.students.length, s.name, r.classes.find((c) => c.id === s.classId).name], [3, 'Ayşe Yeni', 'B-1']);
  assert.equal(x.admin('POST', '/admin/import', { text: 'x\ty\n1\t2' }).status, 400);
});
test('backup restores fully; a broken one changes nothing', () => {
  const x = start(); x.save();
  const b = x.admin('GET', '/admin/backup').data, id = x.admin('GET', '/admin/week?start=2026-11-02').data.sessions[0].id;
  x.admin('DELETE', `/admin/sessions/${id}`);
  assert.equal(x.admin('POST', '/admin/restore', b).status, 200);
  assert.deepEqual(x.admin('GET', '/admin/backup').data.tables, b.tables);
  const c1 = structuredClone(b); c1.tables.students[0].class_id = 77; const c2 = structuredClone(b); c2.tables.sessions.push({ ...c2.tables.sessions[0], id: 5 });
  for (const y of [c1, c2, {}, [], { app: 'yoklama', version: 1 }]) assert.equal(x.admin('POST', '/admin/restore', y).status, 400);
  assert.deepEqual(x.admin('GET', '/admin/backup').data.tables, b.tables);
});
const old = () => ({ classes: [{ id: 3, name: 'A-1', sort: 1 }], students: [{ id: 7, classId: 3, no: '1', name: 'Ali Örnek', active: 1 }, { id: 8, classId: 3, no: '', name: 'Su Örnek', active: 0 }],
  sessions: [{ id: 5, classId: 3, lesson: 'Kıraa', date: '2026-11-03', hours: 2, teacherName: '', savedAt: '2026-11-03T08:00:00.000Z', updatedAt: '2026-11-03T09:00:00.000Z' }],
  absences: [{ id: 1, sessionId: 5, studentId: 7, hours: 2 }, { id: 2, sessionId: 99, studentId: 7, hours: 2 }], settings: [{ key: 'pin', value: 'gizli' }] });
const snake = (t) => Object.fromEntries(Object.entries(t).map(([k, rows]) => [k, rows.map((r) => Object.fromEntries(Object.entries(r).map(([c, v]) => [c.replace(/[A-Z]/g, (y) => '_' + y.toLowerCase()), v])))]));
test('previous app backup moves over in every expected layout', () => {
  for (const make of [old, () => ({ version: 1, data: old() }), () => snake(old())]) {
    const x = start(); x.save();
    assert.deepEqual(x.admin('POST', '/admin/restore?preview=1', make()).data, { legacy: true, skipped: 1, classes: 1, students: 1, removed: 1, sessions: 1, absentHours: 2 });
    x.admin('POST', '/admin/restore', make());
    const w = x.admin('GET', '/admin/week?start=2026-11-02').data;
    assert.deepEqual([w.week, w.rows.length, w.rows[0].termTotal, w.sessions[0].lesson], [6, 1, 2, 'Kıraa']);
    assert.doesNotMatch(JSON.stringify(x.sheets), /gizli/);
  }
  for (const k of ['students', 'sessions', 'absences']) { const x = start(), o = old(); delete o[k]; assert.equal(x.admin('POST', '/admin/restore', o).status, 400); }
});
test('a full term stays within sheet limits', () => {
  const x = start(), T = { classes: [], lessons: [{ id: 1, name: 'D', active: 1 }], students: [], sessions: [], absences: [] };
  for (let c = 1; c <= 12; c++) { T.classes.push({ id: c, name: 'S' + c, active: 1 }); for (let s = 0; s < 30; s++) T.students.push({ id: c * 100 + s, class_id: c, no: '', name: 'Ö' + s, active: 1 }); }
  for (let i = 0; i < 4000; i++) { const c = (i % 12) + 1; T.sessions.push({ id: i + 1, class_id: c, lesson_id: 1, date: new Date(Date.UTC(2026, 9, 1) + Math.floor(i / 12) * 864e5).toISOString().slice(0, 10), hours: 2, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z' }); T.absences.push({ session_id: i + 1, student_id: c * 100, hours: 1 }); }
  assert.equal(x.admin('POST', '/admin/restore', { app: 'yoklama', version: 1, tables: T }).status, 200);
  assert.equal(x.admin('GET', '/admin/backup').data.tables.sessions.length, 4000);
});
test('setup from the editor makes its own sheet, logs the codes once, and is safe to repeat', () => {
  const x = load(); x.g.web = true; // no menu and no active sheet, as in a standalone project
  assert.equal(x.g.kurulum(), undefined);
  assert.equal(x.g.created, 1);
  const pin = x.logs[0].match(/PIN'i: (\w{10})/)[1], props = JSON.stringify(x.props);
  assert.equal(x.client()('POST', '/login', { role: 'admin', code: pin }).status, 200);
  x.g.web = true; x.g.kurulum();
  assert.equal(JSON.stringify(x.props), props); assert.doesNotMatch(x.logs[1], /PIN/);
  delete x.props.CODE_admin; x.g.kurulum(); // the way to renew a forgotten PIN
  const next = x.logs[2].match(/PIN'i: (\w{10})/)[1];
  assert.equal(x.client()('POST', '/login', { role: 'admin', code: next }).status, 200);
  assert.equal(x.client()('POST', '/login', { role: 'admin', code: pin }).status, 401);
  assert.equal(x.g.created, 1);
});
test('the single file holds the same code and page', () => {
  const fs = require('fs'), vm = require('vm'), path = require('path'), at = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const x = load('Yoklama-tek-dosya.txt');
  assert.equal(vm.runInContext('INDEX_', x.g), at('Index.html'));
  let served; const out = { setTitle: () => out, addMetaTag: () => out };
  x.g.HtmlService = { createHtmlOutput: (h) => { served = h; return out; } };
  assert.equal(x.g.doGet(), out); assert.equal(served, at('Index.html'));
  x.g.web = true; x.g.kurulum();
  assert.equal(x.client()('POST', '/login', { role: 'teacher', code: x.logs[0].match(/Hoca kodu: (\w{10})/)[1] }).status, 200);
});
test('first run from the web needs the key and works once', () => {
  const x = load(), vm = require('vm'), fs = require('fs'), path = require('path');
  const c = x.client();
  assert.equal(c('GET', '/public').data.setup, true);
  assert.equal(c('POST', '/setup', { key: '' }).status, 401); // no key in the code: closed
  const y = load('Kod.gs', (s) => s.replace("SETUP_KEY_ = ''", "SETUP_KEY_ = 'anahtar'")), d = y.client();
  assert.equal(d('POST', '/setup', { key: 'yanlis1' }).status, 401);
  assert.equal(d('POST', '/setup', {}).status, 401);
  assert.equal(d('GET', '/bootstrap').status, 503); assert.equal(d('POST', '/login', { role: 'admin', code: 'x' }).status, 503);
  y.g.noActive = true;
  const m = d('POST', '/setup', { key: 'anahtar' }).data.message;
  assert.equal(d('POST', '/login', { role: 'admin', code: m.match(/PIN'i: (\w{10})/)[1] }).status, 200);
  assert.equal(d('POST', '/setup', { key: 'anahtar' }).status, 409);
  assert.equal(y.g.held, 0); assert.equal(y.g.created, 1);
});
