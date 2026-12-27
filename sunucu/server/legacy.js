// Converts a backup of the previous app to this app's format.
// Its table and column names are known from its published code; the wrapper around the tables is not,
// so tables are looked up at the top level or one level down, with camelCase or snake_case columns.
const LESSONS = ['Nahiv', 'Sarf', 'M.Uygulama', 'Kıraa', 'Muhadese', 'Tabir'];
const SETTINGS = { termStart: '2026-09-28', firstWeek: 5 }; // fixed in the previous app
const bad = (m) => Object.assign(new Error(`Eski yedek okunamadı: ${m}`), { status: 400 });
const snake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const get = (row, key) => row?.[key] ?? row?.[snake(key)];

function table(data, name) {
  for (const box of [data, ...Object.values(data).filter((v) => v && typeof v === 'object' && !Array.isArray(v))]) if (Array.isArray(box[name])) return box[name];
  return null;
}

export const isLegacy = (data) => !!data && typeof data === 'object' && data.app !== 'yoklama' && !!table(data, 'classes');

export function convertLegacy(data) {
  const [classes, students, sessions] = ['classes', 'students', 'sessions'].map((t) => table(data, t) ?? (() => { throw bad(`"${t}" tablosu yok.`); })());
  const absences = table(data, 'absences')
    ?? (sessions.every((s) => Array.isArray(s?.absences)) ? sessions.flatMap((s) => s.absences.map((a) => ({ ...a, sessionId: s.id }))) : null);
  if (!absences) throw bad('"absences" tablosu yok.');
  const flag = (v) => (v === undefined || v === null || v === true ? 1 : Number(v));
  const names = [...LESSONS];
  for (const s of sessions) if (typeof s?.lesson === 'string' && !names.includes(s.lesson)) names.push(s.lesson);
  const sessionIds = new Set(sessions.map((s) => s?.id)), studentIds = new Set(students.map((s) => s?.id));
  const merged = new Map();
  let skipped = 0;
  for (const a of absences) {
    const session_id = get(a, 'sessionId'), student_id = get(a, 'studentId'), key = `${session_id}|${student_id}`;
    // Rows whose lesson or student no longer exists could not be shown by the previous app either.
    if (!sessionIds.has(session_id) || !studentIds.has(student_id) || merged.has(key)) { skipped++; continue; }
    merged.set(key, { session_id, student_id, hours: a.hours });
  }
  return { skipped, data: { app: 'yoklama', version: 1, settings: SETTINGS, tables: {
    classes: classes.map((c) => ({ id: c?.id, name: c?.name, active: 1, demo: 0 })),
    lessons: names.map((name, i) => ({ id: i + 1, name, active: 1 })),
    students: students.map((s) => ({ id: s?.id, class_id: get(s, 'classId'), no: String(s?.no ?? ''), name: s?.name, active: flag(s?.active) })),
    sessions: sessions.map((s) => ({ id: s?.id, class_id: get(s, 'classId'), lesson_id: names.indexOf(s?.lesson) + 1, date: s?.date, hours: s?.hours,
      created_at: get(s, 'savedAt'), updated_at: get(s, 'updatedAt') ?? get(s, 'savedAt') })),
    absences: [...merged.values()],
  } } };
}
