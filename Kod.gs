/**
 * Yoklama: Google E-Tablolar sürümü.
 * Adı "_" ile bitmeyen her işlev web sayfasından çağrılabilir; bu yüzden yalnızca doGet, doPost, api, onOpen ve
 * menü işlevleri açıktır. Kod yenileme işlevleri ilk satırda getUi() çağırır, bu çağrı web'den gelince hata verir.
 * kurulum() web'den çağrılsa da zararsızdır: kurulum tamamsa hiçbir şey yapmaz, kodları asla geri döndürmez.
 */
const TABLES_ = {
  classes: { sheet: 'Sınıflar', cols: ['id', 'name', 'active'] },
  lessons: { sheet: 'Dersler', cols: ['id', 'name', 'active'] },
  students: { sheet: 'Öğrenciler', cols: ['id', 'class_id', 'no', 'name', 'active'] },
  sessions: { sheet: 'Yoklamalar', cols: ['id', 'class_id', 'lesson_id', 'date', 'hours', 'absences', 'created_at', 'updated_at'] },
  settings: { sheet: 'Ayarlar', cols: ['key', 'value'] },
};
const NUMBERS_ = ['id', 'class_id', 'lesson_id', 'hours', 'active'];
const LESSONS_ = ['Nahiv', 'Sarf', 'M.Uygulama', 'Kıraa', 'Muhadese', 'Tabir'];
const DEFAULTS_ = { orgName: 'İlahiyat Fakültesi', unitName: 'Arapça Hazırlık', logo: '', termStart: '2026-09-28', firstWeek: 5, absenceLimit: 0 };
const LIFE_ = { teacher: 180 * 86400e3, admin: 12 * 3600e3 };

/** İlk açılışta web'den kurulum yapmak için tek seferlik anahtar. Boşsa web'den kurulum kapalıdır. */
const SETUP_KEY_ = '';

// ---------- Menü ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Yoklama').addItem('Kurulumu yap', 'kurulum')
    .addItem('Hoca kodunu yenile', 'hocaKodunuYenile').addItem('Yönetici PIN\'ini yenile', 'yoneticiPininiYenile').addToUi();
}
function kurulum() {
  let ui = null;
  try { ui = SpreadsheetApp.getUi(); } catch (e) { /* Düzenleyiciden çalıştırıldı: sonuç günlüğe yazılır. */ }
  const say = (m) => { if (ui) ui.alert('Yoklama kurulumu', m, ui.ButtonSet.OK); else console.log(m); };
  withLock_(() => setup_(say));
}
function ready_() { const p = PropertiesService.getScriptProperties(); return !!(p.getProperty('SHEET_ID') && p.getProperty('CODE_teacher') && p.getProperty('CODE_admin')); }
function setup_(say) {
  const props = PropertiesService.getScriptProperties();
  if (ready_()) { say('Kurulum daha önce yapılmış. Kodlar değişmedi.'); return; }
  let ss = props.getProperty('SHEET_ID') ? SpreadsheetApp.openById(props.getProperty('SHEET_ID')) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) ss = SpreadsheetApp.create('Yoklama kayıtları');
  props.setProperty('SHEET_ID', ss.getId());
  if (!props.getProperty('SECRET')) props.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  Object.keys(TABLES_).forEach((t) => {
    const def = TABLES_[t];
    if (ss.getSheetByName(def.sheet)) return;
    const sh = ss.insertSheet(def.sheet);
    sh.getRange(1, 1, 1, def.cols.length).setNumberFormat('@').setValues([def.cols]);
    sh.setFrozenRows(1);
    sh.protect().setDescription('Bu sayfayı uygulama yönetir').setWarningOnly(true);
    if (t === 'lessons') append_('lessons', LESSONS_.map((name, i) => ({ id: i + 1, name: name, active: 1 })));
  });
  const lines = [];
  if (!props.getProperty('CODE_teacher')) lines.push('Hoca kodu: ' + newCode_('teacher'));
  if (!props.getProperty('CODE_admin')) lines.push('Yönetici PIN\'i: ' + newCode_('admin'));
  say('KURULUM TAMAM\n' + lines.join('\n') + '\nŞimdi not alın, bir daha gösterilmez.');
}
function hocaKodunuYenile() { const ui = SpreadsheetApp.getUi(); renew_(ui, 'teacher', 'Hoca kodu', 'Tüm hocaların yeni kodla girmesi gerekecek. Devam edilsin mi?'); }
function yoneticiPininiYenile() { const ui = SpreadsheetApp.getUi(); renew_(ui, 'admin', 'Yönetici PIN\'i', 'Eski PIN geçersiz olacak. Devam edilsin mi?'); }
function renew_(ui, role, title, question) {
  if (ui.alert(title, question, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  ui.alert(title, newCode_(role) + '\n\nŞimdi not alın, bir daha gösterilmez.', ui.ButtonSet.OK);
}

// ---------- Web ----------
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index').setTitle('Yoklama').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
/** GitHub Pages'teki sayfanın giriş noktası. Çerez kullanılmaz; her istek kendi giriş jetonunu taşır. */
function doPost(e) {
  return ContentService.createTextOutput(api(e && e.postData ? e.postData.contents : '')).setMimeType(ContentService.MimeType.JSON);
}
/** Sayfanın tek giriş noktası. İstek ve yanıt JSON metnidir. */
function api(text) {
  try {
    const q = JSON.parse(text);
    return JSON.stringify({ status: 200, data: route_(String(q.method), String(q.path), q.body === undefined || q.body === null ? {} : q.body, q.tokens || {}) });
  } catch (e) {
    if (e.status) return JSON.stringify({ status: e.status, error: e.message });
    console.error(e.stack || e);
    return JSON.stringify({ status: 500, error: 'Sunucu hatası. Biraz sonra yeniden deneyin.' });
  }
}

function fail_(status, message) { const e = new Error(message); e.status = status; throw e; }
function need_(ok, message) { if (!ok) fail_(400, message); }
function int_(v, min, max) { return Number.isInteger(v) && v >= min && v <= max; }
function lower_(s) { return String(s).replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase(); }
function str_(v, max, label, min) {
  if (min === undefined) min = 1;
  need_(typeof v === 'string', label + ' geçersiz.');
  const s = v.replace(/\s+/g, ' ').trim();
  need_(s.length >= min, label + ' boş olamaz.');
  need_(s.length <= max, label + ' en çok ' + max + ' karakter olabilir.');
  need_(!/^[=+'@]/.test(s), label + ' =, +, @ veya \' ile başlayamaz.'); // Tablo bunları formül sanabilir.
  return s;
}
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) fail_(503, 'Sistem yoğun. Birkaç saniye sonra yeniden deneyin.');
  try { const r = fn(); SpreadsheetApp.flush(); return r; } finally { lock.releaseLock(); }
}

// ---------- Giriş ----------
function b64_(bytes) { return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, ''); }
function mac_(text) { return b64_(Utilities.computeHmacSha256Signature(text, PropertiesService.getScriptProperties().getProperty('SECRET'), Utilities.Charset.UTF_8)); }
function same_(a, b) { if (!b) return false; let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length); return d === 0; }
/** Kodu özetleyip saklar. Damga değiştiği için o rolün açık oturumları da kapanır. */
function setCode_(role, code) {
  const stamp = Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperty('CODE_' + role, stamp + ':' + mac_('code|' + stamp + '|' + code));
}
function newCode_(role) {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const code = Utilities.computeHmacSha256Signature(Utilities.getUuid(), Utilities.getUuid(), Utilities.Charset.UTF_8).slice(0, 10).map((b) => letters[(b + 256) % 256 % letters.length]).join('');
  setCode_(role, code);
  return code;
}
function checkCode_(role, code) {
  const p = PropertiesService.getScriptProperties().getProperty('CODE_' + role).split(':');
  return same_(mac_('code|' + p[0] + '|' + code), p[1]);
}
function stamp_(role) { return (PropertiesService.getScriptProperties().getProperty('CODE_' + role) || '').split(':')[0]; }
function token_(role) { const head = role + '.' + (Date.now() + LIFE_[role]); return head + '.' + mac_('login|' + head + '|' + stamp_(role)); }
function isRole_(tokens, role) {
  const p = String(tokens[role] || '').split('.');
  return p.length === 3 && p[0] === role && Number(p[1]) > Date.now() && same_(p[2], mac_('login|' + p[0] + '.' + p[1] + '|' + stamp_(role)));
}
function login_(body) {
  const role = body.role, code = body.code;
  need_(role === 'admin' || role === 'teacher', 'İstek geçersiz.');
  need_(typeof code === 'string' && code.length <= 64, 'Kod geçersiz.');
  // Google ziyaretçi adresini vermez; sınır rol başına ortaktır ve yalnızca yeni girişleri durdurur.
  const cache = CacheService.getScriptCache(), slot = 'fail_' + role + '_' + Math.floor(Date.now() / 600e3);
  const fails = Number(cache.get(slot) || 0);
  if (fails >= 50) fail_(429, 'Çok fazla hatalı deneme yapıldı. 10 dakika sonra yeniden deneyin.');
  if (!checkCode_(role, code.trim())) { cache.put(slot, String(fails + 1), 900); fail_(401, role === 'admin' ? 'PIN hatalı.' : 'Kod hatalı.'); }
  return { token: token_(role) };
}

// ---------- Tablo ----------
let book_ = null;
function sheet_(t) {
  if (!book_) book_ = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  return book_.getSheetByName(TABLES_[t].sheet) || fail_(500, '"' + TABLES_[t].sheet + '" sayfası bulunamadı.');
}
function read_(t) {
  const sh = sheet_(t), cols = TABLES_[t].cols, n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, cols.length).getValues().map((v, i) => {
    const row = { _row: i + 2 };
    cols.forEach((c, k) => { row[c] = NUMBERS_.indexOf(c) >= 0 ? Number(v[k]) : String(v[k]); });
    if (t === 'sessions') row.absences = JSON.parse(row.absences || '{}');
    return row;
  }).filter((r) => t === 'settings' ? r.key : r.id);
}
function cells_(t, row) { return TABLES_[t].cols.map((c) => c === 'absences' ? JSON.stringify(row[c]) : String(row[c])); }
/** Her hücre metin biçiminde yazılır: baştaki sıfırlar ve tarihler olduğu gibi kalır. */
function write_(t, first, rows) {
  if (!rows.length) return;
  const sh = sheet_(t), last = first + rows.length - 1;
  if (last > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), last - sh.getMaxRows());
  sh.getRange(first, 1, rows.length, TABLES_[t].cols.length).setNumberFormat('@').setValues(rows.map((r) => cells_(t, r)));
}
function append_(t, rows) { write_(t, sheet_(t).getLastRow() + 1, rows); }
function update_(t, row) { write_(t, row._row, [row]); }
function replace_(t, rows) {
  const sh = sheet_(t), old = sh.getLastRow() - 1;
  write_(t, 2, rows); // Önce yazılır, sonra artan eski satırlar temizlenir.
  if (old > rows.length) sh.getRange(2 + rows.length, 1, old - rows.length, TABLES_[t].cols.length).clearContent();
}
function nextId_(rows) { return rows.reduce((m, r) => Math.max(m, r.id), 0) + 1; }
function settings_() {
  const s = Object.assign({}, DEFAULTS_);
  read_('settings').forEach((r) => { if (r.key in DEFAULTS_) s[r.key] = JSON.parse(r.value); });
  return s;
}
function saveSettings_(s) { replace_('settings', Object.keys(DEFAULTS_).map((k) => ({ key: k, value: JSON.stringify(s[k]) }))); }

// ---------- Tarih ----------
function utc_(d) { return Date.parse(d + 'T00:00:00Z'); }
function day_(n) { return new Date(n).toISOString().slice(0, 10); }
function isDate_(d) { return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(utc_(d)) && day_(utc_(d)) === d; }
function addDays_(d, n) { return day_(utc_(d) + n * 86400000); }
function monday_(d) { return addDays_(d, -((new Date(utc_(d)).getUTCDay() + 6) % 7)); }
function firstDate_(s) { return addDays_(monday_(s.termStart), (s.firstWeek - 1) * 7); }

// ---------- İstekler ----------
function route_(method, path, body, tokens) {
  const parts = path.split('?'), name = method + ' ' + parts[0], q = {};
  (parts[1] || '').split('&').forEach((x) => { const p = x.split('='); if (p[0]) q[p[0]] = decodeURIComponent(p[1] || ''); });
  if (name === 'POST /setup') return withLock_(() => {
    if (ready_()) fail_(409, 'Kurulum daha önce yapılmış. Sayfayı yenileyin.');
    if (!SETUP_KEY_ || typeof body.key !== 'string' || !same_(SETUP_KEY_, body.key.trim())) fail_(401, 'Kurulum anahtarı hatalı.');
    let message = ''; setup_((m) => { message = m; });
    return { message: message };
  });
  if (!ready_()) {
    if (name === 'GET /public') return { orgName: '', unitName: 'Yoklama', logo: '', setup: true, teacher: false, admin: false };
    fail_(503, 'Kurulum yapılmamış.');
  }
  const admin = isRole_(tokens, 'admin'), teacher = admin || isRole_(tokens, 'teacher');
  if (name === 'GET /public') { const s = settings_(); return { orgName: s.orgName, unitName: s.unitName, logo: s.logo, teacher: teacher, admin: admin }; }
  if (name === 'POST /login') return login_(body);
  if (!(parts[0].indexOf('/admin/') === 0 ? admin : teacher)) fail_(401, 'Oturum kapalı. Yeniden giriş yapın.');

  if (name === 'GET /bootstrap') return bootstrap_();
  if (name === 'GET /sessions') return sessionsOf_(Number(q.classId), q.date);
  if (name === 'PUT /sessions') return withLock_(() => saveSession_(body));
  if (name === 'GET /admin/week') return week_(q.start, q.classId ? Number(q.classId) : null);
  if (name === 'GET /admin/roster') return roster_();
  if (name === 'GET /admin/backup') return backup_();
  if (name === 'POST /admin/restore') return withLock_(() => restore_(body, q.preview === '1'));
  if (name === 'POST /admin/import') return withLock_(() => import_(body.text, q.preview === '1'));
  if (name === 'PATCH /admin/settings') return withLock_(() => { saveSettings_(Object.assign(settings_(), checkSettings_(body))); return { ok: true }; });
  if (name === 'POST /admin/code') return withLock_(() => changeCode_(body));
  const m = parts[0].match(/^\/admin\/(classes|lessons|students|sessions)(?:\/(\d+))?$/);
  if (m && method === 'DELETE' && m[1] === 'sessions') return withLock_(() => deleteSession_(Number(m[2])));
  if (m && m[1] !== 'sessions' && (method === 'POST' ? !m[2] : method === 'PATCH' && m[2]))
    return withLock_(() => (m[1] === 'students' ? saveStudent_ : saveName_)(body, m[2] ? Number(m[2]) : null, m[1]));
  return fail_(404, 'Bulunamadı.');
}

function bootstrap_() {
  const s = settings_(), students = read_('students').filter((x) => x.active);
  return {
    termStart: monday_(s.termStart), firstWeek: s.firstWeek, firstDate: firstDate_(s),
    lessons: read_('lessons').filter((l) => l.active).map((l) => ({ id: l.id, name: l.name })),
    classes: read_('classes').filter((c) => c.active).map((c) => ({ id: c.id, name: c.name,
      students: students.filter((x) => x.class_id === c.id).map((x) => ({ id: x.id, no: x.no, name: x.name })) })),
  };
}
function list_(absences) { return Object.keys(absences).map((k) => ({ studentId: Number(k), hours: absences[k] })); }
function sessionsOf_(classId, date) {
  need_(isDate_(date), 'Tarih geçersiz.');
  return read_('sessions').filter((x) => x.class_id === classId && x.date === date)
    .map((x) => ({ id: x.id, lessonId: x.lesson_id, hours: x.hours, updatedAt: x.updated_at, absences: list_(x.absences) }));
}
function saveSession_(b) {
  const s = settings_();
  need_(isDate_(b.date), 'Tarih geçersiz.');
  need_(b.date >= firstDate_(s), 'Bu tarihe yoklama girilemez. Kayıtlar ' + s.firstWeek + '. haftada başlıyor.');
  need_(int_(b.hours, 1, 8), 'Ders saati 1-8 arasında olmalı.');
  need_(Array.isArray(b.absences), 'Devamsızlık listesi geçersiz.');
  need_(read_('classes').some((c) => c.id === b.classId && c.active), 'Sınıf bulunamadı.');
  need_(read_('lessons').some((l) => l.id === b.lessonId && l.active), 'Ders bulunamadı.');
  const here = new Set(read_('students').filter((x) => x.class_id === b.classId && x.active).map((x) => x.id));
  const all = read_('sessions'), old = all.find((x) => x.class_id === b.classId && x.lesson_id === b.lessonId && x.date === b.date);
  const next = {};
  // Sınıftan ayrılan öğrenci hocanın ekranında yoktur; geçmiş kaydı korunur, ders saatini aşamaz.
  if (old) Object.keys(old.absences).forEach((k) => { if (!here.has(Number(k))) next[k] = Math.min(old.absences[k], b.hours); });
  const seen = new Set();
  b.absences.forEach((a) => {
    need_(a && here.has(a.studentId) && !seen.has(a.studentId), 'Öğrenci listesi değişmiş. Sayfayı yenileyin.');
    need_(int_(a.hours, 1, b.hours), 'Devamsızlık saati ders saatini aşamaz.');
    seen.add(a.studentId); next[a.studentId] = a.hours;
  });
  if ((old ? old.updated_at : null) !== (b.baseUpdatedAt || null)) fail_(409, 'Bu yoklama başka bir cihazda değişmiş.');
  const now = new Date(Math.max(Date.now(), old ? Date.parse(old.updated_at) + 1 : 0)).toISOString();
  if (old) { old.hours = b.hours; old.absences = next; old.updated_at = now; update_('sessions', old); return { id: old.id, updatedAt: now }; }
  // Silinen bir yoklamanın numarası yeniden kullanılmasın diye numara zamandan türer.
  const id = Math.max(Date.now(), nextId_(all));
  append_('sessions', [{ id: id, class_id: b.classId, lesson_id: b.lessonId, date: b.date, hours: b.hours, absences: next, created_at: now, updated_at: now }]);
  return { id: id, updatedAt: now };
}
function deleteSession_(id) {
  const all = read_('sessions'), rest = all.filter((x) => x.id !== id);
  if (rest.length === all.length) fail_(404, 'Yoklama bulunamadı.');
  replace_('sessions', rest);
  return { ok: true };
}

function week_(start, classId) {
  need_(isDate_(start), 'Tarih geçersiz.');
  const s = settings_(), from = monday_(start), to = addDays_(from, 6), termFrom = firstDate_(s);
  const classes = read_('classes').filter((c) => c.active && (classId === null || c.id === classId)).map((c) => ({ id: c.id, name: c.name }));
  const className = {}, lessonName = {}, lessonRows = read_('lessons');
  classes.forEach((c) => { className[c.id] = c.name; }); lessonRows.forEach((l) => { lessonName[l.id] = l.name; });
  const term = {}, byStudent = {}, used = new Set(), sessions = [];
  read_('sessions').forEach((x) => {
    const inWeek = x.date >= from && x.date <= to;
    let total = 0;
    Object.keys(x.absences).forEach((k) => {
      const h = x.absences[k]; total += h;
      if (x.date >= termFrom) term[k] = (term[k] || 0) + h;
      if (inWeek) { used.add(x.lesson_id); byStudent[k] = byStudent[k] || {}; byStudent[k][x.lesson_id] = (byStudent[k][x.lesson_id] || 0) + h; }
    });
    if (inWeek && className[x.class_id]) {
      used.add(x.lesson_id);
      sessions.push({ id: x.id, classId: x.class_id, className: className[x.class_id], lessonId: x.lesson_id, lesson: lessonName[x.lesson_id], date: x.date, hours: x.hours,
        createdAt: x.created_at, updatedAt: x.updated_at, absentCount: Object.keys(x.absences).length, absentHours: total });
    }
  });
  sessions.sort((a, b) => a.date === b.date ? (a.updatedAt < b.updatedAt ? 1 : -1) : a.date < b.date ? 1 : -1);
  const rows = read_('students').filter((x) => x.active && className[x.class_id]).map((x) => {
    const byLesson = byStudent[x.id] || {}, t = term[x.id] || 0, lim = s.absenceLimit;
    return { classId: x.class_id, studentId: x.id, no: x.no, name: x.name, byLesson: byLesson, termTotal: t,
      weekTotal: Object.keys(byLesson).reduce((a, k) => a + byLesson[k], 0), status: !lim ? '' : t >= lim ? 'over' : t >= lim * 0.8 ? 'warn' : '' };
  });
  return { start: from, end: to, week: Math.round((utc_(from) - utc_(monday_(s.termStart))) / 604800000) + 1, limit: s.absenceLimit, classes: classes,
    lessons: lessonRows.filter((l) => l.active || used.has(l.id)).map((l) => ({ id: l.id, name: l.name })), sessions: sessions, rows: rows };
}

// ---------- Yönetim ----------
function roster_() {
  const plain = (r) => ({ id: r.id, name: r.name, active: r.active });
  return { settings: settings_(), classes: read_('classes').map(plain), lessons: read_('lessons').map(plain),
    students: read_('students').map((x) => ({ id: x.id, classId: x.class_id, no: x.no, name: x.name, active: x.active })) };
}
function saveName_(b, id, t) {
  const label = t === 'classes' ? 'Sınıf' : 'Ders', all = read_(t);
  const old = id === null ? null : all.find((x) => x.id === id) || fail_(404, label + ' bulunamadı.');
  const name = old && b.name === undefined ? old.name : str_(b.name, 40, label + ' adı');
  const same = all.find((x) => x !== old && lower_(x.name) === lower_(name));
  if (same) fail_(409, label + ' zaten var: ' + same.name + (same.active ? '' : ' (kapalı)'));
  if (old) { old.name = name; if (b.active !== undefined) old.active = b.active ? 1 : 0; update_(t, old); return { ok: true }; }
  const row = { id: nextId_(all), name: name, active: 1 };
  append_(t, [row]);
  return { id: row.id };
}
function saveStudent_(b, id) {
  const all = read_('students'), old = id === null ? null : all.find((x) => x.id === id) || fail_(404, 'Öğrenci bulunamadı.');
  const pick = (v, w) => v === undefined ? w : v;
  const no = str_(pick(b.no, old ? old.no : ''), 20, 'Öğrenci no', 0), name = str_(pick(b.name, old && old.name), 80, 'Ad soyad'), classId = pick(b.classId, old && old.class_id);
  need_(read_('classes').some((c) => c.id === classId), 'Sınıf bulunamadı.');
  const same = no && all.find((x) => x !== old && x.no === no);
  if (same) fail_(409, 'Bu numara kayıtlı: ' + same.name + (same.active ? '' : ' (listeden çıkarılmış)'));
  if (old) { old.no = no; old.name = name; old.class_id = classId; if (b.active !== undefined) old.active = b.active ? 1 : 0; update_('students', old); return { ok: true }; }
  const row = { id: nextId_(all), class_id: classId, no: no, name: name, active: 1 };
  append_('students', [row]);
  return { id: row.id };
}
function checkSettings_(b) {
  const out = {};
  if ('orgName' in b) out.orgName = str_(b.orgName, 80, 'Kurum adı', 0);
  if ('unitName' in b) out.unitName = str_(b.unitName, 80, 'Birim adı');
  if ('termStart' in b) { need_(isDate_(b.termStart), 'Dönem başlangıcı geçersiz.'); out.termStart = b.termStart; }
  if ('firstWeek' in b) { need_(int_(b.firstWeek, 1, 60), 'Kayıt başlangıç haftası 1-60 arasında olmalı.'); out.firstWeek = b.firstWeek; }
  if ('absenceLimit' in b) { need_(int_(b.absenceLimit, 0, 2000), 'Devamsızlık sınırı 0-2000 arasında olmalı.'); out.absenceLimit = b.absenceLimit; }
  // Bir hücre en çok 50.000 karakter alır.
  if ('logo' in b) { need_(b.logo === '' || (typeof b.logo === 'string' && b.logo.length < 48000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/.test(b.logo)), 'Logo geçersiz veya çok büyük.'); out.logo = b.logo; }
  return out;
}
function changeCode_(b) {
  need_(b.role === 'admin' || b.role === 'teacher', 'İstek geçersiz.');
  const code = typeof b.code === 'string' ? b.code.trim() : '';
  need_(code.length >= 8 && code.length <= 32, 'En az 8, en çok 32 karakter olmalı.');
  if (checkCode_(b.role === 'admin' ? 'teacher' : 'admin', code)) fail_(400, 'Hoca kodu ile yönetici PIN\'i aynı olamaz.');
  setCode_(b.role, code);
  return b.role === 'admin' ? { token: token_('admin') } : { ok: true };
}

/** Excel'den kopyalanan (sekmeyle ayrılmış) listeyi okur. */
function parseList_(text) {
  need_(typeof text === 'string' && text.trim() && text.length < 1e6, 'Liste boş veya çok uzun.');
  const heads = {
    cls: ['sınıf', 'sınıfı', 'şube', 'şubesi'], no: ['no', 'öğrencino', 'öğrencinumarası', 'numara', 'numarası', 'okulno'],
    full: ['adsoyad', 'adısoyadı', 'adıvesoyadı', 'öğrenciadısoyadı', 'öğrenciadsoyad', 'öğrenci', 'isim'], first: ['ad', 'adı'], last: ['soyad', 'soyadı'],
  };
  const lines = text.split(/\r?\n/).map((l) => l.split('\t').map((c) => c.replace(/^"(.*)"$/, '$1').replace(/\s+/g, ' ').trim()));
  for (let r = 0; r < Math.min(20, lines.length); r++) {
    const col = {};
    lines[r].forEach((c, i) => { const f = lower_(c).replace(/[^a-zçğıöşü]/g, ''); Object.keys(heads).forEach((k) => { if (col[k] === undefined && heads[k].indexOf(f) >= 0) col[k] = i; }); });
    if (col.cls === undefined || (col.full === undefined && col.first === undefined)) continue;
    const at = (l, k) => (col[k] === undefined ? '' : l[col[k]] || '');
    return lines.slice(r + 1).map((l, i) => ({ line: r + i + 2, cls: at(l, 'cls'), no: at(l, 'no'), name: col.full !== undefined ? at(l, 'full') : (at(l, 'first') + ' ' + at(l, 'last')).trim() })).filter((x) => x.name || x.no);
  }
  return fail_(400, 'Başlık satırı bulunamadı. "Sınıf", "Öğrenci no" ve "Ad soyad" başlıklarını da kopyalayın.');
}
function import_(text, preview) {
  const out = { added: 0, updated: 0, unchanged: 0, newClasses: [], errors: [], sample: [] };
  const classes = read_('classes'), students = read_('students'), seen = new Set();
  parseList_(text).forEach((r) => {
    try {
      const cls = str_(r.cls, 40, 'sınıf'), name = str_(r.name, 80, 'ad soyad'), no = str_(r.no, 20, 'öğrenci no', 0);
      const key = no ? '#' + no : lower_(cls) + '|' + lower_(name);
      need_(!seen.has(key), (no || name) + ' listede birden çok kez var.');
      seen.add(key);
      let c = classes.find((x) => lower_(x.name) === lower_(cls));
      if (!c) { c = { id: nextId_(classes), name: cls, active: 1 }; classes.push(c); out.newClasses.push(cls); }
      c.active = 1;
      const old = (no && students.find((x) => x.no === no)) || students.find((x) => x.class_id === c.id && lower_(x.name) === lower_(name) && (!x.no || !no));
      if (!old) { students.push({ id: nextId_(students), class_id: c.id, no: no, name: name, active: 1 }); out.added++; }
      else if (old.class_id === c.id && old.name === name && old.no === (no || old.no) && old.active) out.unchanged++;
      else { old.class_id = c.id; old.name = name; old.no = no || old.no; old.active = 1; out.updated++; }
      if (out.sample.length < 5) out.sample.push({ cls: cls, no: no, name: name });
    } catch (e) { if (!e.status) throw e; out.errors.push(r.line + '. satır: ' + e.message); }
  });
  if (!preview) { replace_('classes', classes); replace_('students', students); }
  return out;
}

// ---------- Yedek ----------
/** Sunucu sürümüyle aynı biçim; kod ve PIN içermez. */
function backup_() {
  const clean = (t) => read_(t).map((r) => { const o = Object.assign({}, r); delete o._row; return o; });
  const sessions = clean('sessions'), absences = [];
  sessions.forEach((x) => { list_(x.absences).forEach((a) => absences.push({ session_id: x.id, student_id: a.studentId, hours: a.hours })); delete x.absences; });
  return { app: 'yoklama', version: 1, createdAt: new Date().toISOString(), settings: settings_(),
    tables: { classes: clean('classes').map((c) => Object.assign(c, { demo: 0 })), lessons: clean('lessons'), students: clean('students'), sessions: sessions, absences: absences } };
}
function findTable_(data, name) {
  const boxes = [data].concat(Object.keys(data).map((k) => data[k]).filter((v) => v && typeof v === 'object' && !Array.isArray(v)));
  const box = boxes.find((b) => Array.isArray(b[name]));
  return box ? box[name] : null;
}
/** Eski uygulamanın yedeğini çevirir. Tablo ve sütun adları bilinir, dosyanın dış düzeni bilinmez. */
function convertLegacy_(data) {
  const get = (r, k) => { const v = r && r[k]; return v !== undefined ? v : r && r[k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase())]; };
  const tab = (n) => findTable_(data, n) || fail_(400, 'Eski yedek okunamadı: "' + n + '" tablosu yok.');
  const classes = tab('classes'), students = tab('students'), sessions = tab('sessions'), names = LESSONS_.slice();
  let absences = findTable_(data, 'absences');
  if (!absences && sessions.every((s) => s && Array.isArray(s.absences))) absences = [].concat.apply([], sessions.map((s) => s.absences.map((a) => Object.assign({}, a, { sessionId: s.id }))));
  if (!absences) tab('absences');
  sessions.forEach((s) => { if (s && typeof s.lesson === 'string' && names.indexOf(s.lesson) < 0) names.push(s.lesson); });
  return { app: 'yoklama', version: 1, settings: { termStart: '2026-09-28', firstWeek: 5 }, tables: {
    classes: classes.map((c) => ({ id: c && c.id, name: c && c.name, active: 1 })),
    lessons: names.map((n, i) => ({ id: i + 1, name: n, active: 1 })),
    students: students.map((s) => { const a = get(s, 'active'), no = get(s, 'no'); return { id: get(s, 'id'), class_id: get(s, 'classId'), no: no === undefined || no === null ? '' : String(no), name: get(s, 'name'), active: a === undefined || a === null || a === true ? 1 : Number(a) }; }),
    sessions: sessions.map((s) => ({ id: get(s, 'id'), class_id: get(s, 'classId'), lesson_id: names.indexOf(get(s, 'lesson')) + 1, date: get(s, 'date'), hours: get(s, 'hours'), created_at: get(s, 'savedAt'), updated_at: get(s, 'updatedAt') || get(s, 'savedAt') })),
    absences: absences.map((a) => ({ session_id: get(a, 'sessionId'), student_id: get(a, 'studentId'), hours: get(a, 'hours') })),
  } };
}
function restore_(data, preview) {
  const bad = (m) => fail_(400, 'Yedek dosyası geçersiz: ' + m);
  if (!data || typeof data !== 'object' || Array.isArray(data)) bad('biçimi tanınmadı.');
  const legacy = data.app !== 'yoklama' && !!findTable_(data, 'classes');
  if (legacy) data = convertLegacy_(data);
  if (data.app !== 'yoklama' || data.version !== 1 || !data.tables) bad('bu uygulamanın yedeği değil.');
  const T = data.tables, cols = Object.assign({ absences: { cols: ['session_id', 'student_id', 'hours'] } }, TABLES_), ids = {};
  ['classes', 'lessons', 'students', 'sessions', 'absences'].forEach((t) => {
    if (!Array.isArray(T[t])) bad(t + ' eksik.');
    ids[t] = new Set();
    T[t].forEach((r) => {
      cols[t].cols.forEach((c) => {
        if (t === 'sessions' && c === 'absences') return;
        const number = NUMBERS_.indexOf(c) >= 0 || c === 'session_id' || c === 'student_id';
        if (!r || (number ? !Number.isInteger(r[c]) : typeof r[c] !== 'string' || /^[=+'@]/.test(r[c]) || r[c].length > 200)) bad(t + '.' + c + ' hatalı.');
      });
      if (t === 'absences') return;
      if (r.id < 1 || ids[t].has(r.id)) bad(t + ' numarası hatalı veya yineleniyor.');
      ids[t].add(r.id);
    });
  });
  const by = {}, slots = new Set();
  T.students.forEach((s) => { if (!ids.classes.has(s.class_id)) bad('öğrencinin sınıfı yok.'); });
  T.sessions.forEach((s) => {
    const slot = [s.class_id, s.lesson_id, s.date].join('|');
    if (!ids.classes.has(s.class_id) || !ids.lessons.has(s.lesson_id) || !isDate_(s.date) || !int_(s.hours, 1, 8) || isNaN(Date.parse(s.updated_at)) || slots.has(slot)) bad('bir yoklama kaydı hatalı.');
    slots.add(slot); by[s.id] = {};
  });
  let skipped = 0, absentHours = 0;
  T.absences.forEach((a) => {
    // Dersi veya öğrencisi artık olmayan satırlar eski uygulamada da görünmüyordu.
    if (!by[a.session_id] || !ids.students.has(a.student_id) || by[a.session_id][a.student_id]) { skipped++; return; }
    if (!int_(a.hours, 1, 8)) bad('devamsızlık saati hatalı.');
    by[a.session_id][a.student_id] = a.hours; absentHours += a.hours;
  });
  const settings = Object.assign(settings_(), checkSettings_(data.settings || {}));
  if (!preview) {
    replace_('classes', T.classes); replace_('lessons', T.lessons); replace_('students', T.students);
    replace_('sessions', T.sessions.map((s) => Object.assign({}, s, { absences: by[s.id] })));
    saveSettings_(settings);
  }
  const active = T.students.filter((s) => s.active).length;
  return { legacy: legacy, skipped: skipped, classes: T.classes.length, students: active, removed: T.students.length - active, sessions: T.sessions.length, absentHours: absentHours };
}
