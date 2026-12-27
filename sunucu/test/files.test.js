import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { start } from './helper.js';
import { openDb } from '../server/db.js';

const book = async (rows) => { const wb = new ExcelJS.Workbook(); wb.addWorksheet('L').addRows(rows); return Buffer.from(await wb.xlsx.writeBuffer()); };

test('import previews first, then adds, updates and moves students', async (t) => {
  const { admin, s1, db } = await start(t);
  const file = await book([['SINIF', 'ÖĞRENCİ NO', 'ADI SOYADI'], ['B-1', 100, 'Ayşe Yeni'], ['A-1', 200, 'İpek Örnek'], ['A-1', '', ''], ['', 5, 'Sınıfsız'], ['A-1', 200, 'Tekrar']]);
  const count = () => db.prepare('SELECT count(*) n FROM students').get().n;
  const p = (await admin('POST', '/api/admin/import?preview=1', file)).json;
  assert.deepEqual([p.added, p.updated, p.newClasses, p.errors.length], [1, 1, ['B-1'], 2]);
  assert.equal(count(), 2);
  assert.equal((await admin('POST', '/api/admin/import', file)).status, 200);
  assert.equal(count(), 3);
  const moved = db.prepare('SELECT s.name, c.name cls FROM students s JOIN classes c ON c.id=s.class_id WHERE s.id=?').get(s1);
  assert.deepEqual({ ...moved }, { name: 'Ayşe Yeni', cls: 'B-1' });
  assert.equal((await admin('POST', '/api/admin/import', Buffer.from('bozuk'))).status, 400);
  assert.equal((await admin('POST', '/api/admin/import', await book([['x', 'y'], [1, 2]]))).status, 400);
});

test('separate first and last name columns are joined', async (t) => {
  const { admin, db } = await start(t);
  await admin('POST', '/api/admin/import', await book([['Sınıf', 'No', 'Ad', 'Soyad'], ['A-1', 300, 'Can', 'Örnek']]));
  assert.equal(db.prepare("SELECT name FROM students WHERE no='300'").get().name, 'Can Örnek');
});

test('weekly export opens and holds the totals', async (t) => {
  const { admin, save } = await start(t);
  await save();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await admin('GET', '/api/admin/export.xlsx?start=2026-11-02')).buf);
  const text = JSON.stringify(wb.getWorksheet('A-1').getSheetValues());
  assert.match(text, /Ayşe Örnek/); assert.match(text, /Test Dersi/);
});

test('backup has no codes, restores fully, and a broken one changes nothing', async (t) => {
  const { admin, save, db } = await start(t);
  await save();
  const b = (await admin('GET', '/api/admin/backup.json')).json;
  assert.doesNotMatch(JSON.stringify(b), /scrypt|_hash/);
  db.exec('DELETE FROM sessions');
  assert.equal((await admin('POST', '/api/admin/restore', b)).status, 200);
  assert.equal(db.prepare('SELECT count(*) n FROM absences').get().n, 1);
  const bad = structuredClone(b); bad.tables.absences[0].student_id = 999;
  for (const x of [bad, {}, { app: 'yoklama', version: 1, tables: { classes: 'x' } }]) assert.equal((await admin('POST', '/api/admin/restore', x)).status, 400);
  assert.equal(db.prepare('SELECT count(*) n FROM absences').get().n, 1);
  assert.equal((await admin('GET', '/api/admin/roster')).status, 200);
});

test('clearing sample data leaves real classes alone', async (t) => {
  const { admin, db, client } = await start(t);
  const demo = openDb(':memory:', { adminPin: '123456', teacherCode: 'hoca-kodu', demo: true });
  assert.ok(demo.prepare('SELECT count(*) n FROM students').get().n > 0);
  const id = db.prepare("INSERT INTO classes(name,demo) VALUES('Örnek A',1)").run().lastInsertRowid;
  db.prepare("INSERT INTO students(class_id,name) VALUES(?,'Uydurma')").run(id);
  assert.equal((await admin('DELETE', '/api/admin/demo')).status, 200);
  assert.equal(db.prepare('SELECT count(*) n FROM classes').get().n, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM students').get().n, 2);
});
