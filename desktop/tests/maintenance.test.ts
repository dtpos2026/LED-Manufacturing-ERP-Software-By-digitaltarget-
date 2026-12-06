import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openDb, migrate, tx } from '../electron/db/database';
import { SYSTEM, one } from '../electron/services/core';
import { loadDemo } from '../electron/services/demo';
import * as MT from '../electron/services/maintenance';
import { trialBalance } from '../electron/services/accounting';

const mk = () => { const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations')); return db; };
const cnt = (db: any, t: string) => one<{ n: number }>(db, `SELECT COUNT(*) n FROM ${t}`)!.n;
const demo = () => { const db = mk(); tx(db, () => loadDemo(db, SYSTEM)); return db; };
const today = () => new Date().toISOString().slice(0, 10);

describe('demo data', () => {
  it('loads a balanced sample company, only into an empty database', () => {
    const db = demo(); expect(cnt(db, 'sales_invoices')).toBe(8); expect(cnt(db, 'production_orders')).toBe(12); expect(trialBalance(db).balanced).toBe(true);
    expect(() => tx(db, () => loadDemo(db, SYSTEM))).toThrow(/empty/);
  });
});
describe('closings', () => {
  it('daily / weekly / monthly snapshots are stored and survive a full reset', () => {
    const db = demo(); const t = today();
    const [ws, we] = MT.rangeFor('WEEKLY', t); expect(new Date(ws + 'T00:00:00Z').getUTCDay()).toBe(1); expect(we > ws).toBe(true);
    tx(db, () => MT.closePeriod(db, SYSTEM, 'DAILY', t)); tx(db, () => MT.closePeriod(db, SYSTEM, 'DAILY', t));   // closing twice updates, never duplicates
    expect(MT.listClosings(db, 'DAILY')).toHaveLength(1); const c = MT.listClosings(db, 'DAILY')[0]; expect(c.snapshot.sales).toBeGreaterThan(0);
    expect(MT.periodFigures(db, t, t).sales).toBe(c.snapshot.sales);
    expect(() => MT.closePeriod(db, SYSTEM, 'MONTHLY', '2999-01-15')).toThrow(/not ended/);
    tx(db, () => MT.wipe(db, SYSTEM, 'everything')); expect(MT.listClosings(db)).toHaveLength(1); expect(MT.listClosings(db)[0].snapshot.sales).toBeGreaterThan(0);
  });
});
describe('reset', () => {
  it('clear sales keeps purchases, production and masters; books stay balanced; stock returns', () => {
    const db = demo(); const before = one<{ q: number }>(db, 'SELECT SUM(qty) q FROM stock_cost')!.q;
    tx(db, () => MT.wipe(db, SYSTEM, 'sales'));
    expect(cnt(db, 'sales_invoices')).toBe(0); expect(cnt(db, 'purchase_invoices')).toBe(2); expect(cnt(db, 'production_orders')).toBe(12); expect(cnt(db, 'items')).toBeGreaterThan(5);
    expect(trialBalance(db).balanced).toBe(true); expect(one<{ q: number }>(db, 'SELECT SUM(qty) q FROM stock_cost')!.q).toBeGreaterThan(before);
    expect(one(db, "SELECT 1 FROM sequences WHERE name='sale' AND next_no=1")).toBeTruthy();
    expect(one(db, "SELECT 1 FROM stock_transactions WHERE ref_type='SALE'")).toBeUndefined();
  });
  it('clear transactions keeps masters, zero stock and books', () => {
    const db = demo(); tx(db, () => MT.wipe(db, SYSTEM, 'transactions'));
    expect(cnt(db, 'journal_entries')).toBe(0); expect(cnt(db, 'stock_transactions')).toBe(0); expect(cnt(db, 'items')).toBeGreaterThan(5); expect(cnt(db, 'customers')).toBe(4);
  });
  it('everything leaves users, company and chart of accounts; the immutability triggers are restored; demo can load again', () => {
    const db = demo(); db.prepare("INSERT INTO users(username,full_name,password_hash,role_id) VALUES ('o','O','x',1)").run();
    tx(db, () => MT.wipe(db, SYSTEM, 'everything'));
    expect(cnt(db, 'items') + cnt(db, 'customers') + cnt(db, 'suppliers') + cnt(db, 'journal_entries')).toBe(0); expect(cnt(db, 'users')).toBe(1); expect(cnt(db, 'accounts')).toBeGreaterThan(15); expect(cnt(db, 'warehouses')).toBe(3);
    expect(() => db.prepare('DELETE FROM stock_transactions').run()).not.toThrow();   // empty table: nothing to protect
    tx(db, () => loadDemo(db, SYSTEM)); expect(() => db.prepare('DELETE FROM journal_entries').run()).toThrow();   // protection is back
    expect(trialBalance(db).balanced).toBe(true);
  });
});
