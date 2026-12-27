import { act, api, ask, goButton, clock, dayMonth, h, header, longDate, toast, today, weekOf } from './lib.js';

let dirty = false;
export const hasUnsaved = () => dirty;
export const mayLeave = async () => !dirty || await ask('Kaydedilmemiş değişiklikler silinsin mi?', 'Sil');

export async function teacherView(root, info) {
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
