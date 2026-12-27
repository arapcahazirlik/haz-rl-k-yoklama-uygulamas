/** Builds an element. Text goes in as text nodes, so names can never be read as HTML. */
export function h(tag, props = {}, ...kids) {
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

export class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }
const memory = {};
export const tokens = {
  get(role) { try { return localStorage.getItem('yoklama_' + role) || memory[role]; } catch { return memory[role]; } },
  set(role, value) { memory[role] = value; try { if (value) localStorage.setItem('yoklama_' + role, value); else localStorage.removeItem('yoklama_' + role); } catch { /* storage off */ } },
};
const byName = (a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true });
/** On Google's own page the script bridge is there; on any other host the page posts to the published script. */
const send = (text) => globalThis.google?.script?.run
  ? new Promise((ok, no) => google.script.run.withSuccessHandler(ok).withFailureHandler(no).api(text))
  : fetch(globalThis.API_URL, { method: 'POST', body: text, credentials: 'omit' }).then((r) => r.text()); // plain text body: no CORS preflight, which Apps Script cannot answer
export async function api(method, path, body) {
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
export function ask(message, yes = 'Tamam', value) {
  return new Promise((done) => {
    let answer = false;
    const input = value === undefined ? null : h('input', { value, maxlength: 40, 'aria-label': message });
    const d = h('dialog', { onclose() { d.remove(); done(answer); } }, h('form', { onsubmit(e) { e.preventDefault(); answer = input ? input.value : true; d.close(); } },
      h('p', {}, message), input, h('div', { class: 'tools' }, h('button', { class: 'primary' }, yes), h('button', { type: 'button', onclick: () => d.close() }, 'Vazgeç'))));
    document.body.append(d); d.showModal();
  });
}
export function download(name, type, data) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

let timer;
export function toast(message, bad = false) {
  const t = document.getElementById('toast');
  t.textContent = message; t.className = bad ? 'show bad' : 'show';
  clearTimeout(timer); timer = setTimeout(() => { t.className = ''; }, bad ? 6000 : 3500);
}
/** Runs an action with its button locked, and shows any error. */
export async function act(button, fn) {
  if (button) button.disabled = true;
  try { await fn(); } catch (e) { toast(e.message, true); } finally { if (button) button.disabled = false; }
}

const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const utc = (d) => new Date(d + 'T00:00:00Z');
export const addDays = (d, n) => new Date(+utc(d) + n * 86400000).toISOString().slice(0, 10);
export const monday = (d) => addDays(d, -((utc(d).getUTCDay() + 6) % 7));
export const weekOf = (termMonday, d) => Math.round((utc(monday(d)) - utc(termMonday)) / 604800000) + 1;
export const dayMonth = (d) => `${utc(d).getUTCDate()} ${MONTHS[utc(d).getUTCMonth()]}`;
export const longDate = (d) => `${dayMonth(d)} ${DAYS[utc(d).getUTCDay()]}`;
export const clock = (iso) => new Date(iso).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export function today() { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; }

export function themeButton() {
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
export function header(info, sub, ...links) {
  return h('header', { class: 'top' }, h('div', { class: 'wrap' },
    h('div', { class: 'bar' }, info.logo ? h('img', { class: 'logo', src: info.logo, alt: '' }) : h('span', { class: 'mark', 'aria-hidden': 'true' }, '✓'), h('div', { class: 'links' }, themeButton(), links)),
    h('div', { class: 'title' }, info.orgName && h('div', { class: 'org' }, info.orgName), h('div', { class: 'unit' }, info.unitName), h('div', { class: 'sub' }, sub))));
}
export const goButton = (page) => h('button', { type: 'button', class: 'chip', onclick: () => dispatchEvent(new CustomEvent('go', { detail: page })) }, page === 'admin' ? 'Yönetim' : 'Yoklama');
export function loginView(root, info, role, done) {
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
