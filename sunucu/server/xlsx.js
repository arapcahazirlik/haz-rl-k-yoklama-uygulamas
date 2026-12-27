import ExcelJS from 'exceljs';
import { tx } from './db.js';

const fold = (s) => s.toLocaleLowerCase('tr').replace(/[^a-zçğıöşü]/g, '');
const HEAD = {
  cls: ['sınıf', 'sınıfı', 'şube', 'şubesi'],
  no: ['no', 'öğrencino', 'öğrencinumarası', 'numara', 'numarası', 'okulno'],
  full: ['adsoyad', 'adısoyadı', 'adıvesoyadı', 'öğrenciadısoyadı', 'öğrenciadsoyad', 'öğrenci', 'isim'],
  first: ['ad', 'adı'], last: ['soyad', 'soyadı'],
};
const text = (c) => {
  let v = c?.value;
  if (v && typeof v === 'object') v = v.richText ? v.richText.map((r) => r.text).join('') : v.result ?? v.text ?? '';
  return String(v ?? '').replace(/\s+/g, ' ').trim();
};
const bad = (m) => Object.assign(new Error(m), { status: 400 });

async function parse(buf) {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf); } catch { throw bad('Dosya okunamadı. .xlsx biçiminde bir Excel dosyası seçin.'); }
  for (const ws of wb.worksheets) {
    for (let r = 1; r <= Math.min(20, ws.rowCount); r++) {
      const col = {};
      ws.getRow(r).eachCell((c, i) => { const f = fold(text(c)); for (const k in HEAD) if (!col[k] && HEAD[k].includes(f)) col[k] = i; });
      if (!col.cls || !(col.full || col.first)) continue;
      if (ws.rowCount > 5000) throw bad('Dosyada en çok 5000 satır olabilir.');
      const rows = [];
      for (let n = r + 1; n <= ws.rowCount; n++) {
        const row = ws.getRow(n), at = (k) => (col[k] ? text(row.getCell(col[k])) : '');
        const name = col.full ? at('full') : `${at('first')} ${at('last')}`.trim();
        const item = { line: n, cls: at('cls'), no: at('no'), name };
        if (item.name || item.no) rows.push(item);
      }
      return rows;
    }
  }
  throw bad('Başlık satırı bulunamadı. "Sınıf", "Öğrenci no" ve "Ad soyad" sütunları olmalı.');
}

export async function importStudents(db, buf, preview) {
  const rows = await parse(buf);
  const out = { added: 0, updated: 0, unchanged: 0, newClasses: [], errors: [], sample: [] };
  const lower = (s) => s.toLocaleLowerCase('tr');
  const work = () => {
    const classes = new Map(db.prepare('SELECT * FROM classes').all().map((c) => [lower(c.name), c]));
    const all = db.prepare('SELECT * FROM students').all();
    const seen = new Set();
    for (const r of rows) {
      const err = (m) => out.errors.push(`${r.line}. satır: ${m}`);
      if (!r.cls) { err('sınıf boş'); continue; }
      if (!r.name) { err('ad soyad boş'); continue; }
      if (r.cls.length > 40 || r.no.length > 20 || r.name.length > 80) { err('çok uzun değer'); continue; }
      const key = r.no ? `#${r.no}` : `${lower(r.cls)}|${lower(r.name)}`;
      if (seen.has(key)) { err(`${r.no || r.name} dosyada birden çok kez var`); continue; }
      seen.add(key);
      let c = classes.get(lower(r.cls));
      if (!c) {
        c = { id: Number(db.prepare('INSERT INTO classes(name) VALUES(?)').run(r.cls).lastInsertRowid), name: r.cls, active: 1 };
        classes.set(lower(r.cls), c); out.newClasses.push(r.cls);
      } else if (!c.active) { db.prepare('UPDATE classes SET active=1 WHERE id=?').run(c.id); c.active = 1; }
      const old = (r.no && all.find((s) => s.no === r.no)) || all.find((s) => s.class_id === c.id && lower(s.name) === lower(r.name) && (!s.no || !r.no));
      if (!old) { db.prepare('INSERT INTO students(class_id,no,name) VALUES(?,?,?)').run(c.id, r.no, r.name); out.added++; }
      else if (old.class_id === c.id && old.name === r.name && old.no === (r.no || old.no) && old.active) out.unchanged++;
      else {
        db.prepare('UPDATE students SET class_id=?,no=?,name=?,active=1 WHERE id=?').run(c.id, r.no || old.no, r.name, old.id);
        old.no = r.no || old.no; out.updated++;
      }
      if (out.sample.length < 5) out.sample.push({ cls: r.cls, no: r.no, name: r.name });
    }
  };
  // The preview runs the real import and rolls it back, so its numbers cannot differ from the result.
  const STOP = {};
  try { tx(db, () => { work(); if (preview) throw STOP; }); } catch (e) { if (e !== STOP) throw e; }
  return out;
}

const HEADER = { font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF12375E' } } };

export async function exportWeek(rep, settings) {
  const wb = new ExcelJS.Workbook(), names = new Set();
  const tr = (d) => d.split('-').reverse().join('.');
  for (const c of rep.classes) {
    const base = c.name.replace(/[\\/?*[\]:']/g, '-').slice(0, 28) || 'Sınıf';
    let name = base; for (let i = 2; names.has(name.toLowerCase()); i++) name = `${base}~${i}`;
    names.add(name.toLowerCase());
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 3 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToHeight: 0 } });
    ws.addRow([`${settings.unitName} · ${c.name} · ${rep.week}. hafta (${tr(rep.start)} – ${tr(rep.end)})`]).font = { bold: true, size: 13 };
    ws.addRow(['Değerler ders saatidir.']);
    ws.addRow(['Öğrenci no', 'Ad soyad', ...rep.lessons.map((l) => l.name), 'Hafta', 'Dönem', ...(rep.limit ? ['Durum'] : [])]).eachCell((x) => Object.assign(x, HEADER));
    for (const r of rep.rows.filter((x) => x.classId === c.id))
      ws.addRow([r.no, r.name, ...rep.lessons.map((l) => r.byLesson[l.id] ?? null), r.weekTotal, r.termTotal, ...(rep.limit ? [{ over: 'Sınır doldu', warn: 'Sınıra yakın' }[r.status] ?? ''] : [])]);
    ws.columns.forEach((k, i) => { k.width = i === 0 ? 14 : i === 1 ? 28 : 13; });
  }
  if (!rep.classes.length) wb.addWorksheet('Boş');
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function template() {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Öğrenciler');
  ws.addRow(['Sınıf', 'Öğrenci no', 'Ad soyad']).eachCell((x) => Object.assign(x, HEADER));
  ws.columns.forEach((k, i) => { k.width = [12, 16, 32][i]; });
  ws.getColumn(2).numFmt = '@';
  return Buffer.from(await wb.xlsx.writeBuffer());
}
