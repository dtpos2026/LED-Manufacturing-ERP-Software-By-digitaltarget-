import { setUserScale } from '../zoom';
import { app, BrowserWindow, dialog, ipcMain, nativeImage, safeStorage, shell } from 'electron';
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
import { windowsFix } from '../services/geolocate';
import { startRealtime } from '../services/realtime';
import { exportJson, buildDbFromJson, localMeta, stampLocalMeta } from '../services/jsonbackup';
import * as AB from '../services/autobackup';
import { readSheetFile, writeXlsx, toCsv } from '../services/spreadsheet';
import { SPECS, isKind, templateSheets, runImport, type Kind } from '../services/importer';
import { randomUUID } from 'node:crypto';
import { dispatch, registry, ensureUiMode, type Env, type DispatchResult } from './registry';

interface Opts { dbPath: string; migrationsDir: string; closeDb: () => void }

export function registerIpc(db: Db, opts: Opts): void {
  ensureUiMode(db);   // upgrades of an existing business keep Featured mode; a new empty install starts Complimentary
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
  // Live link to Super Admin: a theme / module / licence / device change is applied within seconds when the internet is on (the 5-minute timer stays as a fallback).
  if (LIC.enforced(cfg) && cfg.realtimeKey) startRealtime({
    url: cfg.supabaseUrl, key: cfg.realtimeKey,
    topics: () => { const c = LIC.companyIdOf(db); return [...(c ? ['dt-c-' + c] : []), 'dt-d-' + LIC.deviceId(db)]; },
    onNudge: (kind) => { void (kind === 'support' ? Promise.resolve({ themeChanged: false }) : license.refresh()).then((r) => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('erp:changed', { kind, themeChanged: r.themeChanged }); }); },
  });
  const need = (perm: string): string | null => (!session ? 'Please sign in first' : !perm || session.permissions.includes(perm) ? null : 'You do not have permission to do this.');
  const ctx = () => ({ userId: session!.userId, username: session!.username });
  const win = () => BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];

  for (const ch of Object.keys(registry)) ipcMain.handle(ch, (_e, payload: unknown) => dispatch(env, ch, payload));

  // --- native-only channels (dialogs, file system, printing, restart) ---
  const native = (ch: string, perm: string | null, fn: (p: any) => Promise<unknown>) => ipcMain.handle(ch, async (_e, p): Promise<DispatchResult> => {
    try { const denied = perm === null ? null : need(perm); if (denied) return { ok: false, error: denied }; return { ok: true, data: await fn(p) }; }
    catch (e) { return { ok: false, error: friendly(e).message }; }
  });
  // After a restore the people in the backup may differ from this computer's, so the restoring person is signed in directly (one time, 15 minutes).
  const flagFile = path.join(path.dirname(opts.dbPath), 'restore-signin.json');
  const markRestoreSignin = () => { try { fs.writeFileSync(flagFile, JSON.stringify({ username: session?.username ?? '', at: Date.now() })); } catch { /* the user can still sign in normally */ } };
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
    createBackup(db, ctx(), safety); const keep = localMeta(db); opts.closeDb();
    for (const x of ['-wal', '-shm']) fs.rmSync(opts.dbPath + x, { force: true });
    fs.copyFileSync(file, opts.dbPath); stampLocalMeta(opts.dbPath, keep);
    markRestoreSignin(); app.relaunch(); app.exit(0); return { restarted: true };
  });
  // --- JSON backup: readable export, and import into a brand-new verified database that is then swapped in ---
  native('backup:exportJson', 'backup.manage', async () => {
    const r = await dialog.showSaveDialog(win(), { title: 'Save JSON backup', defaultPath: `LED-ERP-backup-${stamp()}.json`, filters: [{ name: 'JSON backup', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    return exportJson(db, ctx(), r.filePath, app.getVersion());
  });
  native('backup:importJson', 'backup.manage', async () => {
    const r = await dialog.showOpenDialog(win(), { title: 'Choose a JSON backup to restore', properties: ['openFile'], filters: [{ name: 'JSON backup', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const tmp = opts.dbPath.replace(/\.db$/, `.import-${stamp()}.db`);
    const info = buildDbFromJson(r.filePaths[0], tmp, opts.migrationsDir, localMeta(db));   // throws a plain message if the file is bad; nothing is touched yet
    const ok = await dialog.showMessageBox(win(), { type: 'warning', buttons: ['Restore', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Restore JSON backup', message: `Restore "${info.company}" from this JSON backup?`, detail: `${info.rows} records were read and checked. All current data will be replaced. A safety copy of the current data is saved first. The application will restart.` });
    if (ok.response !== 0) { fs.rmSync(tmp, { force: true }); return { canceled: true }; }
    audit(db, ctx(), 'backup.importJson', 'backup', undefined, { file: r.filePaths[0] });
    const safety = opts.dbPath.replace(/\.db$/, `.before-restore-${stamp()}.db`);
    createBackup(db, ctx(), safety); opts.closeDb();
    for (const x of ['-wal', '-shm']) fs.rmSync(opts.dbPath + x, { force: true });
    fs.copyFileSync(tmp, opts.dbPath); fs.rmSync(tmp, { force: true });
    markRestoreSignin(); app.relaunch(); app.exit(0); return { restarted: true };
  });
  // --- automatic daily backup (one dated file per day, in a folder on this computer) ---
  const autoStatus = () => { const c = AB.getCfg(db, opts.dbPath); let files = 0; try { files = fs.readdirSync(c.folder).filter((n) => /^LED-ERP-auto-.*\.db$/.test(n)).length; } catch { /* folder not created yet */ } return { ...c, files }; };
  native('backup:autoStatus', 'backup.manage', async () => autoStatus());
  native('backup:autoSet', 'backup.manage', async (p) => {
    let folder = typeof p?.folder === 'string' ? p.folder : undefined;
    if (p?.chooseFolder) { const r = await dialog.showOpenDialog(win(), { title: 'Folder for automatic backups', properties: ['openDirectory', 'createDirectory'] }); if (!r.canceled && r.filePaths[0]) folder = r.filePaths[0]; }
    AB.setCfg(db, { enabled: p?.enabled === undefined ? undefined : !!p.enabled, folder, keep: p?.keep }, opts.dbPath); audit(db, ctx(), 'backup.autoSet', 'backup'); return autoStatus();
  });
  native('backup:autoNow', 'backup.manage', async () => { const r = AB.runAuto(db, opts.dbPath, true); if (r.error) throw new Error('The backup could not be saved: ' + r.error); return { ...autoStatus(), file: r.file }; });
  setTimeout(() => AB.runAuto(db, opts.dbPath), 20_000).unref();
  setInterval(() => { AB.runAuto(db, opts.dbPath); AB.monitor(db, opts.dbPath); }, 600_000).unref();   // every 10 min: daily file once a day, and refreshed (verified) whenever data changed and the last copy is 30+ min old
  // Text size: the person's own zoom (80%-160%) on top of the automatic screen fit. Saved in the browser storage of the window, re-sent at start.
  native('ui:setScale', null, async (p) => setUserScale(win(), p?.scale));
  native('backup:health', 'backup.manage', async () => AB.health(db, opts.dbPath));

  // --- bulk import from Excel / CSV: template download, file preview (nothing saved), then import ---
  const imports = new Map<string, { kind: Kind; grid: string[][]; name: string; at: number }>();
  const kindOf = (p: any): Kind => { if (!isKind(p?.kind)) throw new Error('Unknown import type.'); return p.kind; };
  native('import:template', '', async (p) => {
    const kind = kindOf(p); const e = need(SPECS[kind].perm); if (e) throw new Error(e);
    const r = await dialog.showSaveDialog(win(), { title: 'Save the Excel template', defaultPath: `Import-${SPECS[kind].label.replace(/\s+/g, '-')}.xlsx`, filters: [{ name: 'Excel', extensions: ['xlsx'] }, { name: 'CSV', extensions: ['csv'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    const sheets = templateSheets(kind);
    fs.writeFileSync(r.filePath, /\.csv$/i.test(r.filePath) ? Buffer.from(toCsv(sheets[0].rows), 'utf8') : writeXlsx(sheets)); return { file: r.filePath };
  });
  native('import:pick', '', async (p) => {
    const kind = kindOf(p); const e = need(SPECS[kind].perm); if (e) throw new Error(e);
    const r = await dialog.showOpenDialog(win(), { title: `Choose the ${SPECS[kind].label} file`, properties: ['openFile'], filters: [{ name: 'Excel or CSV', extensions: ['xlsx', 'csv'] }] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const f = r.filePaths[0]; if (fs.statSync(f).size > 12 * 1024 * 1024) throw new Error('This file is too large (limit 12 MB).');
    const grid = readSheetFile(path.basename(f), fs.readFileSync(f));
    const token = randomUUID(); for (const [k, v] of imports) if (Date.now() - v.at > 600_000) imports.delete(k);
    imports.set(token, { kind, grid, name: path.basename(f), at: Date.now() });
    return { token, file: path.basename(f), preview: runImport(db, ctx(), kind, grid, false) };
  });
  native('import:commit', '', async (p) => {
    const it = imports.get(String(p?.token)); if (!it) throw new Error('This import expired. Please choose the file again.');
    const e = need(SPECS[it.kind].perm); if (e) throw new Error(e);
    imports.delete(String(p.token)); const res = runImport(db, ctx(), it.kind, it.grid, true);
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('erp:changed', { kind: 'data' });
    return res;
  });
  native('auth:autoSignIn', null, async () => {
    let f: { username?: string; at?: number } | null = null; try { f = JSON.parse(fs.readFileSync(flagFile, 'utf8')); } catch { return null; }
    fs.rmSync(flagFile, { force: true });   // one use only
    if (!f?.at || Date.now() - f.at > 15 * 60_000) return null;
    const u = db.prepare('SELECT id, username FROM users WHERE is_active=1 AND lower(username)=lower(?)').get(String(f.username ?? '')) as { id: number; username: string } | undefined
      ?? db.prepare('SELECT id, username FROM users WHERE is_active=1 AND role_id=1 ORDER BY id LIMIT 1').get() as { id: number; username: string } | undefined;
    if (!u) return null;
    session = AUTH.sessionFor(db, u.id); audit(db, { userId: u.id, username: u.username }, 'login.afterRestore'); return session;
  });
  // --- documents: preview/print/PDF/PNG all render the same self-contained HTML (see src/lib/docs.ts) ---
  const docIn = (p: any): PR.DocIn => { const page = ['A4', 'A4L', '80', '58'].includes(p?.page) ? p.page : 'A4'; const html = String(p?.html ?? ''); if (html.length < 20 || html.length > 8_000_000) throw new Error('Nothing to print'); return { html, page, bw: !!p?.bw, name: String(p?.name ?? 'document') }; };
  native('printers:list', '', () => PR.listPrinters(win()));
  native('doc:print', '', async (p) => { const r = await PR.printDoc(docIn(p), { printer: p?.printer ? String(p.printer) : undefined, silent: !!p?.silent, copies: Number(p?.copies) || 1 }); if (!r.ok && r.reason !== 'cancelled') throw new Error(r.reason === 'failed' ? 'The printer did not accept the job. Check that it is on, connected and set correctly in Settings → Printing.' : `Printing failed: ${r.reason}`); return { printed: r.ok }; });
  native('doc:pdf', '', (p) => PR.savePdf(win(), docIn(p)));
  native('doc:png', '', (p) => PR.savePng(win(), docIn(p)));
  native('doc:reveal', '', async (p) => { if (typeof p?.file === 'string') PR.reveal(p.file); return true; });
  // --- WhatsApp: opens the official WhatsApp Web in its own window. The user scans the QR code once with their phone; the session is kept on this computer. ---
  let waWin: BrowserWindow | null = null;
  native('whatsapp:open', '', async (p) => {
    const phone = String(p?.phone ?? '').replace(/\D/g, '').slice(0, 15), text = String(p?.text ?? '').slice(0, 1500);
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
  const smallLogo = (): string | undefined => {   // a 64 px copy of the company logo, so the panel map can show whose software it is
    try { const l = (db.prepare('SELECT logo_path l FROM company_settings WHERE id=1').get() as { l?: string } | undefined)?.l; if (!l?.startsWith('data:image/')) return undefined;
      const img = nativeImage.createFromDataURL(l); if (img.isEmpty()) return undefined; const { width, height } = img.getSize(); const k = 64 / Math.max(width, height, 1);
      const out = 'data:image/png;base64,' + img.resize({ width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)), quality: 'best' }).toPNG().toString('base64'); return out.length <= 12000 ? out : undefined; } catch { return undefined; }
  };
  const dev = (): CL.Dev => ({ logo: smallLogo(),  computerName: os.hostname(), windowsVersion: `${os.type()} ${os.release()}`, appVersion: app.getVersion(), company: (db.prepare('SELECT name FROM company_settings WHERE id=1').get() as { name?: string } | undefined)?.name ?? '' });
  native('support:send', null, (p) => CL.sendMessage(callApp, cst, dev(), String(p?.text ?? ''), saveCst));
  native('support:thread', null, async () => ({ messages: await CL.readThread(callApp, cst, saveCst) }));
  native('support:clear', null, async () => { cst.clearedAt = Date.now(); saveCst(cst); return true; });   // hides the chat on this computer only
  // Asks once (Windows location permission works the same way); a "No" is respected: only the heartbeat is sent, no location.
  let lastFixReason = '';
  native('cloud:report', null, async (p) => {
    if (cst.consent === undefined) {
      const r = await dialog.showMessageBox(win(), { type: 'question', buttons: ['Allow', 'Not now'], defaultId: 0, cancelId: 1, title: 'Digital Target support', message: 'Share this computer\u2019s location with Digital Target?', detail: 'Only the place of this computer (not your business data) is sent, so support and licensing know where the software is running. You can change this later in Settings.' });
      cst.consent = r.response === 0; saveCst(cst);
    }
    let place: CL.Place = { source: 'none' };
    if (cst.consent) {
      let fresh: CL.Place | null = typeof p?.lat === 'number' && typeof p?.lng === 'number' ? { lat: p.lat, lng: p.lng, accuracy: typeof p.accuracy === 'number' ? p.accuracy : undefined, source: 'gps' } : null;
      if (!fresh) { const fx = await windowsFix(); if (fx.ok) fresh = { lat: fx.lat, lng: fx.lng, accuracy: fx.accuracy, source: 'gps' }; else lastFixReason = fx.reason; }
      if (!fresh && !cst.place) fresh = await CL.ipPlace(cf);   // city-level only while no exact place has ever been known
      place = CL.decidePlace(cst, fresh ?? { source: 'none' }).place; saveCst(cst);
    }
    await CL.reportDevice(callApp, cst, dev(), place); return { consent: !!cst.consent, source: place.source, city: place.city ?? null };
  });
  native('cloud:locate', null, async () => {   // "Update exact location now": asks Windows again and pins the result
    if (!cst.consent) throw new Error('Turn location sharing on first.');
    const fx = await windowsFix(); if (!fx.ok) { lastFixReason = fx.reason; throw new Error(fx.reason === 'denied' ? 'Windows location is off for this app. Open Windows Settings > Privacy & security > Location, turn Location services ON and allow desktop apps, then try again.' : fx.reason === 'unsupported' ? 'Exact location needs Windows.' : 'Windows could not find this computer\u2019s position yet (no Wi-Fi / GPS signal). Try again in a minute.'); }
    const r = CL.decidePlace(cst, { lat: fx.lat, lng: fx.lng, accuracy: fx.accuracy, source: 'gps' }); saveCst(cst); await CL.reportDevice(callApp, cst, dev(), r.place);
    return { lat: r.place.lat, lng: r.place.lng, accuracy: r.place.accuracy, moved: r.moved };
  });
  native('cloud:setConsent', null, async (p) => { cst.consent = !!p?.allow; saveCst(cst); return cst.consent; });
  native('cloud:status', null, async () => ({ consent: cst.consent ?? null, deviceId: cst.deviceId.slice(0, 8), place: cst.place ? { lat: cst.place.lat, lng: cst.place.lng, accuracy: cst.place.accuracy } : null, reason: lastFixReason }));
  // --- user guide (PDF) opens in the computer's PDF viewer / browser ---
  native('help:open', null, async (p) => {
    const lang = p?.lang === 'ur' ? 'UR' : p?.lang === 'full' ? 'ILLUSTRATED' : 'EN'; const dir = app.isPackaged ? path.join(process.resourcesPath, 'guide') : path.join(__dirname, '../../../docs');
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
