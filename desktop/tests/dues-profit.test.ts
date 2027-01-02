import { describe, it, expect, beforeEach } from 'vitest';
import path from 'node:path';
import { openDb, migrate, type Db } from '../electron/db/database';
import { SYSTEM } from '../electron/services/core';
import { saveParty, listParties } from '../electron/services/parties';
import * as I from '../electron/services/items';
import * as B from '../electron/services/purchases';
import * as S from '../electron/services/sales';
import { createProduction } from '../electron/services/production';
import { profitAndLoss, balanceSheet } from '../electron/services/accounting';
import { runAudit } from '../electron/services/integrity';

let db: Db, cus: number, sup: number, chip: number, bulb: number;
const ALL = ['2026-12-01', '2027-01-02'] as const;
beforeEach(() => {
  db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations'));
  sup = saveParty(db, SYSTEM, 'SUPPLIER', { name: 'Sup' }); cus = saveParty(db, SYSTEM, 'CUSTOMER', { name: 'Customer A' });
  chip = I.saveItem(db, SYSTEM, { name: 'Chip', itemType: 'RAW' }); bulb = I.saveItem(db, SYSTEM, { name: 'Bulb', itemType: 'FINISHED', product: { warrantyMonths: 12 } });
  B.createPurchase(db, SYSTEM, { supplierId: sup, date: '2026-12-01', lines: [{ itemId: chip, qty: 10000, rate: 5000 }] });
  I.saveBom(db, SYSTEM, { productId: bulb, labourCost: 500000, lines: [{ itemId: chip, qty: 1 }] });
  createProduction(db, SYSTEM, { productId: bulb, qty: 10, date: '2026-12-02' });   // labour inside the bulbs: PKR 50,000
});
const sell = (pkr: number, date: string, paid = 0) => S.createSale(db, SYSTEM, { customerId: cus, date, paid: paid * 100, method: paid ? 'CASH' : 'CREDIT', lines: [{ productId: bulb, qty: 1, rate: pkr * 100 }] });
const dues = () => (S.listSales(db) as any[]).map((r) => r.due / 100).reverse();
const owes = () => (listParties(db, 'CUSTOMER') as any[])[0].balance / 100;

describe('outstanding on the invoice list equals the customer balance', () => {
  it("a payment without an invoice lowers the dues on the invoice list exactly as it lowers the customer balance", () => {
    sell(1000, '2026-12-03'); sell(500, '2026-12-05'); sell(2000, '2026-12-06'); expect(dues()).toEqual([1000, 500, 2000]);
    const v = B.receiveFromCustomer(db, SYSTEM, { partyId: cus, amount: 180000, date: '2026-12-10' });
    expect(owes()).toBe(1700); expect(dues()).toEqual([0, 0, 1700]);                                  // oldest first
    expect((S.listSales(db) as any[]).map((r) => r.payment_status)).toEqual(['PARTIAL', 'PAID', 'PAID']);
    expect(S.getSale(db, 3)).toMatchObject({ paid_amount: 0, settled: 30000, due: 170000 });          // what was recorded on the invoice itself is untouched
    B.reverseVoucher(db, SYSTEM, 'RECEIPT', v, 'bounced'); expect(dues()).toEqual([1000, 500, 2000]);
    expect(runAudit(db).failed).toBe(0);
  });
  it('a payment for a chosen invoice stays on it; an advance covers the next invoice', () => {
    sell(100, '2026-12-03'); const b = sell(200, '2026-12-05');
    B.receiveFromCustomer(db, SYSTEM, { partyId: cus, invoiceId: b, amount: 20000 }); expect(dues()).toEqual([100, 0]);
    B.receiveFromCustomer(db, SYSTEM, { partyId: cus, amount: 15000 }); expect(dues()).toEqual([0, 0]); expect(owes()).toBe(-50);
    sell(80, '2026-12-20'); expect(dues()).toEqual([0, 0, 30]); expect(owes()).toBe(30);
  });
  it('an opening balance is settled before invoices, and a return credit goes to its own invoice', () => {
    const c2 = saveParty(db, SYSTEM, 'CUSTOMER', { name: 'Old', openingBalance: 50000 }); cus = c2; sell(1000, '2026-12-03'); const b = sell(400, '2026-12-05');
    const mine = () => (S.listSales(db, undefined, undefined, c2) as any[]).map((r) => r.due / 100).reverse();
    B.receiveFromCustomer(db, SYSTEM, { partyId: c2, amount: 30000 }); expect(mine()).toEqual([1000, 400]);
    B.receiveFromCustomer(db, SYSTEM, { partyId: c2, amount: 20000 }); expect(mine()).toEqual([1000, 400]);
    const r = S.createReturn(db, SYSTEM, { invoiceId: b, reason: 'x', lines: [{ productId: bulb, qty: 1 }] }); S.inspectReturn(db, SYSTEM, r, 'SALEABLE'); S.approveReturn(db, SYSTEM, r, 'CREDIT_NOTE');
    expect(mine()).toEqual([1000, 0]);
  });
  it('supplier payments follow the same rule', () => {
    B.paySupplier(db, SYSTEM, { partyId: sup, amount: 1000000 }); const [p] = B.listPurchases(db) as any[];
    expect(p.due).toBe(p.total - 1000000); expect(p.due).toBe((listParties(db, 'SUPPLIER') as any[])[0].balance);
  });
});

describe('labour inside the bulbs is never shown as profit', () => {
  it("BOM labour with no Labour Expense entered: only the booked freight is charged", () => {
    sell(90000, '2026-12-03'); B.createExpense(db, SYSTEM, { accountCode: '6400', amount: 150000, date: '2026-12-15' });
    const pl = profitAndLoss(db, ...ALL); expect(pl.unrecorded).toBe(5000000); expect(pl.totalExpenses).toBe(150000); expect(pl.netProfit).toBe(pl.grossProfit - 150000);
    const bs = balanceSheet(db, ALL[1]); expect(bs.balanced).toBe(true); expect(bs.currentEarnings).toBe(pl.netProfit);
  });
  it('entering the labour later does not deduct it twice, even in the next month; only the excess is charged', () => {
    sell(90000, '2026-12-03'); const before = profitAndLoss(db, ...ALL).netProfit;
    B.createExpense(db, SYSTEM, { accountCode: '6000', amount: 5000000, date: '2027-01-10' });
    const jan = profitAndLoss(db, '2027-01-01', '2027-01-31'); expect(jan).toMatchObject({ grossExpenses: 5000000, totalExpenses: 0, unrecorded: 0, netProfit: 0 });
    expect(profitAndLoss(db, '2026-12-01', '2027-01-31').netProfit).toBe(before);
    B.createExpense(db, SYSTEM, { accountCode: '6000', amount: 100000, date: '2027-01-11' }); expect(profitAndLoss(db, '2027-01-01', '2027-01-31').netProfit).toBe(-100000);

  });
});
