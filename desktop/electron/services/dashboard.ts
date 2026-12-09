import type { Db } from '../db/database';
import type { DashboardRange, DashboardSummary, StockRow } from '../../shared/channels';

const one = <T>(db: Db, sql: string, ...a: (string | number)[]) => db.prepare(sql).get(...a) as T;
const all = <T>(db: Db, sql: string, ...a: (string | number)[]) => db.prepare(sql).all(...a) as T[];
const pct = (now: number, prev: number) => (prev > 0 ? Math.round(((now - prev) / prev) * 100) : null);
const planOf = (db: Db) => {
  const rows = all<{ key: string; value: string }>(db, `SELECT key, value FROM app_meta WHERE key IN ('plan_name','plan_price')`);
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return m.plan_name ? { name: m.plan_name, price: Number(m.plan_price ?? 0) } : null;
};
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Today on THIS computer's clock. (toISOString() is UTC: in Pakistan, between midnight and 5 am it still says yesterday, so the dashboard missed that day's work.) */
const localIso = (d = new Date()) => iso(new Date(d.getTime() - d.getTimezoneOffset() * 60_000));

/** Items whose stock figure (used by Warehouses, Finished Stock and reports) differs from what the stock ledger adds up to. */
export function stockDrift(db: Db) {
  return all<{ wh: string; name: string; shown: number; ledger: number }>(db, `
    SELECT w.code wh, i.name, COALESCE(c.qty,0) shown, COALESCE(l.q,0) ledger FROM (SELECT warehouse_id, item_id FROM stock_cost UNION SELECT warehouse_id, item_id FROM stock_transactions) k
    JOIN warehouses w ON w.id=k.warehouse_id JOIN items i ON i.id=k.item_id
    LEFT JOIN stock_cost c ON c.warehouse_id=k.warehouse_id AND c.item_id=k.item_id
    LEFT JOIN (SELECT warehouse_id, item_id, SUM(qty_in-qty_out) q FROM stock_transactions GROUP BY 1,2) l ON l.warehouse_id=k.warehouse_id AND l.item_id=k.item_id
    WHERE ABS(COALESCE(c.qty,0) - COALESCE(l.q,0)) > 0.0005 ORDER BY i.name`);
}
/** Makes every stock figure equal to the ledger total (the ledger is the record that cannot be edited). Average cost is kept. */
export function repairStock(db: Db): number {
  const bad = stockDrift(db);
  db.exec(`INSERT OR IGNORE INTO stock_cost(warehouse_id,item_id,qty,avg_cost)
      SELECT warehouse_id, item_id, 0, COALESCE((SELECT unit_cost FROM stock_transactions t WHERE t.warehouse_id=s.warehouse_id AND t.item_id=s.item_id AND qty_in>0 ORDER BY id DESC LIMIT 1),0) FROM stock_transactions s GROUP BY warehouse_id, item_id;
    UPDATE stock_cost SET qty = ROUND(COALESCE((SELECT SUM(qty_in-qty_out) FROM stock_transactions s WHERE s.warehouse_id=stock_cost.warehouse_id AND s.item_id=stock_cost.item_id),0),3)`);
  return bad.length;
}
export function dashboardSummary(db: Db, todayIso: string = localIso(), range: DashboardRange = 'month'): DashboardSummary {
  const day = (offset: number) => { const d = new Date(todayIso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + offset); return iso(d); };
  const sumSales = (d: string) => one<{ v: number }>(db, `SELECT COALESCE(SUM(total),0) v FROM sales_invoices WHERE invoice_date=? AND status='POSTED'`, d).v;
  const sumPurch = (d: string) => one<{ v: number }>(db, `SELECT COALESCE(SUM(total),0) v FROM purchase_invoices WHERE invoice_date=? AND status='POSTED'`, d).v;
  const todaySales = sumSales(todayIso), todayPurchases = sumPurch(todayIso);

  const stock = (code: string): StockRow[] => all<StockRow>(db, `
    SELECT i.name, COALESCE(b.qty,0) qty, i.min_stock min, i.unit FROM items i
    JOIN warehouses w ON w.code = ?
    LEFT JOIN stock_cost b ON b.item_id = i.id AND b.warehouse_id = w.id
    WHERE i.is_active=1 AND i.item_type IN (${code === 'ASSEMBLY' ? "'RAW','MISC'" : "'FINISHED'"}) ORDER BY i.name`, code);

  const rangeStart = range === 'week' ? day(-6) : todayIso.slice(0, 8) + '01';
  const span = Math.round((Date.parse(todayIso) - Date.parse(rangeStart)) / 86_400_000) + 1;
  const days = Array.from({ length: Math.max(span, 2) }, (_, k) => day(k - (Math.max(span, 2) - 1)));
  const salesTrend = days.map((d) => ({ day: d, amount: sumSales(d) }));
  const salesUnitsTrend = days.map((d) => ({ day: d, units: one<{ v: number }>(db,
    `SELECT COALESCE(SUM(si.qty),0) v FROM sales_items si JOIN sales_invoices s ON s.id=si.invoice_id WHERE s.invoice_date=? AND s.status='POSTED'`, d).v }));
  const productionTrend = salesTrend.map(({ day: d }) => ({ day: d, units: one<{ v: number }>(db,
    `SELECT COALESCE(SUM(qty_produced),0) v FROM production_orders WHERE production_date=? AND status='COMPLETED'`, d).v }));

  const recent = all<DashboardSummary['recent'][number]>(db, `
    SELECT * FROM (
      SELECT invoice_date date, 'Sale' type, 'Sale Invoice #' || invoice_no description, total amount FROM sales_invoices WHERE status='POSTED'
      UNION ALL SELECT invoice_date, 'Purchase', 'Purchase #' || invoice_no, total FROM purchase_invoices WHERE status='POSTED'
      UNION ALL SELECT production_date, 'Production', 'Production Batch #' || batch_no, NULL FROM production_orders WHERE status='COMPLETED'
      UNION ALL SELECT return_date, 'Return', 'Customer Return #' || return_no, -credit_amount FROM sales_returns
    ) ORDER BY date DESC LIMIT 5`);

  const lowStock = all<{ name: string; qty: number; min: number }>(db, `
    SELECT i.name, COALESCE(SUM(b.qty),0) qty, i.min_stock min FROM items i LEFT JOIN stock_balances b ON b.item_id = i.id
    WHERE i.is_active=1 AND i.min_stock > 0 GROUP BY i.id HAVING qty <= i.min_stock ORDER BY qty - i.min_stock LIMIT 5`);

  const rec = one<{ total: number; parties: number }>(db, `SELECT COALESCE(SUM(balance),0) total, COUNT(*) parties FROM customer_balances WHERE balance > 0`);
  const pay = one<{ total: number; parties: number }>(db, `SELECT COALESCE(SUM(balance),0) total, COUNT(*) parties FROM supplier_balances WHERE balance > 0`);
  const cash = one<{ v: number }>(db, `SELECT COALESCE(SUM(l.debit - l.credit),0) v FROM journal_entry_lines l
    JOIN journal_entries e ON e.id=l.entry_id AND e.is_posted=1 JOIN accounts a ON a.id=l.account_id WHERE a.code IN ('1000','1010')`).v;

  // ---- production analysis: what was made, what was sold, what is on the shelf, and whether the stock ledger agrees with the production records ----
  const rg = [days[0], todayIso];
  const ledger = (refType: string, col: 'qty_in' | 'qty_out', fin = true) => one<{ v: number }>(db, `SELECT COALESCE(SUM(st.${col}),0) v FROM stock_transactions st JOIN items i ON i.id=st.item_id WHERE st.ref_type=? AND st.txn_date BETWEEN ? AND ? ${fin ? "AND i.item_type='FINISHED'" : ''}`, refType, rg[0], rg[1]).v;
  const finStock = (wh: string) => one<{ v: number }>(db, `SELECT COALESCE(SUM(b.qty),0) v FROM stock_cost b JOIN warehouses w ON w.id=b.warehouse_id JOIN items i ON i.id=b.item_id WHERE w.code=? AND i.item_type='FINISHED'`, wh).v;
  const produced = one<{ v: number }>(db, `SELECT COALESCE(SUM(qty_produced),0) v FROM production_orders WHERE status='COMPLETED' AND production_date BETWEEN ? AND ?`, rg[0], rg[1]).v;
  const reversed = one<{ v: number }>(db, `SELECT COALESCE(SUM(qty_produced),0) v FROM production_orders WHERE status='REVERSED' AND production_date BETWEEN ? AND ?`, rg[0], rg[1]).v;
  const byProduct = all<{ name: string; produced: number; sold: number; stock: number }>(db, `
    SELECT i.name, COALESCE((SELECT SUM(o.qty_produced) FROM production_orders o WHERE o.product_item_id=i.id AND o.status='COMPLETED' AND o.production_date BETWEEN ? AND ?),0) produced,
      COALESCE((SELECT SUM(si.qty) FROM sales_items si JOIN sales_invoices s ON s.id=si.invoice_id WHERE si.product_item_id=i.id AND s.status='POSTED' AND s.invoice_date BETWEEN ? AND ?),0) sold,
      COALESCE((SELECT SUM(b.qty) FROM stock_cost b JOIN warehouses w ON w.id=b.warehouse_id WHERE b.item_id=i.id AND w.code='TRADE'),0) stock
    FROM items i WHERE i.item_type='FINISHED' AND i.is_active=1 ORDER BY produced DESC, sold DESC, i.name LIMIT 8`, rg[0], rg[1], rg[0], rg[1]);
  const orders = all<{ order_no: string; status: string; expected: number; made: number; undone: number }>(db, `
    SELECT o.order_no, o.status, o.qty_produced expected,
      COALESCE((SELECT SUM(qty_in) FROM stock_transactions WHERE ref_type='PRODUCTION_OUTPUT' AND ref_id=o.id AND item_id=o.product_item_id),0) made,
      COALESCE((SELECT SUM(qty_out) FROM stock_transactions WHERE ref_type='REVERSAL' AND ref_id=o.id AND item_id=o.product_item_id),0) undone
    FROM production_orders o`);
  const bad = orders.filter((o) => Math.abs(o.made - o.expected) > 0.0005 || (o.status === 'COMPLETED' ? o.undone > 0.0005 : Math.abs(o.undone - o.expected) > 0.0005));
  const analysis = { from: rg[0], to: rg[1], produced, reversed, sold: one<{ v: number }>(db, `SELECT COALESCE(SUM(si.qty),0) v FROM sales_items si JOIN sales_invoices s ON s.id=si.invoice_id WHERE s.status='POSTED' AND s.invoice_date BETWEEN ? AND ?`, rg[0], rg[1]).v,
    returned: ledger('SALE_RETURN', 'qty_in'), stockNow: finStock('TRADE'), defective: finStock('DEFECTIVE'), byProduct,
    drift: stockDrift(db),
    check: { orders: orders.length, mismatched: bad.length, details: bad.slice(0, 5).map((o) => ({ orderNo: o.order_no, expected: o.expected, ledger: o.made - o.undone })) } };

  return {
    today: todayIso, rangeStart: days[0], plan: planOf(db), todaySales, todayPurchases,
    productionToday: productionTrend[productionTrend.length - 1].units, cashBalance: cash,
    salesChangePct: pct(todaySales, sumSales(day(-1))), purchasesChangePct: pct(todayPurchases, sumPurch(day(-1))),
    assembly: stock('ASSEMBLY'), trade: stock('TRADE'), salesTrend, salesUnitsTrend, productionTrend, recent, lowStock,
    receivables: rec, payables: pay, analysis,
    totals: { customers: one<{ v: number }>(db, 'SELECT COUNT(*) v FROM customers WHERE is_active=1').v, suppliers: one<{ v: number }>(db, 'SELECT COUNT(*) v FROM suppliers WHERE is_active=1').v },
  };
}
