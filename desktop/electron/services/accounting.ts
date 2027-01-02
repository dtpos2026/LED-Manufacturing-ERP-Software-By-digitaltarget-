import type { Db } from '../db/database';
import { AppError, Ctx, all, one, run, lastId, audit, postJournal, reverseJournal, cancelForEdit, today, ISO_DATE } from './core';

const nz = (v?: string) => v ?? null;
export const listAccounts = (db: Db) => all(db, `SELECT a.*, COALESCE((SELECT SUM(l.debit-l.credit) FROM journal_entry_lines l JOIN journal_entries e ON e.id=l.entry_id WHERE l.account_id=a.id AND e.is_posted=1),0) balance FROM accounts a WHERE a.is_active=1 ORDER BY a.code`);

/** Trial balance as of a date (all posted entries; reversals are separate mirror entries so they net out). */
export function trialBalance(db: Db, asOf = today()) {
  const rows = all<any>(db, `SELECT a.code, a.name, a.type, COALESCE(SUM(l.debit),0) debit, COALESCE(SUM(l.credit),0) credit FROM accounts a
    LEFT JOIN (SELECT l.* FROM journal_entry_lines l JOIN journal_entries e ON e.id=l.entry_id WHERE e.is_posted=1 AND e.entry_date<=?) l ON l.account_id=a.id GROUP BY a.id ORDER BY a.code`, asOf)
    .map((r) => ({ ...r, balanceDr: Math.max(0, r.debit - r.credit), balanceCr: Math.max(0, r.credit - r.debit) })).filter((r) => r.debit || r.credit);
  const t = rows.reduce((s, r) => ({ dr: s.dr + r.balanceDr, cr: s.cr + r.balanceCr }), { dr: 0, cr: 0 });
  return { asOf, rows, totalDebit: t.dr, totalCredit: t.cr, balanced: t.dr === t.cr };
}

/**
 * Production puts labour, freight and overhead (from the BOM) into the cost of the bulbs, crediting 5400. The real bills are entered as expenses. Each cost is matched with its own expense:
 * labour with 6000, freight with 6400, overhead with every other expense. Then, counted from the first day up to `upTo`:
 *  - the part of the expenses already inside the bulbs' cost is not charged a second time;
 *  - expenses beyond it are charged to profit;
 *  - cost put into bulbs with no expense entered yet is NOT profit: it is money still to be recorded (`unrecorded`), shown as a liability.
 */
function productionCost(db: Db, upTo: string) {
  const e = { labour: 0, freight: 0, overhead: 0 }, a = { labour: 0, freight: 0, overhead: 0 };
  for (const r of all<any>(db, `SELECT a.code, SUM(l.debit-l.credit) v FROM journal_entry_lines l JOIN journal_entries e ON e.id=l.entry_id JOIN accounts a ON a.id=l.account_id
    WHERE e.is_posted=1 AND e.entry_date<=? AND a.type='EXPENSE' AND a.code NOT IN ('5000','5100','5200','5300','5400') GROUP BY a.id`, upTo)) e[r.code === '6000' ? 'labour' : r.code === '6400' ? 'freight' : 'overhead'] += r.v;
  for (const r of all<any>(db, `SELECT l.credit-l.debit v, o.labour_cost lab, o.freight_cost fr, o.other_cost oth FROM journal_entry_lines l JOIN journal_entries e ON e.id=l.entry_id JOIN accounts a ON a.id=l.account_id
    LEFT JOIN production_orders o ON e.ref_type='PRODUCTION' AND o.id=e.ref_id WHERE e.is_posted=1 AND e.entry_date<=? AND a.code='5400'`, upTo)) {
    const sum = (r.lab ?? 0) + (r.fr ?? 0) + (r.oth ?? 0);
    if (sum > 0 && Math.abs(r.v) === sum) { const k = Math.sign(r.v); a.labour += k * r.lab; a.freight += k * r.fr; a.overhead += k * r.oth; } else a.labour += r.v;   // a hand-written 5400 entry counts as labour
  }
  let charged = 0, unrecorded = 0;
  for (const k of ['labour', 'freight', 'overhead'] as const) { const open = Math.max(0, a[k] - Math.max(0, e[k])); unrecorded += open; charged += e[k] - a[k] + open; }   // charged - unrecorded always equals booked - applied, so the books stay balanced
  return { charged, unrecorded };
}
const dayBefore = (iso: string) => { const d = new Date(iso + 'T00:00:00Z'); if (isNaN(+d)) return ''; d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

/** Profit & Loss for a period. Net sales, COGS (sold + replaced), gross profit, operating expenses, net profit. */
export function profitAndLoss(db: Db, from: string, to: string) {
  const rows = all<any>(db, `SELECT a.code, a.name, a.type, COALESCE(SUM(l.debit),0) debit, COALESCE(SUM(l.credit),0) credit FROM accounts a
    JOIN journal_entry_lines l ON l.account_id=a.id JOIN journal_entries e ON e.id=l.entry_id WHERE e.is_posted=1 AND e.entry_date BETWEEN ? AND ? AND a.type IN ('REVENUE','EXPENSE') GROUP BY a.id ORDER BY a.code`, from, to);
  const rev = rows.filter((r) => r.type === 'REVENUE').map((r) => ({ code: r.code, name: r.name, amount: r.credit - r.debit }));
  const exp = rows.filter((r) => r.type === 'EXPENSE').map((r) => ({ code: r.code, name: r.name, amount: r.debit - r.credit }));
  const sum = (a: { amount: number }[]) => a.reduce((s, x) => s + x.amount, 0);
  const cogsCodes = ['5000', '5100', '5200', '5300'];
  const cogs = exp.filter((e) => cogsCodes.includes(e.code)), opex = exp.filter((e) => !cogsCodes.includes(e.code) && e.code !== '5400');
  const end = productionCost(db, to), start = productionCost(db, dayBefore(from)), netSales = sum(rev), gross = sum(opex), net = to < from ? 0 : end.charged - start.charged;
  // inBulbs: expenses of this period that are already part of the bulbs' cost (so not charged twice). unrecorded: labour etc. inside the bulbs' cost, as of `to`, for which no expense was entered yet.
  return { from, to, revenue: rev, netSales, costOfSales: cogs, totalCostOfSales: sum(cogs), grossProfit: netSales - sum(cogs), expenses: opex, grossExpenses: gross, inBulbs: gross - net, unrecorded: end.unrecorded, totalExpenses: net, netProfit: netSales - sum(cogs) - net };
}

export function balanceSheet(db: Db, asOf = today()) {
  const tb = trialBalance(db, asOf).rows, { unrecorded } = productionCost(db, asOf);
  const bal = (type: string) => tb.filter((r) => r.type === type).map((r) => ({ code: r.code, name: r.name, amount: type === 'ASSET' ? r.debit - r.credit : r.credit - r.debit }));
  const assets = bal('ASSET'), liabilities = bal('LIABILITY'), equity = bal('EQUITY');
  if (unrecorded) liabilities.push({ code: '5400', name: 'Labour / overhead in product cost, not yet entered as expense', amount: unrecorded });   // same rule as the P&L, so both show the same profit
  const earnings = tb.filter((r) => r.type === 'REVENUE').reduce((s, r) => s + r.credit - r.debit, 0) - tb.filter((r) => r.type === 'EXPENSE').reduce((s, r) => s + r.debit - r.credit, 0) - unrecorded;
  const sum = (a: { amount: number }[]) => a.reduce((s, x) => s + x.amount, 0);
  const totalAssets = sum(assets), totalLE = sum(liabilities) + sum(equity) + earnings;
  return { asOf, assets, liabilities, equity, currentEarnings: earnings, totalAssets, totalLiabilities: sum(liabilities), totalEquity: sum(equity) + earnings, balanced: totalAssets === totalLE };
}

export function accountLedger(db: Db, code: string, from?: string, to?: string) {
  const acc = one<any>(db, 'SELECT * FROM accounts WHERE code=?', code); if (!acc) throw new AppError('NO_ACCOUNT', 'Account not found');
  const dir = ['ASSET', 'EXPENSE'].includes(acc.type) ? 1 : -1;
  const lines = all<any>(db, `SELECT e.id, e.entry_date date, e.entry_no, e.description, e.status, e.ref_type, l.debit, l.credit, l.party_type, l.party_id FROM journal_entry_lines l JOIN journal_entries e ON e.id=l.entry_id WHERE l.account_id=? AND e.is_posted=1 ORDER BY e.entry_date, e.id, l.id`, acc.id);
  const opening = from ? lines.filter((l) => l.date < from).reduce((s, l) => s + dir * (l.debit - l.credit), 0) : 0; let b = opening;
  const rows = lines.filter((l) => (!from || l.date >= from) && (!to || l.date <= to)).map((l) => ({ ...l, balance: (b += dir * (l.debit - l.credit)) }));
  return { account: acc, opening, rows, closing: b };
}
/** Cash book (code 1000) or bank book (a bank account's GL). */
export const cashBook = (db: Db, from?: string, to?: string) => accountLedger(db, '1000', from, to);
export const bankBook = (db: Db, bankAccountId: number, from?: string, to?: string) => {
  const b = one<any>(db, 'SELECT a.code FROM bank_accounts b JOIN accounts a ON a.id=b.gl_account_id WHERE b.id=?', bankAccountId); if (!b) throw new AppError('NO_BANK', 'Bank account not found');
  return accountLedger(db, b.code, from, to);
};
export const dayBook = (db: Db, from: string, to: string) => all(db, `SELECT e.id, e.entry_date date, e.entry_no, e.description, e.status, e.ref_type, (SELECT SUM(debit) FROM journal_entry_lines WHERE entry_id=e.id) amount FROM journal_entries e WHERE e.is_posted=1 AND e.entry_date BETWEEN ? AND ? ORDER BY e.entry_date DESC, e.id DESC`, from, to);
export const journalDetail = (db: Db, id: number) => ({ entry: one(db, 'SELECT * FROM journal_entries WHERE id=?', id), lines: all(db, 'SELECT l.*, a.code, a.name FROM journal_entry_lines l JOIN accounts a ON a.id=l.account_id WHERE l.entry_id=?', id) });

/** Manual journal voucher: must balance, at least two lines, only non-system-controlled accounts are allowed to avoid breaking sub-ledgers. */
export function manualJournal(db: Db, ctx: Ctx, x: { date: string; description: string; lines: { accountCode: string; debit?: number; credit?: number }[] }): number {
  if (!ISO_DATE.test(x.date)) throw new AppError('DATE', 'Enter a valid date');
  if (!x.description?.trim()) throw new AppError('DESC', 'Description is required');
  const ctl = new Set(['1100', '2000', '1200', '1210', '1230']);
  if (x.lines.some((l) => ctl.has(l.accountCode))) throw new AppError('CONTROL_ACCOUNT', 'Receivable, payable and inventory accounts are posted through their own screens.');
  const id = postJournal(db, ctx, { date: x.date, description: x.description.trim(), refType: 'MANUAL', lines: x.lines.map((l) => ({ account: l.accountCode, debit: l.debit, credit: l.credit })) });
  audit(db, ctx, 'journal.manual', 'journal_entries', id);
  return id;
}
/** Edit a manual journal: the old entry is cancelled (kept as history) and the corrected one posted. Entries created by documents are edited at their source. */
export function updateManualJournal(db: Db, ctx: Ctx, id: number, x: { date: string; description: string; lines: { accountCode: string; debit?: number; credit?: number }[] }): number {
  const e = one<any>(db, 'SELECT ref_type, status, entry_no FROM journal_entries WHERE id=?', id);
  if (!e) throw new AppError('NOT_FOUND', 'Entry not found');
  if (e.ref_type !== 'MANUAL') throw new AppError('USE_SOURCE', 'This entry belongs to a document (sale, purchase, voucher, expense...). Edit that document and this entry follows it.');
  if (e.status !== 'POSTED') throw new AppError('NOT_EDITABLE', 'This entry was already cancelled');
  const nid = manualJournal(db, ctx, x);
  cancelForEdit(db, ctx, id, `Edited, replaced by new entry`);
  audit(db, ctx, 'journal.edit', 'journal_entries', id, { replacedBy: nid }); return nid;
}
export function reverseEntry(db: Db, ctx: Ctx, id: number, reason: string, date = today()): number {
  const e = one<any>(db, 'SELECT ref_type FROM journal_entries WHERE id=?', id);
  if (!e) throw new AppError('NOT_FOUND', 'Entry not found');
  if (e.ref_type !== 'MANUAL') throw new AppError('USE_SOURCE', 'This entry belongs to a document. Reverse the document instead.');
  if (!reason.trim()) throw new AppError('REASON', 'A reason is required');
  const r = reverseJournal(db, ctx, id, date, reason); audit(db, ctx, 'journal.reverse', 'journal_entries', id, { reason }); return r;
}

export function addExpenseAccount(db: Db, ctx: Ctx, name: string): number {
  if (!name.trim()) throw new AppError('NAME', 'Name is required');
  const n = one<{ m: number }>(db, "SELECT COALESCE(MAX(CAST(code AS INTEGER)),6900) m FROM accounts WHERE code BETWEEN '6000' AND '6899'")!.m;
  const code = String(Math.max(n + 100, 6500));
  const id = lastId(run(db, "INSERT INTO accounts(code,name,type) VALUES (?,?, 'EXPENSE')", code, name.trim()));
  audit(db, ctx, 'account.create', 'accounts', id, { code, name }); return id;
}

// ---- operational reports ----
/** One row per sold product. The invoice-level discount is shared over its lines, so the report adds up to the invoice totals (and to net sales before returns). */
export function salesReport(db: Db, from: string, to: string, productId?: number, customerId?: number) {
  const rows = all<any>(db, `SELECT s.invoice_date date, s.id inv, s.invoice_no, c.name customer, l.product_item_id pid, i.name product, l.qty, l.rate, l.discount, l.amount, l.unit_cost, ROUND(l.qty*l.unit_cost) cost, s.status, s.subtotal, s.discount inv_disc
    FROM sales_items l JOIN sales_invoices s ON s.id=l.invoice_id JOIN customers c ON c.id=s.customer_id JOIN items i ON i.id=l.product_item_id
    WHERE s.invoice_date BETWEEN ? AND ? AND (? IS NULL OR s.customer_id=?) ORDER BY s.invoice_date, s.id, l.id`, from, to, customerId ?? null, customerId ?? null);
  let inv = 0, seen = 0, given = 0;
  return rows.map(({ inv: id, pid, cost, subtotal, inv_disc, ...r }) => {
    if (id !== inv) { inv = id; seen = 0; given = 0; }
    seen += r.amount; const upTo = subtotal > 0 ? Math.round((inv_disc * seen) / subtotal) : 0, share = upTo - given; given = upTo;
    const amount = r.amount - share; return { ...r, pid, discount: r.discount + share, amount, profit: amount - cost };
  }).filter((r) => !productId || r.pid === productId);
}
export const purchaseReport = (db: Db, from: string, to: string, itemId?: number, supplierId?: number) => all<any>(db, `SELECT p.invoice_date date, p.invoice_no, s.name supplier, i.name item, l.qty, l.rate, l.amount, l.freight_alloc, l.amount+l.freight_alloc total, p.status
  FROM purchase_items l JOIN purchase_invoices p ON p.id=l.invoice_id JOIN suppliers s ON s.id=p.supplier_id JOIN items i ON i.id=l.item_id
  WHERE p.invoice_date BETWEEN ? AND ? AND (? IS NULL OR l.item_id=?) AND (? IS NULL OR p.supplier_id=?) ORDER BY p.invoice_date, p.id`, from, to, itemId ?? null, itemId ?? null, supplierId ?? null, supplierId ?? null);
export const productionReport = (db: Db, from: string, to: string, productId?: number) => all(db, `SELECT o.production_date date, o.order_no, o.batch_no, i.name product, o.qty_produced qty, o.raw_material_cost + o.misc_material_cost material, o.labour_cost labour, o.other_cost + o.freight_cost other, o.wastage_cost wastage, o.total_cost, o.unit_cost, o.status
  FROM production_orders o JOIN items i ON i.id=o.product_item_id WHERE o.production_date BETWEEN ? AND ? AND (? IS NULL OR o.product_item_id=?) ORDER BY o.production_date, o.id`, from, to, productId ?? null, productId ?? null);
export const inventoryValuation = (db: Db) => all(db, `SELECT w.name warehouse, i.sku, i.name, i.unit, i.min_stock, c.qty, c.avg_cost, ROUND(c.qty*c.avg_cost) value FROM stock_cost c JOIN items i ON i.id=c.item_id JOIN warehouses w ON w.id=c.warehouse_id WHERE c.qty>0 ORDER BY w.id, i.name`);
export const lowStockReport = (db: Db) => all(db, `SELECT i.sku, i.name, i.unit, i.min_stock, COALESCE(SUM(c.qty),0) qty FROM items i LEFT JOIN stock_cost c ON c.item_id=i.id AND c.warehouse_id IN (SELECT id FROM warehouses WHERE code<>'DEFECTIVE') WHERE i.is_active=1 AND i.min_stock>0 GROUP BY i.id HAVING qty<=i.min_stock ORDER BY qty-i.min_stock`);
export const receivablesReport = (db: Db) => all(db, 'SELECT c.code, c.name, c.phone, MAX(b.balance,0) balance, MAX(-b.balance,0) advance FROM customer_balances b JOIN customers c ON c.id=b.customer_id WHERE b.balance<>0 ORDER BY b.balance DESC');
export const payablesReport = (db: Db) => all(db, 'SELECT s.code, s.name, s.phone, MAX(b.balance,0) balance, MAX(-b.balance,0) advance FROM supplier_balances b JOIN suppliers s ON s.id=b.supplier_id WHERE b.balance<>0 ORDER BY b.balance DESC');
export const wastageReport = (db: Db, from: string, to: string) => all(db, `SELECT o.production_date date, o.order_no, o.batch_no, i.name item, c.required_qty, c.actual_qty, c.wastage_qty, ROUND(c.wastage_qty*c.unit_cost) cost FROM production_consumption c JOIN production_orders o ON o.id=c.order_id JOIN items i ON i.id=c.item_id WHERE c.wastage_qty>0 AND o.status='COMPLETED' AND o.production_date BETWEEN ? AND ? ORDER BY o.production_date`, from, to);
export const defectiveReport = (db: Db) => all(db, `SELECT i.sku, i.name, c.qty FROM stock_cost c JOIN items i ON i.id=c.item_id JOIN warehouses w ON w.id=c.warehouse_id WHERE w.code='DEFECTIVE' AND c.qty>0 ORDER BY i.name`);
export const auditLog = (db: Db, from?: string, to?: string, q = '', limit = 500) => all(db, `SELECT * FROM audit_logs WHERE (? IS NULL OR substr(at,1,10)>=?) AND (? IS NULL OR substr(at,1,10)<=?) AND (action LIKE ? OR COALESCE(username,'') LIKE ? OR COALESCE(details,'') LIKE ?) ORDER BY id DESC LIMIT ?`, nz(from), nz(from), nz(to), nz(to), `%${q}%`, `%${q}%`, `%${q}%`, limit);
