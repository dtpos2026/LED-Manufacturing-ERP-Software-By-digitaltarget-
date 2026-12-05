import { z } from 'zod';
import type { Db } from '../db/database';
import { AppError, Ctx, all, one, run, lastId, nextNo, audit, postJournal, today } from './core';

const PartyIn = z.object({
  id: z.number().int().optional(), name: z.string().trim().min(1, 'Name is required').max(120),
  phone: z.string().trim().max(40).optional().nullable(), address: z.string().trim().max(250).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  openingBalance: z.number().int().min(0).default(0), openingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  isActive: z.boolean().default(true),
});
export type PartyInput = z.input<typeof PartyIn>;
type Kind = 'SUPPLIER' | 'CUSTOMER';
const T = { SUPPLIER: 'suppliers', CUSTOMER: 'customers' } as const;

/** Creates or updates a party. Opening balance is posted once, as a journal entry against Opening Balance Equity (3200). */
export function saveParty(db: Db, ctx: Ctx, kind: Kind, input: unknown): number {
  const p = PartyIn.parse(input); const t = T[kind];
  if (p.id) {
    const cur = one<any>(db, `SELECT id FROM ${t} WHERE id=?`, p.id);
    if (!cur) throw new AppError('NOT_FOUND', 'Record not found');
    if (kind === 'SUPPLIER') run(db, 'UPDATE suppliers SET name=?, phone=?, address=?, is_active=? WHERE id=?', p.name, p.phone ?? null, p.address ?? null, p.isActive ? 1 : 0, p.id);
    else run(db, 'UPDATE customers SET name=?, phone=?, address=?, city=?, is_active=? WHERE id=?', p.name, p.phone ?? null, p.address ?? null, p.city ?? null, p.isActive ? 1 : 0, p.id);
    audit(db, ctx, `${kind.toLowerCase()}.update`, t, p.id);
    return p.id;
  }
  const code = nextNo(db, kind === 'SUPPLIER' ? 'supplier' : 'customer');
  const id = kind === 'SUPPLIER'
    ? lastId(run(db, 'INSERT INTO suppliers(code,name,phone,address,opening_balance) VALUES (?,?,?,?,?)', code, p.name, p.phone ?? null, p.address ?? null, p.openingBalance))
    : lastId(run(db, 'INSERT INTO customers(code,name,phone,address,city,opening_balance) VALUES (?,?,?,?,?,?)', code, p.name, p.phone ?? null, p.address ?? null, p.city ?? null, p.openingBalance));
  if (p.openingBalance > 0) {
    const d = p.openingDate ?? today(), a = p.openingBalance, party = { type: kind, id };
    postJournal(db, ctx, { date: d, description: `Opening balance - ${p.name}`, refType: 'OPENING', refId: id,
      lines: kind === 'SUPPLIER' ? [{ account: '3200', debit: a }, { account: '2000', credit: a, party }] : [{ account: '1100', debit: a, party }, { account: '3200', credit: a }] });
  }
  audit(db, ctx, `${kind.toLowerCase()}.create`, t, id, { code });
  return id;
}

export function listParties(db: Db, kind: Kind, q = '', includeInactive = false) {
  const t = T[kind], v = kind === 'SUPPLIER' ? 'supplier_balances' : 'customer_balances', k = kind === 'SUPPLIER' ? 'supplier_id' : 'customer_id';
  const like = `%${q.trim()}%`;
  return all(db, `SELECT p.*, b.balance FROM ${t} p JOIN ${v} b ON b.${k}=p.id WHERE (p.name LIKE ? OR p.code LIKE ? OR COALESCE(p.phone,'') LIKE ?) ${includeInactive ? '' : 'AND p.is_active=1'} ORDER BY p.name`, like, like, like);
}

/** Ledger for one party: running balance from posted journal lines. */
export function partyLedger(db: Db, kind: Kind, id: number, from?: string, to?: string) {
  const sign = kind === 'SUPPLIER' ? 'l.credit - l.debit' : 'l.debit - l.credit';
  const rows = all<any>(db, `SELECT e.entry_date date, e.entry_no, e.description, e.status, l.debit, l.credit, (${sign}) AS delta
    FROM journal_entry_lines l JOIN journal_entries e ON e.id=l.entry_id WHERE l.party_type=? AND l.party_id=? AND e.is_posted=1 ORDER BY e.entry_date, e.id, l.id`, kind, id);
  let bal = 0; const opening = from ? rows.filter((r) => r.date < from).reduce((s, r) => s + r.delta, 0) : 0; bal = opening;
  const out = rows.filter((r) => (!from || r.date >= from) && (!to || r.date <= to)).map((r) => ({ ...r, balance: (bal += r.delta) }));
  return { opening, rows: out, closing: bal };
}
