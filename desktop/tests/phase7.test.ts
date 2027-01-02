import { describe, it, expect, beforeEach } from 'vitest';
import path from 'node:path'; import os from 'node:os'; import fs from 'node:fs';
import { openDb, migrate } from '../electron/db/database';
import { saveParty } from '../electron/services/parties';
import { saveItem, saveBom } from '../electron/services/items';
import { createPurchase, createExpense } from '../electron/services/purchases';
import { createProduction } from '../electron/services/production';
import { createSale, createReplacement, approveReplacement } from '../electron/services/sales';
import { trialBalance, profitAndLoss, balanceSheet, manualJournal, reverseEntry, accountLedger, salesReport, inventoryValuation } from '../electron/services/accounting';
import { needsSetup, setupOwner, login, saveUser, saveRole, hashPassword, verifyPassword } from '../electron/services/auth';
import { createBackup, verifyBackup, backupStatus } from '../electron/services/backup';
import { SYSTEM } from '../electron/services/core';

let db: ReturnType<typeof openDb>;
beforeEach(() => { db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations')); });

function scenario() {
  const sup = saveParty(db, SYSTEM, 'SUPPLIER', { name: 'S' }), cus = saveParty(db, SYSTEM, 'CUSTOMER', { name: 'C' });
  const chip = saveItem(db, SYSTEM, { name: 'Chip', itemType: 'RAW' }), bulb = saveItem(db, SYSTEM, { name: 'Bulb', itemType: 'FINISHED', product: { warrantyMonths: 6 } });
  saveBom(db, SYSTEM, { productId: bulb, labourCost: 200, lines: [{ itemId: chip, qty: 5 }] });
  createPurchase(db, SYSTEM, { supplierId: sup, freight: 500, lines: [{ itemId: chip, qty: 1000, rate: 20 }] });
  createProduction(db, SYSTEM, { productId: bulb, qty: 100, actual: [{ itemId: chip, qty: 510 }] });
  createSale(db, SYSTEM, { customerId: cus, paid: 20000, method: 'CASH', lines: [{ productId: bulb, qty: 60, rate: 500 }] });
  approveReplacement(db, SYSTEM, createReplacement(db, SYSTEM, { customerId: cus, productId: bulb, qty: 2, reason: 'dead' }));
  createExpense(db, SYSTEM, { accountCode: '6100', amount: 3000 });
  return { bulb, cus };
}

describe('accounting reports', () => {
  it('trial balance balances, balance sheet balances, and P&L ties to the books', () => {
    scenario();
    const tb = trialBalance(db); expect(tb.balanced).toBe(true);
    const pl = profitAndLoss(db, '2000-01-01', '2999-12-31');
    expect(pl.netSales).toBe(30000);
    // unit cost: material 500*20.5=10250 + labour 20000 = 30250 over 100 pcs -> 302.5/pc ; 60 sold + 2 replaced
    expect(pl.costOfSales.find((c) => c.code === '5000')!.amount).toBe(18150);
    expect(pl.costOfSales.find((c) => c.code === '5100')!.amount).toBe(605);
    expect(pl.costOfSales.find((c) => c.code === '5200')!.amount).toBe(205);
    // 20000 of labour is inside the bulbs' cost with no Labour Expense entered: that is a liability, not profit. Utilities (3000) are charged in full.
    expect(pl.unrecorded).toBe(20000); expect(pl.netProfit).toBe(30000 - 18150 - 605 - 205 - 3000);
    const bs = balanceSheet(db); expect(bs.balanced).toBe(true);
    expect(inventoryValuation(db).length).toBeGreaterThan(0);
    expect(salesReport(db, '2000-01-01', '2999-12-31')[0].profit).toBeGreaterThan(0);
  });
  it('manual journals must balance and cannot touch control accounts; reversal is by mirror entry', () => {
    expect(() => manualJournal(db, SYSTEM, { date: '2026-01-01', description: 'x', lines: [{ accountCode: '1000', debit: 100 }, { accountCode: '3000', credit: 90 }] })).toThrow(/balanced/);
    expect(() => manualJournal(db, SYSTEM, { date: '2026-01-01', description: 'x', lines: [{ accountCode: '1100', debit: 100 }, { accountCode: '3000', credit: 100 }] })).toThrow(/own screens/);
    const id = manualJournal(db, SYSTEM, { date: '2026-01-01', description: 'Capital introduced', lines: [{ accountCode: '1000', debit: 500000 }, { accountCode: '3000', credit: 500000 }] });
    expect(accountLedger(db, '1000').closing).toBe(500000);
    reverseEntry(db, SYSTEM, id, 'wrong date'); expect(accountLedger(db, '1000').closing).toBe(0);
    expect(() => reverseEntry(db, SYSTEM, id, 'again')).toThrow(/already/);
  });
});

describe('users & permissions', () => {
  it('first-run owner, hashed password, login, lockout, last-owner protection', () => {
    expect(needsSetup(db)).toBe(true);
    const s = setupOwner(db, { username: 'owner', fullName: 'The Owner', password: 'StrongPass1' });
    expect(s.permissions).toContain('users.manage'); expect(needsSetup(db)).toBe(false);
    expect(() => setupOwner(db, { username: 'x1', fullName: 'x', password: 'StrongPass1' })).toThrow(/already/);
    expect(db.prepare('SELECT password_hash h FROM users').get()).not.toMatchObject({ h: 'StrongPass1' });
    expect(login(db, 'OWNER', 'StrongPass1').username).toBe('owner');
    for (let i = 0; i < 5; i++) expect(() => login(db, 'owner', 'bad' + i, 1000)).toThrow(/Incorrect/);
    expect(() => login(db, 'owner', 'StrongPass1', 2000)).toThrow(/Too many/);
    expect(login(db, 'owner', 'StrongPass1', 40000).userId).toBe(s.userId);
    expect(() => saveUser(db, { userId: s.userId, username: 'owner' }, { id: s.userId, username: 'owner', fullName: 'O', roleId: 3 })).toThrow(/last active Owner/);
  });
  it('custom roles carry exactly the chosen permissions', () => {
    const owner = setupOwner(db, { username: 'owner', fullName: 'O', password: 'StrongPass1' });
    const role = saveRole(db, SYSTEM, { name: 'Counter', permissions: ['sales.manage', 'dashboard.view'] });
    saveUser(db, SYSTEM, { username: 'ali', fullName: 'Ali', roleId: role, password: 'AliPass123' });
    expect(login(db, 'ali', 'AliPass123').permissions.sort()).toEqual(['dashboard.view', 'sales.manage']);
    expect(() => saveUser(db, SYSTEM, { username: 'bad user', fullName: 'B', roleId: role, password: 'AliPass123' })).toThrow();
    expect(verifyPassword('x', hashPassword('y'))).toBe(false); expect(owner.role).toBe('Owner');
  });
});

describe('backup', () => {
  it('creates a verifiable snapshot with the data, rejects junk files, tracks reminders', () => {
    scenario(); expect(backupStatus(db).due).toBe(true);
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bk-')), 'b.db');
    const r = createBackup(db, SYSTEM, f); expect(r.bytes).toBeGreaterThan(1000);
    expect(verifyBackup(f).ok).toBe(true); expect(backupStatus(db)).toMatchObject({ due: false, daysSince: 0 });
    fs.writeFileSync(f + '.x', 'not a database'); expect(() => verifyBackup(f + '.x')).toThrow(/not a valid backup|damaged/);
  });
});
