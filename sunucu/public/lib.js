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
export async function api(method, path, body) {
  const raw = body instanceof Blob;
  let res;
  try {
    res = await fetch('/api' + path, { method, body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      headers: { ...(method === 'GET' ? {} : { 'x-yoklama': '1' }), ...(body === undefined ? {} : { 'content-type': raw ? 'application/octet-stream' : 'application/json' }) } });
  } catch { throw new ApiError(0, 'Bağlantı yok. İnternetinizi kontrol edip yeniden deneyin.'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') dispatchEvent(new CustomEvent('signedout'));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Beklenmeyen bir hata oluştu.');
  return data;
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
    h('div', { class: 'bar' }, h('img', { class: 'logo', src: info.logo || 'icon.svg', alt: '' }), h('div', { class: 'links' }, themeButton(), links)),
    h('div', { class: 'title' }, info.orgName && h('div', { class: 'org' }, info.orgName), h('div', { class: 'unit' }, info.unitName), h('div', { class: 'sub' }, sub))));
}
export function loginView(root, info, role, done) {
  const admin = role === 'admin';
  const input = h('input', { type: 'password', id: 'code', autocomplete: 'current-password', required: true, maxlength: 64 });
  const error = h('p', { class: 'error', role: 'alert' });
  const button = h('button', { class: 'primary wide' }, 'Giriş');
  root.replaceChildren(header(info, admin ? 'Yönetim' : 'Ders yoklaması', h('a', { class: 'chip', href: admin ? '#/' : '#/yonetim' }, admin ? 'Yoklama' : 'Yönetim')),
    h('main', { class: 'wrap' }, h('form', { class: 'card login', async onsubmit(e) {
      e.preventDefault(); error.textContent = ''; button.disabled = true;
      try { await api('POST', '/login', { role, code: input.value }); done(); }
      catch (x) { error.textContent = x.message; button.disabled = false; input.select(); }
    } }, h('h1', {}, admin ? 'Yönetici girişi' : 'Hoca girişi'),
    h('label', { for: 'code' }, admin ? 'Yönetici PIN\'i' : 'Koordinatörlüğün verdiği kod'), input, error, button,
    !admin && h('p', { class: 'hint' }, 'Bu cihaz kodu hatırlar.'))));
  input.focus();
}
