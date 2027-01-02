import type { Db } from '../db/database';
import { AppError, Ctx, all, one, run, audit, today } from './core';
import { profitAndLoss } from './accounting';
import { rebuildCosts } from './integrity';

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
    received: n(db, "SELECT SUM(amount) v FROM receipts WHERE status='POSTED' AND voucher_date BETWEEN ? AND ?", from, to)
      // plus the cash taken with the invoice itself (what it records as paid, less its own vouchers)
      + n(db, "SELECT SUM(i.paid_amount - COALESCE((SELECT SUM(amount) FROM receipts v WHERE v.sales_invoice_id=i.id AND v.status='POSTED'),0)) v FROM sales_invoices i WHERE i.status='POSTED' AND i.invoice_date BETWEEN ? AND ?", from, to),
    paid: n(db, "SELECT SUM(amount) v FROM payments WHERE status='POSTED' AND voucher_date BETWEEN ? AND ?", from, to)
      // plus the cash taken with the invoice itself (what it records as paid, less its own vouchers)
      + n(db, "SELECT SUM(i.paid_amount - COALESCE((SELECT SUM(amount) FROM payments v WHERE v.purchase_invoice_id=i.id AND v.status='POSTED'),0)) v FROM purchase_invoices i WHERE i.status='POSTED' AND i.invoice_date BETWEEN ? AND ?", from, to),
    grossProfit: pl.grossProfit, netProfit: pl.netProfit,
    cash: bal("a.code='1000'"), bank: bal("a.code='1010' OR a.id IN (SELECT gl_account_id FROM bank_accounts)"),
    receivables: n(db, 'SELECT SUM(balance) v FROM customer_balances WHERE balance>0'), payables: n(db, 'SELECT SUM(balance) v FROM supplier_balances WHERE balance>0'),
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

/* ----------------------------------------------------------- direct delete ---- */
import * as S from './sales';
import * as B from './purchases';
import * as M from './production';
interface Kind { table: string; children: [string, string][]; stock: string[]; undo: (db: Db, ctx: Ctx, id: number) => void; blockers?: [string, string, string][]; label: string; jeType?: string }
const WHY = 'Deleted by user';
const KINDS: Record<string, Kind> = {
  sale: { label: 'invoice', table: 'sales_invoices', children: [['sales_items', 'invoice_id']], stock: ['SALE'], undo: (db, c, id) => S.reverseSale(db, c, id, WHY),
    blockers: [['sales_returns', 'original_invoice_id', 'a sales return'], ['replacement_records', 'original_invoice_id', 'a replacement'], ['warranty_claims', 'invoice_id', 'a warranty claim'], ['receipts', 'sales_invoice_id', 'a payment receipt']] },
  purchase: { label: 'purchase', jeType: 'PURCHASE', table: 'purchase_invoices', children: [['purchase_items', 'invoice_id']], stock: ['PURCHASE'], undo: (db, c, id) => B.reversePurchase(db, c, id, WHY), blockers: [['payments', 'purchase_invoice_id', 'a payment voucher']] },
  production: { label: 'production run', table: 'production_orders', children: [['production_consumption', 'order_id'], ['production_costs', 'order_id']], stock: ['PRODUCTION_CONSUME', 'PRODUCTION_OUTPUT'], undo: (db, c, id) => M.reverseProduction(db, c, id, WHY) },
  expense: { label: 'expense', table: 'expenses', children: [], stock: [], undo: (db, c, id) => B.reverseExpense(db, c, id, WHY) },
  receipt: { label: 'receipt', jeType: 'RECEIPT', table: 'receipts', children: [], stock: [], undo: (db, c, id) => B.reverseVoucher(db, c, 'RECEIPT', id, WHY) },
  payment: { label: 'payment', jeType: 'PAYMENT', table: 'payments', children: [], stock: [], undo: (db, c, id) => B.reverseVoucher(db, c, 'PAYMENT', id, WHY) },
};
/** Deletes a document completely: its stock and ledger effects are undone first, then the document and its entries are removed. Run inside a transaction. */
export function deleteDoc(db: Db, ctx: Ctx, kind: string, id: number): void {
  const k = KINDS[kind]; if (!k) throw new AppError('INPUT', 'Unknown document type');
  const doc = one<any>(db, `SELECT * FROM ${k.table} WHERE id=?`, id); if (!doc) throw new AppError('NOT_FOUND', 'Document not found');
  for (const [t, col, what] of k.blockers ?? []) if (one(db, `SELECT 1 FROM ${t} WHERE ${col}=?`, id)) throw new AppError('LINKED', `This ${k.label} has ${what} linked to it. Delete that first.`);
  // A document that moved stock (purchase, production, sale) cannot be erased once later movements of the same items have been priced on top of it: that would silently re-price history. Use Reverse instead.
  if (doc.status === 'REVERSED' && (kind === 'purchase' || kind === 'production' || kind === 'sale')) throw new AppError('ALREADY_REVERSED', `This ${k.label} is already reversed. A reversed document stays in the records as history (it has no effect on stock or accounts), so it is kept.`);
  if ((kind === 'purchase' || kind === 'sale') && doc.status === 'POSTED' && one(db, "SELECT 1 FROM stock_transactions WHERE ref_id=? AND ((ref_type='REVERSAL' AND note=?) OR (ref_type='ADJUSTMENT' AND note=?))", id, `Reversal of ${doc.invoice_no}`, `Revaluation of ${doc.invoice_no}`))
    throw new AppError('EDITED', 'This document was edited, so its history must stay. Use Edit to correct it again, or Reverse to cancel it.');
  if (kind === 'purchase' || kind === 'production' || kind === 'sale') {
    const own = `(ref_id=${Number(id)} AND ref_type IN (${k.stock.map((s) => `'${s}'`).join(',')}))${doc.invoice_no ?? doc.order_no ? ` OR (ref_type='REVERSAL' AND ref_id=${Number(id)} AND note=${JSON.stringify(`Reversal of ${doc.invoice_no ?? doc.order_no}`).replace(/"/g, "'")})` : ''}`;
    const last = n(db, `SELECT MAX(id) v FROM stock_transactions WHERE ${own}`);
    if (last && one(db, `SELECT 1 FROM stock_transactions t WHERE t.id>? AND NOT (${own.replace(/ref_id/g, 't.ref_id').replace(/ref_type/g, 't.ref_type').replace(/note/g, 't.note')}) AND t.item_id IN (SELECT item_id FROM stock_transactions WHERE ${own}) AND t.warehouse_id IN (SELECT warehouse_id FROM stock_transactions WHERE ${own})`, last))
      throw new AppError('LATER_ACTIVITY', `Later stock movements use the same items after this ${k.label}. It can no longer be deleted without changing their costs. Use Reverse (or Edit) instead; both keep the history correct.`);
  }
  const maxJe = n(db, 'SELECT MAX(id) v FROM journal_entries'), maxSt = n(db, 'SELECT MAX(id) v FROM stock_transactions');
  if (doc.status !== 'REVERSED') k.undo(db, ctx, id);            // restores stock / books; a shortage (e.g. the stock was already used) stops the delete with a clear message
  const je = new Set<number>(); if (doc.journal_entry_id) je.add(doc.journal_entry_id);
  for (const r of all<{ id: number }>(db, 'SELECT id FROM journal_entries WHERE id>?', maxJe)) je.add(r.id);
  if (k.jeType) for (const r of all<{ id: number }>(db, 'SELECT id FROM journal_entries WHERE ref_type=? AND ref_id=?', k.jeType, id)) je.add(r.id);   // an edited document leaves earlier cancelled entries behind
  for (const r of all<{ id: number }>(db, `SELECT id FROM journal_entries WHERE reversal_of IN (${[...je].join(',') || 0})`)) je.add(r.id);
  const st = new Set<number>(all<{ id: number }>(db, 'SELECT id FROM stock_transactions WHERE id>?', maxSt).map((r) => r.id));
  if (k.stock.length) for (const r of all<{ id: number }>(db, `SELECT id FROM stock_transactions WHERE ref_id=? AND ref_type IN (${k.stock.map((s) => `'${s}'`).join(',')})`, id)) st.add(r.id);
  // Stock rows written when this document was reversed (earlier, or while editing) belong to it too, otherwise they stay behind as stock that never existed.
  const docNo = doc.invoice_no ?? doc.order_no;
  if (docNo) for (const r of all<{ id: number }>(db, "SELECT id FROM stock_transactions WHERE ref_type='REVERSAL' AND ref_id=? AND note=?", id, `Reversal of ${docNo}`)) st.add(r.id);
  if (kind === 'production' && doc.batch_no) for (const r of all<{ id: number }>(db, "SELECT id FROM stock_transactions WHERE ref_type='REVERSAL' AND ref_id=? AND batch_no=?", id, doc.batch_no)) st.add(r.id);   // older runs have no note
  for (const r of all<{ id: number }>(db, `SELECT id FROM stock_transactions WHERE reversal_of IN (${[...st].join(',') || 0})`)) st.add(r.id);
  db.exec('PRAGMA defer_foreign_keys = ON');
  const trig = all<{ name: string; sql: string }>(db, "SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name IN ('stock_transactions','journal_entries','journal_entry_lines')");
  for (const t of trig) db.exec(`DROP TRIGGER ${t.name}`);
  const ids = (s: Set<number>) => [...s].join(',') || '0';
  db.exec(`UPDATE journal_entries SET reversal_of=NULL WHERE id IN (${ids(je)}); UPDATE stock_transactions SET reversal_of=NULL WHERE id IN (${ids(st)});
    DELETE FROM journal_entry_lines WHERE entry_id IN (${ids(je)}); DELETE FROM stock_transactions WHERE id IN (${ids(st)});`);
  db.exec(`UPDATE ${k.table} SET journal_entry_id=NULL WHERE id=${Number(id)}`);
  db.exec(`DELETE FROM journal_entries WHERE id IN (${ids(je)})`);
  for (const [t, col] of k.children) db.exec(`DELETE FROM ${t} WHERE ${col}=${Number(id)}`);
  db.exec(`DELETE FROM ${k.table} WHERE id=${Number(id)}`);
  db.exec('UPDATE stock_cost SET qty = ROUND(COALESCE((SELECT SUM(qty_in-qty_out) FROM stock_transactions s WHERE s.warehouse_id=stock_cost.warehouse_id AND s.item_id=stock_cost.item_id),0),3)');   // keep every screen on the ledger total
  rebuildCosts(db);   // and the average cost on the remaining history
  for (const t of trig) db.exec(t.sql);
  audit(db, ctx, `${kind}.delete`, k.table, id, { number: doc.invoice_no ?? doc.order_no ?? doc.expense_no ?? doc.voucher_no ?? id, total: doc.total ?? doc.amount ?? null });
}

/** Permanent delete of master records and unapproved paperwork. Anything that already has transactions is refused with a plain message (mark it inactive instead). */
const MASTER: Record<string, { table: string; label: string; check?: (db: Db, ctx: Ctx, row: any) => void; before?: (db: Db, row: any) => void }> = {
  customer: { table: 'customers', label: 'customer' },
  supplier: { table: 'suppliers', label: 'supplier' },
  bank: { table: 'bank_accounts', label: 'bank account' },
  item: { table: 'items', label: 'item', before: (db, row) => {
    if (one(db, 'SELECT 1 FROM production_orders WHERE product_item_id=?', row.id)) return;
    db.exec(`DELETE FROM bom_headers WHERE product_item_id=${Number(row.id)}`); db.exec(`DELETE FROM products WHERE item_id=${Number(row.id)}`); } },
  bom: { table: 'bom_headers', label: 'bill of materials' },
  expenseAccount: { table: 'accounts', label: 'expense account', check: (_db, _c, row) => { if (row.is_system || row.type !== 'EXPENSE') throw new AppError('LINKED', 'System accounts cannot be deleted.'); } },
  user: { table: 'users', label: 'user', check: (db, ctx, row) => {
    if (row.id === ctx.userId) throw new AppError('LINKED', 'You cannot delete the account you are signed in with.');
    if (one(db, "SELECT 1 FROM roles WHERE id=? AND name='Owner'", row.role_id) && n(db, "SELECT COUNT(*) v FROM users u JOIN roles r ON r.id=u.role_id WHERE r.name='Owner' AND u.is_active=1") <= 1) throw new AppError('LINKED', 'This is the only Owner. Create another Owner first.'); } },
  return: { table: 'sales_returns', label: 'sales return', check: (_db, _c, r) => { if (r.approval_status === 'APPROVED') throw new AppError('LINKED', 'An approved return has posted stock and accounts. Delete or reverse its invoice instead.'); }, before: (db, r) => { db.exec(`DELETE FROM sales_return_items WHERE return_id=${Number(r.id)}`); } },
  replacement: { table: 'replacement_records', label: 'replacement', check: (_db, _c, r) => { if (r.approval_status === 'APPROVED') throw new AppError('LINKED', 'An approved replacement has posted stock and accounts and cannot be deleted.'); } },
  warranty: { table: 'warranty_claims', label: 'warranty claim', check: (_db, _c, r) => { if (r.replacement_id) throw new AppError('LINKED', 'This claim has a replacement linked to it.'); } },
};
export function deleteMaster(db: Db, ctx: Ctx, kind: string, id: number): void {
  const k = MASTER[kind]; if (!k) throw new AppError('INPUT', 'Unknown record type');
  const row = one<any>(db, `SELECT * FROM ${k.table} WHERE id=?`, id); if (!row) throw new AppError('NOT_FOUND', 'Record not found');
  k.check?.(db, ctx, row);
  db.exec('SAVEPOINT del_master');
  try { k.before?.(db, row); db.exec(`DELETE FROM ${k.table} WHERE id=${Number(id)}`); db.exec('RELEASE del_master'); }
  catch (e) { db.exec('ROLLBACK TO del_master'); db.exec('RELEASE del_master');
    throw new AppError('LINKED', `This ${k.label} is already used in transactions, so it cannot be deleted. Mark it inactive instead (edit it and untick Active).`); }
  audit(db, ctx, `${kind}.delete`, k.table, id, { name: row.name ?? row.username ?? row.sku ?? row.return_no ?? row.replacement_no ?? row.claim_no ?? id });
}
