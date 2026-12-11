/** Automatic daily backup into a folder on this computer. One dated file per day, oldest ones pruned. */
import fs from 'node:fs';
import path from 'node:path';
import type { Db } from '../db/database';
import { one, run } from './core';
import { createBackup, verifyBackup } from './backup';
import { runAudit } from './integrity';
import { DatabaseSync } from 'node:sqlite';

export interface AutoCfg { enabled: boolean; folder: string; keep: number }
const KEY = 'auto_backup';
export const defaultFolder = (dbPath: string) => path.join(path.dirname(dbPath), 'auto-backups');
export function getCfg(db: Db, dbPath: string): AutoCfg & { last: string | null } {
  let c: Partial<AutoCfg> = {}; try { c = JSON.parse(one<{ value: string }>(db, 'SELECT value FROM app_meta WHERE key=?', KEY)?.value ?? '{}'); } catch { /* defaults */ }
  const last = one<{ value: string }>(db, "SELECT value FROM app_meta WHERE key='auto_backup_last'")?.value ?? null;
  return { enabled: c.enabled !== false, folder: c.folder || defaultFolder(dbPath), keep: Math.min(365, Math.max(1, Math.round(Number(c.keep)) || 30)), last };
}
export function setCfg(db: Db, p: Partial<AutoCfg>, dbPath: string): AutoCfg {
  const cur = getCfg(db, dbPath); const next: AutoCfg = { enabled: p.enabled ?? cur.enabled, folder: p.folder ? String(p.folder) : cur.folder, keep: Math.min(365, Math.max(1, Math.round(Number(p.keep ?? cur.keep)) || 30)) };
  run(db, 'INSERT OR REPLACE INTO app_meta(key,value) VALUES (?,?)', KEY, JSON.stringify(next)); return next;
}
const NAME = /^LED-ERP-auto-(\d{4}-\d{2}-\d{2})\.db$/;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** A cheap fingerprint of "how much has been done": changes whenever any document, entry or stock movement is added. */
export function fingerprint(db: Db): string {
  const n = (sql: string) => one<{ v: number }>(db, sql)?.v ?? 0;
  return [n('SELECT COALESCE(MAX(id),0) v FROM journal_entries'), n('SELECT COALESCE(MAX(id),0) v FROM stock_transactions'), n("SELECT COUNT(*) v FROM audit_logs WHERE action NOT LIKE 'backup.%' AND action NOT IN ('login','logout')")].join('-');
}
export interface BackupLog { at: string; file?: string; bytes?: number; reason: string; verified: boolean; auditFailed: number; auditProblems: string[]; error?: string; fp?: string }
const LOG = 'backup_log';
export const readLog = (db: Db): BackupLog[] => { try { return JSON.parse(one<{ value: string }>(db, 'SELECT value FROM app_meta WHERE key=?', LOG)?.value ?? '[]'); } catch { return []; } };
const pushLog = (db: Db, e: BackupLog) => run(db, 'INSERT OR REPLACE INTO app_meta(key,value) VALUES (?,?)', LOG, JSON.stringify([e, ...readLog(db)].slice(0, 30)));
const countRows = (file: string) => { const b = new DatabaseSync(file, { readOnly: true }); try { const c = (t: string) => (b.prepare(`SELECT COUNT(*) c FROM ${t}`).get() as any).c; return c('journal_entries') + '/' + c('journal_entry_lines') + '/' + c('stock_transactions'); } finally { b.close(); } };

/**
 * Smart backup: (1) inspects the data first (the same cross-checks as Settings > Data accuracy) and records the result,
 * (2) writes the copy beside the target, (3) opens it again and verifies integrity and row counts, only then puts it in place,
 * (4) keeps a log. A damaged copy never replaces a good one. Never throws: a failed backup must not stop the software.
 */
export function smartBackup(db: Db, dbPath: string, reason: string, opts: { force?: boolean; folder?: string } = {}): { file?: string; skipped?: string; error?: string; verified?: boolean; auditFailed?: number } {
  const at = new Date().toISOString(); let fp = '';
  try {
    const c = getCfg(db, dbPath); if (!c.enabled && !opts.force) return { skipped: 'off' };
    const folder = opts.folder ?? c.folder; fs.mkdirSync(folder, { recursive: true });
    const file = path.join(folder, `LED-ERP-auto-${today()}.db`), tmp = file + '.tmp';
    const audit_ = runAudit(db), problems = audit_.checks.filter((k) => !k.ok).map((k) => k.title);
    createBackup(db, { userId: null as unknown as number, username: 'system' }, tmp);
    fp = fingerprint(db);   // taken right after the snapshot (the backup's own log entry is not counted as a change)
    verifyBackup(tmp);
    const want = one<{ a: number; b: number; c: number }>(db, 'SELECT (SELECT COUNT(*) FROM journal_entries) a, (SELECT COUNT(*) FROM journal_entry_lines) b, (SELECT COUNT(*) FROM stock_transactions) c')!;
    const got = countRows(tmp);
    if (got !== `${want.a}/${want.b}/${want.c}`) { fs.rmSync(tmp, { force: true }); throw new Error(`The copy did not match the data (${got} vs ${want.a}/${want.b}/${want.c}); the previous backup was kept.`); }
    fs.renameSync(tmp, file);
    run(db, 'INSERT OR REPLACE INTO app_meta(key,value) VALUES (?,?)', 'auto_backup_last', at); run(db, 'INSERT OR REPLACE INTO app_meta(key,value) VALUES (?,?)', 'auto_backup_fp', fp);
    const old = fs.readdirSync(folder).filter((n) => NAME.test(n)).sort().reverse().slice(c.keep);
    for (const n of old) fs.rmSync(path.join(folder, n), { force: true });
    pushLog(db, { at, file, bytes: fs.statSync(file).size, reason, verified: true, auditFailed: problems.length, auditProblems: problems.slice(0, 5), fp });
    return { file, verified: true, auditFailed: problems.length };
  } catch (e) { const error = (e as Error).message; try { pushLog(db, { at, reason, verified: false, auditFailed: 0, auditProblems: [], error, fp }); } catch { /* ignore */ } return { error }; }
}

/** Takes today's backup unless one already exists (force = always, used by "Back up now"). */
export function runAuto(db: Db, dbPath: string, force = false): { file?: string; skipped?: string; error?: string } {
  const c = getCfg(db, dbPath); if (!c.enabled && !force) return { skipped: 'off' };
  if (!force && fs.existsSync(path.join(c.folder, `LED-ERP-auto-${today()}.db`))) return { skipped: 'done today' };
  return smartBackup(db, dbPath, force ? 'manual' : 'daily', { force });
}

/** Watches the data: if anything changed since the last backup and the last one is older than `minMinutes`, refresh today's copy. */
export function monitor(db: Db, dbPath: string, minMinutes = 30): { acted: boolean; pending: boolean } {
  const c = getCfg(db, dbPath); if (!c.enabled) return { acted: false, pending: false };
  const last = one<{ value: string }>(db, "SELECT value FROM app_meta WHERE key='auto_backup_last'")?.value, fpSaved = one<{ value: string }>(db, "SELECT value FROM app_meta WHERE key='auto_backup_fp'")?.value;
  const changed = fingerprint(db) !== fpSaved, ageMin = last ? (Date.now() - Date.parse(last)) / 60000 : Infinity;
  if (changed && ageMin >= minMinutes) { const r = smartBackup(db, dbPath, 'changes', { force: true }); return { acted: !r.error, pending: !!r.error }; }
  return { acted: false, pending: changed };
}
export function health(db: Db, dbPath: string) {
  const c = getCfg(db, dbPath), log = readLog(db), fpSaved = one<{ value: string }>(db, "SELECT value FROM app_meta WHERE key='auto_backup_fp'")?.value;
  const lastOk = log.find((l) => l.verified), lastFail = log.find((l) => !l.verified);
  return { enabled: c.enabled, folder: c.folder, lastVerifiedAt: lastOk?.at ?? null, lastAuditFailed: lastOk?.auditFailed ?? null, lastAuditProblems: lastOk?.auditProblems ?? [], unsavedChanges: fingerprint(db) !== fpSaved, lastError: lastFail && (!lastOk || lastFail.at > lastOk.at) ? lastFail.error : null, log: log.slice(0, 12) };
}
