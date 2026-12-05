import { z } from 'zod';
import { COLLECTIONS } from '@dt/contracts';
import { Actor, Deps, FnError, logActivity, requireRole } from './shared';

const BILLING = ['superAdmin', 'billing'] as const;
/** Sequential invoice numbers (INV-000001...) allocated in a transaction so two staff never get the same number. */
async function nextNo(d: Deps, name: string, prefix: string) {
  const ref = d.db.doc(`${COLLECTIONS.systemSettings}/counters`);
  return d.db.runTransaction(async (t) => { const n = ((await t.get(ref)).data()?.[name] ?? 0) + 1; t.set(ref, { [name]: n }, { merge: true }); return `${prefix}${String(n).padStart(6, '0')}`; });
}
const Item = z.object({ description: z.string().min(1).max(200), qty: z.number().positive(), rate: z.number().min(0) });

export async function createInvoice(d: Deps, actor: Actor | null, input: unknown) {
  const a = requireRole(actor, [...BILLING]); const x = z.object({ companyId: z.string(), licenseId: z.string().optional(), items: z.array(Item).min(1), discount: z.number().min(0).default(0), dueDate: z.number().optional(), notes: z.string().max(300).optional() }).parse(input);
  if (!(await d.db.doc(`${COLLECTIONS.companies}/${x.companyId}`).get()).exists) throw new FnError('not-found', 'Company not found');
  const subtotal = Math.round(x.items.reduce((s, i) => s + i.qty * i.rate, 0)), total = subtotal - Math.round(x.discount);
  if (total < 0) throw new FnError('invalid-argument', 'Discount is larger than the invoice');
  const invoiceNo = await nextNo(d, 'invoice', 'INV-'), ref = d.db.collection(COLLECTIONS.billing).doc();
  await ref.set({ invoiceNo, companyId: x.companyId, licenseId: x.licenseId ?? null, items: x.items, subtotal, discount: Math.round(x.discount), total, paidAmount: 0, status: 'unpaid', issuedAt: d.now(), dueDate: x.dueDate ?? d.now() + 7 * 86_400_000, notes: x.notes ?? '', createdBy: a.uid });
  await logActivity(d, a, 'invoice.create', 'billing', ref.id, x.companyId, { invoiceNo, total });
  return { invoiceId: ref.id, invoiceNo };
}
export async function recordPayment(d: Deps, actor: Actor | null, input: unknown) {
  const a = requireRole(actor, [...BILLING]); const x = z.object({ invoiceId: z.string(), amount: z.number().positive(), method: z.enum(['cash', 'bank', 'jazzcash', 'easypaisa', 'cheque', 'other']), reference: z.string().max(100).optional() }).parse(input);
  const inv = d.db.doc(`${COLLECTIONS.billing}/${x.invoiceId}`), pay = d.db.collection(COLLECTIONS.payments).doc();
  const out = await d.db.runTransaction(async (t) => {
    const s = await t.get(inv); if (!s.exists) throw new FnError('not-found', 'Invoice not found'); const i = s.data()!;
    if (i.status === 'void') throw new FnError('failed-precondition', 'This invoice is void');
    const paid = i.paidAmount + x.amount; if (paid > i.total) throw new FnError('invalid-argument', 'Payment is more than the balance due');
    const status = paid >= i.total ? 'paid' : 'partial';
    t.update(inv, { paidAmount: paid, status }); t.set(pay, { companyId: i.companyId, invoiceId: x.invoiceId, invoiceNo: i.invoiceNo, amount: x.amount, method: x.method, reference: x.reference ?? '', receivedAt: d.now(), createdAt: d.now(), createdBy: a.uid });
    return { paymentId: pay.id, status, companyId: i.companyId as string };
  });
  await logActivity(d, a, 'payment.record', 'payments', out.paymentId, out.companyId, { invoiceId: x.invoiceId, amount: x.amount });
  return { paymentId: out.paymentId, status: out.status };
}
export async function voidInvoice(d: Deps, actor: Actor | null, input: unknown) {
  const a = requireRole(actor, ['superAdmin']); const x = z.object({ invoiceId: z.string(), reason: z.string().min(3).max(300) }).parse(input);
  const ref = d.db.doc(`${COLLECTIONS.billing}/${x.invoiceId}`), s = await ref.get(); if (!s.exists) throw new FnError('not-found', 'Invoice not found');
  if (s.data()!.paidAmount > 0) throw new FnError('failed-precondition', 'An invoice with payments cannot be voided');
  await ref.update({ status: 'void', voidReason: x.reason }); await logActivity(d, a, 'invoice.void', 'billing', x.invoiceId, s.data()!.companyId, { reason: x.reason }); return { status: 'void' };
}
