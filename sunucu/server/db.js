import { DatabaseSync } from 'node:sqlite';
import { randomInt } from 'node:crypto';
import { hashCode } from './auth.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS classes(id INTEGER PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, demo INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS lessons(id INTEGER PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS students(id INTEGER PRIMARY KEY, class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  no TEXT NOT NULL DEFAULT '', name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY, class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  lesson_id INTEGER NOT NULL REFERENCES lessons(id), date TEXT NOT NULL, hours INTEGER NOT NULL CHECK(hours BETWEEN 1 AND 8),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(class_id, lesson_id, date));
CREATE TABLE IF NOT EXISTS absences(session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE, hours INTEGER NOT NULL CHECK(hours BETWEEN 1 AND 8),
  PRIMARY KEY(session_id, student_id));
CREATE INDEX IF NOT EXISTS absences_student ON absences(student_id);
CREATE INDEX IF NOT EXISTS sessions_date ON sessions(date);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS secrets(role TEXT PRIMARY KEY, code_hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS logins(token_hash TEXT PRIMARY KEY, role TEXT NOT NULL, expires INTEGER NOT NULL);
`;

const DEFAULTS = { orgName: 'İlahiyat Fakültesi', unitName: 'Arapça Hazırlık', logo: '', termStart: '2026-09-28', firstWeek: 1, absenceLimit: 0 };

export function openDb(file, { adminPin, teacherCode, demo = true } = {}) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  db.exec(SCHEMA);
  const has = (role) => db.prepare('SELECT 1 FROM secrets WHERE role=?').get(role);
  const created = {};
  for (const [role, given] of [['admin', adminPin], ['teacher', teacherCode]]) {
    if (has(role)) continue;
    const code = given || String(randomInt(1e7, 1e8));
    db.prepare('INSERT INTO secrets VALUES(?,?)').run(role, hashCode(code));
    if (!given) created[role] = code;
  }
  db.created = created; // generated codes, printed once by index.js
  if (!db.prepare('SELECT 1 FROM settings LIMIT 1').get()) {
    setSettings(db, DEFAULTS);
    if (demo) seedDemo(db);
  }
  return db;
}

export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export function getSettings(db) {
  const s = { ...DEFAULTS };
  for (const { key, value } of db.prepare('SELECT * FROM settings').all()) s[key] = JSON.parse(value);
  return s;
}
export function setSettings(db, values) {
  const q = db.prepare('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
  for (const [k, v] of Object.entries(values)) q.run(k, JSON.stringify(v));
}

function seedDemo(db) {
  tx(db, () => {
    for (const l of ['Nahiv', 'Sarf', 'M.Uygulama', 'Kıraa', 'Muhadese', 'Tabir']) db.prepare('INSERT INTO lessons(name) VALUES(?)').run(l);
    const first = ['Ayşe', 'Burak', 'Ceren', 'Deniz', 'Elif', 'Fatih', 'Gizem', 'Hakan', 'İrem', 'Kerem'];
    ['Örnek A', 'Örnek B'].forEach((name, c) => {
      const id = db.prepare('INSERT INTO classes(name,demo) VALUES(?,1)').run(name).lastInsertRowid;
      first.forEach((f, i) => db.prepare('INSERT INTO students(class_id,no,name) VALUES(?,?,?)').run(id, `0000${c + 1}${String(i + 1).padStart(2, '0')}`, `${f} Örnek`));
    });
  });
}
