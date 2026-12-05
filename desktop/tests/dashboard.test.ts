import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openDb, migrate } from '../electron/db/database';
import { dashboardSummary } from '../electron/services/dashboard';
import { saveParty } from '../electron/services/parties';
import { SYSTEM } from '../electron/services/core';

describe('dashboard summary', () => {
  const db = openDb(':memory:'); migrate(db, path.join(__dirname, '../electron/db/migrations'));
  saveParty(db, SYSTEM, 'SUPPLIER', { name: 'Supplier', openingBalance: 27500000, openingDate: '2026-12-01' });
  saveParty(db, SYSTEM, 'CUSTOMER', { name: 'Customer', openingBalance: 41200000, openingDate: '2026-12-01' });
  db.exec(`
    INSERT INTO items(id,sku,name,item_type,min_stock) VALUES (1,'CHIP','LED Chip','RAW',1000),(2,'B9','LED Bulb 9W','FINISHED',0);
    INSERT INTO products(item_id) VALUES (2);
    INSERT INTO stock_transactions(txn_date,warehouse_id,item_id,qty_in,ref_type) VALUES ('2026-12-05',1,1,450,'OPENING'),('2026-12-05',2,2,8500,'OPENING');
    INSERT INTO sales_invoices(invoice_no,customer_id,invoice_date,subtotal,total,payment_method,payment_status) VALUES ('1',(SELECT id FROM customers LIMIT 1),'2026-12-05',24850000,24850000,'CREDIT','UNPAID'),('0',(SELECT id FROM customers LIMIT 1),'2026-12-04',22190000,22190000,'CREDIT','UNPAID');`);
  const s = dashboardSummary(db, '2026-12-05');
  it('aggregates KPIs and stock by warehouse', () => {
    expect(s.todaySales).toBe(24850000);
    expect(s.salesChangePct).toBe(12);
    expect(s.assembly[0]).toMatchObject({ name: 'LED Chip', qty: 450 });
    expect(s.trade[0]).toMatchObject({ name: 'LED Bulb 9W', qty: 8500 });
    expect(s.lowStock[0].name).toBe('LED Chip');
  });
  it('derives party balances from opening balance', () => {
    expect(s.receivables).toEqual({ total: 41200000, parties: 1 });
    expect(s.payables).toEqual({ total: 27500000, parties: 1 });
    expect(s.salesTrend).toHaveLength(5);          // Dec 1..5 = month-to-date
    expect(s.rangeStart).toBe('2026-12-01');
    expect(dashboardSummary(db, '2026-12-05', 'week').salesTrend).toHaveLength(7);
  });
});
