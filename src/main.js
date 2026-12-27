import { act, api, h, header, loginView } from './lib.js';
import { teacherView, hasUnsaved, mayLeave } from './teacher.js';
import { adminView } from './admin.js';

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
