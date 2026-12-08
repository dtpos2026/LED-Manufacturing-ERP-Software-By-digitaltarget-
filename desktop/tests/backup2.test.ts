import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { openDb, migrate } from '../electron/db/database';
import * as auth from '../electron/services/auth';
import { runImport, templateSheets } from '../electron/services/importer';
import { exportJson, buildDbFromJson, localMeta, stampLocalMeta } from '../electron/services/jsonbackup';
import { runAuto, setCfg, getCfg } from '../electron/services/autobackup';
import { all, one, run } from '../electron/services/core';

const MIG = path.join(__dirname, '../electron/db/migrations');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bk-'));
const ctx = { userId: 1, username: 'owner' };
const mkdb = (dir: string) => { const db = openDb(path.join(dir, 'erp.db')); migrate(db, MIG); auth.ensureDefaultOwner(db); return db; };

describe('JSON backup', () => {
  it('exports and rebuilds an identical database; keeps this computer’s licence rows; rejects bad files', () => {
    const dir = tmp(); const db = mkdb(dir);
    for (const k of ['suppliers', 'customers', 'rawMaterials', 'products'] as const) runImport(db, ctx, k, templateSheets(k)[0].rows, true);
    run(db, "INSERT OR REPLACE INTO app_meta(key,value) VALUES ('device_id','DEV-1'),('license_signed','SECRET')");
    const f = path.join(dir, 'b.json'); const r = exportJson(db, ctx, f, '1.3.8'); expect(r.rows).toBeGreaterThan(50);
    expect(fs.readFileSync(f, 'utf8')).not.toMatch(/SECRET|DEV-1/);   // licence / device rows never travel in a backup
    const dir2 = tmp(); const target = path.join(dir2, 'new.db');
    const info = buildDbFromJson(f, target, MIG, [{ key: 'device_id', value: 'DEV-2' }]); expect(info.rows).toBe(r.rows);
    const nd = openDb(target);
    for (const t of ['suppliers', 'customers', 'items', 'stock_transactions', 'journal_entries', 'journal_entry_lines', 'users'])
      expect(one<any>(nd, `SELECT COUNT(*) n FROM ${t}`).n).toBe(one<any>(db, `SELECT COUNT(*) n FROM ${t}`).n);
    expect(one<any>(nd, "SELECT value v FROM app_meta WHERE key='device_id'").v).toBe('DEV-2');
    expect(all(nd, "SELECT name FROM sqlite_master WHERE type='trigger'").length).toBe(all(db, "SELECT name FROM sqlite_master WHERE type='trigger'").length);   // ledger rules are back
    expect(() => nd.exec('UPDATE stock_transactions SET qty_in=1')).toThrow();
    nd.close();
    expect(localMeta(db).some((m) => m.key === 'device_id')).toBe(true);
    const bad = path.join(dir, 'bad.json');
    fs.writeFileSync(bad, '{"hello":1}'); expect(() => buildDbFromJson(bad, path.join(dir2, 'x.db'), MIG, [])).toThrow(/not a backup/);
    fs.writeFileSync(bad, 'not json'); expect(() => buildDbFromJson(bad, path.join(dir2, 'x.db'), MIG, [])).toThrow(/not a valid JSON/);
    const doc = JSON.parse(fs.readFileSync(f, 'utf8')); doc.tables.suppliers.columns.push('evil'); doc.tables.suppliers.rows.forEach((x: any[]) => x.push(1)); fs.writeFileSync(bad, JSON.stringify(doc));
    expect(() => buildDbFromJson(bad, path.join(dir2, 'x.db'), MIG, [])).toThrow(/unknown column/); expect(fs.existsSync(path.join(dir2, 'x.db'))).toBe(false);
  });
});
describe('automatic daily backup', () => {
  it('writes one dated file per day, honours off switch, prunes to the keep limit', () => {
    const dir = tmp(); const db = mkdb(dir); const dbPath = path.join(dir, 'erp.db'); const folder = path.join(dir, 'auto');
    setCfg(db, { folder, keep: 2 }, dbPath);
    const a = runAuto(db, dbPath); expect(a.file).toMatch(/LED-ERP-auto-\d{4}-\d{2}-\d{2}\.db$/); expect(fs.existsSync(a.file!)).toBe(true);
    expect(runAuto(db, dbPath).skipped).toBe('done today');
    for (const d of ['2020-01-01', '2020-01-02', '2020-01-03']) fs.writeFileSync(path.join(folder, `LED-ERP-auto-${d}.db`), 'x');
    runAuto(db, dbPath, true); expect(fs.readdirSync(folder).filter((n) => n.endsWith('.db')).length).toBe(2);   // keep = 2, newest kept
    setCfg(db, { enabled: false }, dbPath); expect(runAuto(db, dbPath).skipped).toBe('off'); expect(getCfg(db, dbPath).enabled).toBe(false);
  });
});

describe('restoring a backup made on another computer', () => {
  it('keeps THIS computer\u2019s device id and licence, takes everything else from the backup', () => {
    const a = tmp(), b = tmp(); const da = mkdb(a), dbb = mkdb(b);
    run(da, "INSERT OR REPLACE INTO app_meta(key,value) VALUES ('device_id','COMP-A'),('license_signed','LIC-A'),('company_id','CO-A')");
    run(dbb, "INSERT OR REPLACE INTO app_meta(key,value) VALUES ('device_id','COMP-B'),('license_signed','LIC-B')");
    const keep = localMeta(dbb); const copy = path.join(b, 'restored.db'); da.exec(`VACUUM INTO '${copy}'`);
    stampLocalMeta(copy, keep); const r = openDb(copy);
    const v = (k: string) => one<any>(r, 'SELECT value v FROM app_meta WHERE key=?', k)?.v;
    expect(v('device_id')).toBe('COMP-B'); expect(v('license_signed')).toBe('LIC-B'); expect(v('company_id')).toBeUndefined(); expect(v('schema_ready')).toBe('1');
  });
});

describe('sign-in user list', () => {
  it('lists active users by name only (no hashes), disabled users are hidden', async () => {
    const { signInChoices, saveUser } = await import('../electron/services/auth');
    const db = mkdb(tmp()); saveUser(db, ctx, { username: 'ali', fullName: 'Ali Raza', roleId: 2, password: 'AliPass123' }); const gid = saveUser(db, ctx, { username: 'gone', fullName: 'Gone User', roleId: 2, password: 'GonePass123' }); saveUser(db, ctx, { id: gid, username: 'gone', fullName: 'Gone User', roleId: 2, isActive: false });
    const l = signInChoices(db); expect(l.map((u) => u.username)).toContain('ali'); expect(l.map((u) => u.username)).not.toContain('gone');
    expect(JSON.stringify(l)).not.toMatch(/hash|salt|scrypt/i); expect(Object.keys(l[0]).sort()).toEqual(['fullName', 'hasPin', 'role', 'username']);
  });
});

describe('device location pinning', () => {
  it('pins the first exact fix, ignores city guesses and small drift, accepts a real move', async () => {
    const { decidePlace } = await import('../electron/services/cloud');
    const st: any = { deviceId: 'x'.repeat(32) }; const multan = { lat: 30.1575, lng: 71.5249, accuracy: 30, source: 'gps' as const };
    expect(decidePlace(st, { lat: 31.5, lng: 74.3, source: 'ip', accuracy: 25000 }).place.source).toBe('ip');   // nothing pinned yet: city guess is reported but not pinned
    expect(st.place).toBeUndefined();
    expect(decidePlace(st, multan).place).toMatchObject({ lat: 30.1575, source: 'gps' }); expect(st.place).toBeTruthy();
    expect(decidePlace(st, { lat: 31.5, lng: 74.3, source: 'ip', accuracy: 25000 }).place.lat).toBe(30.1575);   // Lahore IP guess never replaces the pinned place
    expect(decidePlace(st, { ...multan, lat: 30.1580, lng: 71.5252 }).place.lat).toBe(30.1575);                    // ~60 m drift ignored
    const mv = decidePlace(st, { lat: 31.5204, lng: 74.3587, accuracy: 20, source: 'gps' }); expect(mv.moved).toBe(true); expect(mv.place.lat).toBe(31.5204);   // really moved to Lahore
  });
});
