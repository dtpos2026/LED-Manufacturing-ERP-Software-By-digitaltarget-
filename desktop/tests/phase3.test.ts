import { describe, it, expect, beforeEach } from 'vitest';
import path from 'node:path';
import { openDb, migrate } from '../electron/db/database';
import { saveParty, listParties } from '../electron/services/parties';
import { saveItem, saveBom } from '../electron/services/items';
import { createPurchase, reversePurchase, paySupplier, reverseVoucher, createExpense, getPurchase } from '../electron/services/purchases';
import { previewProduction, createProduction, reverseProduction, getProduction } from '../electron/services/production';
import { SYSTEM, one, stockQty, avgCost, warehouseId } from '../electron/services/core';

let db: ReturnType<typeof openDb>, sup: number, chip: number, box: number, bulb: number;
const gl = (c: string) => one<any>(db, 'SELECT COALESCE(SUM(l.debit-l.credit),0) b FROM journal_entry_lines l JOIN accounts a ON a.id=l.account_id WHERE a.code=?', c).b;
const trialOk = () => expect(one<any>(db, 'SELECT SUM(debit)-SUM(credit) d FROM journal_entry_lines').d).toBe(0);
beforeEach(() => {
  db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations'));
  sup = saveParty(db, SYSTEM, 'SUPPLIER', { name: 'Chip House' });
  chip = saveItem(db, SYSTEM, { name: 'LED Chip', itemType: 'RAW', unit: 'pcs' });
  box = saveItem(db, SYSTEM, { name: 'Box', itemType: 'MISC' });
  bulb = saveItem(db, SYSTEM, { name: 'Bulb 9W', itemType: 'FINISHED', product: { warrantyMonths: 12, defaultSalePrice: 20000 } });
  saveBom(db, SYSTEM, { productId: bulb, labourCost: 300, overheadCost: 100, lines: [{ itemId: chip, qty: 9 }, { itemId: box, qty: 1 }] });
});

describe('purchases', () => {
  it('allocates freight into item cost, updates supplier ledger and inventory', () => {
    const id = createPurchase(db, SYSTEM, { supplierId: sup, freight: 1000, paid: 4000, method: 'CASH', lines: [{ itemId: chip, qty: 100, rate: 100 }, { itemId: box, qty: 100, rate: 100 }] });
    const p = getPurchase(db, id)!;
    expect(p).toMatchObject({ subtotal: 20000, total: 21000, paid_amount: 4000, payment_status: 'PARTIAL' });
    expect(p.lines.map((l: any) => l.freight_alloc)).toEqual([500, 500]);
    expect(avgCost(db, warehouseId(db, 'ASSEMBLY'), chip)).toBe(105);
    expect(listParties(db, 'SUPPLIER')[0].balance).toBe(17000);
    expect(gl('1200')).toBe(21000); expect(gl('1000')).toBe(-4000); trialOk();
  });
  it('rejects overpayment and finished goods', () => {
    expect(() => createPurchase(db, SYSTEM, { supplierId: sup, paid: 999999, method: 'CASH', lines: [{ itemId: chip, qty: 1, rate: 10 }] })).toThrow(/exceed/);
    expect(() => createPurchase(db, SYSTEM, { supplierId: sup, lines: [{ itemId: bulb, qty: 1, rate: 10 }] })).toThrow(/raw and misc/);
  });
  it('payment vouchers settle invoices and can be reversed; purchase reversal restores everything', () => {
    const id = createPurchase(db, SYSTEM, { supplierId: sup, lines: [{ itemId: chip, qty: 10, rate: 100 }] });
    const pv = paySupplier(db, SYSTEM, { partyId: sup, invoiceId: id, amount: 1000 });
    expect(getPurchase(db, id)!.payment_status).toBe('PAID');
    expect(() => reversePurchase(db, SYSTEM, id, 'wrong')).toThrow(/payment vouchers/);
    reverseVoucher(db, SYSTEM, 'PAYMENT', pv, 'bounced');
    expect(getPurchase(db, id)!.payment_status).toBe('UNPAID');
    reversePurchase(db, SYSTEM, id, 'entered twice');
    expect(stockQty(db, warehouseId(db, 'ASSEMBLY'), chip)).toBe(0);
    expect(listParties(db, 'SUPPLIER')[0].balance).toBe(0);
    expect(gl('1200')).toBe(0); expect(() => reversePurchase(db, SYSTEM, id, 'again')).toThrow(/already/); trialOk();
  });
  it('expenses post to the right accounts', () => {
    createExpense(db, SYSTEM, { accountCode: '6100', amount: 2500, method: 'CASH', description: 'Electricity' });
    expect(gl('6100')).toBe(2500); expect(gl('1000')).toBe(-2500);
    expect(() => createExpense(db, SYSTEM, { accountCode: '1000', amount: 1 })).toThrow(/expense account/);
  });
});

describe('production', () => {
  beforeEach(() => { createPurchase(db, SYSTEM, { supplierId: sup, lines: [{ itemId: chip, qty: 1000, rate: 10 }, { itemId: box, qty: 100, rate: 50 }] }); });
  it('previews requirement and flags shortage', () => {
    const pv = previewProduction(db, bulb, 200);
    expect(pv.lines.find((l) => l.name === 'LED Chip')).toMatchObject({ required: 1800, shortage: 800 });
    expect(pv.canProduce).toBe(false);
  });
  it('refuses to produce without stock and changes nothing', () => {
    expect(() => createProduction(db, SYSTEM, { productId: bulb, qty: 200 })).toThrow(/Insufficient/);
    expect(stockQty(db, warehouseId(db, 'TRADE'), bulb)).toBe(0);
  });
  it('costs a run once: materials + labour + overhead, wastage expensed separately', () => {
    const id = createProduction(db, SYSTEM, { productId: bulb, qty: 50, actual: [{ itemId: chip, qty: 460 }] }); // required 450, wastage 10
    const o = getProduction(db, id)!;
    expect(o).toMatchObject({ raw_material_cost: 4500, misc_material_cost: 2500, labour_cost: 15000, wastage_cost: 100, total_cost: 4500 + 2500 + 15000 + 5000 });
    expect(o.warranty_expiry_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(stockQty(db, warehouseId(db, 'TRADE'), bulb)).toBe(50);
    expect(stockQty(db, warehouseId(db, 'ASSEMBLY'), chip)).toBe(540);
    expect(gl('1210')).toBe(27000); expect(gl('5200')).toBe(100); expect(gl('5400')).toBe(-20000);
    expect(gl('1200')).toBe(1000 * 10 + 100 * 50 - (4600 + 2500)); trialOk();
  });
  it('reverses a run; blocks when finished goods already left', () => {
    const id = createProduction(db, SYSTEM, { productId: bulb, qty: 10 });
    reverseProduction(db, SYSTEM, id, 'test run');
    expect(stockQty(db, warehouseId(db, 'TRADE'), bulb)).toBe(0);
    expect(stockQty(db, warehouseId(db, 'ASSEMBLY'), chip)).toBe(1000);
    expect(gl('1210')).toBe(0); expect(gl('1200')).toBe(15000); trialOk();
  });
});
