import { z } from 'zod';
import { appliedCredits, withDue } from './dues';
import type { Db } from '../db/database';
import { AppError, Ctx, capMoney, all, one, run, lastId, nextNo, audit, postJournal, reverseJournal, cancelForEdit, stockIn, stockOut, warehouseId, cashAccount, today, ISO_DATE } from './core';

const Method = z.enum(['CASH', 'BANK', 'CREDIT']);
const PurchaseIn = z.object({
  supplierId: z.number().int(), date: z.string().regex(ISO_DATE).optional(), supplierRef: z.string().max(60).optional(),
  freight: z.number().int().min(0).default(0), paid: z.number().int().min(0).default(0),
  method: Method.default('CREDIT'), bankAccountId: z.number().int().optional().nullable(), notes: z.string().max(300).optional(),
  lines: z.array(z.object({ itemId: z.number().int(), qty: z.number().positive(), rate: z.number().min(0).max(1e12) })).min(1, 'Add at least one item'),
});
const status = (paid: number, total: number) => (paid <= 0 ? 'UNPAID' : paid >= total ? 'PAID' : 'PARTIAL');

type PIn = z.infer<typeof PurchaseIn>;
function prepare(db: Db, p: PIn) {
  if (!one(db, 'SELECT 1 FROM suppliers WHERE id=? AND is_active=1', p.supplierId)) throw new AppError('NO_SUPPLIER', 'Select a valid supplier');
  const lines = p.lines.map((l) => {
    const it = one<any>(db, 'SELECT item_type, name FROM items WHERE id=? AND is_active=1', l.itemId);
    if (!it || it.item_type === 'FINISHED') throw new AppError('BAD_ITEM', 'Purchases are for raw and miscellaneous materials only');
    return { ...l, amount: Math.round(l.qty * l.rate), alloc: 0 };
  });
  const subtotal = lines.reduce((s, l) => s + l.amount, 0), total = subtotal + p.freight;
  capMoney(subtotal, total, p.paid, p.freight, ...lines.map((l) => l.qty * l.rate));
  if (p.paid > total) throw new AppError('OVERPAID', 'Paid amount cannot exceed the invoice total');
  if (p.method === 'CREDIT' && p.paid > 0) throw new AppError('METHOD', 'Choose Cash or Bank for the paid amount');
  let left = p.freight;
  lines.forEach((l, i) => { l.alloc = i === lines.length - 1 ? left : Math.floor((p.freight * l.amount) / (subtotal || 1)); left -= l.alloc; });
  return { lines, subtotal, total };
}
/** Writes the lines, the stock-in and the journal of a purchase (used by create and by edit). */
function postBody(db: Db, ctx: Ctx, id: number, no: string, p: PIn, date: string, lines: ReturnType<typeof prepare>['lines'], total: number, stock = true): void {
  const wh = warehouseId(db, 'ASSEMBLY');
  for (const l of lines) {
    run(db, 'INSERT INTO purchase_items(invoice_id,item_id,qty,rate,amount,freight_alloc) VALUES (?,?,?,?,?,?)', id, l.itemId, l.qty, l.rate, l.amount, l.alloc);
    if (stock) stockIn(db, { date, wh, item: l.itemId, qty: l.qty, unitCost: (l.amount + l.alloc) / l.qty, refType: 'PURCHASE', refId: id });
  }
  const party = { type: 'SUPPLIER' as const, id: p.supplierId };
  const j = postJournal(db, ctx, { date, description: `Purchase ${no}`, refType: 'PURCHASE', refId: id, lines: [
    { account: '1200', debit: total }, { account: '2000', credit: total, party },
    ...(p.paid > 0 ? [{ account: '2000', debit: p.paid, party }, { account: cashAccount(db, p.method as 'CASH' | 'BANK', p.bankAccountId), credit: p.paid }] : []) ] });
  run(db, 'UPDATE purchase_invoices SET journal_entry_id=? WHERE id=?', j, id);
}

/** Purchase of raw/misc material into the Assembly Unit. Freight is spread over lines in proportion to value so it lands in item cost. */
export function createPurchase(db: Db, ctx: Ctx, input: unknown): number {
  const p = PurchaseIn.parse(input), date = p.date ?? today();
  const { lines, subtotal, total } = prepare(db, p);
  const no = nextNo(db, 'purchase');
  const id = lastId(run(db, 'INSERT INTO purchase_invoices(invoice_no,supplier_invoice_ref,supplier_id,invoice_date,subtotal,freight,total,paid_amount,payment_method,bank_account_id,payment_status,notes,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    no, p.supplierRef ?? null, p.supplierId, date, subtotal, p.freight, total, p.paid, p.paid > 0 ? p.method : 'CREDIT', p.bankAccountId ?? null, status(p.paid, total), p.notes ?? null, ctx.userId));
  postBody(db, ctx, id, no, p, date, lines, total);
  audit(db, ctx, 'purchase.create', 'purchase_invoices', id, { no, total });
  return id;
}

/** Turns the low-level "insufficient stock" into a message the user can act on (the material was already used or sold). */
function usedGuard<T>(db: Db, no: string, itemId: number, fn: () => T): T {
  try { return fn(); } catch (e: any) {
    if (e?.code === 'INSUFFICIENT_STOCK' || /INSUFFICIENT_STOCK/.test(String(e?.message))) {
      const n = one<{ name: string }>(db, 'SELECT name FROM items WHERE id=?', itemId)?.name ?? 'this material';
      throw new AppError('MATERIAL_USED', `${n} from ${no} has already been used in production (or moved). Only what is still in stock can be taken back. Raise the quantity instead, or reverse the production run that used it first.`);
    }
    throw e;
  }
}

/** Takes a posted purchase back out of stock and books (shared by reverse and edit). */
function unpost(db: Db, ctx: Ctx, p: any, reason: string, date: string): number {
  const wh = warehouseId(db, 'ASSEMBLY'); let removed = 0;
  for (const l of all<any>(db, 'SELECT * FROM purchase_items WHERE invoice_id=?', p.id)) {
    const c = usedGuard(db, p.invoice_no, l.item_id, () => stockOut(db, { date, wh, item: l.item_id, qty: l.qty, refType: 'REVERSAL', refId: p.id, note: `Reversal of ${p.invoice_no}` }));
    removed += Math.round(l.qty * c);
  }
  const jr = reverseJournal(db, ctx, p.journal_entry_id, date, reason);
  // The cost removed from stock can differ slightly from the original value if the average moved; the difference is booked, not hidden.
  const diff = p.total - removed;
  if (diff !== 0) postJournal(db, ctx, { date, description: `Cost variance on reversal of ${p.invoice_no}`, refType: 'PURCHASE', refId: p.id, lines: [{ account: '5300', debit: diff < 0 ? -diff : 0, credit: diff > 0 ? diff : 0 }, { account: '1200', debit: diff > 0 ? diff : 0, credit: diff < 0 ? -diff : 0 }] });
  return jr;
}

/**
 * Edit a posted purchase (wrong qty / rate / supplier / date...). The old stock-in and entry are cancelled and the corrected ones posted, under the SAME invoice number.
 * "Paid now" is the amount paid with the invoice itself; payments made later (Pay supplier) are kept and counted on top.
 */
export function updatePurchase(db: Db, ctx: Ctx, id: number, input: unknown): number {
  const p = PurchaseIn.parse(input), old = one<any>(db, 'SELECT * FROM purchase_invoices WHERE id=?', id);
  if (!old || old.status !== 'POSTED') throw new AppError('NOT_EDITABLE', 'Only a posted purchase can be edited');
  const later = one<{ v: number }>(db, "SELECT COALESCE(SUM(amount),0) v FROM payments WHERE purchase_invoice_id=? AND status='POSTED'", id)!.v;
  const date = p.date ?? old.invoice_date;
  const { lines, subtotal, total } = prepare(db, p);
  if (p.paid + later > total) throw new AppError('OVERPAID', `Payments already made against this invoice (PKR ${((p.paid + later) / 100).toLocaleString('en-PK')}) are more than the new total. Lower the "Paid now", or reverse a payment first.`);
  // What this invoice put into stock before (qty and landed value per item) versus what it should have put in.
  const was = new Map<number, { q: number; a: number }>(), now = new Map<number, { q: number; a: number }>();
  for (const l of all<any>(db, 'SELECT * FROM purchase_items WHERE invoice_id=?', id)) { const c = was.get(l.item_id) ?? { q: 0, a: 0 }; c.q += l.qty; c.a += l.amount + (l.freight_alloc ?? 0); was.set(l.item_id, c); }
  for (const l of lines) { const c = now.get(l.itemId) ?? { q: 0, a: 0 }; c.q += l.qty; c.a += l.amount + l.alloc; now.set(l.itemId, c); }
  const wh = warehouseId(db, 'ASSEMBLY'); let stockDelta = 0;
  for (const item of new Set([...was.keys(), ...now.keys()])) {
    const o = was.get(item) ?? { q: 0, a: 0 }, n = now.get(item) ?? { q: 0, a: 0 }, d = Math.round((n.q - o.q) * 1000) / 1000, dV = n.a - o.a;
    const cur = () => one<{ qty: number; avg_cost: number }>(db, 'SELECT qty, avg_cost FROM stock_cost WHERE warehouse_id=? AND item_id=?', wh, item) ?? { qty: 0, avg_cost: 0 };
    const c0 = cur(), v0 = c0.qty * c0.avg_cost;
    if (d > 0) stockIn(db, { date, wh, item, qty: d, unitCost: n.q > 0 ? n.a / n.q : 0, refType: 'PURCHASE', refId: id });
    else if (d < 0) usedGuard(db, old.invoice_no, item, () => stockOut(db, { date, wh, item, qty: -d, refType: 'REVERSAL', refId: id, note: `Reversal of ${old.invoice_no}` }));
    // A price/freight correction re-values what is still on hand (out and in at the corrected cost), so average cost follows the invoice.
    const c1 = cur(), target = Math.max(0, v0 + dV);
    if (c1.qty > 0.0005 && Math.abs(target - c1.qty * c1.avg_cost) > 0.5) {
      const note = `Revaluation of ${old.invoice_no}`, q = c1.qty;
      stockOut(db, { date, wh, item, qty: q, refType: 'ADJUSTMENT', refId: id, note });
      stockIn(db, { date, wh, item, qty: q, unitCost: target / q, refType: 'ADJUSTMENT', refId: id, note });
    }
    const c2 = cur(); stockDelta += c2.qty * c2.avg_cost - v0;
  }
  const jr = cancelForEdit(db, ctx, old.journal_entry_id, `Edited ${old.invoice_no}`);
  run(db, 'DELETE FROM purchase_items WHERE invoice_id=?', id);
  run(db, 'UPDATE purchase_invoices SET supplier_invoice_ref=?, supplier_id=?, invoice_date=?, subtotal=?, freight=?, total=?, paid_amount=?, payment_method=?, bank_account_id=?, payment_status=?, notes=? WHERE id=?',
    p.supplierRef ?? null, p.supplierId, date, subtotal, p.freight, total, p.paid + later, p.paid > 0 ? p.method : old.payment_method === 'CREDIT' ? 'CREDIT' : old.payment_method, p.bankAccountId ?? null, status(p.paid + later, total), p.notes ?? null, id);
  postBody(db, ctx, id, old.invoice_no, p, date, lines, total, false);
  // Books moved by (new total - old total); stock moved by stockDelta. Any rounding / fully-consumed difference is booked visibly, never hidden.
  const diff = Math.round((total - old.total) - stockDelta);
  if (diff !== 0) postJournal(db, ctx, { date, description: `Cost variance on edit of ${old.invoice_no}`, refType: 'PURCHASE', refId: id, lines: [{ account: '5300', debit: diff > 0 ? diff : 0, credit: diff < 0 ? -diff : 0 }, { account: '1200', debit: diff < 0 ? -diff : 0, credit: diff > 0 ? diff : 0 }] });
  if (old.supplier_id !== p.supplierId) {
    // Payments already made against this invoice move to the new supplier: their entries are re-posted on the new supplier's account, so both statements stay correct.
    for (const r of all<any>(db, "SELECT * FROM payments WHERE purchase_invoice_id=? AND status='POSTED'", id)) {
      cancelForEdit(db, ctx, r.journal_entry_id, `Invoice ${old.invoice_no} moved to another supplier`);
      const pj = postJournal(db, ctx, { date: r.voucher_date, description: `Payment ${r.voucher_no}`, refType: 'PAYMENT', refId: r.id, lines: [{ account: '2000', debit: r.amount, party: { type: 'SUPPLIER', id: p.supplierId } }, { account: cashAccount(db, r.method, r.bank_account_id), credit: r.amount }] });
      run(db, 'UPDATE payments SET supplier_id=?, journal_entry_id=? WHERE id=?', p.supplierId, pj, r.id);
    }
  }
  audit(db, ctx, 'purchase.edit', 'purchase_invoices', id, { no: old.invoice_no, before: old.total, after: total, journal: jr });
  return id;
}

export function listPurchases(db: Db, from?: string, to?: string, supplierId?: number) {
  const cr = appliedCredits(db, 'SUPPLIER', supplierId);
  return all<any>(db, `SELECT p.*, s.name supplier_name FROM purchase_invoices p JOIN suppliers s ON s.id=p.supplier_id WHERE (? IS NULL OR p.invoice_date>=?) AND (? IS NULL OR p.invoice_date<=?) AND (? IS NULL OR p.supplier_id=?) ORDER BY p.invoice_date DESC, p.id DESC`, from ?? null, from ?? null, to ?? null, to ?? null, supplierId ?? null, supplierId ?? null).map((r) => withDue(r, cr));
}
export function getPurchase(db: Db, id: number) {
  const h = one<any>(db, 'SELECT p.*, s.name supplier_name FROM purchase_invoices p JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=?', id);
  if (!h) return null;
  const later = one<{ v: number }>(db, "SELECT COALESCE(SUM(amount),0) v FROM payments WHERE purchase_invoice_id=? AND status='POSTED'", id)!.v;
  return { ...withDue(h, appliedCredits(db, 'SUPPLIER', h.supplier_id)), later_paid: later, lines: all(db, 'SELECT l.*, i.name, i.sku, i.unit FROM purchase_items l JOIN items i ON i.id=l.item_id WHERE l.invoice_id=?', id) };
}

/** Controlled reversal: stock leaves again, journal is mirrored, invoice flagged REVERSED. Nothing is deleted. */
export function reversePurchase(db: Db, ctx: Ctx, id: number, reason: string, date = today()): void {
  if (!reason.trim()) throw new AppError('REASON', 'A reason is required');
  const p = one<any>(db, 'SELECT * FROM purchase_invoices WHERE id=?', id);
  if (!p || p.status === 'REVERSED') throw new AppError('ALREADY_REVERSED', 'Purchase is missing or already reversed');
  if (one(db, "SELECT 1 FROM payments WHERE purchase_invoice_id=? AND status='POSTED'", id)) throw new AppError('HAS_PAYMENTS', 'Reverse the payment vouchers linked to this invoice first');
  const jr = unpost(db, ctx, p, reason, date);
  run(db, "UPDATE purchase_invoices SET status='REVERSED' WHERE id=?", id);
  audit(db, ctx, 'purchase.reverse', 'purchase_invoices', id, { reason, journal: jr });
}

// ---- vouchers ----
const VoucherIn = z.object({ partyId: z.number().int(), amount: z.number().int().positive().max(1e13), method: z.enum(['CASH', 'BANK']).default('CASH'),
  bankAccountId: z.number().int().optional().nullable(), date: z.string().regex(ISO_DATE).optional(), invoiceId: z.number().int().optional().nullable(), notes: z.string().max(300).optional() });

function applyToInvoice(db: Db, table: 'purchase_invoices' | 'sales_invoices', invoiceId: number, partyCol: string, partyId: number, amount: number, sign: 1 | -1) {
  const inv = one<any>(db, `SELECT * FROM ${table} WHERE id=?`, invoiceId);
  if (!inv || inv[partyCol] !== partyId || inv.status !== 'POSTED') throw new AppError('BAD_INVOICE', 'Invoice not found for this party');
  const paid = inv.paid_amount + sign * amount;
  if (paid > inv.total || paid < 0) throw new AppError('OVERPAID', 'Amount exceeds the invoice balance');
  run(db, `UPDATE ${table} SET paid_amount=?, payment_status=? WHERE id=?`, paid, status(paid, inv.total), invoiceId);
}

export function paySupplier(db: Db, ctx: Ctx, input: unknown): number {
  const v = VoucherIn.parse(input), date = v.date ?? today();
  if (!one(db, 'SELECT 1 FROM suppliers WHERE id=?', v.partyId)) throw new AppError('NO_SUPPLIER', 'Select a valid supplier');
  if (v.invoiceId) applyToInvoice(db, 'purchase_invoices', v.invoiceId, 'supplier_id', v.partyId, v.amount, 1);
  const no = nextNo(db, 'payment');
  const id = lastId(run(db, 'INSERT INTO payments(voucher_no,voucher_date,supplier_id,purchase_invoice_id,amount,method,bank_account_id,notes,created_by) VALUES (?,?,?,?,?,?,?,?,?)', no, date, v.partyId, v.invoiceId ?? null, v.amount, v.method, v.bankAccountId ?? null, v.notes ?? null, ctx.userId));
  const j = postJournal(db, ctx, { date, description: `Payment ${no}`, refType: 'PAYMENT', refId: id, lines: [{ account: '2000', debit: v.amount, party: { type: 'SUPPLIER', id: v.partyId } }, { account: cashAccount(db, v.method, v.bankAccountId), credit: v.amount }] });
  run(db, 'UPDATE payments SET journal_entry_id=? WHERE id=?', j, id);
  audit(db, ctx, 'payment.create', 'payments', id, { no, amount: v.amount });
  return id;
}
export function receiveFromCustomer(db: Db, ctx: Ctx, input: unknown): number {
  const v = VoucherIn.parse(input), date = v.date ?? today();
  if (!one(db, 'SELECT 1 FROM customers WHERE id=?', v.partyId)) throw new AppError('NO_CUSTOMER', 'Select a valid customer');
  if (v.invoiceId) applyToInvoice(db, 'sales_invoices', v.invoiceId, 'customer_id', v.partyId, v.amount, 1);
  const no = nextNo(db, 'receipt');
  const id = lastId(run(db, 'INSERT INTO receipts(voucher_no,voucher_date,customer_id,sales_invoice_id,amount,method,bank_account_id,notes,created_by) VALUES (?,?,?,?,?,?,?,?,?)', no, date, v.partyId, v.invoiceId ?? null, v.amount, v.method, v.bankAccountId ?? null, v.notes ?? null, ctx.userId));
  const j = postJournal(db, ctx, { date, description: `Receipt ${no}`, refType: 'RECEIPT', refId: id, lines: [{ account: cashAccount(db, v.method, v.bankAccountId), debit: v.amount }, { account: '1100', credit: v.amount, party: { type: 'CUSTOMER', id: v.partyId } }] });
  run(db, 'UPDATE receipts SET journal_entry_id=? WHERE id=?', j, id);
  audit(db, ctx, 'receipt.create', 'receipts', id, { no, amount: v.amount });
  return id;
}
/**
 * Edit a posted payment / receipt voucher (amount, date, cash or bank, the invoice it settles, notes). The voucher number stays;
 * the old entry is cancelled, the invoice balance re-worked and the corrected entry posted.
 */
export function updateVoucher(db: Db, ctx: Ctx, kind: 'PAYMENT' | 'RECEIPT', id: number, input: unknown): number {
  const pay = kind === 'PAYMENT', t = pay ? 'payments' : 'receipts', partyCol = pay ? 'supplier_id' : 'customer_id', invCol = pay ? 'purchase_invoice_id' : 'sales_invoice_id';
  const v = VoucherIn.parse(input), old = one<any>(db, `SELECT * FROM ${t} WHERE id=?`, id), date = v.date ?? old?.voucher_date;
  if (!old || old.status !== 'POSTED') throw new AppError('NOT_EDITABLE', 'Only a posted voucher can be edited');
  if (!one(db, `SELECT 1 FROM ${pay ? 'suppliers' : 'customers'} WHERE id=?`, v.partyId)) throw new AppError('NO_PARTY', pay ? 'Select a valid supplier' : 'Select a valid customer');
  const invTable = pay ? 'purchase_invoices' : 'sales_invoices', invParty = pay ? 'supplier_id' : 'customer_id';
  if (old[invCol]) applyToInvoice(db, invTable, old[invCol], invParty, old[partyCol], old.amount, -1);
  if (v.invoiceId) applyToInvoice(db, invTable, v.invoiceId, invParty, v.partyId, v.amount, 1);
  cancelForEdit(db, ctx, old.journal_entry_id, `Edited ${old.voucher_no}`);
  run(db, `UPDATE ${t} SET voucher_date=?, ${partyCol}=?, ${invCol}=?, amount=?, method=?, bank_account_id=?, notes=? WHERE id=?`, date, v.partyId, v.invoiceId ?? null, v.amount, v.method, v.bankAccountId ?? null, v.notes ?? null, id);
  const cash = cashAccount(db, v.method, v.bankAccountId);
  const j = pay
    ? postJournal(db, ctx, { date, description: `Payment ${old.voucher_no}`, refType: 'PAYMENT', refId: id, lines: [{ account: '2000', debit: v.amount, party: { type: 'SUPPLIER', id: v.partyId } }, { account: cash, credit: v.amount }] })
    : postJournal(db, ctx, { date, description: `Receipt ${old.voucher_no}`, refType: 'RECEIPT', refId: id, lines: [{ account: cash, debit: v.amount }, { account: '1100', credit: v.amount, party: { type: 'CUSTOMER', id: v.partyId } }] });
  run(db, `UPDATE ${t} SET journal_entry_id=? WHERE id=?`, j, id);
  audit(db, ctx, `${kind.toLowerCase()}.edit`, t, id, { no: old.voucher_no, before: old.amount, after: v.amount });
  return id;
}
/** Open (unsettled) invoices of one party, plus the one the voucher currently settles, for the edit screen. */
export function openInvoices(db: Db, kind: 'PAYMENT' | 'RECEIPT', partyId: number, keepId?: number) {
  return kind === 'PAYMENT'
    ? all(db, "SELECT id, invoice_no no, invoice_date date, total, paid_amount paid FROM purchase_invoices WHERE supplier_id=? AND status='POSTED' AND (total>paid_amount OR id=?) ORDER BY invoice_date, id", partyId, keepId ?? 0)
    : all(db, "SELECT id, invoice_no no, invoice_date date, total, paid_amount paid FROM sales_invoices WHERE customer_id=? AND status='POSTED' AND (total>paid_amount OR id=?) ORDER BY invoice_date, id", partyId, keepId ?? 0);
}
export function reverseVoucher(db: Db, ctx: Ctx, kind: 'PAYMENT' | 'RECEIPT', id: number, reason: string, date = today()): void {
  if (!reason.trim()) throw new AppError('REASON', 'A reason is required');
  const t = kind === 'PAYMENT' ? 'payments' : 'receipts';
  const v = one<any>(db, `SELECT * FROM ${t} WHERE id=?`, id);
  if (!v || v.status === 'REVERSED') throw new AppError('ALREADY_REVERSED', 'Voucher is missing or already reversed');
  const inv = kind === 'PAYMENT' ? v.purchase_invoice_id : v.sales_invoice_id;
  if (inv) applyToInvoice(db, kind === 'PAYMENT' ? 'purchase_invoices' : 'sales_invoices', inv, kind === 'PAYMENT' ? 'supplier_id' : 'customer_id', kind === 'PAYMENT' ? v.supplier_id : v.customer_id, v.amount, -1);
  reverseJournal(db, ctx, v.journal_entry_id, date, reason);
  run(db, `UPDATE ${t} SET status='REVERSED' WHERE id=?`, id);
  audit(db, ctx, `${kind.toLowerCase()}.reverse`, t, id, { reason });
}

// ---- expenses ----
const ExpenseIn = z.object({ accountCode: z.string(), amount: z.number().int().positive().max(1e13), method: z.enum(['CASH', 'BANK']).default('CASH'), bankAccountId: z.number().int().optional().nullable(), date: z.string().regex(ISO_DATE).optional(), description: z.string().max(200).optional() });
export function createExpense(db: Db, ctx: Ctx, input: unknown): number {
  const e = ExpenseIn.parse(input), date = e.date ?? today();
  const acc = one<any>(db, "SELECT id, type FROM accounts WHERE code=? AND is_active=1", e.accountCode);
  if (!acc || acc.type !== 'EXPENSE') throw new AppError('BAD_ACCOUNT', 'Choose an expense account');
  const no = nextNo(db, 'expense');
  const id = lastId(run(db, 'INSERT INTO expenses(expense_no,expense_date,account_id,amount,payment_method,bank_account_id,description,created_by) VALUES (?,?,?,?,?,?,?,?)', no, date, acc.id, e.amount, e.method, e.bankAccountId ?? null, e.description ?? null, ctx.userId));
  const j = postJournal(db, ctx, { date, description: `Expense ${no}${e.description ? ' - ' + e.description : ''}`, refType: 'EXPENSE', refId: id, lines: [{ account: acc.id, debit: e.amount }, { account: cashAccount(db, e.method, e.bankAccountId), credit: e.amount }] });
  run(db, 'UPDATE expenses SET journal_entry_id=? WHERE id=?', j, id);
  audit(db, ctx, 'expense.create', 'expenses', id, { no, amount: e.amount });
  return id;
}
/** Correct an expense (account, amount, date, cash/bank, description) under the SAME expense number: the old entry is cancelled, the new one posted. */
export function updateExpense(db: Db, ctx: Ctx, id: number, input: unknown): number {
  const e = ExpenseIn.parse(input), old = one<any>(db, 'SELECT * FROM expenses WHERE id=?', id), date = e.date ?? old?.expense_date ?? today();
  if (!old || old.status !== 'POSTED') throw new AppError('NOT_EDITABLE', 'Only a posted expense can be edited');
  const acc = one<any>(db, "SELECT id, type FROM accounts WHERE code=? AND is_active=1", e.accountCode);
  if (!acc || acc.type !== 'EXPENSE') throw new AppError('BAD_ACCOUNT', 'Choose an expense account');
  cancelForEdit(db, ctx, old.journal_entry_id, `Edited ${old.expense_no}`);
  run(db, 'UPDATE expenses SET expense_date=?, account_id=?, amount=?, payment_method=?, bank_account_id=?, description=? WHERE id=?', date, acc.id, e.amount, e.method, e.bankAccountId ?? null, e.description ?? null, id);
  const j = postJournal(db, ctx, { date, description: `Expense ${old.expense_no}${e.description ? ' - ' + e.description : ''}`, refType: 'EXPENSE', refId: id, lines: [{ account: acc.id, debit: e.amount }, { account: cashAccount(db, e.method, e.bankAccountId), credit: e.amount }] });
  run(db, 'UPDATE expenses SET journal_entry_id=? WHERE id=?', j, id);
  audit(db, ctx, 'expense.edit', 'expenses', id, { no: old.expense_no, before: old.amount, after: e.amount });
  return id;
}
export function reverseExpense(db: Db, ctx: Ctx, id: number, reason: string, date = today()): void {
  if (!reason.trim()) throw new AppError('REASON', 'A reason is required');
  const e = one<any>(db, 'SELECT * FROM expenses WHERE id=?', id);
  if (!e || e.status === 'REVERSED') throw new AppError('ALREADY_REVERSED', 'Expense is missing or already reversed');
  reverseJournal(db, ctx, e.journal_entry_id, date, reason);
  run(db, "UPDATE expenses SET status='REVERSED' WHERE id=?", id);
  audit(db, ctx, 'expense.reverse', 'expenses', id, { reason });
}
export const listExpenses = (db: Db, from?: string, to?: string) => all(db, `SELECT e.*, a.code account_code, a.name account_name FROM expenses e JOIN accounts a ON a.id=e.account_id WHERE (? IS NULL OR e.expense_date>=?) AND (? IS NULL OR e.expense_date<=?) ORDER BY e.expense_date DESC, e.id DESC`, from ?? null, from ?? null, to ?? null, to ?? null);

export function saveBankAccount(db: Db, ctx: Ctx, x: { name: string; accountNo?: string; bankName?: string; openingBalance?: number }): number {
  if (!x.name?.trim()) throw new AppError('NAME', 'Name is required');
  const code = String(1010 + 1 + (one<{ n: number }>(db, 'SELECT COUNT(*) n FROM bank_accounts')!.n)); // 1011, 1012...
  const gl = lastId(run(db, "INSERT INTO accounts(code,name,type,is_system) VALUES (?,?, 'ASSET',0)", code, `Bank - ${x.name.trim()}`));
  const id = lastId(run(db, 'INSERT INTO bank_accounts(name,account_no,bank_name,gl_account_id,opening_balance) VALUES (?,?,?,?,?)', x.name.trim(), x.accountNo ?? null, x.bankName ?? null, gl, x.openingBalance ?? 0));
  if ((x.openingBalance ?? 0) > 0) postJournal(db, ctx, { date: today(), description: `Opening balance - ${x.name}`, refType: 'OPENING', refId: id, lines: [{ account: gl, debit: x.openingBalance }, { account: '3200', credit: x.openingBalance }] });
  audit(db, ctx, 'bank.create', 'bank_accounts', id);
  return id;
}
/**
 * Edit a bank account, including its opening balance AFTER it was created and used (e.g. payments already made from it).
 * Only the difference is posted, as a visible OPENING entry dated `openingDate`, so the bank book shows the opening amount first and nothing is rewritten.
 */
export function updateBankAccount(db: Db, ctx: Ctx, id: number, x: { name: string; accountNo?: string; bankName?: string; openingBalance?: number; openingDate?: string }): number {
  const b = one<any>(db, 'SELECT * FROM bank_accounts WHERE id=?', id);
  if (!b) throw new AppError('NOT_FOUND', 'Bank account not found');
  if (!x.name?.trim()) throw new AppError('NAME', 'Name is required');
  const want = Math.round(x.openingBalance ?? b.opening_balance);
  if (!Number.isFinite(want) || want < 0) throw new AppError('BAD_AMOUNT', 'Opening balance cannot be negative');
  if (x.openingDate && !/^\d{4}-\d{2}-\d{2}$/.test(x.openingDate)) throw new AppError('INPUT', 'Choose a valid date');
  const delta = want - b.opening_balance;
  run(db, 'UPDATE bank_accounts SET name=?, account_no=?, bank_name=?, opening_balance=? WHERE id=?', x.name.trim(), x.accountNo ?? null, x.bankName ?? null, want, id);
  run(db, 'UPDATE accounts SET name=? WHERE id=?', `Bank - ${x.name.trim()}`, b.gl_account_id);
  if (delta !== 0) postJournal(db, ctx, { date: x.openingDate ?? today(), description: `Opening balance${b.opening_balance ? ' correction' : ''} - ${x.name.trim()}`, refType: 'OPENING', refId: id,
    lines: [{ account: b.gl_account_id, debit: delta > 0 ? delta : 0, credit: delta < 0 ? -delta : 0 }, { account: '3200', debit: delta < 0 ? -delta : 0, credit: delta > 0 ? delta : 0 }] });
  audit(db, ctx, 'bank.update', 'bank_accounts', id, { opening: want });
  return id;
}
export const listBankAccounts = (db: Db) => all(db, `SELECT b.*, COALESCE((SELECT SUM(debit-credit) FROM journal_entry_lines WHERE account_id=b.gl_account_id),0) balance FROM bank_accounts b WHERE is_active=1 ORDER BY name`);
