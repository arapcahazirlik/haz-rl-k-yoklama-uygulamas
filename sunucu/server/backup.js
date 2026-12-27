import { getSettings, setSettings, tx } from './db.js';
import { isDate } from './dates.js';
import { convertLegacy, isLegacy } from './legacy.js';

const TABLES = {
  classes: ['id', 'name', 'active', 'demo'],
  lessons: ['id', 'name', 'active'],
  students: ['id', 'class_id', 'no', 'name', 'active'],
  sessions: ['id', 'class_id', 'lesson_id', 'date', 'hours', 'created_at', 'updated_at'],
  absences: ['session_id', 'student_id', 'hours'],
};
const TEXT = new Set(['name', 'no', 'date', 'created_at', 'updated_at']);

export function backup(db) {
  const tables = {};
  for (const [t, cols] of Object.entries(TABLES)) tables[t] = db.prepare(`SELECT ${cols} FROM ${t}`).all();
  return { app: 'yoklama', version: 1, createdAt: new Date().toISOString(), settings: getSettings(db), tables };
}

/** Replaces all records. With preview, does the same work and rolls it back. Returns what the backup holds. */
export function restore(db, data, checkSettings, preview = false) {
  const legacy = isLegacy(data);
  let skipped = 0;
  if (legacy) ({ data, skipped } = convertLegacy(data));
  const bad = (m) => Object.assign(new Error(`Yedek dosyası geçersiz: ${m}`), { status: 400 });
  if (data?.app !== 'yoklama' || data.version !== 1 || !data.tables) throw bad('bu uygulamanın yedeği değil.');
  for (const [t, cols] of Object.entries(TABLES)) {
    if (!Array.isArray(data.tables[t])) throw bad(`${t} eksik.`);
    for (const row of data.tables[t]) for (const c of cols)
      if (TEXT.has(c) ? typeof row?.[c] !== 'string' : !Number.isInteger(row?.[c])) throw bad(`${t}.${c} hatalı.`);
  }
  if (!data.tables.sessions.every((s) => isDate(s.date))) throw bad('tarih hatalı.');
  const settings = checkSettings(data.settings ?? {});
  const STOP = {};
  try {
    tx(db, () => {
      for (const t of Object.keys(TABLES).reverse()) db.exec(`DELETE FROM ${t}`);
      for (const [t, cols] of Object.entries(TABLES)) {
        const q = db.prepare(`INSERT INTO ${t}(${cols}) VALUES(${cols.map(() => '?')})`);
        for (const row of data.tables[t]) q.run(...cols.map((c) => row[c]));
      }
      setSettings(db, settings);
      if (preview) throw STOP;
    });
  } catch (e) {
    if (e.code === 'ERR_SQLITE_ERROR') throw bad('kayıtlar birbiriyle uyuşmuyor.');
    if (e !== STOP) throw e;
  }
  const t = data.tables;
  return { legacy, skipped, classes: t.classes.length, students: t.students.filter((s) => s.active).length, removed: t.students.filter((s) => !s.active).length,
    sessions: t.sessions.length, absentHours: t.absences.reduce((a, x) => a + x.hours, 0) };
}
