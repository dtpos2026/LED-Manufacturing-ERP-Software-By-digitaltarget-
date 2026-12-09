import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openDb, migrate, tx } from '../electron/db/database';
import { SYSTEM, one, all, postJournal } from '../electron/services/core';
import { loadDemo } from '../electron/services/demo';
import { runAudit, repairAll, adjustInventoryToStock } from '../electron/services/integrity';
import * as B from '../electron/services/purchases';
import * as MT from '../electron/services/maintenance';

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
});
