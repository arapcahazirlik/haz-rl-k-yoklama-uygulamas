import { act, addDays, api, ask, download, goButton, tokens, clock, dayMonth, h, header, monday, toast, today } from './lib.js';
import { weekBook } from './xlsx.js';

export async function adminView(root, info, tab = 'cizelge') {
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
