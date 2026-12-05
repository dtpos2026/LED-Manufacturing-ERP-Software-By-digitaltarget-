import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Db } from '../db/database';
import { AppError, Ctx, one, run, audit } from './core';

/** Consistent online snapshot using VACUUM INTO (safe while the app is running). */
export function createBackup(db: Db, ctx: Ctx, dest: string): { file: string; bytes: number } {
  if (fs.existsSync(dest)) fs.rmSync(dest);
  db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
  run(db, "UPDATE company_settings SET last_backup_at=datetime('now') WHERE id=1");
  audit(db, ctx, 'backup.create', 'backup', undefined, { file: dest });
  return { file: dest, bytes: fs.statSync(dest).size };
}
/** A file is restorable only if it opens, passes integrity_check and carries this application's schema. */
export function verifyBackup(file: string): { ok: true; company: string } {
  let b: DatabaseSync | undefined;
  try {
    b = new DatabaseSync(file, { readOnly: true });
    const ic = (b.prepare('PRAGMA integrity_check').get() as any).integrity_check;
    if (ic !== 'ok') throw new AppError('CORRUPT', 'The backup file is damaged (integrity check failed).');
    const ready = b.prepare("SELECT value FROM app_meta WHERE key='schema_ready'").get();
    const co = b.prepare('SELECT name FROM company_settings WHERE id=1').get() as { name: string } | undefined;
    if (!ready || !co) throw new AppError('NOT_BACKUP', 'This file is not a backup of this software.');
    return { ok: true, company: co.name };
  } catch (e) { if (e instanceof AppError) throw e; throw new AppError('NOT_BACKUP', 'This file is not a valid backup.'); }
  finally { b?.close(); }
}
export function backupStatus(db: Db, now = new Date()) {
  const s = one<any>(db, 'SELECT backup_reminder_days d, last_backup_at l FROM company_settings WHERE id=1')!;
  const days = s.l ? Math.floor((now.getTime() - Date.parse(s.l.replace(' ', 'T') + 'Z')) / 86_400_000) : null;
  return { lastBackupAt: s.l as string | null, daysSince: days, reminderDays: s.d as number, due: days === null || days >= s.d };
}
