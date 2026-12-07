/** Automatic daily backup into a folder on this computer. One dated file per day, oldest ones pruned. */
import fs from 'node:fs';
import path from 'node:path';
import type { Db } from '../db/database';
import { one, run } from './core';
import { createBackup } from './backup';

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
/** Takes today's backup unless one already exists (force = always, used by "Back up now"). Never throws: a failed auto-backup must not stop the software. */
export function runAuto(db: Db, dbPath: string, force = false): { file?: string; skipped?: string; error?: string } {
  try {
    const c = getCfg(db, dbPath); if (!c.enabled && !force) return { skipped: 'off' };
    fs.mkdirSync(c.folder, { recursive: true });
    const file = path.join(c.folder, `LED-ERP-auto-${today()}.db`);
    if (!force && fs.existsSync(file)) return { skipped: 'done today' };
    createBackup(db, { userId: null as unknown as number, username: 'system' }, file);
    run(db, 'INSERT OR REPLACE INTO app_meta(key,value) VALUES (?,?)', 'auto_backup_last', new Date().toISOString());
    const old = fs.readdirSync(c.folder).filter((n) => NAME.test(n)).sort().reverse().slice(c.keep);
    for (const n of old) fs.rmSync(path.join(c.folder, n), { force: true });
    return { file };
  } catch (e) { return { error: (e as Error).message }; }
}
