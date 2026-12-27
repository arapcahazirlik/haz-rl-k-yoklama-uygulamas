import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helper.js';

const tables = () => ({
  classes: [{ id: 3, name: 'A-1', sort: 1 }],
  students: [{ id: 7, classId: 3, no: '1', name: 'Ali Örnek', active: 1, sort: 0 }, { id: 8, classId: 3, no: '', name: 'Su Örnek', active: 0, sort: 1 }],
  sessions: [{ id: 5, classId: 3, lesson: 'Kıraa', date: '2026-11-03', hours: 2, teacherName: '', savedAt: '2026-11-03T08:00:00.000Z', updatedAt: '2026-11-03T09:00:00.000Z' }],
  absences: [{ id: 1, sessionId: 5, studentId: 7, hours: 2 }, { id: 2, sessionId: 99, studentId: 7, hours: 2 }],
  settings: [{ key: 'pin', value: 'gizli' }],
});
const snakeRows = (t) => Object.fromEntries(Object.entries(t).map(([k, rows]) => [k, rows.map((r) => Object.fromEntries(Object.entries(r).map(([c, v]) => [c.replace(/[A-Z]/g, (x) => `_${x.toLowerCase()}`), v])))]));

for (const [label, make] of Object.entries({ 'top level': tables, 'nested': () => ({ version: 1, data: tables() }), 'snake case': () => snakeRows(tables()) }))
  test(`previous app backup is moved over: ${label}`, async (t) => {
    const { admin, db } = await start(t);
    const count = () => db.prepare('SELECT count(*) n FROM students').get().n;
    const p = await admin('POST', '/api/admin/restore?preview=1', make());
    assert.deepEqual(p.json, { legacy: true, skipped: 1, classes: 1, students: 1, removed: 1, sessions: 1, absentHours: 2 });
    assert.equal(db.prepare('SELECT name FROM students LIMIT 1').get().name, 'Ayşe Örnek'); // preview changed nothing
    assert.equal((await admin('POST', '/api/admin/restore', make())).status, 200);
    assert.equal(count(), 2);
    const w = (await admin('GET', '/api/admin/week?start=2026-11-02')).json;
    assert.equal(w.week, 6);
    assert.equal(w.rows.length, 1);
    assert.equal(w.rows[0].termTotal, 2);
    assert.equal(w.sessions[0].lesson, 'Kıraa');
    assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM settings').all()), /gizli/);
  });

test('an incomplete previous backup is refused and changes nothing', async (t) => {
  const { admin, db } = await start(t);
  for (const k of ['students', 'sessions', 'absences']) { const x = tables(); delete x[k]; assert.equal((await admin('POST', '/api/admin/restore', x)).status, 400, k); }
  const x = tables(); x.sessions[0].lesson = 5; assert.equal((await admin('POST', '/api/admin/restore', x)).status, 400);
  assert.equal(db.prepare('SELECT name FROM students LIMIT 1').get().name, 'Ayşe Örnek');
});
