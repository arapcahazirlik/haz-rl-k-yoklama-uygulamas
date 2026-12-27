import { addDays, monday, weekNo, weekStart } from './dates.js';
import { getSettings } from './db.js';

export function weekReport(db, start, classId = null) {
  const s = getSettings(db);
  const from = monday(start), to = addDays(from, 6), termFrom = weekStart(s.termStart, s.firstWeek);
  const classes = db.prepare('SELECT id,name FROM classes WHERE active=1 AND (? IS NULL OR id=?)').all(classId, classId).sort(byName);
  const ids = new Set(classes.map((c) => c.id));
  const sessions = db.prepare(`SELECT x.id, x.class_id classId, c.name className, x.lesson_id lessonId, l.name lesson, x.date, x.hours,
      x.created_at createdAt, x.updated_at updatedAt, count(a.student_id) absentCount, coalesce(sum(a.hours),0) absentHours
    FROM sessions x JOIN classes c ON c.id=x.class_id JOIN lessons l ON l.id=x.lesson_id LEFT JOIN absences a ON a.session_id=x.id
    WHERE x.date BETWEEN ? AND ? GROUP BY x.id ORDER BY x.date DESC, x.updated_at DESC`).all(from, to).filter((x) => ids.has(x.classId));
  const week = db.prepare(`SELECT a.student_id sid, x.lesson_id lid, sum(a.hours) h FROM absences a JOIN sessions x ON x.id=a.session_id
    WHERE x.date BETWEEN ? AND ? GROUP BY 1,2`).all(from, to);
  const term = new Map(db.prepare(`SELECT a.student_id sid, sum(a.hours) h FROM absences a JOIN sessions x ON x.id=a.session_id
    WHERE x.date>=? GROUP BY 1`).all(termFrom).map((r) => [r.sid, r.h]));
  const byStudent = new Map();
  for (const { sid, lid, h } of week) { if (!byStudent.has(sid)) byStudent.set(sid, {}); byStudent.get(sid)[lid] = h; }
  const usedLessons = new Set([...week.map((w) => w.lid), ...sessions.map((x) => x.lessonId)]);
  const lessons = db.prepare('SELECT id,name,active FROM lessons ORDER BY id').all().filter((l) => l.active || usedLessons.has(l.id)).map(({ id, name }) => ({ id, name }));
  const students = db.prepare('SELECT id,class_id,no,name FROM students WHERE active=1').all().sort(byName);
  const rows = classes.flatMap((c) => students.filter((x) => x.class_id === c.id).map((x) => {
    const byLesson = byStudent.get(x.id) ?? {}, termTotal = term.get(x.id) ?? 0, lim = s.absenceLimit;
    return { classId: c.id, className: c.name, studentId: x.id, no: x.no, name: x.name, byLesson, termTotal,
      weekTotal: Object.values(byLesson).reduce((a, b) => a + b, 0),
      status: !lim ? '' : termTotal >= lim ? 'over' : termTotal >= lim * 0.8 ? 'warn' : '' };
  }));
  return { start: from, end: to, week: weekNo(s.termStart, from), limit: s.absenceLimit, classes, lessons, sessions, rows };
}
export const byName = (a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true });
