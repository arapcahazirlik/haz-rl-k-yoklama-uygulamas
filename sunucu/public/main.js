import { api, h, loginView } from './lib.js';
import { teacherView, hasUnsaved } from './teacher.js';
import { adminView } from './admin.js';

const root = document.getElementById('app');
let shown = location.hash;
async function route() {
  if (hasUnsaved() && location.hash !== shown && !confirm('Kaydedilmemiş değişiklikler silinsin mi?')) { history.replaceState(null, '', shown || '#/'); return; }
  shown = location.hash;
  try {
    const info = await api('GET', '/public');
    document.title = `${info.unitName} · Yoklama`;
    if (location.hash === '#/yonetim') await (info.admin ? adminView(root, info) : loginView(root, info, 'admin', route));
    else await (info.teacher ? teacherView(root, info) : loginView(root, info, 'teacher', route));
  } catch (e) {
    root.replaceChildren(h('div', { class: 'card notice' }, h('p', {}, e.message), h('button', { class: 'primary', onclick: route }, 'Yeniden dene')));
  }
}
addEventListener('hashchange', route);
addEventListener('signedout', () => { if (!hasUnsaved()) route(); });
addEventListener('beforeunload', (e) => { if (hasUnsaved()) e.preventDefault(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
route();
