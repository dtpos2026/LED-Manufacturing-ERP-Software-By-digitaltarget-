import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { openDb, migrate } from '../electron/db/database';
import { dashboardSummary } from '../electron/services/dashboard';
import { stockDrift, repairAll } from '../electron/services/integrity';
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
    INSERT INTO stock_cost(warehouse_id,item_id,qty,avg_cost) VALUES (1,1,450,0),(2,2,8500,0);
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
  it('production analysis reconciles orders with the stock ledger', () => {
    db.exec(`
      INSERT INTO bom_headers(id,product_item_id) VALUES (1,2);
      INSERT INTO production_orders(id,order_no,batch_no,production_date,product_item_id,bom_id,qty_produced,status) VALUES (1,'P1','B1','2026-12-05',2,1,300,'COMPLETED'),(2,'P2','B2','2026-12-04',2,1,100,'COMPLETED');
      INSERT INTO stock_transactions(txn_date,warehouse_id,item_id,qty_in,ref_type,ref_id) VALUES ('2026-12-05',2,2,300,'PRODUCTION_OUTPUT',1),('2026-12-04',2,2,90,'PRODUCTION_OUTPUT',2);
      INSERT INTO sales_items(invoice_id,product_item_id,qty,rate,amount) VALUES ((SELECT id FROM sales_invoices WHERE invoice_no='1'),2,120,100,12000);`);
    const a = dashboardSummary(db, '2026-12-05').analysis;
    expect(a.produced).toBe(400);
    expect(a.sold).toBe(120);
    expect(a.byProduct[0]).toMatchObject({ name: 'LED Bulb 9W', produced: 400, sold: 120 });
    expect(a.check.orders).toBe(2);
    expect(a.check.mismatched).toBe(1);               // P2 says 100 but the ledger only received 90
    expect(a.check.details[0]).toMatchObject({ orderNo: 'P2', expected: 100, ledger: 90 });
  });
  it('dashboard stock follows the same figures as Warehouses and flags/repairs drift against the ledger', () => {
    repairAll(db, SYSTEM);                                                                 // earlier test rows were written straight into the ledger
    db.exec("UPDATE stock_cost SET qty=750 WHERE warehouse_id=2 AND item_id=2");           // screens say 750, ledger says 8890
    const a = dashboardSummary(db, '2026-12-05');
    expect(a.trade[0].qty).toBe(750);                                                      // same number the Warehouses page shows
    expect(a.analysis.drift).toEqual([{ wh: 'TRADE', name: 'LED Bulb 9W', shown: 750, ledger: 8890 }]);
    expect(repairAll(db, SYSTEM).stock).toBe(1);
    expect(stockDrift(db)).toHaveLength(0);
    expect(dashboardSummary(db, '2026-12-05').trade[0].qty).toBe(8890);
  });
});
