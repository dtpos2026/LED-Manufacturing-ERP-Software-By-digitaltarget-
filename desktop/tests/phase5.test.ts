import { describe, it, expect, beforeEach } from 'vitest';
import path from 'node:path';
import { openDb, migrate, tx } from '../electron/db/database';
import { saveParty, listParties } from '../electron/services/parties';
import { saveItem } from '../electron/services/items';
import { receiveFromCustomer } from '../electron/services/purchases';
import { createSale, reverseSale, getSale, createReturn, inspectReturn, approveReturn, rejectReturn, createReplacement, approveReplacement, createClaim, decideClaim } from '../electron/services/sales';
import { SYSTEM, one, stockQty, warehouseId } from '../electron/services/core';

let db: ReturnType<typeof openDb>, cust: number, bulb: number;
const gl = (c: string) => one<any>(db, 'SELECT COALESCE(SUM(l.debit-l.credit),0) b FROM journal_entry_lines l JOIN accounts a ON a.id=l.account_id WHERE a.code=?', c).b;
const trialOk = () => expect(one<any>(db, 'SELECT SUM(debit)-SUM(credit) d FROM journal_entry_lines').d).toBe(0);
const wh = (c: any) => warehouseId(db, c);
beforeEach(() => {
  db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations'));
  cust = saveParty(db, SYSTEM, 'CUSTOMER', { name: 'Bright Traders' });
  bulb = saveItem(db, SYSTEM, { name: 'Bulb 9W', itemType: 'FINISHED', openingQty: 100, openingCost: 1000, product: { warrantyMonths: 12 } });
});

describe('sales', () => {
  it('posts revenue and COGS at average cost, snapshots T&C, tracks receivable', () => {
    const id = createSale(db, SYSTEM, { customerId: cust, discount: 500, paid: 5000, method: 'CASH', lines: [{ productId: bulb, qty: 10, rate: 1800 }] });
    const s = getSale(db, id)!;
    expect(s).toMatchObject({ subtotal: 18000, total: 17500, cogs: 10000, payment_status: 'PARTIAL' });
    expect(s.terms_snapshot_en).toContain('Warranty');
    expect(stockQty(db, wh('TRADE'), bulb)).toBe(90);
    expect(listParties(db, 'CUSTOMER')[0].balance).toBe(12500);
    expect(gl('4000')).toBe(-17500); expect(gl('5000')).toBe(10000); expect(gl('1210')).toBe(100000 - 10000); trialOk();
  });
  it('cannot sell more than in stock; nothing is saved when it fails', () => {
    expect(() => tx(db, () => createSale(db, SYSTEM, { customerId: cust, lines: [{ productId: bulb, qty: 101, rate: 1800 }] }))).toThrow(/Insufficient/);
    expect(one<any>(db, 'SELECT COUNT(*) n FROM sales_invoices').n).toBe(0);
    expect(stockQty(db, wh('TRADE'), bulb)).toBe(100);
  });
  it('receipt settles invoice; reversal needs receipts reversed first, then restores stock', () => {
    const id = createSale(db, SYSTEM, { customerId: cust, lines: [{ productId: bulb, qty: 4, rate: 2000 }] });
    receiveFromCustomer(db, SYSTEM, { partyId: cust, invoiceId: id, amount: 8000 });
    expect(getSale(db, id)!.payment_status).toBe('PAID');
    expect(() => reverseSale(db, SYSTEM, id, 'x')).toThrow(/receipts/);
  });
  it('reverses an unpaid sale cleanly', () => {
    const id = createSale(db, SYSTEM, { customerId: cust, lines: [{ productId: bulb, qty: 4, rate: 2000 }] });
    reverseSale(db, SYSTEM, id, 'wrong customer');
    expect(stockQty(db, wh('TRADE'), bulb)).toBe(100); expect(listParties(db, 'CUSTOMER')[0].balance).toBe(0);
    expect(gl('4000')).toBe(0); expect(gl('5000')).toBe(0); trialOk();
  });
});

describe('returns, replacement, warranty', () => {
  let inv: number;
  beforeEach(() => { inv = createSale(db, SYSTEM, { customerId: cust, lines: [{ productId: bulb, qty: 10, rate: 2000 }] }); });
  it('saleable return goes back to Trade; damaged goes to Defective; credit hits the customer', () => {
    const r1 = createReturn(db, SYSTEM, { invoiceId: inv, reason: 'wrong wattage', lines: [{ productId: bulb, qty: 3 }] });
    expect(() => approveReturn(db, SYSTEM, r1, 'CREDIT_NOTE')).toThrow(/Inspect/);
    inspectReturn(db, SYSTEM, r1, 'SALEABLE'); approveReturn(db, SYSTEM, r1, 'CREDIT_NOTE');
    expect(stockQty(db, wh('TRADE'), bulb)).toBe(93); expect(listParties(db, 'CUSTOMER')[0].balance).toBe(14000);
    const r2 = createReturn(db, SYSTEM, { invoiceId: inv, reason: 'dead on arrival', lines: [{ productId: bulb, qty: 2 }] });
    inspectReturn(db, SYSTEM, r2, 'DAMAGED'); approveReturn(db, SYSTEM, r2, 'REFUND', { method: 'CASH' });
    expect(stockQty(db, wh('DEFECTIVE'), bulb)).toBe(2); expect(gl('1230')).toBe(2000);
    expect(listParties(db, 'CUSTOMER')[0].balance).toBe(14000 - 4000 + 4000);
    expect(gl('1000')).toBe(-4000); trialOk();
  });
  it('blocks over-returns and reversing an invoice that has returns', () => {
    expect(() => createReturn(db, SYSTEM, { invoiceId: inv, reason: 'x', lines: [{ productId: bulb, qty: 11 }] })).toThrow(/more than sold/);
    const r = createReturn(db, SYSTEM, { invoiceId: inv, reason: 'x', lines: [{ productId: bulb, qty: 10 }] });
    expect(() => createReturn(db, SYSTEM, { invoiceId: inv, reason: 'x', lines: [{ productId: bulb, qty: 1 }] })).toThrow(/more than sold/);
    expect(() => reverseSale(db, SYSTEM, inv, 'x')).toThrow(/returns/);
    rejectReturn(db, SYSTEM, r, 'not our product');
    createReturn(db, SYSTEM, { invoiceId: inv, reason: 'x', lines: [{ productId: bulb, qty: 1 }] });
  });
  it('replacement: new bulb issued at cost, defective booked at zero value', () => {
    const id = createReplacement(db, SYSTEM, { customerId: cust, invoiceId: inv, productId: bulb, qty: 2, reason: 'not lighting' });
    approveReplacement(db, SYSTEM, id);
    expect(stockQty(db, wh('TRADE'), bulb)).toBe(88); expect(stockQty(db, wh('DEFECTIVE'), bulb)).toBe(2);
    expect(gl('5100')).toBe(2000); expect(gl('1230')).toBe(0); trialOk();
  });
  it('warranty rules: exclusion and expired dates cannot be approved; rejection needs a reason', () => {
    const rust = createClaim(db, SYSTEM, { customerId: cust, invoiceId: inv, productId: bulb, qty: 1, exclusion: 'RUST', printedExpiry: '2099-01-01' });
    expect(() => decideClaim(db, SYSTEM, rust, true)).toThrow(/does not cover/);
    expect(() => decideClaim(db, SYSTEM, rust, false)).toThrow(/reason/);
    decideClaim(db, SYSTEM, rust, false, 'Rust damage');
    const old = createClaim(db, SYSTEM, { customerId: cust, invoiceId: inv, productId: bulb, qty: 1, printedExpiry: '2020-01-01' });
    expect(() => decideClaim(db, SYSTEM, old, true)).toThrow(/expiry date/);
    const ok = createClaim(db, SYSTEM, { customerId: cust, invoiceId: inv, productId: bulb, qty: 1, printedExpiry: '2099-01-01' });
    expect(decideClaim(db, SYSTEM, ok, true)).toBeGreaterThan(0);
    expect(stockQty(db, wh('DEFECTIVE'), bulb)).toBe(1);
  });
});
