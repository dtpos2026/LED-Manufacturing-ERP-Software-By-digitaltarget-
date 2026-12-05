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

export function dashboardSummary(db: Db, todayIso: string = iso(new Date()), range: DashboardRange = 'month'): DashboardSummary {
  const day = (offset: number) => { const d = new Date(todayIso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + offset); return iso(d); };
  const sumSales = (d: string) => one<{ v: number }>(db, `SELECT COALESCE(SUM(total),0) v FROM sales_invoices WHERE invoice_date=? AND status='POSTED'`, d).v;
  const sumPurch = (d: string) => one<{ v: number }>(db, `SELECT COALESCE(SUM(total),0) v FROM purchase_invoices WHERE invoice_date=? AND status='POSTED'`, d).v;
  const todaySales = sumSales(todayIso), todayPurchases = sumPurch(todayIso);

  const stock = (code: string): StockRow[] => all<StockRow>(db, `
    SELECT i.name, COALESCE(b.qty,0) qty, i.min_stock min, i.unit FROM items i
    JOIN warehouses w ON w.code = ?
    LEFT JOIN stock_balances b ON b.item_id = i.id AND b.warehouse_id = w.id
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

  return {
    today: todayIso, rangeStart: days[0], plan: planOf(db), todaySales, todayPurchases,
    productionToday: productionTrend[productionTrend.length - 1].units, cashBalance: cash,
    salesChangePct: pct(todaySales, sumSales(day(-1))), purchasesChangePct: pct(todayPurchases, sumPurch(day(-1))),
    assembly: stock('ASSEMBLY'), trade: stock('TRADE'), salesTrend, salesUnitsTrend, productionTrend, recent, lowStock,
    receivables: rec, payables: pay,
    totals: { customers: one<{ v: number }>(db, 'SELECT COUNT(*) v FROM customers WHERE is_active=1').v, suppliers: one<{ v: number }>(db, 'SELECT COUNT(*) v FROM suppliers WHERE is_active=1').v },
  };
}
