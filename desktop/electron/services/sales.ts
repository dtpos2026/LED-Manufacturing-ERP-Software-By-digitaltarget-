import { z } from 'zod';
import { appliedCredits, withDue } from './dues';
import type { Db } from '../db/database';
import { AppError, Ctx, capMoney, all, one, run, lastId, nextNo, audit, postJournal, reverseJournal, cancelForEdit, stockIn, stockOut, stockQty, warehouseId, cashAccount, today, ISO_DATE } from './core';

const status = (paid: number, total: number) => (paid <= 0 ? 'UNPAID' : paid >= total ? 'PAID' : 'PARTIAL');

/** Batch + printed expiry of the newest non-reversed production run, used as the default for what is printed on the bulb. */
export function defaultBatch(db: Db, productId: number) {
  return one<any>(db, "SELECT batch_no, warranty_expiry_date expiry FROM production_orders WHERE product_item_id=? AND status='COMPLETED' ORDER BY production_date DESC, id DESC LIMIT 1", productId) ?? { batch_no: null, expiry: null };
}

const SaleIn = z.object({
  customerId: z.number().int(), date: z.string().regex(ISO_DATE).optional(), discount: z.number().int().min(0).default(0),
  paid: z.number().int().min(0).default(0), method: z.enum(['CASH', 'BANK', 'CREDIT']).default('CREDIT'), bankAccountId: z.number().int().optional().nullable(), notes: z.string().max(300).optional(),
  lines: z.array(z.object({ productId: z.number().int(), qty: z.number().positive(), rate: z.number().min(0).max(1e12), discount: z.number().int().min(0).default(0), batchNo: z.string().max(40).optional().nullable(), expiry: z.string().regex(ISO_DATE).optional().nullable() })).min(1, 'Add at least one product'),
});

export function createSale(db: Db, ctx: Ctx, input: unknown): number {
  const s = SaleIn.parse(input), date = s.date ?? today();
  if (!one(db, 'SELECT 1 FROM customers WHERE id=? AND is_active=1', s.customerId)) throw new AppError('NO_CUSTOMER', 'Select a valid customer');
  const subtotal = s.lines.reduce((t, l) => t + Math.round(l.qty * l.rate) - l.discount, 0), total = subtotal - s.discount;
  capMoney(subtotal, total, s.paid, s.discount, ...s.lines.map((l) => l.qty * l.rate));
  if (s.lines.some((l) => Math.round(l.qty * l.rate) < l.discount) || total < 0) throw new AppError('DISCOUNT', 'Discount cannot exceed the amount');
  if (s.paid > total) throw new AppError('OVERPAID', 'Paid amount cannot exceed the invoice total');
  if (s.paid > 0 && s.method === 'CREDIT') throw new AppError('METHOD', 'Choose Cash or Bank for the paid amount');
  const co = one<any>(db, 'SELECT terms_en, terms_ur FROM company_settings WHERE id=1')!;
  const no = nextNo(db, 'sale');
  const id = lastId(run(db, 'INSERT INTO sales_invoices(invoice_no,customer_id,invoice_date,subtotal,discount,total,paid_amount,payment_method,bank_account_id,payment_status,terms_snapshot_en,terms_snapshot_ur,notes,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    no, s.customerId, date, subtotal, s.discount, total, s.paid, s.paid > 0 ? s.method : 'CREDIT', s.bankAccountId ?? null, status(s.paid, total), co.terms_en, co.terms_ur, s.notes ?? null, ctx.userId));
  const wh = warehouseId(db, 'TRADE'); let cogs = 0;
  for (const l of s.lines) {
    const p = one<any>(db, 'SELECT 1 FROM products WHERE item_id=?', l.productId); if (!p) throw new AppError('BAD_ITEM', 'Only finished products can be sold');
    const d = defaultBatch(db, l.productId), batch = l.batchNo ?? d.batch_no, expiry = l.expiry ?? d.expiry;
    const cost = stockOut(db, { date, wh, item: l.productId, qty: l.qty, refType: 'SALE', refId: id, batch });
    cogs += Math.round(l.qty * cost);
    run(db, 'INSERT INTO sales_items(invoice_id,product_item_id,qty,rate,discount,amount,unit_cost,batch_no,printed_expiry_date) VALUES (?,?,?,?,?,?,?,?,?)', id, l.productId, l.qty, l.rate, l.discount, Math.round(l.qty * l.rate) - l.discount, cost, batch, expiry);
  }
  const party = { type: 'CUSTOMER' as const, id: s.customerId };
  const j = postJournal(db, ctx, { date, description: `Sale ${no}`, refType: 'SALE', refId: id, lines: [
    { account: '1100', debit: total, party }, { account: '4000', credit: total },
    ...(s.paid > 0 ? [{ account: cashAccount(db, s.method as 'CASH' | 'BANK', s.bankAccountId), debit: s.paid }, { account: '1100', credit: s.paid, party }] : []),
    { account: '5000', debit: cogs }, { account: '1210', credit: cogs }] });
  run(db, 'UPDATE sales_invoices SET cogs=?, journal_entry_id=? WHERE id=?', cogs, j, id);
  audit(db, ctx, 'sale.create', 'sales_invoices', id, { no, total });
  return id;
}

export const listSales = (db: Db, from?: string, to?: string, customerId?: number) => { const cr = appliedCredits(db, 'CUSTOMER', customerId); return all<any>(db, `SELECT s.*, c.name customer_name FROM sales_invoices s JOIN customers c ON c.id=s.customer_id WHERE (? IS NULL OR s.invoice_date>=?) AND (? IS NULL OR s.invoice_date<=?) AND (? IS NULL OR s.customer_id=?) ORDER BY s.invoice_date DESC, s.id DESC`, from ?? null, from ?? null, to ?? null, to ?? null, customerId ?? null, customerId ?? null).map((r) => withDue(r, cr)); };
export function getSale(db: Db, id: number) {
  const h = one<any>(db, 'SELECT s.*, c.name customer_name, c.phone customer_phone, c.address customer_address FROM sales_invoices s JOIN customers c ON c.id=s.customer_id WHERE s.id=?', id);
  if (!h) return null;
  const lines = all<any>(db, 'SELECT l.*, i.name, i.sku, i.unit, (SELECT COALESCE(SUM(r.qty),0) FROM sales_return_items r JOIN sales_returns sr ON sr.id=r.return_id WHERE sr.original_invoice_id=l.invoice_id AND r.product_item_id=l.product_item_id AND sr.approval_status<>\'REJECTED\') returned_qty FROM sales_items l JOIN items i ON i.id=l.product_item_id WHERE l.invoice_id=?', id);
  const later = one<{ v: number }>(db, "SELECT COALESCE(SUM(amount),0) v FROM receipts WHERE sales_invoice_id=? AND status='POSTED'", id)!.v;
  return { ...withDue(h, appliedCredits(db, 'CUSTOMER', h.customer_id)), later_paid: later, lines, company: one(db, 'SELECT * FROM company_settings WHERE id=1') };
}

/**
 * Edit a posted sale (customer, date, products, qty, rate, discount, received amount) under the SAME invoice number.
 * Stock of the old lines returns at its recorded cost, the old entry is cancelled, and the corrected lines are sold and posted. Receipts recorded later are kept.
 */
export function updateSale(db: Db, ctx: Ctx, id: number, input: unknown): number {
  const s = SaleIn.parse(input), old = one<any>(db, 'SELECT * FROM sales_invoices WHERE id=?', id);
  if (!old || old.status !== 'POSTED') throw new AppError('NOT_EDITABLE', 'Only a posted invoice can be edited');
  if (one(db, "SELECT 1 FROM sales_returns WHERE original_invoice_id=? AND approval_status<>'REJECTED'", id)) throw new AppError('HAS_RETURNS', 'This invoice has returns, so it cannot be edited. Reverse the return first.');
  if (!one(db, 'SELECT 1 FROM customers WHERE id=? AND is_active=1', s.customerId)) throw new AppError('NO_CUSTOMER', 'Select a valid customer');
  const later = one<{ v: number }>(db, "SELECT COALESCE(SUM(amount),0) v FROM receipts WHERE sales_invoice_id=? AND status='POSTED'", id)!.v, date = s.date ?? old.invoice_date;
  const subtotal = s.lines.reduce((t, l) => t + Math.round(l.qty * l.rate) - l.discount, 0), total = subtotal - s.discount;
  capMoney(subtotal, total, s.paid, s.discount, ...s.lines.map((l) => l.qty * l.rate));
  if (s.lines.some((l) => Math.round(l.qty * l.rate) < l.discount) || total < 0) throw new AppError('DISCOUNT', 'Discount cannot exceed the amount');
  if (s.paid + later > total) throw new AppError('OVERPAID', `Payments already received (PKR ${((s.paid + later) / 100).toLocaleString('en-PK')}) are more than the new total. Lower "Received now", or reverse a receipt first.`);
  if (s.paid > 0 && s.method === 'CREDIT') throw new AppError('METHOD', 'Choose Cash or Bank for the paid amount');
  const wh = warehouseId(db, 'TRADE');
  for (const l of all<any>(db, 'SELECT * FROM sales_items WHERE invoice_id=?', id)) stockIn(db, { date, wh, item: l.product_item_id, qty: l.qty, unitCost: l.unit_cost, refType: 'REVERSAL', refId: id, batch: l.batch_no, note: `Reversal of ${old.invoice_no}` });
  cancelForEdit(db, ctx, old.journal_entry_id, `Edited ${old.invoice_no}`);
  run(db, 'DELETE FROM sales_items WHERE invoice_id=?', id);
  let cogs = 0;
  for (const l of s.lines) {
    if (!one(db, 'SELECT 1 FROM products WHERE item_id=?', l.productId)) throw new AppError('BAD_ITEM', 'Only finished products can be sold');
    const d = defaultBatch(db, l.productId), batch = l.batchNo ?? d.batch_no, expiry = l.expiry ?? d.expiry;
    const cost = stockOut(db, { date, wh, item: l.productId, qty: l.qty, refType: 'SALE', refId: id, batch });
    cogs += Math.round(l.qty * cost);
    run(db, 'INSERT INTO sales_items(invoice_id,product_item_id,qty,rate,discount,amount,unit_cost,batch_no,printed_expiry_date) VALUES (?,?,?,?,?,?,?,?,?)', id, l.productId, l.qty, l.rate, l.discount, Math.round(l.qty * l.rate) - l.discount, cost, batch, expiry);
  }
  const party = { type: 'CUSTOMER' as const, id: s.customerId };
  const j = postJournal(db, ctx, { date, description: `Sale ${old.invoice_no}`, refType: 'SALE', refId: id, lines: [
    { account: '1100', debit: total, party }, { account: '4000', credit: total },
    ...(s.paid > 0 ? [{ account: cashAccount(db, s.method as 'CASH' | 'BANK', s.bankAccountId), debit: s.paid }, { account: '1100', credit: s.paid, party }] : []),
    { account: '5000', debit: cogs }, { account: '1210', credit: cogs }] });
  run(db, 'UPDATE sales_invoices SET customer_id=?, invoice_date=?, subtotal=?, discount=?, total=?, paid_amount=?, payment_method=?, bank_account_id=?, payment_status=?, notes=?, cogs=?, journal_entry_id=? WHERE id=?',
    s.customerId, date, subtotal, s.discount, total, s.paid + later, s.paid > 0 ? s.method : old.payment_method === 'CREDIT' ? 'CREDIT' : old.payment_method, s.bankAccountId ?? null, status(s.paid + later, total), s.notes ?? null, cogs, j, id);
  if (old.customer_id !== s.customerId) {
    // Receipts already taken against this invoice move to the new customer: their entries are re-posted on the new customer's account, so both statements stay correct.
    for (const r of all<any>(db, "SELECT * FROM receipts WHERE sales_invoice_id=? AND status='POSTED'", id)) {
      cancelForEdit(db, ctx, r.journal_entry_id, `Invoice ${old.invoice_no} moved to another customer`);
      const rj = postJournal(db, ctx, { date: r.voucher_date, description: `Receipt ${r.voucher_no}`, refType: 'RECEIPT', refId: r.id, lines: [{ account: cashAccount(db, r.method, r.bank_account_id), debit: r.amount }, { account: '1100', credit: r.amount, party }] });
      run(db, 'UPDATE receipts SET customer_id=?, journal_entry_id=? WHERE id=?', s.customerId, rj, r.id);
    }
  }
  audit(db, ctx, 'sale.edit', 'sales_invoices', id, { no: old.invoice_no, before: old.total, after: total });
  return id;
}

export function reverseSale(db: Db, ctx: Ctx, id: number, reason: string, date = today()): void {
  if (!reason.trim()) throw new AppError('REASON', 'A reason is required');
  const s = one<any>(db, 'SELECT * FROM sales_invoices WHERE id=?', id);
  if (!s || s.status === 'REVERSED') throw new AppError('ALREADY_REVERSED', 'Invoice is missing or already reversed');
  if (one(db, "SELECT 1 FROM receipts WHERE sales_invoice_id=? AND status='POSTED'", id)) throw new AppError('HAS_RECEIPTS', 'Reverse the receipts linked to this invoice first');
  if (one(db, "SELECT 1 FROM sales_returns WHERE original_invoice_id=? AND approval_status<>'REJECTED'", id)) throw new AppError('HAS_RETURNS', 'This invoice has returns; it cannot be reversed');
  const wh = warehouseId(db, 'TRADE');
  for (const l of all<any>(db, 'SELECT * FROM sales_items WHERE invoice_id=?', id)) stockIn(db, { date, wh, item: l.product_item_id, qty: l.qty, unitCost: l.unit_cost, refType: 'REVERSAL', refId: id, batch: l.batch_no, note: `Reversal of ${s.invoice_no}` });
  reverseJournal(db, ctx, s.journal_entry_id, date, reason);
  run(db, "UPDATE sales_invoices SET status='REVERSED' WHERE id=?", id);
  audit(db, ctx, 'sale.reverse', 'sales_invoices', id, { reason });
}

// ---------------- sales returns ----------------
export function createReturn(db: Db, ctx: Ctx, x: { invoiceId: number; date?: string; reason: string; lines: { productId: number; qty: number }[] }): number {
  if (!x.reason?.trim()) throw new AppError('REASON', 'A reason is required');
  const inv = getSale(db, x.invoiceId);
  if (!inv || inv.status !== 'POSTED') throw new AppError('NO_INVOICE', 'Invoice not found');
  if (!x.lines?.length) throw new AppError('NO_LINES', 'Add at least one product');
  const factor = inv.subtotal > 0 ? inv.total / inv.subtotal : 1;
  const id = lastId(run(db, 'INSERT INTO sales_returns(return_no,original_invoice_id,customer_id,return_date,reason,created_by) VALUES (?,?,?,?,?,?)', nextNo(db, 'return'), x.invoiceId, inv.customer_id, x.date ?? today(), x.reason, ctx.userId));
  let credit = 0;
  for (const l of x.lines) {
    const sold = inv.lines.find((s: any) => s.product_item_id === l.productId);
    if (!sold) throw new AppError('NOT_ON_INVOICE', 'Product was not sold on this invoice');
    if (l.qty <= 0 || l.qty > sold.qty - sold.returned_qty + 1e-9) throw new AppError('RETURN_QTY', `Cannot return more than sold (${sold.qty - sold.returned_qty} left to return)`);
    const net = Math.round((sold.amount / sold.qty) * factor);
    credit += Math.round(net * l.qty);
    run(db, 'INSERT INTO sales_return_items(return_id,product_item_id,qty,rate,unit_cost) VALUES (?,?,?,?,?)', id, l.productId, l.qty, net, sold.unit_cost);
  }
  run(db, 'UPDATE sales_returns SET credit_amount=? WHERE id=?', credit, id);
  audit(db, ctx, 'return.create', 'sales_returns', id, { credit });
  return id;
}
export function inspectReturn(db: Db, ctx: Ctx, id: number, result: 'SALEABLE' | 'DAMAGED'): void {
  const r = one<any>(db, 'SELECT * FROM sales_returns WHERE id=?', id);
  if (!r || r.approval_status !== 'PENDING') throw new AppError('LOCKED', 'Only pending returns can be inspected');
  run(db, 'UPDATE sales_returns SET inspection_status=? WHERE id=?', result, id);
  audit(db, ctx, 'return.inspect', 'sales_returns', id, { result });
}
/** Approval is the point of posting: stock moves to Trade (saleable) or Defective (damaged) and the customer is credited. */
export function approveReturn(db: Db, ctx: Ctx, id: number, resolution: 'CREDIT_NOTE' | 'REFUND' | 'ACCOUNT_ADJUSTMENT', refund?: { method: 'CASH' | 'BANK'; bankAccountId?: number | null }, date = today()): void {
  const r = one<any>(db, 'SELECT * FROM sales_returns WHERE id=?', id);
  if (!r || r.approval_status !== 'PENDING') throw new AppError('LOCKED', 'Return is not pending');
  if (r.inspection_status === 'AWAITING_INSPECTION') throw new AppError('NOT_INSPECTED', 'Inspect the returned goods before approving');
  const wh = warehouseId(db, r.inspection_status === 'SALEABLE' ? 'TRADE' : 'DEFECTIVE'), inv = r.inspection_status === 'SALEABLE' ? '1210' : '1230';
  let cost = 0;
  for (const l of all<any>(db, 'SELECT * FROM sales_return_items WHERE return_id=?', id)) {
    stockIn(db, { date, wh, item: l.product_item_id, qty: l.qty, unitCost: l.unit_cost, refType: 'SALE_RETURN', refId: id });
    cost += Math.round(l.qty * l.unit_cost);
  }
  const party = { type: 'CUSTOMER' as const, id: r.customer_id };
  const refund$ = resolution === 'REFUND' ? r.credit_amount : 0;
  const j = postJournal(db, ctx, { date, description: `Sales return ${r.return_no}`, refType: 'SALE_RETURN', refId: id, lines: [
    { account: '4100', debit: r.credit_amount }, { account: '1100', credit: r.credit_amount, party },
    { account: inv, debit: cost }, { account: '5000', credit: cost },
    ...(refund$ > 0 ? [{ account: '1100', debit: refund$, party }, { account: cashAccount(db, refund?.method ?? 'CASH', refund?.bankAccountId), credit: refund$ }] : []) ] });
  run(db, "UPDATE sales_returns SET approval_status='APPROVED', resolution=?, approved_by=?, approved_at=datetime('now'), journal_entry_id=? WHERE id=?", resolution, ctx.userId, j, id);
  audit(db, ctx, 'return.approve', 'sales_returns', id, { resolution });
}
export function rejectReturn(db: Db, ctx: Ctx, id: number, reason: string): void {
  if (!reason.trim()) throw new AppError('REASON', 'A reason is required');
  const r = one<any>(db, 'SELECT approval_status FROM sales_returns WHERE id=?', id);
  if (!r || r.approval_status !== 'PENDING') throw new AppError('LOCKED', 'Return is not pending');
  run(db, "UPDATE sales_returns SET approval_status='REJECTED', approved_by=?, approved_at=datetime('now'), reason = reason || ' | Rejected: ' || ? WHERE id=?", ctx.userId, reason, id);
  audit(db, ctx, 'return.reject', 'sales_returns', id, { reason });
}
export const listReturns = (db: Db) => all(db, `SELECT r.*, c.name customer_name, s.invoice_no, (SELECT GROUP_CONCAT(i.name || ' x ' || x.qty, ', ') FROM sales_return_items x JOIN items i ON i.id=x.product_item_id WHERE x.return_id=r.id) items FROM sales_returns r JOIN customers c ON c.id=r.customer_id JOIN sales_invoices s ON s.id=r.original_invoice_id ORDER BY r.id DESC`);

// ---------------- replacement & warranty ----------------
const ReplIn = z.object({ customerId: z.number().int(), invoiceId: z.number().int().optional().nullable(), productId: z.number().int(), qty: z.number().positive(), date: z.string().regex(ISO_DATE).optional(),
  reason: z.string().trim().min(1, 'A reason is required'), defectiveReceivedQty: z.number().min(0).optional(), batchNo: z.string().optional().nullable(), expiry: z.string().regex(ISO_DATE).optional().nullable(), remarks: z.string().max(300).optional() });
export function createReplacement(db: Db, ctx: Ctx, input: unknown): number {
  const r = ReplIn.parse(input);
  let saleDate: string | null = null;
  if (r.invoiceId) {
    const inv = getSale(db, r.invoiceId); const l = inv?.lines.find((x: any) => x.product_item_id === r.productId);
    if (!inv || !l || inv.customer_id !== r.customerId) throw new AppError('NOT_ON_INVOICE', 'Product was not sold to this customer on that invoice');
    if (r.qty > l.qty) throw new AppError('QTY', 'Replacement quantity exceeds the quantity sold');
    saleDate = inv.invoice_date;
  }
  const d = defaultBatch(db, r.productId);
  const id = lastId(run(db, 'INSERT INTO replacement_records(replacement_no,customer_id,original_invoice_id,original_sale_date,product_item_id,qty_replaced,defective_received_qty,new_issued_qty,replacement_date,printed_expiry_date,batch_no,reason,remarks,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    nextNo(db, 'replacement'), r.customerId, r.invoiceId ?? null, saleDate, r.productId, r.qty, r.defectiveReceivedQty ?? r.qty, r.qty, r.date ?? today(), r.expiry ?? d.expiry, r.batchNo ?? d.batch_no, r.reason, r.remarks ?? null, ctx.userId));
  audit(db, ctx, 'replacement.create', 'replacement_records', id);
  return id;
}
/** Approval issues new bulbs from Trade at cost (expensed to 5100) and books the defective ones into the Defective warehouse at zero value. */
export function approveReplacement(db: Db, ctx: Ctx, id: number, date = today()): void {
  const r = one<any>(db, 'SELECT * FROM replacement_records WHERE id=?', id);
  if (!r || r.approval_status !== 'PENDING') throw new AppError('LOCKED', 'Replacement is not pending');
  const cost = stockOut(db, { date, wh: warehouseId(db, 'TRADE'), item: r.product_item_id, qty: r.new_issued_qty, refType: 'REPLACEMENT_ISSUE', refId: id, batch: r.batch_no });
  if (r.defective_received_qty > 0) stockIn(db, { date, wh: warehouseId(db, 'DEFECTIVE'), item: r.product_item_id, qty: r.defective_received_qty, unitCost: 0, refType: 'DEFECTIVE_RECEIVED', refId: id });
  const v = Math.round(r.new_issued_qty * cost);
  const j = postJournal(db, ctx, { date, description: `Replacement ${r.replacement_no}`, refType: 'REPLACEMENT', refId: id, lines: [{ account: '5100', debit: v }, { account: '1210', credit: v }] });
  run(db, "UPDATE replacement_records SET approval_status='APPROVED', unit_cost=?, approved_by=?, journal_entry_id=? WHERE id=?", Math.round(cost), ctx.userId, j, id);
  audit(db, ctx, 'replacement.approve', 'replacement_records', id);
}
export function rejectReplacement(db: Db, ctx: Ctx, id: number, reason: string): void {
  if (!reason.trim()) throw new AppError('REASON', 'A reason is required');
  const r = one<any>(db, 'SELECT approval_status FROM replacement_records WHERE id=?', id);
  if (!r || r.approval_status !== 'PENDING') throw new AppError('LOCKED', 'Replacement is not pending');
  run(db, "UPDATE replacement_records SET approval_status='REJECTED', approved_by=?, remarks=COALESCE(remarks||' | ','')||'Rejected: '||? WHERE id=?", ctx.userId, reason, id);
  audit(db, ctx, 'replacement.reject', 'replacement_records', id, { reason });
}
export const listReplacements = (db: Db) => all(db, `SELECT r.*, c.name customer_name, i.name product_name FROM replacement_records r JOIN customers c ON c.id=r.customer_id JOIN items i ON i.id=r.product_item_id ORDER BY r.id DESC`);

const ClaimIn = z.object({ customerId: z.number().int(), invoiceId: z.number().int().optional().nullable(), productId: z.number().int(), qty: z.number().positive(), claimDate: z.string().regex(ISO_DATE).optional(),
  exclusion: z.enum(['NONE', 'RUST', 'WATER_MOISTURE', 'PHYSICAL_DAMAGE', 'FIRE']).default('NONE'), batchNo: z.string().optional().nullable(), printedExpiry: z.string().regex(ISO_DATE, 'Enter the expiry printed on the bulb') });
export function createClaim(db: Db, ctx: Ctx, input: unknown): number {
  const c = ClaimIn.parse(input);
  const id = lastId(run(db, 'INSERT INTO warranty_claims(claim_no,customer_id,invoice_id,product_item_id,batch_no,printed_expiry_date,claim_date,qty,exclusion,created_by) VALUES (?,?,?,?,?,?,?,?,?,?)', nextNo(db, 'claim'), c.customerId, c.invoiceId ?? null, c.productId, c.batchNo ?? null, c.printedExpiry, c.claimDate ?? today(), c.qty, c.exclusion, ctx.userId));
  audit(db, ctx, 'claim.create', 'warranty_claims', id);
  return id;
}
/** The printed expiry date is final. Approval is blocked after it, or when an exclusion applies; rejection always needs a reason. */
export function decideClaim(db: Db, ctx: Ctx, id: number, approve: boolean, reason?: string, date = today()): number | null {
  const c = one<any>(db, 'SELECT * FROM warranty_claims WHERE id=?', id);
  if (!c || c.status !== 'PENDING') throw new AppError('LOCKED', 'Claim is not pending');
  if (!approve) {
    if (!reason?.trim()) throw new AppError('REASON', 'A rejection reason is required');
    run(db, "UPDATE warranty_claims SET status='REJECTED', decision_reason=?, decided_by=?, decided_at=datetime('now') WHERE id=?", reason, ctx.userId, id);
    audit(db, ctx, 'claim.reject', 'warranty_claims', id, { reason }); return null;
  }
  if (c.exclusion !== 'NONE') throw new AppError('EXCLUDED', `Warranty does not cover ${c.exclusion.replace('_', '/').toLowerCase()} damage. Reject this claim with a reason.`);
  if (c.claim_date > c.printed_expiry_date) throw new AppError('EXPIRED', `The printed expiry date (${c.printed_expiry_date}) has passed. Reject this claim.`);
  const rid = createReplacement(db, ctx, { customerId: c.customer_id, invoiceId: c.invoice_id, productId: c.product_item_id, qty: c.qty, date, reason: `Warranty claim ${c.claim_no}`, batchNo: c.batch_no, expiry: c.printed_expiry_date });
  approveReplacement(db, ctx, rid, date);
  run(db, "UPDATE warranty_claims SET status='APPROVED', decision_reason=?, decided_by=?, decided_at=datetime('now'), replacement_id=? WHERE id=?", reason ?? null, ctx.userId, rid, id);
  audit(db, ctx, 'claim.approve', 'warranty_claims', id, { replacement: rid });
  return rid;
}
export const listClaims = (db: Db) => all(db, `SELECT w.*, c.name customer_name, i.name product_name FROM warranty_claims w JOIN customers c ON c.id=w.customer_id JOIN items i ON i.id=w.product_item_id ORDER BY w.id DESC`);
export { stockQty };

/** The built-in "Walk-in Customer" used by the POS counter for cash sales without a named customer. */
export function posWalkIn(db: Db, ctx: Ctx): number {
  const c = one<{ id: number }>(db, "SELECT id FROM customers WHERE name='Walk-in Customer' LIMIT 1");
  if (c) { run(db, 'UPDATE customers SET is_active=1 WHERE id=?', c.id); return c.id; }
  return lastId(run(db, "INSERT INTO customers(code, name, phone, address) VALUES (?, 'Walk-in Customer', NULL, 'Counter sale')", nextNo(db, 'customer')));
}
