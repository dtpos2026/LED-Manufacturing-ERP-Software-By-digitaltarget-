/** JSON backup: every table as plain JSON (readable, portable). Import builds a brand-new migrated database file, verifies it, and only then is it swapped in by the caller. */
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Db } from '../db/database';
import { openDb, migrate } from '../db/database';
import { AppError, all, audit, Ctx } from './core';
import { verifyBackup } from './backup';

const FORMAT = 'dt-erp-json';
/** Rows that belong to THIS computer / licence and must never travel with a backup. */
const LOCAL_META = (k: string) => k === 'device_id' || k === 'company_id' || k.startsWith('license') || k.startsWith('lock:') || k === 'theme_version' || k === 'theme_server_seen' || k === 'cloud_state';
const SKIP_TABLES = new Set(['schema_migrations']);
const enc = (v: unknown) => (v instanceof Uint8Array ? { $b64: Buffer.from(v).toString('base64') } : v);
const dec = (v: any) => (v && typeof v === 'object' && typeof v.$b64 === 'string' ? Buffer.from(v.$b64, 'base64') : v);
const q = (n: string) => '"' + n.replace(/"/g, '""') + '"';
const tablesOf = (db: Db) => all<{ name: string }>(db, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((r) => r.name).filter((n) => !SKIP_TABLES.has(n));

export function exportJson(db: Db, ctx: Ctx, dest: string, appVersion: string): { file: string; bytes: number; tables: number; rows: number } {
  const tables: Record<string, { columns: string[]; rows: unknown[][] }> = {}; let rows = 0;
  db.exec('BEGIN');   // one consistent snapshot
  try {
    for (const t of tablesOf(db)) {
      const cols = all<{ name: string }>(db, `PRAGMA table_info(${q(t)})`).map((c) => c.name);
      let data = all<any>(db, `SELECT * FROM ${q(t)}`);
      if (t === 'app_meta') data = data.filter((r) => !LOCAL_META(String(r.key)));
      tables[t] = { columns: cols, rows: data.map((r) => cols.map((c) => enc(r[c]))) }; rows += data.length;
    }
  } finally { db.exec('ROLLBACK'); }
  const doc = { format: FORMAT, version: 1, appVersion, exportedAt: new Date().toISOString(), tables };
  fs.writeFileSync(dest, JSON.stringify(doc));
  audit(db, ctx, 'backup.exportJson', 'backup', undefined, { file: dest, rows });
  return { file: dest, bytes: fs.statSync(dest).size, tables: Object.keys(tables).length, rows };
}

/** Builds `target` (a new .db file) from a JSON export. Throws a plain-language error if the file is not a valid export. */
export function buildDbFromJson(jsonFile: string, target: string, migrationsDir: string, keepMeta: { key: string; value: string }[]): { company: string; rows: number } {
  let doc: any;
  try { const st = fs.statSync(jsonFile); if (st.size > 1_500_000_000) throw 0; doc = JSON.parse(fs.readFileSync(jsonFile, 'utf8')); }
  catch { throw new AppError('NOT_BACKUP', 'This file is not a valid JSON backup.'); }
  if (!doc || doc.format !== FORMAT || typeof doc.tables !== 'object') throw new AppError('NOT_BACKUP', 'This file is not a backup made by this software.');
  if (fs.existsSync(target)) fs.rmSync(target);
  const nd = openDb(target); let rows = 0;
  try {
    migrate(nd, migrationsDir);
    const have = new Map(tablesOf(nd).map((t) => [t, all<{ name: string }>(nd, `PRAGMA table_info(${q(t)})`).map((c) => c.name)]));
    for (const [t, d] of Object.entries<any>(doc.tables)) {
      if (!have.has(t)) throw new AppError('NOT_BACKUP', `The backup contains an unknown table "${t}". It was made by a different version of the software.`);
      if (!Array.isArray(d?.columns) || !Array.isArray(d?.rows)) throw new AppError('NOT_BACKUP', `Table "${t}" is damaged in this file.`);
      for (const c of d.columns) if (!have.get(t)!.includes(c)) throw new AppError('NOT_BACKUP', `Table "${t}" has an unknown column "${c}". It was made by a different version of the software.`);
    }
    const triggers = all<{ name: string; sql: string }>(nd, "SELECT name, sql FROM sqlite_master WHERE type='trigger'");
    nd.exec('PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE');
    try {
      for (const t of triggers) nd.exec(`DROP TRIGGER ${q(t.name)}`);   // loaded rows were already valid when they were made; the rules are restored right after
      for (const [t, d] of Object.entries<any>(doc.tables)) {
        nd.exec(`DELETE FROM ${q(t)}`);   // clears the seed rows from migrations, the file is the single source of truth
        if (!d.rows.length) continue;
        const ins = nd.prepare(`INSERT INTO ${q(t)} (${d.columns.map(q).join(',')}) VALUES (${d.columns.map(() => '?').join(',')})`);
        for (const r of d.rows) { if (!Array.isArray(r) || r.length !== d.columns.length) throw new AppError('NOT_BACKUP', `A row in "${t}" is damaged.`); ins.run(...r.map(dec)); rows++; }
      }
      for (const m of keepMeta) nd.prepare('INSERT OR REPLACE INTO app_meta(key,value) VALUES (?,?)').run(m.key, m.value);
      for (const t of triggers) nd.exec(t.sql);
      const bad = all<any>(nd, 'PRAGMA foreign_key_check'); if (bad.length) throw new AppError('NOT_BACKUP', `The backup is inconsistent (${bad.length} broken link${bad.length === 1 ? '' : 's'} between records).`);
      nd.exec('COMMIT');
    } catch (e) { try { nd.exec('ROLLBACK'); } catch { /* */ } throw e; }
    nd.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  } catch (e) { nd.close(); fs.rmSync(target, { force: true }); if (e instanceof AppError) throw e; throw new AppError('NOT_BACKUP', 'This file could not be read as a backup: ' + (e as Error).message); }
  nd.close();
  const info = verifyBackup(target);
  return { company: info.company, rows };
}
/** Puts THIS computer's licence / device rows into a restored database file (closed, not in use), so a backup made on another computer does not break the licence here. */
export function stampLocalMeta(file: string, keep: { key: string; value: string }[]) {
  const d = new DatabaseSync(file);
  try {
    const keys = d.prepare('SELECT key FROM app_meta').all() as { key: string }[];
    for (const k of keys) if (LOCAL_META(k.key)) d.prepare('DELETE FROM app_meta WHERE key=?').run(k.key);
    for (const m of keep) d.prepare('INSERT OR REPLACE INTO app_meta(key,value) VALUES (?,?)').run(m.key, m.value);
    d.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  } finally { d.close(); }
}
export const localMeta = (db: Db) => all<{ key: string; value: string }>(db, 'SELECT key, value FROM app_meta').filter((r) => LOCAL_META(r.key));
