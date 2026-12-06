import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron';
import os from 'node:os';
import cloudConfig from '../../cloud.config.json';
import * as LIC from '../services/license';
import fs from 'node:fs';
import path from 'node:path';
import type { Db } from '../db/database';
import type { Session } from '../services/auth';
import { createBackup, verifyBackup } from '../services/backup';
import { audit, friendly } from '../services/core';
import * as CL from '../services/cloud';
import * as AUTH from '../services/auth';
import * as PR from '../printing';
import { dispatch, registry, type Env, type DispatchResult } from './registry';

interface Opts { dbPath: string; closeDb: () => void }

export function registerIpc(db: Db, opts: Opts): void {
  let session: Session | null = null;
  const cfg: LIC.CloudConfig = cloudConfig;
  // The licence key is stored encrypted with the OS (Windows DPAPI). If encryption is unavailable we refuse to store it rather than keep it in plain text.
  const vault: LIC.Vault = { encrypt: (s) => { if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure storage is not available on this computer.'); return safeStorage.encryptString(s).toString('base64'); }, decrypt: (s) => safeStorage.decryptString(Buffer.from(s, 'base64')) };
  const callApp = async (fn: string, data: unknown): Promise<any> => {
    const r = await fetch(`${cfg.supabaseUrl}/functions/v1/app`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fn, data }), signal: AbortSignal.timeout(15_000) });
    const j = (await r.json().catch(() => ({}))) as { result?: any; error?: { message: string } }; if (!j.result) throw new Error(r.status >= 400 && j.error?.message ? `SERVER:${j.error.message}` : 'Cannot reach Digital Target right now.'); return j.result;
  };
  const post: LIC.Post = callApp;
  const senv: LIC.SyncEnv = { cfg, vault, post, appVersion: app.getVersion(), computerName: os.hostname(), windowsVersion: `${os.type()} ${os.release()}` };
  const license = { info: () => LIC.evaluate(db, cfg), resetPending: () => LIC.resetPending(db, cfg), consumeReset: () => LIC.consumeReset(db, cfg), activate: (key: string, c: { userId: number | null; username: string }) => LIC.activate(db, senv, key, c), refresh: () => LIC.refresh(db, senv) };
  AUTH.ensureDefaultOwner(db);
  const env: Env = { db, get session() { return session; }, setSession: (s) => { session = s; }, license } as Env;
  if (LIC.enforced(cfg)) { void license.refresh(); setInterval(() => void license.refresh(), Math.max(1, cfg.syncMinutes) * 60_000).unref(); }
  const need = (perm: string): string | null => (!session ? 'Please sign in first' : session.permissions.includes(perm) ? null : 'You do not have permission to do this.');
  const ctx = () => ({ userId: session!.userId, username: session!.username });
  const win = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];

  for (const ch of Object.keys(registry)) ipcMain.handle(ch, (_e, payload: unknown) => dispatch(env, ch, payload));

  // --- native-only channels (dialogs, file system, printing, restart) ---
  const native = (ch: string, perm: string | null, fn: (p: any) => Promise<unknown>) => ipcMain.handle(ch, async (_e, p): Promise<DispatchResult> => {
    try { const denied = perm ? need(perm) : null; if (denied) return { ok: false, error: denied }; return { ok: true, data: await fn(p) }; }
    catch (e) { return { ok: false, error: friendly(e).message }; }
  });
  const stamp = () => new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
  native('backup:create', 'backup.manage', async (p) => {
    let dest: string | undefined = p?.toFolder ? path.join(String(p.toFolder), `LED-ERP-backup-${stamp()}.db`) : undefined;
    if (!dest) { const r = await dialog.showSaveDialog(win(), { title: 'Save backup', defaultPath: `LED-ERP-backup-${stamp()}.db`, filters: [{ name: 'ERP Backup', extensions: ['db'] }] }); if (r.canceled || !r.filePath) return { canceled: true }; dest = r.filePath; }
    return createBackup(db, ctx(), dest);
  });
  native('backup:chooseFolder', 'backup.manage', async () => { const r = await dialog.showOpenDialog(win(), { title: 'Choose a folder or USB drive', properties: ['openDirectory'] }); return r.canceled ? null : r.filePaths[0]; });
  native('backup:restore', 'backup.manage', async () => {
    const r = await dialog.showOpenDialog(win(), { title: 'Choose a backup to restore', properties: ['openFile'], filters: [{ name: 'ERP Backup', extensions: ['db'] }] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const file = r.filePaths[0], info = verifyBackup(file);
    const ok = await dialog.showMessageBox(win(), { type: 'warning', buttons: ['Restore', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Restore backup', message: `Restore "${info.company}" from this backup?`, detail: 'All current data will be replaced by the backup. A safety copy of the current data is saved first. The application will restart.' });
    if (ok.response !== 0) return { canceled: true };
    audit(db, ctx(), 'backup.restore', 'backup', undefined, { file });
    const safety = opts.dbPath.replace(/\.db$/, `.before-restore-${stamp()}.db`);
    createBackup(db, ctx(), safety); opts.closeDb();
    for (const x of ['-wal', '-shm']) fs.rmSync(opts.dbPath + x, { force: true });
    fs.copyFileSync(file, opts.dbPath);
    app.relaunch(); app.exit(0); return { restarted: true };
  });
  native('print:pdf', null, async (p) => {
    const w = win(); const zoom = w.webContents.getZoomFactor(); w.webContents.setZoomFactor(1);   // print at true size, not the screen-fit zoom
    try { const r = await dialog.showSaveDialog(w, { title: 'Save PDF', defaultPath: `${String(p?.name ?? 'document').replace(/[^\w.-]+/g, '_')}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    fs.writeFileSync(r.filePath, await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true })); return { file: r.filePath }; } finally { w.webContents.setZoomFactor(zoom); }
  });
  native('print:preview', null, async (p) => {
    const w = win(); const zoom = w.webContents.getZoomFactor(); w.webContents.setZoomFactor(1);
    try { const file = path.join(app.getPath('temp'), `${String(p?.name ?? 'preview').replace(/[^\w.-]+/g, '_')}-preview.pdf`); fs.writeFileSync(file, await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true }));
      const err = await shell.openPath(file); if (err) throw new Error('Could not open the preview: ' + err); return true; } finally { w.webContents.setZoomFactor(zoom); }
  });
  native('print:print', null, async (p) => { const w = win(); const zoom = w.webContents.getZoomFactor(); w.webContents.setZoomFactor(1); await new Promise<void>((done) => w.webContents.print({ silent: !!p?.silent, printBackground: true, ...(p?.receipt ? { pageSize: { width: 80_000, height: 297_000 }, margins: { marginType: 'none' as const } } : {}) }, () => done())); w.webContents.setZoomFactor(zoom); return true; });

  // --- documents: preview/print/PDF/PNG all render the same self-contained HTML (see src/lib/docs.ts) ---
  const docIn = (p: any): PR.DocIn => { const page = ['A4', 'A4L', '80', '58'].includes(p?.page) ? p.page : 'A4'; const html = String(p?.html ?? ''); if (html.length < 20 || html.length > 8_000_000) throw new Error('Nothing to print'); return { html, page, bw: !!p?.bw, name: String(p?.name ?? 'document') }; };
  native('printers:list', null, () => PR.listPrinters(win()));
  native('doc:print', null, async (p) => { const r = await PR.printDoc(docIn(p), { printer: p?.printer ? String(p.printer) : undefined, silent: !!p?.silent, copies: Number(p?.copies) || 1 }); if (!r.ok && r.reason !== 'cancelled') throw new Error(r.reason === 'failed' ? 'The printer did not accept the job. Check that it is on, connected and set correctly in Settings → Printing.' : `Printing failed: ${r.reason}`); return { printed: r.ok }; });
  native('doc:pdf', null, (p) => PR.savePdf(win(), docIn(p)));
  native('doc:png', null, (p) => PR.savePng(win(), docIn(p)));
  native('doc:reveal', null, async (p) => { if (typeof p?.file === 'string') PR.reveal(p.file); return true; });
  // --- WhatsApp: opens the official WhatsApp Web in its own window. The user scans the QR code once with their phone; the session is kept on this computer. ---
  let waWin: BrowserWindow | null = null;
  native('whatsapp:open', null, async (p) => {
    const phone = String(p?.phone ?? '').replace(/\D/g, ''), text = String(p?.text ?? '').slice(0, 1500);
    const url = phone ? `https://web.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(text)}` : 'https://web.whatsapp.com/';
    if (!waWin || waWin.isDestroyed()) {
      waWin = new BrowserWindow({ width: 1100, height: 760, title: 'WhatsApp - LED Bulb ERP', autoHideMenuBar: true, webPreferences: { partition: 'persist:whatsapp', contextIsolation: true, nodeIntegration: false, sandbox: true } });
      waWin.webContents.setUserAgent(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`);
      waWin.webContents.setWindowOpenHandler(({ url: u }) => { if (/^https:\/\//.test(u)) void shell.openExternal(u); return { action: 'deny' }; });
      waWin.webContents.on('will-navigate', (ev, u) => { if (!/^https:\/\/([\w-]+\.)?whatsapp\.com\//.test(u)) { ev.preventDefault(); if (/^https:\/\//.test(u)) void shell.openExternal(u); } });
    }
    await waWin.loadURL(url); waWin.show(); waWin.focus(); return true;
  });

  // --- Digital Target cloud link (support chat + device location). No ERP data is ever sent. ---
  const stateFile = path.join(path.dirname(opts.dbPath), 'cloud-state.json'); const cst = CL.loadState(stateFile); const saveCst = (x: CL.CloudState) => CL.saveState(stateFile, x);
  const cf = fetch as unknown as CL.Fetch;
  const dev = (): CL.Dev => ({ computerName: os.hostname(), windowsVersion: `${os.type()} ${os.release()}`, appVersion: app.getVersion(), company: (db.prepare('SELECT name FROM company_settings WHERE id=1').get() as { name?: string } | undefined)?.name ?? '' });
  native('support:send', null, (p) => CL.sendMessage(callApp, cst, dev(), String(p?.text ?? ''), saveCst));
  native('support:thread', null, async () => ({ messages: await CL.readThread(callApp, cst, saveCst) }));
  native('support:clear', null, async () => { cst.clearedAt = Date.now(); saveCst(cst); return true; });   // hides the chat on this computer only
  // Asks once (Windows location permission works the same way); a "No" is respected: only the heartbeat is sent, no location.
  native('cloud:report', null, async (p) => {
    if (cst.consent === undefined) {
      const r = await dialog.showMessageBox(win(), { type: 'question', buttons: ['Allow', 'Not now'], defaultId: 0, cancelId: 1, title: 'Digital Target support', message: 'Share this computer\u2019s location with Digital Target?', detail: 'Only the place of this computer (not your business data) is sent, so support and licensing know where the software is running. You can change this later in Settings.' });
      cst.consent = r.response === 0; saveCst(cst);
    }
    let place: CL.Place = { source: 'none' };
    if (cst.consent) place = typeof p?.lat === 'number' && typeof p?.lng === 'number' ? { lat: p.lat, lng: p.lng, accuracy: typeof p.accuracy === 'number' ? p.accuracy : undefined, source: 'gps' } : await CL.ipPlace(cf);
    await CL.reportDevice(callApp, cst, dev(), place); return { consent: !!cst.consent, source: place.source, city: place.city ?? null };
  });
  native('cloud:setConsent', null, async (p) => { cst.consent = !!p?.allow; saveCst(cst); return cst.consent; });
  native('cloud:status', null, async () => ({ consent: cst.consent ?? null, deviceId: cst.deviceId.slice(0, 8) }));
  // --- user guide (PDF) opens in the computer's PDF viewer / browser ---
  native('help:open', null, async (p) => {
    const lang = p?.lang === 'ur' ? 'UR' : 'EN'; const dir = app.isPackaged ? path.join(process.resourcesPath, 'guide') : path.join(__dirname, '../../../docs');
    const f = [`USER-GUIDE-${lang}.pdf`, `USER-GUIDE-${lang}.html`].map((n) => path.join(dir, n)).find((x) => fs.existsSync(x)); if (!f) throw new Error('The user guide file was not found.');
    const err = await shell.openPath(f); if (err) throw new Error(err); return true;
  });
  // --- reset: always takes a safety backup first, then wipes inside one transaction ---
  native('maint:reset', 'users.manage', async (p) => {
    if (p?.confirm !== 'RESET') throw new Error('Type RESET to confirm');
    const dir = path.join(path.dirname(opts.dbPath), 'auto-backups'); fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `before-reset-${stamp()}.db`); createBackup(db, ctx(), file);
    const r = await dispatch(env, 'maint:wipe', p); if (!r.ok) throw new Error(r.error);
    return { backup: file };
  });
}
