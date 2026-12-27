(() => {
'use strict';
globalThis.API_URL = 'https://script.google.com/macros/s/AKfycbxK89Te4M5mwWl34wuBUqBn5udE4RFOGgdGK6nxwOTN-EvEMU61HzM7raWq3wWMvMr8/exec';
try { const t = localStorage.getItem('tema'); if (t) document.documentElement.dataset.theme = t; } catch { /* storage off */ }
/** Builds an element. Text goes in as text nodes, so names can never be read as HTML. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }
const memory = {};
const tokens = {
  get(role) { try { return localStorage.getItem('yoklama_' + role) || memory[role]; } catch { return memory[role]; } },
  set(role, value) { memory[role] = value; try { if (value) localStorage.setItem('yoklama_' + role, value); else localStorage.removeItem('yoklama_' + role); } catch { /* storage off */ } },
};
const byName = (a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true });
/** On Google's own page the script bridge is there; on any other host the page posts to the published script. */
const send = (text) => globalThis.google?.script?.run
  ? new Promise((ok, no) => google.script.run.withSuccessHandler(ok).withFailureHandler(no).api(text))
  : fetch(globalThis.API_URL, { method: 'POST', body: text, credentials: 'omit' }).then((r) => r.text()); // plain text body: no CORS preflight, which Apps Script cannot answer
async function api(method, path, body) {
  const text = JSON.stringify({ method, path, body, tokens: { teacher: tokens.get('teacher'), admin: tokens.get('admin') } });
  let reply;
  try { reply = JSON.parse(await send(text)); } catch { throw new ApiError(0, 'Sunucuya ulaşılamadı. İnternetinizi kontrol edip yeniden deneyin.'); }
  const { status, data, error } = reply;
  if (status === 401 && path !== '/login') dispatchEvent(new CustomEvent('signedout'));
  if (status !== 200) throw new ApiError(status, error);
  if (data.token) tokens.set(body.role, data.token);
  if (data.classes?.sort) data.classes.sort(byName).forEach((c) => c.students?.sort(byName));
  if (data.students?.sort) data.students.sort(byName);
  if (data.rows) data.rows.sort(byName);
  return data;
}
/** In-page question; browsers may block confirm() inside Google's frame. Resolves to true, false, or the typed text. */
function ask(message, yes = 'Tamam', value) {
  return new Promise((done) => {
    let answer = false;
    const input = value === undefined ? null : h('input', { value, maxlength: 40, 'aria-label': message });
    const d = h('dialog', { onclose() { d.remove(); done(answer); } }, h('form', { onsubmit(e) { e.preventDefault(); answer = input ? input.value : true; d.close(); } },
      h('p', {}, message), input, h('div', { class: 'tools' }, h('button', { class: 'primary' }, yes), h('button', { type: 'button', onclick: () => d.close() }, 'Vazgeç'))));
    document.body.append(d); d.showModal();
  });
}
function download(name, type, data) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

let timer;
function toast(message, bad = false) {
  const t = document.getElementById('toast');
  t.textContent = message; t.className = bad ? 'show bad' : 'show';
  clearTimeout(timer); timer = setTimeout(() => { t.className = ''; }, bad ? 6000 : 3500);
}
/** Runs an action with its button locked, and shows any error. */
async function act(button, fn) {
  if (button) button.disabled = true;
  try { await fn(); } catch (e) { toast(e.message, true); } finally { if (button) button.disabled = false; }
}

const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const utc = (d) => new Date(d + 'T00:00:00Z');
const addDays = (d, n) => new Date(+utc(d) + n * 86400000).toISOString().slice(0, 10);
const monday = (d) => addDays(d, -((utc(d).getUTCDay() + 6) % 7));
const weekOf = (termMonday, d) => Math.round((utc(monday(d)) - utc(termMonday)) / 604800000) + 1;
const dayMonth = (d) => `${utc(d).getUTCDate()} ${MONTHS[utc(d).getUTCMonth()]}`;
const longDate = (d) => `${dayMonth(d)} ${DAYS[utc(d).getUTCDay()]}`;
const clock = (iso) => new Date(iso).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function today() { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; }

function themeButton() {
  const dark = () => (document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
  const b = h('button', { type: 'button', class: 'chip', onclick() {
    const next = dark() ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('tema', next); } catch { /* storage off */ }
    label();
  } });
  const label = () => { b.textContent = dark() ? 'Açık tema' : 'Koyu tema'; };
  label();
  return b;
}
function header(info, sub, ...links) {
  return h('header', { class: 'top' }, h('div', { class: 'wrap' },
    h('div', { class: 'bar' }, info.logo ? h('img', { class: 'logo', src: info.logo, alt: '' }) : h('span', { class: 'mark', 'aria-hidden': 'true' }, '✓'), h('div', { class: 'links' }, themeButton(), links)),
    h('div', { class: 'title' }, info.orgName && h('div', { class: 'org' }, info.orgName), h('div', { class: 'unit' }, info.unitName), h('div', { class: 'sub' }, sub))));
}
const goButton = (page) => h('button', { type: 'button', class: 'chip', onclick: () => dispatchEvent(new CustomEvent('go', { detail: page })) }, page === 'admin' ? 'Yönetim' : 'Yoklama');
function loginView(root, info, role, done) {
  const admin = role === 'admin';
  const input = h('input', { type: 'password', id: 'code', autocomplete: 'current-password', required: true, maxlength: 64 });
  const error = h('p', { class: 'error', role: 'alert' });
  const button = h('button', { class: 'primary wide' }, 'Giriş');
  root.replaceChildren(header(info, admin ? 'Yönetim' : 'Ders yoklaması', goButton(admin ? 'teacher' : 'admin')),
    h('main', { class: 'wrap' }, h('form', { class: 'card login', async onsubmit(e) {
      e.preventDefault(); error.textContent = ''; button.disabled = true;
      try { await api('POST', '/login', { role, code: input.value }); done(); }
      catch (x) { error.textContent = x.message; button.disabled = false; input.select(); }
    } }, h('h1', {}, admin ? 'Yönetici girişi' : 'Hoca girişi'),
    h('label', { for: 'code' }, admin ? 'Yönetici PIN\'i' : 'Koordinatörlüğün verdiği kod'), input, error, button,
    !admin && h('p', { class: 'hint' }, 'Bu cihaz kodu hatırlar. Bazı telefonlarda yeniden sorulabilir.'))));
  input.focus();
}

/** Minimal .xlsx writer: uncompressed zip, one sheet per class. */
function weekBook(rep, unitName) {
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


let dirty = false;
const hasUnsaved = () => dirty;
const mayLeave = async () => !dirty || await ask('Kaydedilmemiş değişiklikler silinsin mi?', 'Sil');

async function teacherView(root, info) {
  dirty = false;
  const boot = await api('GET', '/bootstrap');
  const st = { classId: boot.classes[0]?.id, date: today(), lessonId: null, sessions: [], hours: 2, absent: new Map(), base: null };
  try { const c = Number(localStorage.getItem('sinif')); if (boot.classes.some((x) => x.id === c)) st.classId = c; } catch { /* storage off */ }
  const cls = () => boot.classes.find((c) => c.id === st.classId);
  const lesson = () => boot.lessons.find((l) => l.id === st.lessonId);
  const early = () => st.date < boot.firstDate;

  const classSel = h('select', { id: 'cls', value: st.classId, async onchange() {
    if (!await mayLeave()) { classSel.value = st.classId; return; }
    st.classId = Number(classSel.value); try { localStorage.setItem('sinif', st.classId); } catch { /* storage off */ } load();
  } }, boot.classes.map((c) => h('option', { value: c.id }, c.name)));
  classSel.value = st.classId;
  const dateIn = h('input', { type: 'date', id: 'date', value: st.date, async onchange() {
    if (!dateIn.value || !await mayLeave()) { dateIn.value = st.date; return; }
    st.date = dateIn.value; load();
  } });
  const lessons = h('div', { class: 'lessons' }), body = h('div'), foot = h('div', { class: 'foot', hidden: true });
  root.replaceChildren(header(info, 'Ders yoklaması', goButton('admin')),
    h('main', { class: 'wrap teacher' },
      h('div', { class: 'card pick' }, h('label', { for: 'cls' }, 'Sınıf', classSel), h('label', { for: 'date' }, 'Tarih', dateIn)),
      h('h2', { class: 'caps' }, 'Ders'), lessons, body), foot);

  let turn = 0;
  async function load() {
    const mine = ++turn; dirty = false;
    foot.hidden = true; body.replaceChildren(h('p', { class: 'loading' }, 'Yükleniyor…'));
    if (!st.classId) { body.replaceChildren(h('div', { class: 'card notice' }, 'Henüz sınıf yok. Yönetim ekranından ekleyin.')); return; }
    try {
      const s = await api('GET', `/sessions?classId=${st.classId}&date=${st.date}`);
      if (mine !== turn) return; // a newer choice is loading
      st.sessions = s; open();
    } catch (e) {
      if (mine === turn) body.replaceChildren(h('div', { class: 'card notice' }, h('p', {}, e.message), h('button', { class: 'primary', onclick: load }, 'Yeniden dene')));
    }
  }
  function open() {
    const s = st.sessions.find((x) => x.lessonId === st.lessonId);
    const here = new Set(cls().students.map((x) => x.id));
    st.hours = s?.hours ?? 2; st.base = s?.updatedAt ?? null; dirty = false;
    st.absent = new Map((s?.absences ?? []).filter((a) => here.has(a.studentId)).map((a) => [a.studentId, a.hours]));
    draw();
  }
  function drawLessons() {
    lessons.replaceChildren(...boot.lessons.map((l) => {
      const s = st.sessions.find((x) => x.lessonId === l.id);
      return h('button', { type: 'button', class: 'lesson', 'aria-pressed': String(l.id === st.lessonId), async onclick() {
        if (l.id === st.lessonId || !await mayLeave()) return;
        st.lessonId = l.id; open();
      } }, h('b', {}, l.name), h('small', {}, s ? `✓ ${s.hours} saat` : 'alınmadı'));
    }));
  }
  function draw() {
    drawLessons();
    if (!st.lessonId) {
      foot.hidden = true;
      body.replaceChildren(h('div', { class: 'card notice' }, h('b', {}, 'Hangi dersin yoklamasını alacaksınız?'), h('p', {}, `Dersi seçince ${cls().name} listesi açılır.`)));
      return;
    }
    const week = weekOf(boot.termStart, st.date);
    const hoursText = h('output', {}, `${st.hours} saat`);
    const minus = h('button', { type: 'button', 'aria-label': 'Ders saatini azalt', disabled: st.hours <= 1, onclick: () => setHours(st.hours - 1) }, '−');
    const plus = h('button', { type: 'button', 'aria-label': 'Ders saatini artır', disabled: st.hours >= 8, onclick: () => setHours(st.hours + 1) }, '+');
    body.replaceChildren(
      h('div', { class: 'head' }, h('div', {}, h('h1', {}, `${cls().name} · ${lesson().name}`), h('p', { class: 'muted' }, `${longDate(st.date)}${week > 0 ? ` · ${week}. hafta` : ''}`),
        st.base && h('p', { class: 'ok' }, `✓ Kaydedildi: ${clock(st.base)}`)), h('div', { class: 'stepper' }, minus, hoursText, plus)),
      early() ? h('p', { class: 'warnbox' }, `Kayıtlar ${boot.firstWeek}. haftada (${dayMonth(boot.firstDate)}) başlıyor. Bu tarihe yoklama girilemez.`)
        : h('p', { class: 'muted' }, 'Herkes "Var" başlar. Gelmeyenlere dokunun.'),
      h('ul', { class: 'card list' }, cls().students.length ? cls().students.map(row) : h('li', { class: 'muted' }, 'Bu sınıfta öğrenci yok.')));
    drawFoot();
  }
  function row(s) {
    const li = h('li', { class: 'student' });
    const fill = () => {
      const n = st.absent.get(s.id);
      li.replaceChildren(h('div', { class: 'who' }, h('b', {}, s.name), h('small', {}, s.no || 'no girilmemiş')),
        h('button', { type: 'button', class: n ? 'pill absent' : 'pill', disabled: early(), 'aria-label': `${s.name}: ${n ? 'yok' : 'var'}`, onclick() {
          if (n) st.absent.delete(s.id); else st.absent.set(s.id, st.hours);
          dirty = true; fill(); li.querySelector('.pill').focus(); drawFoot();
        } }, n ? 'Yok' : 'Var'),
        ...(n && st.hours > 1 ? [h('div', { class: 'part', role: 'group', 'aria-label': `${s.name} kaç saat yok` }, h('span', {}, 'Kaç saat yok?'),
          Array.from({ length: st.hours }, (_, i) => h('button', { type: 'button', 'aria-pressed': String(n === i + 1), onclick() { st.absent.set(s.id, i + 1); dirty = true; fill(); drawFoot(); } }, String(i + 1))))] : []));
    };
    fill();
    return li;
  }
  function setHours(n) {
    // Whole-lesson absences follow the lesson length; partial ones only shrink when they must.
    for (const [id, a] of st.absent) st.absent.set(id, a >= st.hours ? n : Math.min(a, n));
    st.hours = n; dirty = true; draw();
  }
  function drawFoot() {
    const n = st.absent.size, total = [...st.absent.values()].reduce((a, b) => a + b, 0);
    const button = h('button', { class: 'primary', disabled: early() || !cls().students.length || (st.base !== null && !dirty), onclick: () => act(null, save) }, st.base ? 'Değişiklikleri kaydet' : 'Yoklamayı kaydet');
    foot.hidden = false;
    foot.replaceChildren(h('div', { class: 'wrap' }, h('div', {}, h('b', {}, n ? `${n} yok · ${total} saat` : 'Herkes var'),
      h('small', {}, `${cls().students.length} öğrenci${dirty ? ' · kaydedilmedi' : ''}`)), button));
  }
  async function save() {
    // Freeze the screen so a tap made during the save is not lost.
    root.inert = true; toast('Kaydediliyor…');
    const absences = [...st.absent].map(([studentId, hours]) => ({ studentId, hours }));
    const send = (base) => api('PUT', '/sessions', { classId: st.classId, lessonId: st.lessonId, date: st.date, hours: st.hours, absences, baseUpdatedAt: base });
    try {
      let r;
      try { r = await send(st.base); } catch (e) {
        if (e.status === 401) throw new Error('Oturum kapandı, işaretler kaydedilmedi. Not alın, sayfayı yenileyip yeniden girin.');
        if (e.status !== 409) throw e;
        root.inert = false;
        if (!await ask('Bu yoklama başka bir cihazda değişmiş. Güncel kaydı açarsanız buradaki işaretler silinir.', 'Güncel kaydı aç')) return;
        dirty = false; await load(); return;
      }
      st.sessions = [...st.sessions.filter((x) => x.lessonId !== st.lessonId), { id: r.id, lessonId: st.lessonId, hours: st.hours, updatedAt: r.updatedAt, absences }];
      open(); toast(`${cls().name} · ${lesson().name} kaydedildi`);
    } finally { root.inert = false; }
  }
  await load();
}


async function adminView(root, info, tab = 'cizelge') {
  let data = await api('GET', '/admin/roster');
  const st = { tab, start: '', classId: '' };
  const termMonday = () => monday(data.settings.termStart);
  const firstStart = () => addDays(termMonday(), (data.settings.firstWeek - 1) * 7);
  st.start = monday(today()) < firstStart() ? firstStart() : monday(today());

  const nav = h('nav', { class: 'tabs' }), body = h('div');
  root.replaceChildren(header(info, 'Yönetim', goButton('teacher'),
    h('button', { class: 'chip', type: 'button', onclick() { tokens.set('admin'); tokens.set('teacher'); dispatchEvent(new CustomEvent('go', { detail: 'teacher' })); } }, 'Çıkış')),
  h('main', { class: 'wrap admin' }, nav, body));

  const reload = async () => { data = await api('GET', '/admin/roster'); await draw(); };
  const TABS = { cizelge: ['Haftalık çizelge', week], yoklamalar: ['Alınan yoklamalar', week], ogrenciler: ['Öğrenciler', students], ayarlar: ['Ayarlar', settings] };
  let turn = 0;
  async function draw() {
    const mine = ++turn;
    nav.replaceChildren(...Object.entries(TABS).map(([k, [label]]) => h('button', { type: 'button', 'aria-pressed': String(st.tab === k), onclick() { st.tab = k; draw(); } }, label)));
    body.style.opacity = .5;
    try { const view = await TABS[st.tab][1](); if (mine === turn) body.replaceChildren(...[view].flat().filter(Boolean)); }
    catch (e) { if (mine === turn) body.replaceChildren(h('p', { class: 'warnbox' }, e.message)); }
    if (mine === turn) body.style.opacity = '';
  }
  const activeClasses = () => data.classes.filter((c) => c.active);

  // --- week ---
  async function week() {
    const q = `start=${st.start}${st.classId ? `&classId=${st.classId}` : ''}`;
    const r = await api('GET', `/admin/week?${q}`);
    const go = (n) => { st.start = addDays(st.start, n * 7); draw(); };
    const sel = h('select', { 'aria-label': 'Sınıf', onchange() { st.classId = sel.value; draw(); } }, h('option', { value: '' }, 'Tüm sınıflar'), activeClasses().map((c) => h('option', { value: c.id }, c.name)));
    sel.value = st.classId;
    const tools = h('div', { class: 'tools' },
      h('div', { class: 'stepper' }, h('button', { type: 'button', 'aria-label': 'Önceki hafta', disabled: st.start <= firstStart(), onclick: () => go(-1) }, '‹'),
        h('output', {}, `${r.week}. hafta · ${dayMonth(r.start)} – ${dayMonth(r.end)}`), h('button', { type: 'button', 'aria-label': 'Sonraki hafta', onclick: () => go(1) }, '›')),
      sel, h('button', { type: 'button', class: 'primary push', onclick: () => download(`yoklama-${r.week}-hafta.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', weekBook(r, info.unitName)) }, 'Excel indir'));
    return [tools, ...(st.tab === 'cizelge' ? report(r) : taken(r))];
  }
  function report(r) {
    const absent = r.rows.filter((x) => x.weekTotal);
    return [h('p', { class: 'muted' }, `${r.sessions.length} yoklama alındı · ${absent.length} öğrencide devamsızlık · toplam ${absent.reduce((a, x) => a + x.weekTotal, 0)} saat`),
      ...r.classes.map((c) => {
        const rows = r.rows.filter((x) => x.classId === c.id);
        return h('section', { class: 'card' }, h('h2', {}, c.name, ' ', h('small', {}, `${rows.length} öğrenci`)), h('div', { class: 'scroll', tabindex: 0 }, h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, 'Öğrenci no'), h('th', {}, 'Ad soyad'), r.lessons.map((l) => h('th', { class: 'n' }, l.name)), h('th', { class: 'n' }, 'Hafta'), h('th', { class: 'n' }, 'Dönem'))),
          h('tbody', {}, rows.map((x) => h('tr', {}, h('td', { class: 'muted' }, x.no || '–'), h('td', {}, x.name),
            r.lessons.map((l) => h('td', { class: x.byLesson[l.id] ? 'n bad' : 'n faint' }, x.byLesson[l.id] ?? '·')), h('td', { class: 'n' }, h('b', {}, x.weekTotal)),
            h('td', { class: 'n' }, x.termTotal, x.status && h('span', { class: `tag ${x.status}` }, x.status === 'over' ? 'doldu' : 'yakın'))))))));
      }),
      h('p', { class: 'hint' }, `Değerler ders saatidir. Dönem toplamı ${data.settings.firstWeek}. haftadan başlar.${r.limit ? ` Devamsızlık sınırı ${r.limit} saat.` : ''}`)];
  }
  function taken(r) {
    const count = (c, l) => r.sessions.filter((s) => s.classId === c && s.lessonId === l).length;
    return [h('section', { class: 'card' }, h('h2', {}, 'Bu hafta kaç kez alındı?'), h('div', { class: 'scroll', tabindex: 0 }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Sınıf'), r.lessons.map((l) => h('th', { class: 'n' }, l.name)))),
      h('tbody', {}, r.classes.map((c) => h('tr', {}, h('td', {}, h('b', {}, c.name)), r.lessons.map((l) => h('td', { class: count(c.id, l.id) ? 'n ok' : 'n faint' }, count(c.id, l.id) || '–')))))))),
    h('section', { class: 'card' }, h('h2', {}, 'Alınan yoklamalar'), h('ul', { class: 'list' }, r.sessions.length ? r.sessions.map((s) => h('li', { class: 'student' },
      h('div', { class: 'who' }, h('b', {}, `${s.className} · ${s.lesson} · ${s.hours} saat`),
        h('small', {}, `${dayMonth(s.date)} · ${s.absentCount ? `${s.absentCount} yok (${s.absentHours} saat)` : 'herkes var'} · ${clock(s.updatedAt)}${s.updatedAt !== s.createdAt ? ' · düzenlendi' : ''}`)),
      h('button', { class: 'quiet', type: 'button', async onclick(e) {
        if (await ask(`${s.className} · ${s.lesson} · ${dayMonth(s.date)} yoklaması kalıcı olarak silinsin mi?`, 'Sil')) act(e.target, async () => { await api('DELETE', `/admin/sessions/${s.id}`); toast('Yoklama silindi'); await draw(); });
      } }, 'Sil'))) : h('li', { class: 'muted' }, 'Bu hafta yoklama alınmadı.')))];
  }

  // --- students ---
  function students() {
    const list = activeClasses();
    if (!list.some((c) => String(c.id) === String(st.rosterClass))) st.rosterClass = list[0]?.id;
    const sel = h('select', { 'aria-label': 'Sınıf', onchange() { st.rosterClass = Number(sel.value); draw(); } }, list.map((c) => h('option', { value: c.id }, c.name)));
    sel.value = st.rosterClass;
    const mine = data.students.filter((s) => s.classId === st.rosterClass);
    const patch = (s, b, msg) => async () => { await api('PATCH', `/admin/students/${s.id}`, b); toast(msg); await reload(); };
    const no = h('input', { placeholder: 'Öğrenci no', 'aria-label': 'Öğrenci no', maxlength: 20 }), name = h('input', { placeholder: 'Ad soyad', 'aria-label': 'Ad soyad', maxlength: 80, required: true });
    const editRow = (s) => {
      const n = h('input', { value: s.no, 'aria-label': 'Öğrenci no', maxlength: 20 }), a = h('input', { value: s.name, 'aria-label': 'Ad soyad', maxlength: 80, required: true });
      const c = h('select', { 'aria-label': 'Sınıf' }, list.map((x) => h('option', { value: x.id }, x.name))); c.value = s.classId;
      return h('form', { class: 'inline', onsubmit(e) { e.preventDefault(); act(e.submitter, patch(s, { no: n.value, name: a.value, classId: Number(c.value) }, 'Öğrenci güncellendi')); } },
        n, a, c, h('button', { class: 'primary' }, 'Kaydet'), h('button', { class: 'quiet', type: 'button', onclick: draw }, 'Vazgeç'));
    };
    const active = mine.filter((s) => s.active), removed = mine.filter((s) => !s.active);
    return [importCard(), h('section', { class: 'card' }, h('div', { class: 'tools' }, sel, h('span', { class: 'muted' }, `${active.length} öğrenci`)),
      st.rosterClass ? h('form', { class: 'inline', onsubmit(e) { e.preventDefault(); act(e.submitter, async () => { await api('POST', '/admin/students', { classId: st.rosterClass, no: no.value, name: name.value }); toast('Öğrenci eklendi'); await reload(); }); } }, no, name, h('button', { class: 'primary' }, 'Ekle'))
        : h('p', { class: 'muted' }, 'Önce Ayarlar bölümünden sınıf ekleyin veya listeyi yapıştırın.'),
      h('ul', { class: 'list' }, active.map((s) => {
        const li = h('li', { class: 'student' }, h('div', { class: 'who' }, h('b', {}, s.name), h('small', {}, s.no || 'no girilmemiş')),
          h('button', { class: 'quiet', type: 'button', onclick: () => li.replaceChildren(editRow(s)) }, 'Düzenle'),
          h('button', { class: 'quiet', type: 'button', onclick: (e) => act(e.target, patch(s, { active: false }, 'Listeden çıkarıldı')) }, 'Çıkar'));
        return li;
      })),
      removed.length > 0 && h('details', {}, h('summary', {}, `Listeden çıkarılanlar (${removed.length})`), h('ul', { class: 'list' }, removed.map((s) => h('li', { class: 'student' },
        h('div', { class: 'who' }, h('b', {}, s.name), h('small', {}, s.no)), h('button', { class: 'quiet', type: 'button', onclick: (e) => act(e.target, patch(s, { active: true }, 'Listeye geri alındı')) }, 'Geri al'))))),
      h('p', { class: 'hint' }, 'Çıkarılan öğrencinin geçmiş kayıtları korunur.'))];
  }
  function importCard() {
    const out = h('div', { 'aria-live': 'polite' });
    const area = h('textarea', { id: 'paste', rows: 5, placeholder: 'Sınıf\tÖğrenci no\tAd soyad' });
    return h('section', { class: 'card' }, h('h2', {}, 'Excel\'den toplu ekle'),
      h('p', { class: 'muted' }, 'Excel\'de Sınıf, Öğrenci no ve Ad soyad sütunlarını başlıklarıyla seçip kopyalayın, buraya yapıştırın. Kaydetmeden önce özet gösterilir. Listede olmayan öğrenciler silinmez.'),
      h('label', { for: 'paste' }, 'Liste', area),
      h('div', { class: 'tools' }, h('button', { type: 'button', onclick: (e) => act(e.target, async () => {
        const text = area.value, p = await api('POST', '/admin/import?preview=1', { text });
        out.replaceChildren(h('div', { class: 'preview' }, h('b', {}, `${p.added} yeni, ${p.updated} güncellenecek, ${p.unchanged} aynı`),
          p.newClasses.length > 0 && h('p', {}, `Yeni sınıflar: ${p.newClasses.join(', ')}`),
          p.sample.length > 0 && h('p', { class: 'muted' }, `Örnek: ${p.sample.map((s) => `${s.name} (${s.cls})`).join(', ')}`),
          p.errors.length > 0 && h('details', { open: true }, h('summary', {}, `${p.errors.length} satır atlanacak`), h('ul', {}, p.errors.slice(0, 50).map((x) => h('li', {}, x)))),
          h('div', { class: 'tools' }, h('button', { class: 'primary', type: 'button', disabled: !(p.added + p.updated), onclick: (e2) => act(e2.target, async () => { await api('POST', '/admin/import', { text }); toast('Liste yüklendi'); await reload(); }) }, 'Listeyi yükle'),
            h('button', { class: 'quiet', type: 'button', onclick: () => out.replaceChildren() }, 'Vazgeç'))));
      }) }, 'Kontrol et')), out);
  }

  // --- settings ---
  function settings() {
    const s = data.settings;
    const f = (id, label, props) => { const el = h('input', { id, ...props }); return [h('label', { for: id }, label, el), el]; };
    const [orgL, org] = f('org', 'Kurum', { value: s.orgName, maxlength: 80 }), [unitL, unit] = f('unit', 'Birim', { value: s.unitName, maxlength: 80, required: true });
    const [termL, term] = f('term', 'Dönem başlangıcı', { type: 'date', value: s.termStart, required: true });
    const [fwL, fw] = f('fw', 'Yoklama kaçıncı haftada başlıyor?', { type: 'number', min: 1, max: 60, value: s.firstWeek, required: true });
    const [limL, lim] = f('lim', 'Dönemlik devamsızlık sınırı (saat, 0 = kapalı)', { type: 'number', min: 0, max: 2000, value: s.absenceLimit, required: true });
    const refresh = async (msg) => { toast(msg); info = await api('GET', '/public'); await adminView(root, info, 'ayarlar'); };
    const logo = h('input', { type: 'file', id: 'logo', accept: 'image/png,image/jpeg,image/webp', onchange: () => act(logo, async () => {
      const file = logo.files[0]; if (!file) return;
      const url = await shrink(file);
      await api('PATCH', '/admin/settings', { logo: url }); await refresh('Logo değişti');
    }) });
    const names = (table, title) => {
      const input = h('input', { placeholder: 'Yeni ad', 'aria-label': `${title}: yeni ad`, maxlength: 40, required: true });
      return h('section', { class: 'card' }, h('h2', {}, title),
        h('form', { class: 'inline', onsubmit(e) { e.preventDefault(); act(e.submitter, async () => { await api('POST', `/admin/${table}`, { name: input.value }); toast('Eklendi'); await reload(); }); } }, input, h('button', { class: 'primary' }, 'Ekle')),
        h('ul', { class: 'list' }, data[table].map((x) => h('li', { class: 'student' }, h('div', { class: 'who' }, h('b', { class: x.active ? '' : 'faint' }, x.name), !x.active && h('small', {}, 'kapalı')),
          h('button', { class: 'quiet', type: 'button', async onclick(e) { const name = await ask('Yeni ad', 'Kaydet', x.name); if (name !== false && name.trim() !== x.name) act(e.target, async () => { await api('PATCH', `/admin/${table}/${x.id}`, { name }); await reload(); }); } }, 'Adını değiştir'),
          h('button', { class: 'quiet', type: 'button', onclick: (e) => act(e.target, async () => { await api('PATCH', `/admin/${table}/${x.id}`, { active: !x.active }); await reload(); }) }, x.active ? 'Kapat' : 'Aç')))),
        h('p', { class: 'hint' }, 'Kapatılan yoklama ekranında görünmez, geçmiş kayıtları korunur.'));
    };
    const code = (role, title, note) => {
      const input = h('input', { type: 'password', autocomplete: 'new-password', minlength: 8, maxlength: 32, required: true, 'aria-label': title });
      return h('section', { class: 'card' }, h('h2', {}, title), h('p', { class: 'muted' }, note),
        h('form', { class: 'inline', onsubmit(e) { e.preventDefault(); act(e.submitter, async () => { await api('POST', '/admin/code', { role, code: input.value }); input.value = ''; toast('Değiştirildi'); }); } }, input,
          h('button', { class: 'quiet', type: 'button', onclick(e) { const show = input.type === 'password'; input.type = show ? 'text' : 'password'; e.target.textContent = show ? 'Gizle' : 'Göster'; } }, 'Göster'), h('button', { class: 'primary' }, 'Değiştir')));
    };
    const restore = h('input', { type: 'file', id: 'restore', accept: '.json,application/json', onchange: () => act(restore, async () => {
      const file = restore.files[0]; restore.value = ''; if (!file) return;
      let json; try { json = JSON.parse(await file.text()); } catch { throw new Error('Yedek dosyası okunamadı.'); }
      const p = await api('POST', '/admin/restore?preview=1', json);
      if (!await ask(`${p.legacy ? 'Eski uygulamanın yedeği' : 'Yedek'}: ${p.classes} sınıf, ${p.students} öğrenci (ayrıca ${p.removed} listeden çıkarılmış), ${p.sessions} yoklama, ${p.absentHours} saat devamsızlık.`
        + (p.skipped ? `\n${p.skipped} sahipsiz veya yinelenen devamsızlık satırı atlanacak.` : '')
        + '\n\nBu veriler şu anki TÜM sınıf, öğrenci ve yoklama kayıtlarının yerine geçecek. Devam edilsin mi?', 'Yerine geçir')) return;
      await api('POST', '/admin/restore', json); await refresh('Yedek geri yüklendi');
    }) });
    return [h('div', { class: 'grid' },
      h('section', { class: 'card' }, h('h2', {}, 'Birim ve dönem'), h('form', { class: 'stack', onsubmit(e) {
        e.preventDefault(); act(e.submitter, async () => { await api('PATCH', '/admin/settings', { orgName: org.value, unitName: unit.value, termStart: term.value, firstWeek: Number(fw.value), absenceLimit: Number(lim.value) }); await refresh('Ayarlar kaydedildi'); });
      } }, orgL, unitL, termL, fwL, limL, h('button', { class: 'primary' }, 'Kaydet'))),
      h('section', { class: 'card' }, h('h2', {}, 'Logo'), h('p', { class: 'muted' }, 'PNG, JPEG veya WebP. Otomatik küçültülür.'), h('div', { class: 'tools' }, h('label', { class: 'button', for: 'logo' }, 'Logo seç'), logo,
        s.logo && h('button', { class: 'quiet', type: 'button', onclick: (e) => act(e.target, async () => { await api('PATCH', '/admin/settings', { logo: '' }); await refresh('Logo kaldırıldı'); }) }, 'Kaldır'))),
      names('classes', 'Sınıflar'), names('lessons', 'Dersler'),
      code('teacher', 'Hoca kodu', 'En az 8 karakter. Değişince tüm hocaların yeni kodla girmesi gerekir.'), code('admin', 'Yönetici PIN\'i', 'En az 8 karakter. Yalnızca siz bilin.'),
      h('section', { class: 'card' }, h('h2', {}, 'Yedek'), h('p', { class: 'muted' }, 'Haftada bir indirip güvenli bir yerde saklayın. Dosyada öğrenci adları vardır. Eski yoklama uygulamasının yedeği de buradan yüklenir.'),
        h('div', { class: 'tools' }, h('button', { type: 'button', onclick: (e) => act(e.target, async () => download(`yoklama-yedek-${today()}.json`, 'application/json', JSON.stringify(await api('GET', '/admin/backup')))) }, 'Yedek indir'), h('label', { class: 'button', for: 'restore' }, 'Yedekten geri yükle'), restore)))];
  }
  await draw();
}

/** Redraws the logo smaller until it fits in one spreadsheet cell. */
async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error('Resim okunamadı.'); });
  for (let k = Math.min(1, 480 / img.width, 160 / img.height); k > 0.02; k *= 0.75) {
    const c = h('canvas', { width: Math.max(1, Math.round(img.width * k)), height: Math.max(1, Math.round(img.height * k)) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/png');
    if (url.length < 46000) return url;
  }
  throw new Error('Logo küçültülemedi. Daha sade bir resim deneyin.');
}


const root = document.getElementById('app');
let page = 'teacher';
async function show() {
  root.replaceChildren(h('p', { class: 'loading' }, 'Yükleniyor…'));
  try {
    const info = await api('GET', '/public');
    if (info.setup) setupView(info);
    else if (page === 'admin') await (info.admin ? adminView(root, info) : loginView(root, info, 'admin', show));
    else await (info.teacher ? teacherView(root, info) : loginView(root, info, 'teacher', show));
  } catch (e) {
    root.replaceChildren(h('div', { class: 'card notice' }, h('p', {}, e.message), h('button', { class: 'primary', onclick: show }, 'Yeniden dene')));
  }
}
function setupView(info) {
  const key = h('input', { id: 'key', required: true, autocomplete: 'off' });
  const box = h('form', { class: 'card login', onsubmit(e) {
    e.preventDefault();
    act(e.submitter, async () => {
      const { message } = await api('POST', '/setup', { key: key.value });
      box.replaceChildren(h('h1', {}, 'Kodlarınız'), h('p', { class: 'codes' }, message), h('p', { class: 'warnbox' }, 'Bu ekran bir daha açılmaz. Not almadan devam etmeyin.'),
        h('button', { class: 'primary wide', type: 'button', onclick: show }, 'Not aldım, devam et'));
    });
  } }, h('h1', {}, 'İlk kurulum'), h('p', { class: 'muted' }, 'Drive\'ınızda "Yoklama kayıtları" tablosu ve giriş kodları oluşturulacak.'),
  h('label', { for: 'key' }, 'Kurulum anahtarı', key), h('button', { class: 'primary wide' }, 'Kurulumu başlat'));
  root.replaceChildren(header(info, 'İlk kurulum'), h('main', { class: 'wrap' }, box));
  try { google.script.url.getLocation((l) => { if (l.parameter.kurulum) key.value = l.parameter.kurulum; }); } catch { /* typed by hand */ }
}
addEventListener('go', async (e) => { if (await mayLeave()) { page = e.detail; show(); } });
addEventListener('signedout', () => { if (!hasUnsaved()) show(); });
addEventListener('beforeunload', (e) => { if (hasUnsaved()) e.preventDefault(); });
show();
})();
