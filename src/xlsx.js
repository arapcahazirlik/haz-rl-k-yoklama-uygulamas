/** Minimal .xlsx writer: uncompressed zip, one sheet per class. */
export function weekBook(rep, unitName) {
  const NS = 'http:/' + '/schemas.openxmlformats.org/', REL = NS + 'officeDocument/2006/relationships', MAIN = NS + 'spreadsheetml/2006/main', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colName = (i) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
  const tr = (d) => d.split('-').reverse().join('.');
  const names = [], sheets = [];
  for (const c of rep.classes) {
    const base = c.name.replace(/[\\/?*[\]:']/g, '-').slice(0, 28);
    let name = base; for (let i = 2; names.some((n) => n.toLowerCase() === name.toLowerCase()); i++) name = `${base}~${i}`;
    names.push(name);
    const rows = [[`${unitName} · ${c.name} · ${rep.week}. hafta (${tr(rep.start)} – ${tr(rep.end)})`], ['Değerler ders saatidir.'],
      ['Öğrenci no', 'Ad soyad', ...rep.lessons.map((l) => l.name), 'Hafta', 'Dönem', ...(rep.limit ? ['Durum'] : [])],
      ...rep.rows.filter((r) => r.classId === c.id).map((r) => [r.no, r.name, ...rep.lessons.map((l) => r.byLesson[l.id] ?? ''), r.weekTotal, r.termTotal, ...(rep.limit ? [{ over: 'Sınır doldu', warn: 'Sınıra yakın' }[r.status] ?? ''] : [])])];
    sheets.push(`${HEAD}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="14" customWidth="1"/><col min="2" max="2" width="28" customWidth="1"/><col min="3" max="40" width="13" customWidth="1"/></cols><sheetData>${rows.map((row, r) =>
      `<row r="${r + 1}">${row.map((v, i) => v === '' ? '' : typeof v === 'number' ? `<c r="${colName(i)}${r + 1}"><v>${v}</v></c>` : `<c r="${colName(i)}${r + 1}" t="inlineStr"${r === 0 || r === 2 ? ' s="1"' : ''}><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`);
  }
  if (!sheets.length) { names.push('Boş'); sheets.push(`${HEAD}<worksheet xmlns="${MAIN}"><sheetData/></worksheet>`); }
  const CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  return zip({
    '[Content_Types].xml': `${HEAD}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${NS}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${HEAD}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`,
    ...Object.fromEntries(sheets.map((x, i) => [`xl/worksheets/sheet${i + 1}.xml`, x])),
  });
}
function zip(files) {
  const crcOf = (b) => { let c = -1; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
  const enc = new TextEncoder(), parts = [], central = [];
  let at = 0;
  const pack = (sig, fields) => { const v = new DataView(new ArrayBuffer(4 + fields.reduce((a, [n]) => a + n, 0))); v.setUint32(0, sig, true); let o = 4; for (const [n, x] of fields) { if (n === 2) v.setUint16(o, x, true); else v.setUint32(o, x, true); o += n; } return new Uint8Array(v.buffer); };
  for (const [name, text] of Object.entries(files)) {
    const n = enc.encode(name), b = enc.encode(text);
    const common = [[2, 0x800], [2, 0], [2, 0], [2, 0x5c21], [4, crcOf(b)], [4, b.length], [4, b.length], [2, n.length], [2, 0]];
    const local = pack(0x04034b50, [[2, 20], ...common]);
    parts.push(local, n, b);
    central.push(pack(0x02014b50, [[2, 20], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]), n);
    at += local.length + n.length + b.length;
  }
  const size = central.reduce((a, x) => a + x.length, 0), count = Object.keys(files).length;
  const all = [...parts, ...central, pack(0x06054b50, [[2, 0], [2, 0], [2, count], [2, count], [4, size], [4, at], [2, 0]])];
  const out = new Uint8Array(all.reduce((a, x) => a + x.length, 0)); let o = 0;
  for (const x of all) { out.set(x, o); o += x.length; }
  return out;
}
