// Local stand-in for the published web app: node test/serve.js [port]. Data lives in memory only.
const http = require('http'), fs = require('fs'), path = require('path'), load = require('./fake.js');
const port = Number(process.argv[2] || 3200), fresh = process.argv[3] === 'yeni';
const x = load('Kod.gs', (s) => s.replace("SETUP_KEY_ = ''", "SETUP_KEY_ = 'deneme'"));
if (!fresh) { x.g.kurulum(); console.log(x.alerts[0]); }
const shim = `<script>window.google={script:{run:(()=>{const mk=(ok,no)=>({withSuccessHandler:f=>mk(f,no),withFailureHandler:f=>mk(ok,f),api:t=>{fetch('/run',{method:'POST',body:t}).then(r=>r.ok?r.text():Promise.reject()).then(ok,no)}});return mk()})()}}</script>`;
let echo = '';
// The GitHub Pages copy, on its own origin, talking to /exec above.
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json' };
http.createServer((q, r) => {
  const f = path.join(__dirname, '../docs', path.basename(q.url.split('?')[0]) || 'index.html');
  if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  let body = fs.readFileSync(f); const kind = f.split('.').pop();
  if (kind === 'js') body = String(body).replace(/API_URL = '[^']+'/, `API_URL = 'http://localhost:${port}/exec'`);
  if (kind === 'html') body = String(body).replace('connect-src ', `connect-src http://localhost:${port} `);
  r.setHeader('content-type', types[kind] + '; charset=utf-8'); r.end(body);
}).listen(port + 50);
http.createServer((q, r) => {
  if (q.url === '/run') { let b = ''; q.on('data', (d) => { b += d; }).on('end', () => setTimeout(() => { x.g.web = true; const out = x.g.api(b); x.g.web = false; r.end(out); }, 250)); return; }
  // Like Google: the POST answers with a redirect to another address that holds the result.
  if (q.url === '/exec') { let b = ''; q.on('data', (d) => { b += d; }).on('end', () => setTimeout(() => { if (q.method !== 'POST') { r.statusCode = 405; return r.end(); } x.g.web = true; echo = x.g.api(b); x.g.web = false; r.writeHead(302, { location: `http://localhost:${port}/echo`, 'access-control-allow-origin': '*' }); r.end(); }, 250)); return; }
  if (q.url === '/echo') { r.setHeader('access-control-allow-origin', '*'); return r.end(echo); }
  r.setHeader('content-type', 'text/html; charset=utf-8');
  if (q.url === '/frame') return r.end(fs.readFileSync(path.join(__dirname, '../Index.html'), 'utf8').replace('<head>', '<head>' + shim));
  r.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}iframe{border:0;width:100%;height:100vh;display:block}</style><iframe src="http://127.0.0.1:${port}/frame" sandbox="allow-downloads allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts"></iframe>`);
}).listen(port, () => console.log(`http://localhost:${port}`));
