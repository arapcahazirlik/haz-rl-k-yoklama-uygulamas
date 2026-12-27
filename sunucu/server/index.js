import fs from 'node:fs';
import path from 'node:path';
import { openDb } from './db.js';
import { createApp } from './app.js';

const { PORT = '3000', DATA_DIR = './data', ADMIN_PIN, TEACHER_CODE, TRUST_PROXY, NO_DEMO } = process.env;
fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
const db = openDb(path.join(DATA_DIR, 'yoklama.db'), { adminPin: ADMIN_PIN, teacherCode: TEACHER_CODE, demo: !NO_DEMO });
if (db.created.admin) console.log(`Yönetici PIN'i: ${db.created.admin}  (bir kez gösterilir)`);
if (db.created.teacher) console.log(`Hoca kodu: ${db.created.teacher}  (bir kez gösterilir)`);

const beforeRestore = () => {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  db.prepare('VACUUM INTO ?').run(path.join(DATA_DIR, `geri-yukleme-oncesi-${stamp}.db`));
};
const server = createApp(db, { trustProxy: !!TRUST_PROXY, beforeRestore }).listen(Number(PORT), () => console.log(`Yoklama çalışıyor: http://localhost:${PORT}`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(() => { db.close(); process.exit(0); }); server.closeAllConnections(); });
