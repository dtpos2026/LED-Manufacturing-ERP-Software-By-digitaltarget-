import type { Db } from '../db/database';
import { all } from './core';

/**
 * What is really still due on each invoice.
 *
 * `paid_amount` only knows money that was linked to one invoice. Money received (or paid) "on account", and credit from a sales return, lowers the party's
 * balance but not any invoice, so the invoice list used to show more outstanding than the party actually owes. Here that money is applied automatically:
 * a return credit to its own invoice first, everything else to the oldest unpaid invoice first (an opening balance, being older, is settled before any invoice).
 *
 * Nothing is stored: it is worked out from the party's ledger balance each time, so edits, reversals, deletes and old data are always right.
 * Guarantee: for every party, the dues of all invoices add up to min(all unlinked dues, the party's balance) and never exceed what the party owes.
 */
export type DueKind = 'CUSTOMER' | 'SUPPLIER';
export function appliedCredits(db: Db, kind: DueKind, partyId?: number | null): Map<number, number> {
  const cust = kind === 'CUSTOMER', col = cust ? 'customer_id' : 'supplier_id', p = partyId ?? null, out = new Map<number, number>();
  const open = all<{ id: number; party: number; due: number }>(db, `SELECT id, ${col} party, total-paid_amount due FROM ${cust ? 'sales_invoices' : 'purchase_invoices'} WHERE status='POSTED' AND total>paid_amount AND (? IS NULL OR ${col}=?) ORDER BY invoice_date, id`, p, p);
  if (!open.length) return out;
  const bal = new Map(all<{ id: number; balance: number }>(db, `SELECT ${col} id, balance FROM ${cust ? 'customer_balances' : 'supplier_balances'} WHERE (? IS NULL OR ${col}=?)`, p, p).map((r) => [r.id, r.balance]));
  const ret = new Map(!cust ? [] : all<{ id: number; v: number }>(db, "SELECT original_invoice_id id, SUM(credit_amount) v FROM sales_returns WHERE approval_status='APPROVED' AND resolution<>'REFUND' AND (? IS NULL OR customer_id=?) GROUP BY original_invoice_id", p, p).map((r) => [r.id, r.v] as [number, number]));
  const pool = new Map<number, number>();
  for (const o of open) pool.set(o.party, (pool.get(o.party) ?? 0) + o.due);
  for (const [id, due] of pool) pool.set(id, Math.max(0, due - (bal.get(id) ?? 0)));
  const give = (o: { id: number; party: number; due: number }, limit: number) => {
    const x = Math.min(pool.get(o.party)!, limit, o.due - (out.get(o.id) ?? 0)); if (x <= 0) return;
    out.set(o.id, (out.get(o.id) ?? 0) + x); pool.set(o.party, pool.get(o.party)! - x);
  };
  for (const o of open) if (ret.has(o.id)) give(o, ret.get(o.id)!);
  for (const o of open) give(o, Infinity);
  return out;
}

/** Adds `applied` (unlinked money used here), `settled` (everything received/paid), `due`, and the matching payment status to an invoice row. `paid_amount` stays as recorded. */
export function withDue<T extends { id: number; total: number; paid_amount: number; payment_status: string; status: string }>(r: T, credits: Map<number, number>) {
  const applied = credits.get(r.id) ?? 0, settled = r.paid_amount + applied;
  return { ...r, applied, settled, due: r.status === 'POSTED' ? r.total - settled : 0, payment_status: applied > 0 ? (settled >= r.total ? 'PAID' : 'PARTIAL') : r.payment_status };
}
