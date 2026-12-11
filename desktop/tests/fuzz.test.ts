import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openDb, migrate, tx } from '../electron/db/database';
import { SYSTEM, one, all } from '../electron/services/core';
import { loadDemo } from '../electron/services/demo';
import { runAudit } from '../electron/services/integrity';
import * as B from '../electron/services/purchases';
import * as S from '../electron/services/sales';
import * as M from '../electron/services/production';
import * as A from '../electron/services/accounting';
import * as MT from '../electron/services/maintenance';

/** Thousands of random business actions (including edits, reversals and deletes); after EVERY action the whole-software audit must stay clean. */
describe('random operations never break the books', () => {
  const SEEDS = Array.from({ length: Number(process.env.FUZZ_SEEDS ?? 8) }, (_, i) => i + 1), STEPS = Number(process.env.FUZZ_STEPS ?? 150);
  for (const seed of SEEDS) it(`seed ${seed}`, () => {
    let x = seed * 7919; const rnd = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)], int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
    const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations')); tx(db, () => loadDemo(db, SYSTEM));
    const sups = all<any>(db, 'SELECT id FROM suppliers').map((r) => r.id), custs = all<any>(db, 'SELECT id FROM customers').map((r) => r.id);
    const raws = all<any>(db, "SELECT id FROM items WHERE item_type='RAW'").map((r) => r.id), prods = all<any>(db, 'SELECT product_item_id id FROM bom_headers WHERE is_active=1').map((r) => r.id);
    const ids = (sql: string) => all<any>(db, sql).map((r) => r.id);
    const ops: [string, () => void][] = [
      ['purchase', () => B.createPurchase(db, SYSTEM, { supplierId: pick(sups), freight: int(0, 5000), paid: 0, lines: Array.from({ length: int(1, 3) }, () => ({ itemId: pick(raws), qty: int(1, 500) / pick([1, 4]), rate: int(10, 20000) })) })],
      ['pay', () => { const i = one<any>(db, "SELECT id, supplier_id, total-paid_amount due FROM purchase_invoices WHERE status='POSTED' AND total>paid_amount ORDER BY RANDOM() LIMIT 1"); if (i) B.paySupplier(db, SYSTEM, { partyId: i.supplier_id, invoiceId: i.id, amount: Math.max(1, Math.floor(i.due * (0.2 + rnd() * 0.8))) }); }],
      ['editPay', () => { const v = one<any>(db, "SELECT * FROM payments WHERE status='POSTED' ORDER BY RANDOM() LIMIT 1"); if (v) B.updateVoucher(db, SYSTEM, 'PAYMENT', v.id, { partyId: v.supplier_id, invoiceId: v.purchase_invoice_id, amount: Math.max(1, Math.floor(v.amount * (0.3 + rnd()))), date: v.voucher_date }); }],
      ['editPurchase', () => { const p = one<any>(db, "SELECT id FROM purchase_invoices WHERE status='POSTED' ORDER BY RANDOM() LIMIT 1"); if (!p) return; const d = B.getPurchase(db, p.id)!; B.updatePurchase(db, SYSTEM, p.id, { supplierId: d.supplier_id, date: d.invoice_date, freight: int(0, 3000), paid: 0, lines: d.lines.map((l: any) => ({ itemId: l.item_id, qty: l.qty + int(0, 20), rate: Math.max(1, l.rate + int(-5, 500)) })) }); }],
      ['reversePurchase', () => { const i = ids("SELECT id FROM purchase_invoices WHERE status='POSTED' AND NOT EXISTS (SELECT 1 FROM payments WHERE purchase_invoice_id=purchase_invoices.id AND status='POSTED') ORDER BY RANDOM() LIMIT 1")[0]; if (i) B.reversePurchase(db, SYSTEM, i, 'fuzz'); }],
      ['deletePurchase', () => { const i = ids('SELECT id FROM purchase_invoices ORDER BY RANDOM() LIMIT 1')[0]; if (i) MT.deleteDoc(db, SYSTEM, 'purchase', i); }],
      ['deletePayment', () => { const i = ids('SELECT id FROM payments ORDER BY RANDOM() LIMIT 1')[0]; if (i) MT.deleteDoc(db, SYSTEM, 'payment', i); }],
      ['production', () => M.createProduction(db, SYSTEM, { productId: pick(prods), qty: int(1, 60), freight: int(0, 500), other: int(0, 300) })],
      ['editProduction', () => { const o = one<any>(db, "SELECT id, product_item_id p FROM production_orders WHERE status='COMPLETED' ORDER BY RANDOM() LIMIT 1"); if (o) M.updateProduction(db, SYSTEM, o.id, { productId: o.p, qty: int(1, 60), freight: int(0, 300), other: 0 }); }],
      ['reverseProduction', () => { const i = ids("SELECT id FROM production_orders WHERE status='COMPLETED' ORDER BY RANDOM() LIMIT 1")[0]; if (i) M.reverseProduction(db, SYSTEM, i, 'fuzz'); }],
      ['deleteProduction', () => { const i = ids('SELECT id FROM production_orders ORDER BY RANDOM() LIMIT 1')[0]; if (i) MT.deleteDoc(db, SYSTEM, 'production', i); }],
      ['sale', () => { const p = one<any>(db, "SELECT item_id id FROM stock_cost c JOIN warehouses w ON w.id=c.warehouse_id WHERE w.code='TRADE' AND qty>=1 ORDER BY RANDOM() LIMIT 1"); if (!p) return; const q = one<any>(db, "SELECT qty FROM stock_cost c JOIN warehouses w ON w.id=c.warehouse_id WHERE w.code='TRADE' AND item_id=?", p.id).qty; S.createSale(db, SYSTEM, { customerId: pick(custs), discount: 0, lines: [{ productId: p.id, qty: Math.max(1, Math.floor(q * rnd())), rate: int(100, 90000) }] }); }],
      ['editSale', () => { const i = one<any>(db, "SELECT id FROM sales_invoices WHERE status='POSTED' ORDER BY RANDOM() LIMIT 1"); if (!i) return; const d = S.getSale(db, i.id)!; const f = int(0, 1) ? 1 : 0.5; S.updateSale(db, SYSTEM, i.id, { customerId: pick(custs), date: d.invoice_date, discount: 0, paid: 0, method: 'CREDIT', lines: d.lines.map((l: any) => ({ productId: l.product_item_id, qty: Math.max(1, Math.floor(l.qty * f)), rate: Math.round(l.rate * pick([1, 1.1, 0.9])), discount: 0 })) }); }],
      ['expense', () => B.createExpense(db, SYSTEM, { accountCode: pick(['6100', '6200', '6300']), amount: int(100, 90000), method: 'CASH' })],
      ['editExpense', () => { const e = one<any>(db, "SELECT e.id, a.code FROM expenses e JOIN accounts a ON a.id=e.account_id WHERE e.status='POSTED' ORDER BY RANDOM() LIMIT 1"); if (e) B.updateExpense(db, SYSTEM, e.id, { accountCode: pick(['6100', '6200', '6300']), amount: int(100, 90000), method: pick(['CASH', 'BANK']) }); }],
      ['journal', () => { const a = int(100, 50000); A.manualJournal(db, SYSTEM, { date: '2026-12-01', description: 'fz', lines: [{ accountCode: '1000', debit: a }, { accountCode: '3000', credit: a }] }); }],
      ['editJournal', () => { const e = one<any>(db, "SELECT id FROM journal_entries WHERE ref_type='MANUAL' AND status='POSTED' ORDER BY RANDOM() LIMIT 1"); if (e) { const a = int(100, 50000); A.updateManualJournal(db, SYSTEM, e.id, { date: '2026-12-02', description: 'fz2', lines: [{ accountCode: '1000', debit: a }, { accountCode: '3100', credit: a }] }); } }],
      ['reverseSale', () => { const i = ids("SELECT id FROM sales_invoices WHERE status='POSTED' ORDER BY RANDOM() LIMIT 1")[0]; if (i) S.reverseSale(db, SYSTEM, i, 'fuzz'); }],
      ['deleteSale', () => { const i = ids('SELECT id FROM sales_invoices ORDER BY RANDOM() LIMIT 1')[0]; if (i) MT.deleteDoc(db, SYSTEM, 'sale', i); }],
    ];
    let done = 0; const log: string[] = [];
    for (let n = 0; n < STEPS; n++) {
      const [name, fn] = pick(ops);
      try { tx(db, fn); done++; } catch (e: any) { if (!/INSUFFICIENT|already|Reverse|linked|exceeds|ALREADY|cannot|stock|returns|receipts|Delete that|Insufficient|HAS_/i.test(String(e.message))) throw new Error(`${name}: ${e.message}`); continue; }   // refusals (not enough stock etc.) are fine, silent corruption is not
      log.push(name); const bad = runAudit(db).checks.filter((c) => !c.ok);
      if (bad.length && process.env.DBG) {
        const led = (sql: string, ...p: any[]) => one<any>(db, sql, ...p).v ?? 0;
        for (const d of all<any>(db, 'SELECT id, invoice_no no, status FROM purchase_invoices')) {
          const j = led("SELECT SUM(l.debit-l.credit) v FROM journal_entry_lines l JOIN journal_entries e ON e.id=l.entry_id JOIN accounts a ON a.id=l.account_id WHERE a.code='1200' AND e.ref_type='PURCHASE' AND e.ref_id=?", d.id);
          const l = led("SELECT ROUND(SUM((qty_in-qty_out)*unit_cost)) v FROM stock_transactions WHERE (ref_type='PURCHASE' AND ref_id=?) OR (ref_type='REVERSAL' AND ref_id=? AND note=?)", d.id, d.id, 'Reversal of ' + d.no);
          if (Math.abs(j - l) > 5) console.log('PURCH MISMATCH', d.no, d.status, 'journal', j, 'ledger', l);
        }
        for (const d of all<any>(db, 'SELECT id, order_no no, status FROM production_orders')) {
          const j = led("SELECT SUM(l.debit-l.credit) v FROM journal_entry_lines l JOIN journal_entries e ON e.id=l.entry_id JOIN accounts a ON a.id=l.account_id WHERE a.code='1200' AND e.ref_type='PRODUCTION' AND e.ref_id=?", d.id);
          const l = led("SELECT ROUND(SUM((qty_in-qty_out)*unit_cost)) v FROM stock_transactions t JOIN warehouses w ON w.id=t.warehouse_id WHERE w.code='ASSEMBLY' AND ((ref_type='PRODUCTION_CONSUME' AND ref_id=?) OR (ref_type='REVERSAL' AND ref_id=? AND note=?))", d.id, d.id, 'Reversal of ' + d.no);
          if (Math.abs(j - l) > 5) console.log('PROD MISMATCH', d.no, d.status, 'journal', j, 'ledger', l);
        }
        console.log('OPS', log.slice(-8).join(' > '));
      }
      if (bad.length) throw new Error(`After step ${n} (${name}) [${log.slice(-6).join(' > ')}]: ${bad.map((c) => c.title + ': ' + c.rows.slice(0, 2).join(' | ')).join(' || ')}`);
    }
    if (process.env.FUZZ_TALLY) { const t: Record<string, number> = {}; log.forEach((l) => (t[l] = (t[l] ?? 0) + 1)); console.log('TALLY', seed, JSON.stringify(t)); }
    expect(done).toBeGreaterThan(30);
  });
});
