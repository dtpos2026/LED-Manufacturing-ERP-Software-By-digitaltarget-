import { app, BrowserWindow, dialog, ipcMain, safeStorage } from 'electron';
import os from 'node:os';
import cloudConfig from '../../cloud.config.json';
import * as LIC from '../services/license';
import fs from 'node:fs';
import path from 'node:path';
import type { Db } from '../db/database';
import type { Session } from '../services/auth';
import { createBackup, verifyBackup } from '../services/backup';
import { audit, friendly } from '../services/core';
import { dispatch, registry, type Env, type DispatchResult } from './registry';

interface Opts { dbPath: string; closeDb: () => void }

export function registerIpc(db: Db, opts: Opts): void {
  let session: Session | null = null;
  const cfg: LIC.CloudConfig = cloudConfig;
  // The licence key is stored encrypted with the OS (Windows DPAPI). If encryption is unavailable we refuse to store it rather than keep it in plain text.
  const vault: LIC.Vault = { encrypt: (s) => { if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure storage is not available on this computer.'); return safeStorage.encryptString(s).toString('base64'); }, decrypt: (s) => safeStorage.decryptString(Buffer.from(s, 'base64')) };
  const post: LIC.Post = async (fn, data) => {
    const r = await fetch(`https://${cfg.region}-${cfg.projectId}.cloudfunctions.net/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }), signal: AbortSignal.timeout(15_000) });
    const j = (await r.json()) as { result?: any; error?: { message: string } }; if (!j.result) throw new Error(j.error?.message ?? 'Licence server error'); return j.result;
  };
  const senv: LIC.SyncEnv = { cfg, vault, post, appVersion: app.getVersion(), computerName: os.hostname(), windowsVersion: `${os.type()} ${os.release()}` };
  const license = { info: () => LIC.evaluate(db, cfg), activate: (key: string, c: { userId: number | null; username: string }) => LIC.activate(db, senv, key, c), refresh: () => LIC.refresh(db, senv) };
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
  native('print:print', null, async () => { const w = win(); const zoom = w.webContents.getZoomFactor(); w.webContents.setZoomFactor(1); await new Promise<void>((done) => w.webContents.print({ silent: false, printBackground: true }, () => done())); w.webContents.setZoomFactor(zoom); return true; });
}
