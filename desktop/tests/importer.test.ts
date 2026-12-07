import { describe, it, expect } from 'vitest';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { openDb, migrate } from '../electron/db/database';
import { runImport, templateSheets } from '../electron/services/importer';
import { writeXlsx, readXlsx, parseCsv, readSheetFile } from '../electron/services/spreadsheet';
import * as auth from '../electron/services/auth';
import { all, one } from '../electron/services/core';

const mk = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'imp-')); const db = openDb(path.join(dir, 'erp.db')); migrate(db, path.join(__dirname, '../electron/db/migrations')); return db; };
const ctx = { userId: 1, username: 'owner' };

describe('spreadsheet reader / writer', () => {
  it('round-trips an .xlsx and reads CSV (quotes, semicolons, BOM)', () => {
    const grid = [['Name *', 'Note'], ['A & B <x>', 'say "hi"'], ['Urdu: چپ', '']];
    const back = readXlsx(writeXlsx([{ name: 'Data', rows: grid }, { name: 'Help', rows: [['x']] }]));
    expect(back[0]).toEqual(['Name *', 'Note']); expect(back[1]).toEqual(['A & B <x>', 'say "hi"']); expect(back[2][0]).toBe('Urdu: چپ');
    expect(parseCsv('﻿Name;Qty\r\n"Bulb; 9W";5\r\n')).toEqual([['Name', 'Qty'], ['Bulb; 9W', '5']]);
    expect(readSheetFile('a.csv', Buffer.from('a,b\n1,2\n'))[1]).toEqual(['1', '2']);
    expect(() => readSheetFile('a.xlsx', Buffer.from('not a zip'))).toThrow();
  });
});
describe('bulk import', () => {
  it('imports suppliers, customers, materials, products and BOM; preview changes nothing; duplicates and bad rows are reported', () => {
    const db = mk(); auth.ensureDefaultOwner(db);
    const sheet = (kind: any) => readXlsx(writeXlsx(templateSheets(kind).slice(0, 1)));   // the template's own sample rows are valid data
    const count = (t: string) => one<{ n: number }>(db, `SELECT COUNT(*) n FROM ${t}`)!.n;
    const prev = runImport(db, ctx, 'suppliers', sheet('suppliers'), false); expect(prev.created).toBe(2); expect(count('suppliers')).toBe(0);   // preview rolled back
    expect(runImport(db, ctx, 'suppliers', sheet('suppliers'), true).created).toBe(2); expect(count('suppliers')).toBe(2);
    const again = runImport(db, ctx, 'suppliers', sheet('suppliers'), true); expect(again.created).toBe(0); expect(again.skipped).toBe(2);   // duplicates skipped
    expect(runImport(db, ctx, 'customers', sheet('customers'), true).created).toBe(2);
    expect(runImport(db, ctx, 'rawMaterials', sheet('rawMaterials'), true).created).toBe(2);
    expect(runImport(db, ctx, 'products', sheet('products'), true).created).toBe(2);
    // opening balance and opening stock were posted through the normal accounting
    expect(one<{ b: number }>(db, "SELECT opening_balance b FROM suppliers WHERE name='Chip House Electronics'")!.b).toBe(34050000);
    expect(one<{ q: number }>(db, "SELECT SUM(qty_in-qty_out) q FROM stock_transactions st JOIN items i ON i.id=st.item_id WHERE i.name='LED Chip SMD 2835'")!.q).toBe(3600);
    // BOM needs materials that exist; the sample uses "Driver IC / PCB" which we did not import, so those rows are reported
    const bom = runImport(db, ctx, 'bom', sheet('bom'), true); expect(bom.failed).toBeGreaterThan(0); expect(bom.problems[0].message).toMatch(/not found/);
    runImport(db, ctx, 'rawMaterials', [['Name', 'Unit'], ['Driver IC / PCB', 'pcs']], true);
    const ok = runImport(db, ctx, 'bom', sheet('bom'), true); expect(ok.created).toBe(1); expect(all(db, 'SELECT * FROM bom_lines').length).toBe(3);
    // messy file: wrong header, bad number, empty name, extra column
    const mess = runImport(db, ctx, 'customers', [['Customer Name', 'Opening Balance', 'Colour'], ['Ali', 'abc', 'red'], ['', '5', ''], ['Zed', '1,500', 'x']], true);
    expect(mess.created).toBe(1); expect(mess.failed).toBe(2); expect(mess.ignoredColumns).toEqual(['Colour']);
    expect(one<{ b: number }>(db, "SELECT opening_balance b FROM customers WHERE name='Zed'")!.b).toBe(150000);
    expect(() => runImport(db, ctx, 'customers', [['Phone'], ['1']], true)).not.toThrow(); expect(runImport(db, ctx, 'customers', [['Phone'], ['1']], true).missingColumns).toEqual(['Name']);
  });
});
