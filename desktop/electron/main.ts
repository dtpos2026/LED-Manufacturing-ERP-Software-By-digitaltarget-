import { app, BrowserWindow, shell, session } from 'electron';

// Only one copy of the software may run (two copies would fight over the same database file).
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
import path from 'node:path';
import { openDb, migrate } from './db/database';
import { registerIpc } from './ipc';

const isDev = !!process.env.VITE_DEV_SERVER_URL;
const migrationsDir = app.isPackaged ? path.join(process.resourcesPath, 'migrations') : path.join(__dirname, '../electron/db/migrations');

/** The UI is designed on a 1600x900 canvas. The window's native zoom keeps that proportion on any laptop/PC screen. */
const BASE_W = 1600, BASE_H = 900;
function fitZoom(win: BrandWin): void {
  const [w, h] = win.getContentSize();
  win.webContents.setZoomFactor(Math.min(2.2, Math.max(0.6, Math.min(w / BASE_W, h / BASE_H))));
}
type BrandWin = BrowserWindow;

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1366, height: 768, minWidth: 1024, minHeight: 600, show: false, backgroundColor: '#F4F2F8',
    title: 'LED Bulb Manufacturing ERP - Digital Target',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, allowRunningInsecureContent: false, devTools: isDev, webviewTag: true,   // webviewTag: only used for the built-in WhatsApp Web page (locked down below)
    },
  });
  win.removeMenu();
  let timer: NodeJS.Timeout | undefined;
  const refit = () => { clearTimeout(timer); timer = setTimeout(() => fitZoom(win), 40); };   // debounce: no jitter while dragging
  win.on('resize', refit); win.on('maximize', refit); win.on('unmaximize', refit); win.on('enter-full-screen', refit); win.on('leave-full-screen', refit);
  win.webContents.on('did-finish-load', () => fitZoom(win));
  win.webContents.setVisualZoomLevelLimits(1, 1);
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!isDev || !url.startsWith(process.env.VITE_DEV_SERVER_URL!)) e.preventDefault(); });
  if (isDev) void win.loadURL(process.env.VITE_DEV_SERVER_URL!);
  else void win.loadFile(path.join(__dirname, '../dist/index.html'));
}

/** The only embedded web page is WhatsApp Web (QR login inside the software). Anything else is refused, and the guest gets no Node access. */
app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (ev, prefs, params) => {
    delete (prefs as { preload?: string }).preload; prefs.nodeIntegration = false; prefs.contextIsolation = true; prefs.sandbox = true; prefs.webSecurity = true; prefs.allowRunningInsecureContent = false; prefs.nodeIntegrationInSubFrames = false;
    if (!/^https:\/\/web\.whatsapp\.com\//.test(String(params.src)) || params.partition !== 'persist:whatsapp') ev.preventDefault();
  });
  if (contents.getType() === 'webview') {
    contents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
    contents.on('will-navigate', (ev, url) => { if (!/^https:\/\/([\w-]+\.)?(whatsapp\.com|whatsapp\.net)\//.test(url)) { ev.preventDefault(); if (/^https:\/\//.test(url)) void shell.openExternal(url); } });
  }
});

app.whenReady().then(() => {
  const csp = isDev
    ? "default-src 'self' http://localhost:5173 ws://localhost:5173; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; script-src 'self' 'unsafe-inline'"
    : "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; script-src 'self'; connect-src 'self'; frame-src https://web.whatsapp.com; object-src 'none'; base-uri 'none'; form-action 'none'";
  // The software itself never needs camera, microphone, location, notifications etc. Only the WhatsApp window may use notifications and the clipboard.
  session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  const wa = session.fromPartition('persist:whatsapp'), waOk = ['notifications', 'clipboard-sanitized-write', 'media', 'fullscreen'];
  wa.setPermissionRequestHandler((_wc, p, cb) => cb(waOk.includes(p)));
  wa.setPermissionCheckHandler((_wc, p) => waOk.includes(p));
  session.defaultSession.webRequest.onHeadersReceived((d, cb) => cb({ responseHeaders: { ...d.responseHeaders, 'Content-Security-Policy': [csp] } }));

  const dbPath = path.join(app.getPath('userData'), 'data', 'erp.db');
  const db = openDb(dbPath);
  migrate(db, migrationsDir);
  registerIpc(db, { dbPath, migrationsDir, closeDb: () => db.close() });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'win32' && process.platform !== 'linux') app.quit(); else app.quit(); });
