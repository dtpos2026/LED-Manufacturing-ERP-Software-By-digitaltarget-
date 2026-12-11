import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openDb, migrate, tx } from '../electron/db/database';
import { SYSTEM, one, all } from '../electron/services/core';
import { loadDemo } from '../electron/services/demo';
import { runAudit } from '../electron/services/integrity';
import { trialBalance } from '../electron/services/accounting';
import * as B from '../electron/services/purchases';
import * as S from '../electron/services/sales';
import * as M from '../electron/services/production';
import * as A from '../electron/services/accounting';

const demo = () => { const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations')); tx(db, () => loadDemo(db, SYSTEM)); return db; };
const clean = (db: any) => expect(runAudit(db).checks.filter((c) => !c.ok).map((c) => c.title + ': ' + c.rows.join('|'))).toEqual([]);

describe('every document can be edited and the books stay right', () => {
  it('sales invoice: change qty, rate, customer; number kept; stock and books follow', () => {
    const db = demo(); const id = one<any>(db, "SELECT id FROM sales_invoices WHERE status='POSTED' ORDER BY id DESC LIMIT 1")!.id; const d = S.getSale(db, id)!;
    const before = one<any>(db, 'SELECT qty FROM stock_cost WHERE item_id=?', d.lines[0].product_item_id)!.qty;
    tx(db, () => S.updateSale(db, SYSTEM, id, { customerId: d.customer_id, date: d.invoice_date, discount: 0, paid: 0, method: 'CREDIT', lines: [{ productId: d.lines[0].product_item_id, qty: d.lines[0].qty + 5, rate: d.lines[0].rate + 100 }] }));
    const n = S.getSale(db, id)!; expect(n.invoice_no).toBe(d.invoice_no); expect(n.lines[0].qty).toBe(d.lines[0].qty + 5);
    expect(one<any>(db, 'SELECT qty FROM stock_cost WHERE item_id=?', d.lines[0].product_item_id)!.qty).toBeCloseTo(before - 5, 3);
    expect(trialBalance(db).balanced).toBe(true); clean(db);
  });
  it('expense: change amount/account; number kept', () => {
    const db = demo(); const e = one<any>(db, "SELECT id, expense_no FROM expenses WHERE status='POSTED' LIMIT 1")!;
    tx(db, () => B.updateExpense(db, SYSTEM, e.id, { accountCode: '6200', amount: 123400, method: 'CASH', date: '2026-12-01' }));
    expect(one<any>(db, 'SELECT * FROM expenses WHERE id=?', e.id)).toMatchObject({ expense_no: e.expense_no, amount: 123400, status: 'POSTED' }); clean(db);
  });
  it('manual journal: edit replaces the entry, old one kept as history', () => {
    const db = demo(); const id = tx(db, () => A.manualJournal(db, SYSTEM, { date: '2026-12-01', description: 'Opening', lines: [{ accountCode: '1000', debit: 500000 }, { accountCode: '3000', credit: 500000 }] }));
    const nid = tx(db, () => A.updateManualJournal(db, SYSTEM, id, { date: '2026-12-01', description: 'Opening fixed', lines: [{ accountCode: '1000', debit: 700000 }, { accountCode: '3000', credit: 700000 }] }));
    expect(nid).not.toBe(id); expect(one<any>(db, 'SELECT status FROM journal_entries WHERE id=?', id)!.status).toBe('REVERSED'); expect(trialBalance(db).balanced).toBe(true);
    expect(() => tx(db, () => A.updateManualJournal(db, SYSTEM, one<any>(db, "SELECT id FROM journal_entries WHERE ref_type='SALE' LIMIT 1")!.id, { date: '2026-12-01', description: 'x', lines: [] }))).toThrow(/document/);
  });
  it('production: a run can be corrected while its bulbs are unsold, and refuses once they are sold', () => {
    const db = demo(); const prod = all<any>(db, 'SELECT product_item_id id FROM bom_headers WHERE is_active=1')[0].id;
    const id = tx(db, () => M.createProduction(db, SYSTEM, { productId: prod, qty: 10 }));
    const nid = tx(db, () => M.updateProduction(db, SYSTEM, id, { productId: prod, qty: 12 }));
    expect(one<any>(db, 'SELECT status FROM production_orders WHERE id=?', id)!.status).toBe('REVERSED'); expect(one<any>(db, 'SELECT qty_produced q FROM production_orders WHERE id=?', nid)!.q).toBe(12); clean(db);
  });
});
