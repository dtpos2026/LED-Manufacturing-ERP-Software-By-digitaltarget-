import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openDb, migrate, tx } from '../electron/db/database';
import { SYSTEM, one, stockOut, warehouseId, postJournal } from '../electron/services/core';
import * as B from '../electron/services/purchases';
import * as MT from '../electron/services/maintenance';
import { saveParty } from '../electron/services/parties';
import { runAudit } from '../electron/services/integrity';
import { trialBalance } from '../electron/services/accounting';

const setup = () => {
  const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations'));
  const sup = saveParty(db, SYSTEM, 'SUPPLIER', { name: 'Sup' }) as number, sup2 = saveParty(db, SYSTEM, 'SUPPLIER', { name: 'Sup2' }) as number;
  db.exec("INSERT INTO items(id,sku,name,item_type) VALUES (1,'CHIP','Chip','RAW')");
  return { db, sup, sup2 };
};
const stock = (db: any) => one<{ q: number }>(db, 'SELECT COALESCE(SUM(qty_in-qty_out),0) q FROM stock_transactions WHERE item_id=1')!.q;
const inv = (db: any, id: number) => one<any>(db, 'SELECT * FROM purchase_invoices WHERE id=?', id);
const mkp = (sup: number, qty: number, rate: number, extra: any = {}) => ({ supplierId: sup, date: '2026-12-01', lines: [{ itemId: 1, qty, rate }], ...extra });

describe('purchase edit', () => {
  it('fixes qty/rate, keeps the number, corrects stock and books', () => {
    const { db, sup } = setup(); const id = tx(db, () => B.createPurchase(db, SYSTEM, mkp(sup, 10, 1000)));
    const no = inv(db, id).invoice_no;
    tx(db, () => B.updatePurchase(db, SYSTEM, id, mkp(sup, 6, 1500)));
    expect(inv(db, id)).toMatchObject({ invoice_no: no, total: 9000, status: 'POSTED', payment_status: 'UNPAID' });
    expect(stock(db)).toBe(6); expect(trialBalance(db).balanced).toBe(true);
    expect(B.getPurchase(db, id)!.lines).toHaveLength(1);
  });
  it('keeps payments made later and refuses a total lower than what is already paid', () => {
    const { db, sup } = setup(); const id = tx(db, () => B.createPurchase(db, SYSTEM, mkp(sup, 10, 1000)));
    tx(db, () => B.paySupplier(db, SYSTEM, { partyId: sup, amount: 4000, invoiceId: id }));
    expect(inv(db, id)).toMatchObject({ paid_amount: 4000, payment_status: 'PARTIAL' });
    tx(db, () => B.updatePurchase(db, SYSTEM, id, mkp(sup, 5, 1000)));        // total 5000, 4000 paid later stays
    expect(inv(db, id)).toMatchObject({ total: 5000, paid_amount: 4000, payment_status: 'PARTIAL' });
    expect(() => tx(db, () => B.updatePurchase(db, SYSTEM, id, mkp(sup, 3, 1000)))).toThrow(/already made/);
    expect(inv(db, id).total).toBe(5000);                                      // failed edit rolled back
    expect(trialBalance(db).balanced).toBe(true);
  });
  it('can change the supplier; an edited purchase is kept as history (reverse, not delete)', () => {
    const { db, sup, sup2 } = setup();
    const id = tx(db, () => B.createPurchase(db, SYSTEM, mkp(sup, 10, 1000)));
    tx(db, () => B.updatePurchase(db, SYSTEM, id, mkp(sup2, 8, 1000)));
    expect(inv(db, id).supplier_id).toBe(sup2);
    expect(() => tx(db, () => MT.deleteDoc(db, SYSTEM, 'purchase', id))).toThrow(/edited/);
    tx(db, () => B.reversePurchase(db, SYSTEM, id, 'wrong supplier')); expect(stock(db)).toBe(0); expect(trialBalance(db).balanced).toBe(true);
  });
  it('a reversed invoice cannot be edited', () => {
    const { db, sup } = setup(); const id = tx(db, () => B.createPurchase(db, SYSTEM, mkp(sup, 1, 100)));
    tx(db, () => B.reversePurchase(db, SYSTEM, id, 'oops'));
    expect(() => tx(db, () => B.updatePurchase(db, SYSTEM, id, mkp(sup, 2, 100)))).toThrow(/posted/);
  });
  it('a payment voucher can be edited: amount, invoice link and books follow; delete leaves no trace', () => {
    const { db, sup } = setup(); const a = tx(db, () => B.createPurchase(db, SYSTEM, mkp(sup, 10, 1000))), b = tx(db, () => B.createPurchase(db, SYSTEM, mkp(sup, 5, 1000)));
    const pid = tx(db, () => B.paySupplier(db, SYSTEM, { partyId: sup, amount: 3000, invoiceId: a }));
    tx(db, () => B.updateVoucher(db, SYSTEM, 'PAYMENT', pid, { partyId: sup, amount: 5000, invoiceId: b }));
    expect(inv(db, a)).toMatchObject({ paid_amount: 0, payment_status: 'UNPAID' }); expect(inv(db, b)).toMatchObject({ paid_amount: 5000, payment_status: 'PAID' });
    expect(one<any>(db, 'SELECT * FROM payments WHERE id=?', pid)).toMatchObject({ amount: 5000, purchase_invoice_id: b, status: 'POSTED' });
    expect(() => tx(db, () => B.updateVoucher(db, SYSTEM, 'PAYMENT', pid, { partyId: sup, amount: 9000, invoiceId: b }))).toThrow(/exceeds/);
    expect(trialBalance(db).balanced).toBe(true);
    const j = one<{ n: number }>(db, 'SELECT COUNT(*) n FROM journal_entries')!.n;
    tx(db, () => MT.deleteDoc(db, SYSTEM, 'payment', pid));
    expect(inv(db, b).paid_amount).toBe(0); expect(one<{ n: number }>(db, 'SELECT COUNT(*) n FROM journal_entries')!.n).toBe(j - 3); expect(trialBalance(db).balanced).toBe(true);
  });
  it('opening balance can be added to a bank account that is already in use', () => {
    const { db, sup } = setup(); const bank = tx(db, () => B.saveBankAccount(db, SYSTEM, { name: 'HBL Main' }));
    const pid = tx(db, () => B.createPurchase(db, SYSTEM, mkp(sup, 10, 1000)));
    tx(db, () => B.paySupplier(db, SYSTEM, { partyId: sup, invoiceId: pid, amount: 4000, method: 'BANK', bankAccountId: bank }));
    expect(B.listBankAccounts(db).find((b: any) => b.id === bank)!.balance).toBe(-4000);          // paid from an account with no opening yet
    tx(db, () => B.updateBankAccount(db, SYSTEM, bank, { name: 'HBL Main', accountNo: '1234', openingBalance: 500000, openingDate: '2026-12-01' }));
    expect(B.listBankAccounts(db).find((b: any) => b.id === bank)!).toMatchObject({ balance: 496000, opening_balance: 500000, account_no: '1234' });
    tx(db, () => B.updateBankAccount(db, SYSTEM, bank, { name: 'HBL Main', openingBalance: 450000, openingDate: '2026-12-01' }));      // correct it again
    expect(B.listBankAccounts(db).find((b: any) => b.id === bank)!.balance).toBe(446000);
    expect(() => tx(db, () => B.updateBankAccount(db, SYSTEM, bank, { name: 'HBL Main', openingBalance: -1 }))).toThrow(/negative/);
    expect(trialBalance(db).balanced).toBe(true); expect(runAudit(db).failed).toBe(0);
  });
});

describe('purchase edit after the material was used', () => {
  const useStock = (db: any, qty: number) => { // simulate production consuming raw stock at the average cost
    const c = stockOut(db, { date: '2026-12-02', wh: warehouseId(db, 'ASSEMBLY'), item: 1, qty, refType: 'PRODUCTION_CONSUME', refId: 99 });
    postJournal(db, SYSTEM, { date: '2026-12-02', description: 'use', lines: [{ account: '5300', debit: Math.round(qty * c) }, { account: '1200', credit: Math.round(qty * c) }] });
  };
  it('a price correction works even when part of the stock is already used, and the audit stays green', () => {
    const { db, sup } = setup(); const id = tx(db, () => B.createPurchase(db, SYSTEM, mkp(sup, 10, 1000, { paid: 10000, method: 'CASH' })));
    tx(db, () => useStock(db, 8));
    tx(db, () => B.updatePurchase(db, SYSTEM, id, mkp(sup, 10, 1200, { paid: 10000, method: 'CASH' })));
    expect(inv(db, id).total).toBe(12000); expect(stock(db)).toBe(2);
    expect(trialBalance(db).balanced).toBe(true);
    const bad = runAudit(db).checks.filter((c: any) => !c.ok); expect(bad.map((c: any) => c.id + ':' + c.rows.join('|'))).toEqual([]);
  });
  it('lowering the quantity below what was used gives a clear message and changes nothing', () => {
    const { db, sup } = setup(); const id = tx(db, () => B.createPurchase(db, SYSTEM, mkp(sup, 10, 1000)));
    tx(db, () => useStock(db, 8));
    expect(() => tx(db, () => B.updatePurchase(db, SYSTEM, id, mkp(sup, 5, 1000)))).toThrow(/already been used/);
    expect(inv(db, id).total).toBe(10000); expect(stock(db)).toBe(2);
  });
  it('a fully paid invoice can be edited and stays consistent', () => {
    const { db, sup } = setup(); const id = tx(db, () => B.createPurchase(db, SYSTEM, mkp(sup, 10, 1000, { paid: 10000, method: 'CASH' })));
    tx(db, () => B.updatePurchase(db, SYSTEM, id, mkp(sup, 12, 1000, { paid: 12000, method: 'CASH' })));
    expect(inv(db, id)).toMatchObject({ total: 12000, payment_status: 'PAID' }); expect(stock(db)).toBe(12);
    expect(runAudit(db).failed).toBe(0);
  });
});
