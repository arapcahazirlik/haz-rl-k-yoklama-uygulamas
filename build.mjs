// Joins src/ into the single Index.html that Apps Script serves.
import { readFileSync, writeFileSync } from 'node:fs';
const src = (f) => readFileSync(new URL(`src/${f}`, import.meta.url), 'utf8');
const js = ['lib', 'xlsx', 'teacher', 'admin', 'main'].map((f) => src(`${f}.js`).replace(/^import .*\n/gm, '').replace(/^export /gm, '')).join('\n');
if (/<\/script|<!--/i.test(js)) throw new Error('The script would end early.');
writeFileSync(new URL('Index.html', import.meta.url), `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<style>
${src('style.css')}</style>
</head>
<body>
<div id="app"><p class="loading">Yükleniyor…</p></div>
<div id="toast" role="status" aria-live="polite"></div>
<script>
(() => {
'use strict';
try { const t = localStorage.getItem('tema'); if (t) document.documentElement.dataset.theme = t; } catch { /* storage off */ }
${js}})();
</script>
</body>
</html>
`);

// One file to paste: Kod.gs with the page inside it.
const html = readFileSync(new URL('Index.html', import.meta.url), 'utf8'), kod = readFileSync(new URL('Kod.gs', import.meta.url), 'utf8');
const call = "HtmlService.createHtmlOutputFromFile('Index')";
if (kod.split(call).length !== 2) throw new Error('doGet changed.');
writeFileSync(new URL('Yoklama-tek-dosya.txt', import.meta.url), `${kod.replace(call, 'HtmlService.createHtmlOutput(INDEX_)')}
// ---------- Sayfa ----------
const INDEX_ = [
${html.split('\n').map((l) => `  ${JSON.stringify(l)},`).join('\n')}
].join('\\n');
`);

// The same page as plain files for GitHub Pages.
import { mkdirSync, copyFileSync } from 'node:fs';
const API = 'https://script.google.com/macros/s/AKfycbxK89Te4M5mwWl34wuBUqBn5udE4RFOGgdGK6nxwOTN-EvEMU61HzM7raWq3wWMvMr8/exec';
const site = (f) => new URL(`docs/${f}`, import.meta.url);
mkdirSync(site(''), { recursive: true });
writeFileSync(site('style.css'), src('style.css'));
writeFileSync(site('app.js'), `(() => {\n'use strict';\nglobalThis.API_URL = '${API}';\ntry { const t = localStorage.getItem('tema'); if (t) document.documentElement.dataset.theme = t; } catch { /* storage off */ }\n${js}})();\n`);
writeFileSync(site('.nojekyll'), '');
writeFileSync(site('manifest.webmanifest'), JSON.stringify({ name: 'Yoklama', short_name: 'Yoklama', lang: 'tr', start_url: './', scope: './', display: 'standalone', background_color: '#f4f6f9', theme_color: '#12375e',
  icons: [192, 512].map((n) => ({ src: `icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })) }, null, 2));
for (const n of [192, 512]) copyFileSync(new URL(`src/icon-${n}.png`, import.meta.url), site(`icon-${n}.png`));
writeFileSync(site('index.html'), `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; manifest-src 'self'; connect-src https://script.google.com https://script.googleusercontent.com; base-uri 'none'; form-action 'none'">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#12375e">
<meta name="apple-mobile-web-app-title" content="Yoklama">
<title>Yoklama</title>
<link rel="icon" href="icon-192.png">
<link rel="apple-touch-icon" href="icon-192.png">
<link rel="manifest" href="manifest.webmanifest">
<link rel="stylesheet" href="style.css">
</head>
<body>
<div id="app"><p class="loading">Yükleniyor…</p></div>
<div id="toast" role="status" aria-live="polite"></div>
<script src="app.js"></script>
</body>
</html>
`);
