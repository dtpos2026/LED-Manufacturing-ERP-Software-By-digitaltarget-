import { describe, it, expect } from 'vitest';
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os';
import { openDb, migrate, tx } from '../electron/db/database';
import { SYSTEM } from '../electron/services/core';
import { loadDemo } from '../electron/services/demo';
import * as AB from '../electron/services/autobackup';
import * as B from '../electron/services/purchases';

describe('smart backup', () => {
  it('inspects, verifies, logs, and watches for changes', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-')); const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations')); tx(db, () => loadDemo(db, SYSTEM));
    AB.setCfg(db, { folder: dir, keep: 5 }, path.join(dir, 'x.db'));
    const r = AB.smartBackup(db, path.join(dir, 'x.db'), 'manual', { force: true });
    expect(r.error).toBeUndefined(); expect(r.verified).toBe(true); expect(r.auditFailed).toBe(0); expect(fs.existsSync(r.file!)).toBe(true); expect(fs.readdirSync(dir).some((n) => n.endsWith('.tmp'))).toBe(false);
    expect(AB.health(db, path.join(dir, 'x.db')).unsavedChanges).toBe(false);
    expect(AB.monitor(db, path.join(dir, 'x.db'), 0)).toEqual({ acted: false, pending: false });
    tx(db, () => B.createExpense(db, SYSTEM, { accountCode: '6100', amount: 5000 }));
    expect(AB.health(db, path.join(dir, 'x.db')).unsavedChanges).toBe(true);
    expect(AB.monitor(db, path.join(dir, 'x.db'), 0).acted).toBe(true);
    expect(AB.health(db, path.join(dir, 'x.db')).unsavedChanges).toBe(false); expect(AB.readLog(db).length).toBe(2);
  });
  it('a failing backup is logged, never throws, and flags the problem', () => {
    const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations'));
    const blocker = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bk-')), 'afile'); fs.writeFileSync(blocker, 'x');   // a file where a folder is expected
    AB.setCfg(db, { folder: path.join(blocker, 'sub') }, '/tmp/x.db');
    const r = AB.smartBackup(db, '/tmp/x.db', 'manual', { force: true }); expect(r.error).toBeTruthy(); expect(AB.health(db, '/tmp/x.db').lastError).toBeTruthy();
  });
});
