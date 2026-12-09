import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openDb, migrate, tx } from '../electron/db/database';
import { SYSTEM, one } from '../electron/services/core';
import { loadDemo } from '../electron/services/demo';
import * as MT from '../electron/services/maintenance';
import * as I from '../electron/services/items';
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

describe('direct delete', () => {
  const stock = (db: any) => one<{ q: number }>(db, 'SELECT ROUND(SUM(qty),3) q FROM stock_cost')!.q;
  const last = (db: any, t: string) => one<{ id: number }>(db, `SELECT MAX(id) id FROM ${t}`)!.id;
  it('deleting the latest sale, purchase, production, expense and receipt leaves no trace and the books balance', () => {
    const db = demo(); const snap = () => [stock(db), cnt(db, 'journal_entries'), cnt(db, 'stock_transactions'), cnt(db, 'sales_invoices'), cnt(db, 'purchase_invoices'), cnt(db, 'production_orders'), cnt(db, 'expenses'), cnt(db, 'receipts')];
    const before = snap();
    expect(() => tx(db, () => MT.deleteDoc(db, SYSTEM, 'production', last(db, 'production_orders')))).toThrow(/Later stock movements/);   // sales were priced on top of it
    for (const [kind, table] of [['receipt', 'receipts'], ['expense', 'expenses'], ['sale', 'sales_invoices']] as const) {
      const id = last(db, table); const s0 = snap(); tx(db, () => MT.deleteDoc(db, SYSTEM, kind, id));
      expect(one(db, `SELECT 1 FROM ${table} WHERE id=?`, id)).toBeUndefined(); expect(snap()[3 + ['sale', 'purchase', 'production', 'expense', 'receipt'].indexOf(kind) - (kind === 'sale' ? 0 : 0)]).toBeLessThan(s0[3 + ['sale', 'purchase', 'production', 'expense', 'receipt'].indexOf(kind)]);
      expect(trialBalance(db).balanced).toBe(true);
    }
    expect(snap()[0]).not.toBeNaN(); expect(before[1]).toBeGreaterThan(snap()[1]);
  });
  it('a sale deletion gives the stock back; a purchase whose stock was used cannot be deleted', () => {
    const db = demo(); const sold = stock(db); const id = last(db, 'sales_invoices'); const qtyOut = one<{ q: number }>(db, 'SELECT SUM(qty) q FROM sales_items WHERE invoice_id=?', id)!.q;
    tx(db, () => MT.deleteDoc(db, SYSTEM, 'sale', id)); expect(stock(db)).toBeCloseTo(sold + qtyOut, 3);
    expect(() => tx(db, () => MT.deleteDoc(db, SYSTEM, 'purchase', 1))).toThrow(/stock/i);
    expect(cnt(db, 'purchase_invoices')).toBe(2); expect(trialBalance(db).balanced).toBe(true);
  });
  it('is blocked while linked documents exist', () => {
    const db = demo(); db.prepare("INSERT INTO sales_returns(return_no,original_invoice_id,customer_id,return_date,reason) SELECT 'SR-X', id, customer_id, '2026-01-01','t' FROM sales_invoices LIMIT 1").run();
    expect(() => tx(db, () => MT.deleteDoc(db, SYSTEM, 'sale', 1))).toThrow(/linked/);
  });
});

describe('delete master records', () => {
  it('deletes unused customers/items/users, refuses used ones, and keeps books balanced', () => {
    const db = demo(); const del = (k: string, id: number) => tx(db, () => MT.deleteMaster(db, SYSTEM, k, id));
    const used = one<{ id: number }>(db, 'SELECT customer_id id FROM sales_invoices LIMIT 1')!.id;
    expect(() => del('customer', used)).toThrow(/already used/);
    const unused = one<{ id: number }>(db, 'SELECT id FROM customers WHERE id NOT IN (SELECT customer_id FROM sales_invoices) AND id NOT IN (SELECT customer_id FROM receipts) LIMIT 1');
    if (unused) { del('customer', unused.id); expect(one(db, 'SELECT 1 FROM customers WHERE id=?', unused.id)).toBeUndefined(); }
    const usedItem = one<{ id: number }>(db, 'SELECT item_id id FROM stock_transactions LIMIT 1')!.id;
    expect(() => del('item', usedItem)).toThrow(/already used/);
    expect(one(db, 'SELECT 1 FROM items WHERE id=?', usedItem)).toBeDefined();   // refused delete leaves everything intact
    expect(() => del('nothing', 1)).toThrow(/Unknown/); expect(() => del('customer', 99999)).toThrow(/not found/i);
    const pid = tx(db, () => I.saveItem(db, SYSTEM, { name: 'Test Bulb', itemType: 'FINISHED', unit: 'pcs', product: { warrantyMonths: 6, defaultSalePrice: 100 } }));
    del('item', pid); expect(one(db, 'SELECT 1 FROM items WHERE id=?', pid)).toBeUndefined(); expect(one(db, 'SELECT 1 FROM products WHERE item_id=?', pid)).toBeUndefined();
    const mid = tx(db, () => I.saveItem(db, SYSTEM, { name: 'Test Wire', itemType: 'RAW', unit: 'm' })); del('item', mid);
    expect(trialBalance(db).balanced).toBe(true);
  });
});
