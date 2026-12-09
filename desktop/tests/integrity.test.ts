import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openDb, migrate, tx } from '../electron/db/database';
import { SYSTEM, one, all, postJournal } from '../electron/services/core';
import { loadDemo } from '../electron/services/demo';
import { runAudit, repairAll, adjustInventoryToStock } from '../electron/services/integrity';
import * as B from '../electron/services/purchases';
import * as MT from '../electron/services/maintenance';
import * as S from '../electron/services/sales';
import * as M from '../electron/services/production';

const demo = () => { const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations')); tx(db, () => loadDemo(db, SYSTEM)); return db; };
const bad = (db: any) => runAudit(db).checks.filter((c) => !c.ok).map((c) => `${c.title}: ${c.rows.join(' | ')}`);

describe('whole-software audit', () => {
  it('a fresh demo company passes every check', () => { expect(bad(demo())).toEqual([]); });
  it('still passes after edits, payments, reversals and deletes', () => {
    const db = demo();
    const sup = one<{ id: number }>(db, 'SELECT id FROM suppliers LIMIT 1')!.id, item = one<{ id: number }>(db, "SELECT id FROM items WHERE item_type='RAW' LIMIT 1")!.id;
    const pid = tx(db, () => B.createPurchase(db, SYSTEM, { supplierId: sup, freight: 500, lines: [{ itemId: item, qty: 10, rate: 1000 }] }));
    const p = B.getPurchase(db, pid)!;
    tx(db, () => B.updatePurchase(db, SYSTEM, pid, { supplierId: sup, date: p.invoice_date, freight: 300, paid: 0, method: 'CREDIT', lines: [{ itemId: item, qty: 12, rate: 900 }] }));
    const pay = tx(db, () => B.paySupplier(db, SYSTEM, { partyId: p.supplier_id, amount: 1000, invoiceId: pid }));
    tx(db, () => B.updateVoucher(db, SYSTEM, 'PAYMENT', pay, { partyId: p.supplier_id, amount: 2500, invoiceId: pid }));
    expect(bad(db)).toEqual([]);
    tx(db, () => MT.deleteDoc(db, SYSTEM, 'payment', pay));
    expect(bad(db)).toEqual([]);
  });
  it('detects tampering and repairs the safe ones', () => {
    const db = demo();
    db.exec("UPDATE stock_cost SET qty = qty + 5 WHERE rowid = (SELECT MIN(rowid) FROM stock_cost)");
    db.exec("UPDATE sales_invoices SET payment_status='PAID' WHERE id = (SELECT id FROM sales_invoices WHERE payment_status='UNPAID' LIMIT 1)");
    const r = runAudit(db); expect(r.failed).toBeGreaterThanOrEqual(2);
    const fixed = repairAll(db, SYSTEM); expect(fixed.stock).toBe(1); expect(fixed.status).toBeGreaterThanOrEqual(1);
    expect(bad(db)).toEqual([]);
    expect(all(db, 'SELECT 1 FROM stock_cost').length).toBeGreaterThan(0);
  });
  it('a wrong average cost is detected and rebuilt from the ledger', () => {
    const db = demo();
    db.exec("UPDATE stock_cost SET avg_cost = avg_cost * 0.5 WHERE warehouse_id = (SELECT id FROM warehouses WHERE code='ASSEMBLY') AND qty > 0");
    const names = runAudit(db).checks.filter((c) => !c.ok).map((c) => c.id); expect(names).toContain('cost-drift');
    expect(repairAll(db, SYSTEM).cost).toBeGreaterThan(0);
    expect(bad(db)).toEqual([]);
  });
  it('an old wrong entry in the books is shown and cleared by one visible adjusting entry', () => {
    const db = demo();
    tx(db, () => postJournal(db, SYSTEM, { date: '2026-01-01', description: 'old wrong entry', refType: 'MANUAL', lines: [{ account: '1200', debit: 28073077 }, { account: '3200', credit: 28073077 }] }));
    expect(runAudit(db).checks.find((c) => c.id === 'inventory-value')!.ok).toBe(false);
    expect(adjustInventoryToStock(db, SYSTEM, 'test').posted).toBe(1);
    expect(bad(db)).toEqual([]);
  });
  it('deleting an already reversed purchase / sale / production run leaves no stock behind', () => {
    const db = demo(); const stockSum = () => one<{ v: number }>(db, 'SELECT ROUND(SUM(qty_in-qty_out),3) v FROM stock_transactions')!.v;
    const sup = one<{ id: number }>(db, 'SELECT id FROM suppliers LIMIT 1')!.id, item = one<{ id: number }>(db, "SELECT id FROM items WHERE item_type='RAW' LIMIT 1")!.id;
    const before = stockSum();
    const pid = tx(db, () => B.createPurchase(db, SYSTEM, { supplierId: sup, lines: [{ itemId: item, qty: 7, rate: 100 }] }));
    tx(db, () => B.reversePurchase(db, SYSTEM, pid, 'oops')); tx(db, () => MT.deleteDoc(db, SYSTEM, 'purchase', pid));
    expect(stockSum()).toBe(before); expect(bad(db)).toEqual([]);
    const sid = one<{ id: number }>(db, "SELECT id FROM sales_invoices WHERE status='POSTED' ORDER BY id DESC LIMIT 1")!.id;
    tx(db, () => S.reverseSale(db, SYSTEM, sid, 'oops')); tx(db, () => MT.deleteDoc(db, SYSTEM, 'sale', sid));
    const oid = one<{ id: number }>(db, "SELECT id FROM production_orders WHERE status='COMPLETED' ORDER BY id DESC LIMIT 1")!.id;
    tx(db, () => M.reverseProduction(db, SYSTEM, oid, 'oops')); tx(db, () => MT.deleteDoc(db, SYSTEM, 'production', oid));
    expect(bad(db)).toEqual([]);
  });
  it("the customer's case: a leftover reversal row of a deleted purchase is found and removed", () => {
    const db = demo(); const sup = one<{ id: number }>(db, 'SELECT id FROM suppliers LIMIT 1')!.id, item = one<{ id: number }>(db, "SELECT id FROM items WHERE item_type='RAW' LIMIT 1")!.id;
    const pid = tx(db, () => B.createPurchase(db, SYSTEM, { supplierId: sup, lines: [{ itemId: item, qty: 7, rate: 100 }] }));
    tx(db, () => B.reversePurchase(db, SYSTEM, pid, 'oops'));
    // old software deleted the invoice but forgot its reversal rows:
    db.exec('PRAGMA foreign_keys=OFF'); const trig = all<any>(db, "SELECT name, sql FROM sqlite_master WHERE type='trigger'"); for (const t of trig) db.exec(`DROP TRIGGER ${t.name}`);
    db.exec(`DELETE FROM stock_transactions WHERE ref_type='PURCHASE' AND ref_id=${pid}; UPDATE journal_entries SET reversal_of=NULL; DELETE FROM journal_entry_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE ref_type='PURCHASE' AND ref_id=${pid}); DELETE FROM journal_entries WHERE ref_type='PURCHASE' AND ref_id=${pid}; DELETE FROM purchase_items WHERE invoice_id=${pid}; DELETE FROM purchase_invoices WHERE id=${pid}`);
    for (const t of trig) db.exec(t.sql);
    const found = runAudit(db).checks.find((c) => c.id === 'orphan-reversals')!; expect(found.ok).toBe(false);
    expect(repairAll(db, SYSTEM).orphans).toBe(1); expect(bad(db)).toEqual([]);
  });
});
