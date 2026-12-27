import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helper.js';

test('nothing about students is readable or writable without the code', async (t) => {
  const { guest, teacher, save, base } = await start(t);
  for (const p of ['/api/bootstrap', '/api/sessions?classId=1&date=2026-11-03', '/api/admin/roster', '/api/admin/week?start=2026-11-02', '/api/admin/export.xlsx?start=2026-11-02', '/api/admin/backup.json'])
    assert.equal((await guest('GET', p)).status, 401, p);
  assert.equal((await save({}, guest)).status, 401);
  assert.equal((await teacher('GET', '/api/admin/roster')).status, 401);
  assert.equal((await teacher('GET', '/api/bootstrap')).status, 200);
  const noHeader = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(noHeader.status, 403);
});

test('repeated wrong codes are blocked', async (t) => {
  const { guest } = await start(t);
  for (let i = 0; i < 10; i++) assert.equal((await guest('POST', '/api/login', { role: 'admin', code: 'x' })).status, 401);
  assert.equal((await guest('POST', '/api/login', { role: 'admin', code: '123456' })).status, 429);
});

test('attendance saves, reloads and appears in the weekly report', async (t) => {
  const { admin, teacher, save, classId, lessonId, s1 } = await start(t);
  assert.equal((await save()).status, 200);
  const list = (await teacher('GET', `/api/sessions?classId=${classId}&date=2026-11-03`)).json;
  assert.deepEqual(list[0].absences, [{ studentId: s1, hours: 1 }]);
  await save({ date: '2026-11-10', absences: [{ studentId: s1, hours: 2 }] });
  const w = (await admin('GET', '/api/admin/week?start=2026-11-10')).json;
  assert.equal(w.week, 7);
  const row = w.rows.find((r) => r.studentId === s1);
  assert.equal(row.byLesson[lessonId], 2);
  assert.equal(row.weekTotal, 2);
  assert.equal(row.termTotal, 3);
  assert.equal(w.rows.length, 2);
});

test('invalid attendance is rejected', async (t) => {
  const { save, s1 } = await start(t);
  for (const bad of [{ date: '2026-02-31' }, { date: '2026-10-25' }, { hours: 0 }, { hours: 9 }, { hours: 1.5 }, { classId: 999 }, { lessonId: 999 },
    { absences: [{ studentId: s1, hours: 3 }] }, { absences: [{ studentId: 999, hours: 1 }] }, { absences: [{ studentId: s1, hours: 1 }, { studentId: s1, hours: 1 }] }, { absences: null }])
    assert.equal((await save(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await save({ date: '2026-10-26' })).status, 200); // first day of week 5
});

test('a stale save is refused instead of overwriting', async (t) => {
  const { save } = await start(t);
  const first = (await save()).json;
  assert.equal((await save({ absences: [] })).status, 409);
  const second = await save({ absences: [], baseUpdatedAt: first.updatedAt });
  assert.equal(second.status, 200);
  assert.notEqual(second.json.updatedAt, first.updatedAt);
});

test('editing an old session keeps absences of removed students', async (t) => {
  const { admin, save, s1, db } = await start(t);
  const { updatedAt } = (await save()).json;
  await admin('PATCH', `/api/admin/students/${s1}`, { active: false });
  assert.equal((await save({ absences: [], baseUpdatedAt: updatedAt })).status, 200);
  assert.equal(db.prepare('SELECT hours FROM absences WHERE student_id=?').get(s1).hours, 1);
  assert.equal((await admin('GET', '/api/admin/week?start=2026-11-02')).json.rows.length, 1);
});

test('changing the teacher code signs teachers out; the PIN change keeps the current admin', async (t) => {
  const { admin, teacher, client } = await start(t);
  const other = client();
  await other('POST', '/api/login', { role: 'admin', code: '123456' });
  assert.equal((await admin('POST', '/api/admin/code', { role: 'teacher', code: '12' })).status, 400);
  assert.equal((await admin('POST', '/api/admin/code', { role: 'teacher', code: 'yeni-kod' })).status, 200);
  assert.equal((await teacher('GET', '/api/bootstrap')).status, 401);
  assert.equal((await admin('POST', '/api/admin/code', { role: 'admin', code: '654321' })).status, 200);
  assert.equal((await admin('GET', '/api/admin/roster')).status, 200);
  assert.equal((await other('GET', '/api/admin/roster')).status, 401);
});

test('absence limit marks students, duplicates and bad settings are refused', async (t) => {
  const { admin, save, s1, s2 } = await start(t);
  await admin('PATCH', '/api/admin/settings', { absenceLimit: 5 });
  await save({ hours: 5, absences: [{ studentId: s1, hours: 4 }, { studentId: s2, hours: 5 }] });
  const rows = (await admin('GET', '/api/admin/week?start=2026-11-02')).json.rows;
  assert.equal(rows.find((r) => r.studentId === s1).status, 'warn');
  assert.equal(rows.find((r) => r.studentId === s2).status, 'over');
  assert.equal((await admin('POST', '/api/admin/classes', { name: 'a-1' })).status, 409);
  assert.equal((await admin('PATCH', '/api/admin/settings', { termStart: '2026-02-31' })).status, 400);
  assert.equal((await admin('PATCH', '/api/admin/settings', { logo: 'data:image/svg+xml;base64,AAAA' })).status, 400);
});

test('deleting a session removes its absences', async (t) => {
  const { admin, save, db } = await start(t);
  const { id } = (await save()).json;
  assert.equal((await admin('DELETE', `/api/admin/sessions/${id}`)).status, 200);
  assert.equal(db.prepare('SELECT count(*) n FROM absences').get().n, 0);
});
