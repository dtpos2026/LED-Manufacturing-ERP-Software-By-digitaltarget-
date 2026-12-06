import type { Db } from '../db/database';
import { AppError, Ctx, all, one, run, audit, today } from './core';
import { profitAndLoss } from './accounting';

/* ---------------------------------------------------------------- closings ---- */
export interface Snapshot { salesCount: number; sales: number; cogs: number; purchases: number; production: number; expenses: number; received: number; paid: number; grossProfit: number; netProfit: number; cash: number; bank: number; receivables: number; payables: number; stockValue: number }
const n = (db: Db, sql: string, ...a: any[]) => Number(one<{ v: number | null }>(db, sql, ...a)?.v ?? 0);

/** Figures for a date range. Cash/bank are balances at the end of the range; receivables, payables and stock value are as of the moment of closing. */
export function periodFigures(db: Db, from: string, to: string): Snapshot {
  const pl = profitAndLoss(db, from, to);
  const bal = (codeSql: string) => n(db, `SELECT SUM(l.debit-l.credit) v FROM journal_entry_lines l JOIN journal_entries e ON e.id=l.entry_id JOIN accounts a ON a.id=l.account_id WHERE e.is_posted=1 AND e.entry_date<=? AND ${codeSql}`, to);
  return {
    salesCount: n(db, "SELECT COUNT(*) v FROM sales_invoices WHERE status='POSTED' AND invoice_date BETWEEN ? AND ?", from, to),
    sales: n(db, "SELECT SUM(total) v FROM sales_invoices WHERE status='POSTED' AND invoice_date BETWEEN ? AND ?", from, to),
    cogs: n(db, "SELECT SUM(cogs) v FROM sales_invoices WHERE status='POSTED' AND invoice_date BETWEEN ? AND ?", from, to),
    purchases: n(db, "SELECT SUM(total) v FROM purchase_invoices WHERE status='POSTED' AND invoice_date BETWEEN ? AND ?", from, to),
    production: n(db, "SELECT SUM(qty_produced) v FROM production_orders WHERE status='COMPLETED' AND production_date BETWEEN ? AND ?", from, to),
    expenses: n(db, "SELECT SUM(amount) v FROM expenses WHERE status='POSTED' AND expense_date BETWEEN ? AND ?", from, to),
    received: n(db, "SELECT SUM(amount) v FROM receipts WHERE status='POSTED' AND voucher_date BETWEEN ? AND ?", from, to),
    paid: n(db, "SELECT SUM(amount) v FROM payments WHERE status='POSTED' AND voucher_date BETWEEN ? AND ?", from, to),
    grossProfit: pl.grossProfit, netProfit: pl.netProfit,
    cash: bal("a.code='1000'"), bank: bal("a.code='1010' OR a.id IN (SELECT gl_account_id FROM bank_accounts)"),
    receivables: n(db, 'SELECT SUM(balance) v FROM customer_balances'), payables: n(db, 'SELECT SUM(balance) v FROM supplier_balances'),
    stockValue: Math.round(n(db, 'SELECT SUM(qty*avg_cost) v FROM stock_cost')),
  };
}
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (d: string, k: number) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); };
export function rangeFor(kind: string, date: string): [string, string] {
  if (!ISO.test(date)) throw new AppError('INPUT', 'Choose a valid date');
  if (kind === 'DAILY') return [date, date];
  if (kind === 'WEEKLY') { const dow = (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7; const s = addDays(date, -dow); return [s, addDays(s, 6)]; }   // Monday..Sunday
  if (kind === 'MONTHLY') { const s = date.slice(0, 8) + '01'; const e = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7), 0)).toISOString().slice(0, 10); return [s, e]; }
  throw new AppError('INPUT', 'Unknown closing type');
}
export function closePeriod(db: Db, ctx: Ctx, kind: string, date: string, note?: string): number {
  const [from, to] = rangeFor(kind, date);
  if (to > today()) throw new AppError('FUTURE', 'This period has not ended yet. Close today for a daily closing, or wait until the period ends.');
  const snap = periodFigures(db, from, to);
  run(db, `INSERT INTO day_closings(kind, period_start, period_end, snapshot, note, closed_by) VALUES (?,?,?,?,?,?)
    ON CONFLICT(kind, period_start) DO UPDATE SET snapshot=excluded.snapshot, note=excluded.note, closed_by=excluded.closed_by, closed_at=datetime('now'), period_end=excluded.period_end`, kind, from, to, JSON.stringify(snap), note?.slice(0, 300) ?? null, ctx.username);
  audit(db, ctx, `closing.${kind.toLowerCase()}`, 'day_closings', undefined, { from, to });
  return one<{ id: number }>(db, 'SELECT id FROM day_closings WHERE kind=? AND period_start=?', kind, from)!.id;
}
export const listClosings = (db: Db, kind?: string) => all<any>(db, 'SELECT * FROM day_closings WHERE (? IS NULL OR kind=?) ORDER BY period_start DESC, id DESC LIMIT 400', kind ?? null, kind ?? null).map((r) => ({ ...r, snapshot: JSON.parse(r.snapshot) as Snapshot }));

/* ------------------------------------------------------------------ reset ---- */
export type Scope = 'sales' | 'transactions' | 'everything';
const SALE_JE = "('SALE','SALE_RETURN','REPLACEMENT','RECEIPT')", SALE_ST = "('SALE','SALE_RETURN','REPLACEMENT_ISSUE','DEFECTIVE_RECEIVED')";
/** Deletes business data. Users, roles, company settings, the chart of accounts, warehouses and all closings are always kept. Run inside a transaction. */
export function wipe(db: Db, ctx: Ctx, scope: Scope): void {
  if (!['sales', 'transactions', 'everything'].includes(scope)) throw new AppError('INPUT', 'Unknown reset type');
  db.exec('PRAGMA defer_foreign_keys = ON');
  const protectedSql = all<{ name: string; sql: string }>(db, "SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name IN ('stock_transactions','journal_entries','journal_entry_lines')");
  for (const t of protectedSql) db.exec(`DROP TRIGGER ${t.name}`);
  const del = (t: string, where = '') => db.exec(`DELETE FROM ${t} ${where}`);
  if (scope === 'sales') {
    const je = `SELECT id FROM journal_entries WHERE ref_type IN ${SALE_JE}`;
    del('journal_entry_lines', `WHERE entry_id IN (${je}) OR entry_id IN (SELECT id FROM journal_entries WHERE reversal_of IN (${je}))`);
    del('journal_entries', `WHERE ref_type IN ${SALE_JE} OR reversal_of IN (${je})`);
    del('stock_transactions', `WHERE ref_type IN ${SALE_ST} OR reversal_of IN (SELECT id FROM stock_transactions WHERE ref_type IN ${SALE_ST})`);
    for (const t of ['warranty_claims', 'replacement_records', 'sales_return_items', 'sales_returns', 'receipts', 'sales_items', 'sales_invoices']) del(t);
    db.exec(`UPDATE stock_cost SET qty = COALESCE((SELECT SUM(qty_in-qty_out) FROM stock_transactions s WHERE s.warehouse_id=stock_cost.warehouse_id AND s.item_id=stock_cost.item_id),0)`);
    db.exec("UPDATE sequences SET next_no=1 WHERE name IN ('sale','return','replacement','claim','receipt')");
  } else {
    for (const t of ['warranty_claims', 'replacement_records', 'sales_return_items', 'sales_returns', 'receipts', 'sales_items', 'sales_invoices', 'payments', 'expenses', 'purchase_items', 'purchase_invoices',
      'production_costs', 'production_consumption', 'production_orders', 'warehouse_transfers', 'stock_cost', 'stock_transactions', 'journal_entry_lines', 'journal_entries']) del(t);
    db.exec('UPDATE bank_accounts SET opening_balance=0; UPDATE customers SET opening_balance=0; UPDATE suppliers SET opening_balance=0');
    db.exec("UPDATE sequences SET next_no=1 WHERE name NOT IN ('supplier','customer','item','product','bank')");
    if (scope === 'everything') {
      for (const t of ['bom_lines', 'bom_headers', 'products', 'items', 'customers', 'suppliers', 'bank_accounts']) del(t);
      del('accounts', 'WHERE is_system=0 AND code NOT IN (\'6100\',\'6200\',\'6300\',\'6400\',\'6900\')');
      db.exec('UPDATE sequences SET next_no=1');
    }
  }
  for (const t of protectedSql) db.exec(t.sql);
  run(db, "DELETE FROM app_meta WHERE key='demo_loaded'");
  audit(db, ctx, `reset.${scope}`, undefined, undefined, { scope });
}
