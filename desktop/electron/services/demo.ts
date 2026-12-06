import type { Db } from '../db/database';
import { AppError, Ctx, one, run } from './core';
import * as I from './items';
import * as P from './parties';
import * as B from './purchases';
import * as M from './production';
import * as S from './sales';

const day = (back: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - back); return d.toISOString().slice(0, 10); };
const lowStockDemo = 'Sample data, safe to remove with Settings → Data & Closing → Reset.';
/** Sample company: 3 products with BOMs, suppliers, customers, 10 days of purchases, production, sales, receipts and expenses. Only allowed on an empty database. */
export function loadDemo(db: Db, ctx: Ctx): { products: number; sales: number } {
  const used = ['items', 'customers', 'suppliers', 'sales_invoices', 'purchase_invoices'].some((t) => one<{ n: number }>(db, `SELECT COUNT(*) n FROM ${t}`)!.n > 0);
  if (used) throw new AppError('NOT_EMPTY', 'Demo data can only be added to an empty company. Use Reset first (a backup is taken automatically).');
  const raw = (name: string, unit = 'pcs', min = 200) => I.saveItem(db, ctx, { name, itemType: 'RAW', unit, minStock: min });
  const chip = raw('LED Chip SMD 2835'), driver = raw('Driver IC / PCB'), body = raw('Aluminium Body'), cap = raw('B22 Cap'), cover = raw('Diffuser Cover'), box = I.saveItem(db, ctx, { name: 'Packing Box', itemType: 'MISC', unit: 'pcs', minStock: 100 });
  const prod = (name: string, watt: number, price: number, chips: number) => { const id = I.saveItem(db, ctx, { name, itemType: 'FINISHED', unit: 'pcs', minStock: 50, product: { wattage: watt, warrantyMonths: 12, defaultSalePrice: price } });
    I.saveBom(db, ctx, { productId: id, labourCost: 1200, overheadCost: 500, lines: [{ itemId: chip, qty: chips }, { itemId: driver, qty: 1 }, { itemId: body, qty: 1 }, { itemId: cap, qty: 1 }, { itemId: cover, qty: 1 }, { itemId: box, qty: 1 }] }); return id; };
  const b9 = prod('LED Bulb 9W B22', 9, 45000, 9), b12 = prod('LED Bulb 12W B22', 12, 60000, 12), b15 = prod('LED Bulb 15W B22', 15, 75000, 15);
  const sup1 = P.saveParty(db, ctx, 'SUPPLIER', { name: 'Chip House Electronics', phone: '0300 1111111', city: 'Lahore' }), sup2 = P.saveParty(db, ctx, 'SUPPLIER', { name: 'Metal Works Pvt', phone: '0300 2222222', city: 'Gujranwala' });
  const cust = ['Bright Traders', 'Noor Electric Store', 'City Lights', 'Al-Madina Mart'].map((name, i) => P.saveParty(db, ctx, 'CUSTOMER', { name, phone: `0321 000000${i}`, city: 'Lahore' }));
  const buy = (back: number, supplierId: number, lines: [number, number, number][], pay: number) => B.createPurchase(db, ctx, { supplierId, date: day(back), paid: pay, method: pay > 0 ? 'CASH' : 'CREDIT', freight: 50000, lines: lines.map(([itemId, qty, rate]) => ({ itemId, qty, rate })) });
  buy(10, sup1, [[chip, 30000, 800], [driver, 2500, 6000]], 5_000_000); buy(10, sup2, [[body, 2500, 3500], [cap, 2500, 1200], [cover, 2500, 1500], [box, 2500, 800]], 0);
  let sales = 0; const prodDay = [8, 6, 4, 2], sellDay = [7, 6, 5, 4, 3, 2, 1, 0];
  prodDay.forEach((d) => { M.createProduction(db, ctx, { productId: b9, qty: 300, date: day(d) }); M.createProduction(db, ctx, { productId: b12, qty: 200, date: day(d) }); M.createProduction(db, ctx, { productId: b15, qty: 100, date: day(d) }); });
  sellDay.forEach((d, i) => { const c = cust[i % cust.length]; const qty = 20 + (i * 7) % 25;
    S.createSale(db, ctx, { customerId: c, date: day(d), paid: i % 2 ? 0 : (qty * 45000 + qty * 60000 / 2), method: i % 2 ? 'CREDIT' : 'CASH', lines: [{ productId: b9, qty, rate: 45000 }, { productId: b12, qty: Math.round(qty / 2), rate: 60000 }, ...(i % 3 === 0 ? [{ productId: b15, qty: 10, rate: 75000 }] : [])] }); sales++; });
  B.receiveFromCustomer(db, ctx, { partyId: cust[1], amount: 1_500_000, method: 'CASH', date: day(1) });
  B.createExpense(db, ctx, { accountCode: '6200', amount: 2_500_000, method: 'CASH', date: day(6), description: 'Workshop rent' }); B.createExpense(db, ctx, { accountCode: '6100', amount: 800_000, method: 'CASH', date: day(3), description: 'Electricity bill' });
  run(db, "INSERT OR REPLACE INTO app_meta(key,value) VALUES ('demo_loaded','1')"); void lowStockDemo;
  return { products: 3, sales };
}
