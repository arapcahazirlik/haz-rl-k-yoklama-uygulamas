// Stands in for the Google services Kod.gs uses. Cells behave like Sheets: outside text format, numbers, dates and formulas are converted.
const fs = require('fs'), vm = require('vm'), path = require('path'), crypto = require('crypto');
module.exports = function load(file = 'Kod.gs', change = (s) => s) {
  const sheets = {}, props = {}, cache = {}, alerts = [], logs = [];
  const make = (name) => {
    const data = [], fmt = {}; let max = 1000;
    const cell = (r, c, v) => { if (typeof v === 'string' && /^[='+]/.test(v)) throw new Error('formula in cell: ' + v); if (fmt[r + ',' + c] === '@') return String(v); return /^\d+$/.test(v) ? Number(v) : /^\d{4}-\d\d-\d\d$/.test(v) ? new Date(v) : v; };
    const last = () => { let n = data.length; while (n && (data[n - 1] || []).every((x) => x === '' || x === undefined)) n--; return n; };
    return (sheets[name] = { data, getLastRow: last, getMaxRows: () => max, insertRowsAfter: (a, n) => { max += n; }, setFrozenRows() {}, protect: () => ({ setDescription() { return this; }, setWarningOnly() { return this; } }),
      getRange(r, c, n, w) {
        if (n < 1 || w < 1 || r + n - 1 > max) throw new Error('range out of bounds');
        return { setNumberFormat(f) { for (let i = 0; i < n; i++) for (let k = 0; k < w; k++) fmt[(r + i) + ',' + (c + k)] = f; return this; },
          setValues(v) { if (v.length !== n || v.some((x) => x.length !== w)) throw new Error('size mismatch'); v.forEach((row, i) => { const d = data[r - 1 + i] = data[r - 1 + i] || []; row.forEach((x, k) => { if (String(x).length > 50000) throw new Error('cell too long'); d[c - 1 + k] = cell(r + i, c + k, x); }); }); return this; },
          getValues: () => Array.from({ length: n }, (_, i) => Array.from({ length: w }, (_, k) => (data[r - 1 + i] || [])[c - 1 + k] ?? '')),
          clearContent() { for (let i = 0; i < n; i++) data[r - 1 + i] = []; } };
      } });
  };
  const ss = { getId: () => 'ID', getSheetByName: (n) => sheets[n] || null, insertSheet: make };
  const ui = { alert: (t, m) => { alerts.push(m); return 'YES'; }, ButtonSet: {}, Button: { YES: 'YES' }, createMenu: () => ({ addItem() { return this; }, addToUi() {} }) };
  const g = { console: { error: console.error, log: (m) => logs.push(m) }, web: false, held: 0 };
  Object.assign(g, {
    SpreadsheetApp: { getUi() { if (g.web) throw new Error('getUi unavailable'); return ui; }, getActiveSpreadsheet() { return g.web ? null : ss; }, create() { g.created = (g.created || 0) + 1; return ss; }, openById: (id) => { if (id !== 'ID') throw new Error('bad id'); return ss; }, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache[k] ?? null, put: (k, v) => { cache[k] = v; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => { g.held++; return true; }, releaseLock: () => { g.held--; } }) },
    Utilities: { Charset: { UTF_8: 1 }, getUuid: () => crypto.randomUUID(), base64EncodeWebSafe: (b) => Buffer.from(b.map((x) => (x + 256) % 256)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      computeHmacSha256Signature: (v, k) => [...crypto.createHmac('sha256', k).update(v).digest()].map((x) => (x > 127 ? x - 256 : x)) },
  });
  vm.createContext(g);
  vm.runInContext(change(fs.readFileSync(path.join(__dirname, '..', file), 'utf8')), g);
  // Like google.script.run: a fresh execution, so the cached spreadsheet is dropped.
  const call = (tokens, method, p, body) => { g.web = true; vm.runInContext('book_ = null', g); try { return JSON.parse(g.api(JSON.stringify({ method, path: p, body, tokens }))); } finally { g.web = false; } };
  const client = () => { const tokens = {}; const f = (m, p, b) => { const r = call(tokens, m, p, b); if (r.data && r.data.token) tokens[b.role] = r.data.token; return r; }; f.tokens = tokens; return f; };
  return { g, sheets, props, alerts, logs, client };
};
