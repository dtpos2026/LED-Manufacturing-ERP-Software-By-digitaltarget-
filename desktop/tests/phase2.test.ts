import { describe, it, expect, beforeEach } from 'vitest';
import path from 'node:path';
import { openDb, migrate, tx } from '../electron/db/database';
import { saveParty, listParties, partyLedger } from '../electron/services/parties';
import { saveItem, listItems, saveBom, getBom, transferStock, stockByWarehouse } from '../electron/services/items';
import { SYSTEM, one, all, stockQty, warehouseId } from '../electron/services/core';

let db: ReturnType<typeof openDb>;
beforeEach(() => { db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations')); });
const bal = (code: string) => one<any>(db, 'SELECT COALESCE(SUM(l.debit-l.credit),0) b FROM journal_entry_lines l JOIN accounts a ON a.id=l.account_id WHERE a.code=?', code).b;

describe('parties', () => {
  it('posts opening balances to the ledger and balances the books', () => {
    const s = saveParty(db, SYSTEM, 'SUPPLIER', { name: 'Chip House', openingBalance: 500000 });
    const c = saveParty(db, SYSTEM, 'CUSTOMER', { name: 'Bright Traders', openingBalance: 800000 });
    expect(listParties(db, 'SUPPLIER')[0]).toMatchObject({ code: 'S-0001', balance: 500000 });
    expect(listParties(db, 'CUSTOMER')[0]).toMatchObject({ code: 'C-0001', balance: 800000 });
    expect(partyLedger(db, 'CUSTOMER', c).closing).toBe(800000);
    expect(bal('2000')).toBe(-500000); expect(bal('1100')).toBe(800000);
    expect(one<any>(db, 'SELECT SUM(debit)-SUM(credit) d FROM journal_entry_lines').d).toBe(0);
    expect(s).toBeGreaterThan(0);
  });
  it('rejects blank names', () => { expect(() => saveParty(db, SYSTEM, 'SUPPLIER', { name: ' ' })).toThrow(); });
});

describe('items, stock & BOM', () => {
  it('opening stock lands in the right warehouse with value in the books', () => {
    saveItem(db, SYSTEM, { name: 'LED Chip', itemType: 'RAW', openingQty: 1000, openingCost: 200 });
    saveItem(db, SYSTEM, { name: 'Bulb 9W', itemType: 'FINISHED', openingQty: 50, openingCost: 9000, product: { warrantyMonths: 12, defaultSalePrice: 15000 } });
    expect(stockByWarehouse(db, 'ASSEMBLY')[0]).toMatchObject({ name: 'LED Chip', qty: 1000 });
    expect(stockByWarehouse(db, 'TRADE')[0]).toMatchObject({ name: 'Bulb 9W', qty: 50 });
    expect(bal('1200')).toBe(200000); expect(bal('1210')).toBe(450000);
  });
  it('BOM is versioned and only accepts materials', () => {
    const chip = saveItem(db, SYSTEM, { name: 'LED Chip', itemType: 'RAW' });
    const p = saveItem(db, SYSTEM, { name: 'Bulb 9W', itemType: 'FINISHED', product: { warrantyMonths: 12 } });
    saveBom(db, SYSTEM, { productId: p, lines: [{ itemId: chip, qty: 9 }], labourCost: 100 });
    saveBom(db, SYSTEM, { productId: p, lines: [{ itemId: chip, qty: 10 }], labourCost: 150 });
    expect(getBom(db, p)).toMatchObject({ version: 2, labour_cost_per_unit: 150 });
    expect(all(db, 'SELECT * FROM bom_headers WHERE product_item_id=?', p)).toHaveLength(2);
    expect(() => saveBom(db, SYSTEM, { productId: p, lines: [{ itemId: p, qty: 1 }] })).toThrow();
  });
  it('transfers only finished goods between Trade and Defective, never below zero', () => {
    const raw = saveItem(db, SYSTEM, { name: 'Chip', itemType: 'RAW', openingQty: 5, openingCost: 100 });
    const p = saveItem(db, SYSTEM, { name: 'Bulb', itemType: 'FINISHED', openingQty: 10, openingCost: 1000 });
    expect(() => transferStock(db, SYSTEM, { itemId: raw, from: 'TRADE', to: 'DEFECTIVE', qty: 1 })).toThrow();
    transferStock(db, SYSTEM, { itemId: p, from: 'TRADE', to: 'DEFECTIVE', qty: 4 });
    expect(stockQty(db, warehouseId(db, 'DEFECTIVE'), p)).toBe(4);
    expect(() => transferStock(db, SYSTEM, { itemId: p, from: 'TRADE', to: 'DEFECTIVE', qty: 7 })).toThrow(/Insufficient/);
    expect(listItems(db, 'FINISHED')[0]).toMatchObject({ qty: 6, defective_qty: 4 });
    expect(bal('1230')).toBe(4000);
  });
});
