import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export type Db = DatabaseSync;

export function openDb(file: string): Db {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;');
  return db;
}

/** Runs `fn` in a transaction (SAVEPOINT when nested). Any throw rolls everything back: no partial stock/ledger writes. */
let depth = 0;
export function tx<T>(db: Db, fn: () => T): T {
  const nested = depth > 0;
  const sp = `sp_${depth}`;
  db.exec(nested ? `SAVEPOINT ${sp}` : 'BEGIN IMMEDIATE');
  depth++;
  try {
    const out = fn();
    depth--;
    db.exec(nested ? `RELEASE ${sp}` : 'COMMIT');
    return out;
  } catch (e) {
    depth--;
    db.exec(nested ? `ROLLBACK TO ${sp}; RELEASE ${sp}` : 'ROLLBACK');
    throw e;
  }
}

export function migrate(db: Db, dir: string): string[] {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime(\'now\')))');
  const done = new Set((db.prepare('SELECT name FROM schema_migrations').all() as { name: string }[]).map((r) => r.name));
  const applied: string[] = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    tx(db, () => { db.exec(sql); db.prepare('INSERT INTO schema_migrations(name) VALUES (?)').run(f); });
    applied.push(f);
  }
  return applied;
}

/** Before an update changes the database of an existing business, keep a full copy next to it (only when there is something to apply). */
export function copyBeforeUpdate(db: Db, dir: string, folder: string): string | null {
  const names = db.prepare("SELECT 1 FROM sqlite_master WHERE name='schema_migrations'").get() ? (db.prepare('SELECT name FROM schema_migrations').all() as { name: string }[]).map((r) => r.name) : [];
  const next = fs.readdirSync(dir).filter((n) => n.endsWith('.sql') && !names.includes(n)).sort();
  if (!names.length || !next.length) return null;
  const file = path.join(folder, `before-update-${next[next.length - 1].slice(0, 3)}.db`);
  if (fs.existsSync(file)) return file;
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  return file;
}
