// Development helper: serves the real IPC registry over HTTP so the UI can be exercised in a browser without Electron.
import http from 'node:http'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); const here = path.dirname(fileURLToPath(import.meta.url));
const { openDb, migrate } = require(path.join(here, '../dist-electron/electron/db/database.js'));
const { dispatch } = require(path.join(here, '../dist-electron/electron/ipc/registry.js'));
const db = openDb(process.env.DB ?? ':memory:'); migrate(db, path.join(here, '../electron/db/migrations'));
const env = { db, session: null, setSession(s) { env.session = s; } };
http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') return res.end();
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { const { channel, payload } = JSON.parse(b || '{}'); res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(dispatch(env, channel, payload))); });
}).listen(5174, () => console.log('bridge on 5174'));
