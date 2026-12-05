import { app, BrowserWindow, shell, session } from 'electron';
import path from 'node:path';
import { openDb, migrate } from './db/database';
import { registerIpc } from './ipc';

const isDev = !!process.env.VITE_DEV_SERVER_URL;
const migrationsDir = app.isPackaged ? path.join(process.resourcesPath, 'migrations') : path.join(__dirname, '../../electron/db/migrations');

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1180, minHeight: 700, show: false, backgroundColor: '#F4F2F8',
    title: 'LED Bulb Manufacturing ERP - Digital Target',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
    },
  });
  win.removeMenu();
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!isDev || !url.startsWith(process.env.VITE_DEV_SERVER_URL!)) e.preventDefault(); });
  if (isDev) void win.loadURL(process.env.VITE_DEV_SERVER_URL!);
  else void win.loadFile(path.join(__dirname, '../../dist/index.html'));
}

app.whenReady().then(() => {
  const csp = isDev
    ? "default-src 'self' http://localhost:5173 ws://localhost:5173; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self' 'unsafe-inline'"
    : "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'; connect-src 'self'";
  session.defaultSession.webRequest.onHeadersReceived((d, cb) => cb({ responseHeaders: { ...d.responseHeaders, 'Content-Security-Policy': [csp] } }));

  const db = openDb(path.join(app.getPath('userData'), 'data', 'erp.db'));
  migrate(db, migrationsDir);
  registerIpc(db);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'win32' && process.platform !== 'linux') app.quit(); else app.quit(); });
