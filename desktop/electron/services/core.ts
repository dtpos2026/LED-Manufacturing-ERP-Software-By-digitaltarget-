import type { Db } from '../db/database';

export class AppError extends Error { constructor(public code: string, message: string) { super(message); } }
export interface Ctx { userId: number | null; username: string }
/** No single amount may exceed PKR 100 billion (1e13 paisa): beyond that it is almost certainly an extra zero, and large numbers would stop being exact. */
export const MAX_MONEY = 1e13;
export const capMoney = (...n: number[]): void => { if (n.some((x) => !Number.isFinite(x) || Math.abs(x) > MAX_MONEY)) throw new AppError('TOO_BIG', 'This amount is too large. Please check the quantity and price (is there an extra zero?).'); };
export const SYSTEM: Ctx = { userId: null, username: 'system' };

export const one = <T = any>(db: Db, sql: string, ...a: any[]) => db.prepare(sql).get(...a) as T | undefined;
export const all = <T = any>(db: Db, sql: string, ...a: any[]) => db.prepare(sql).all(...a) as T[];
export const run = (db: Db, sql: string, ...a: any[]) => db.prepare(sql).run(...a);
export const lastId = (r: { lastInsertRowid: number | bigint }) => Number(r.lastInsertRowid);

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Today on THIS computer's clock (not UTC: in Pakistan, between midnight and 5 am UTC still says yesterday, which dated new entries one day early). */
export const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };
export const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
export const addMonths = (iso: string, m: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + m); return d.toISOString().slice(0, 10); };

/** Friendly messages for constraint violations raised by the database triggers. */
export function friendly(e: unknown): AppError {
  const m = (e as Error).message ?? String(e);
  if (e instanceof AppError) return e;
  if (m.includes('INSUFFICIENT_STOCK')) return new AppError('INSUFFICIENT_STOCK', 'Insufficient stock for this operation.');
  if (m.includes('INVALID_WAREHOUSE_FOR_ITEM')) return new AppError('INVALID_WAREHOUSE', 'This item cannot be stored in that warehouse.');
  if (m.includes('UNBALANCED_ENTRY')) return new AppError('UNBALANCED', 'Accounting entry is not balanced.');
  if (m.includes('UNIQUE constraint')) return new AppError('DUPLICATE', 'A record with the same unique value already exists.');
  if (m.includes('FOREIGN KEY')) return new AppError('REFERENCE', 'A referenced record does not exist or is in use.');
  if (m.includes('IMMUTABLE')) return new AppError('IMMUTABLE', 'Posted records cannot be changed. Use a reversal instead.');
  return new AppError('ERROR', m);
}

export function nextNo(db: Db, name: string): string {
  const s = one<{ prefix: string; next_no: number; pad: number }>(db, 'SELECT prefix, next_no, pad FROM sequences WHERE name=?', name);
  if (!s) throw new AppError('NO_SEQUENCE', `Unknown sequence ${name}`);
  run(db, 'UPDATE sequences SET next_no = next_no + 1 WHERE name=?', name);
  return s.prefix + String(s.next_no).padStart(s.pad, '0');
}

export function audit(db: Db, ctx: Ctx, action: string, entity?: string, entityId?: number | string, details?: unknown) {
  run(db, 'INSERT INTO audit_logs(user_id, username, action, entity, entity_id, details) VALUES (?,?,?,?,?,?)', ctx.userId, ctx.username, action, entity ?? null, entityId == null ? null : String(entityId), details ? JSON.stringify(details) : null);
}

export const accountId = (db: Db, code: string): number => {
  const a = one<{ id: number }>(db, 'SELECT id FROM accounts WHERE code=?', code);
  if (!a) throw new AppError('NO_ACCOUNT', `Account ${code} missing`);
  return a.id;
};
export const warehouseId = (db: Db, code: 'ASSEMBLY' | 'TRADE' | 'DEFECTIVE') => one<{ id: number }>(db, 'SELECT id FROM warehouses WHERE code=?', code)!.id;

/** GL account that receives/pays money for a method. BANK uses the chosen bank account's GL account, else 1010. */
export function cashAccount(db: Db, method: 'CASH' | 'BANK', bankAccountId?: number | null): number {
  if (method === 'CASH') return accountId(db, '1000');
  if (bankAccountId) { const b = one<{ gl_account_id: number }>(db, 'SELECT gl_account_id FROM bank_accounts WHERE id=? AND is_active=1', bankAccountId); if (!b) throw new AppError('NO_BANK', 'Bank account not found'); return b.gl_account_id; }
  return accountId(db, '1010');
}

export interface JLine { account: string | number; debit?: number; credit?: number; party?: { type: 'SUPPLIER' | 'CUSTOMER'; id: number }; memo?: string }
/** Creates and posts a balanced journal entry. Zero-amount lines are skipped. */
export function postJournal(db: Db, ctx: Ctx, e: { date: string; description: string; refType?: string; refId?: number; lines: JLine[]; reversalOf?: number }): number {
  const lines = e.lines.filter((l) => (l.debit ?? 0) > 0 || (l.credit ?? 0) > 0);
  const dr = lines.reduce((s, l) => s + (l.debit ?? 0), 0), cr = lines.reduce((s, l) => s + (l.credit ?? 0), 0);
  if (dr !== cr) throw new AppError('UNBALANCED', `Journal not balanced (debit ${dr} vs credit ${cr})`);
  if (lines.length < 2) throw new AppError('EMPTY_ENTRY', 'Nothing to post');
  const id = lastId(run(db, 'INSERT INTO journal_entries(entry_no, entry_date, description, ref_type, ref_id, reversal_of, created_by) VALUES (?,?,?,?,?,?,?)', nextNo(db, 'journal'), e.date, e.description, e.refType ?? null, e.refId ?? null, e.reversalOf ?? null, ctx.userId));
  for (const l of lines) run(db, 'INSERT INTO journal_entry_lines(entry_id, account_id, debit, credit, party_type, party_id, memo) VALUES (?,?,?,?,?,?,?)', id, typeof l.account === 'string' ? accountId(db, l.account) : l.account, l.debit ?? 0, l.credit ?? 0, l.party?.type ?? null, l.party?.id ?? null, l.memo ?? null);
  run(db, 'UPDATE journal_entries SET is_posted=1 WHERE id=?', id);
  return id;
}
/** Controlled reversal: posts the mirror image and marks the original REVERSED. Nothing is deleted. */
export function reverseJournal(db: Db, ctx: Ctx, entryId: number, date: string, reason: string): number {
  const e = one<any>(db, 'SELECT * FROM journal_entries WHERE id=?', entryId);
  if (!e || e.status === 'REVERSED') throw new AppError('ALREADY_REVERSED', 'Entry is missing or already reversed');
  const lines = all<any>(db, 'SELECT * FROM journal_entry_lines WHERE entry_id=?', entryId);
  const id = postJournal(db, ctx, { date, description: `Reversal of ${e.entry_no}: ${reason}`, refType: e.ref_type, refId: e.ref_id, reversalOf: entryId,
    lines: lines.map((l) => ({ account: l.account_id, debit: l.credit, credit: l.debit, party: l.party_type ? { type: l.party_type, id: l.party_id } : undefined })) });
  run(db, "UPDATE journal_entries SET status='REVERSED' WHERE id=?", entryId);
  return id;
}

/** Cancels an entry because its document was corrected: dated like the entry it cancels, so the month it belongs to shows only the corrected figures. */
export const cancelForEdit = (db: Db, ctx: Ctx, entryId: number, reason: string): number => reverseJournal(db, ctx, entryId, one<any>(db, 'SELECT entry_date d FROM journal_entries WHERE id=?', entryId)?.d ?? today(), reason);

// ---- stock ----
export const stockQty = (db: Db, wh: number, item: number): number => one<{ q: number }>(db, 'SELECT COALESCE(SUM(qty_in - qty_out),0) q FROM stock_transactions WHERE warehouse_id=? AND item_id=?', wh, item)!.q;
export const avgCost = (db: Db, wh: number, item: number): number => one<{ avg_cost: number }>(db, 'SELECT avg_cost FROM stock_cost WHERE warehouse_id=? AND item_id=?', wh, item)?.avg_cost ?? 0;

export interface Mv { date: string; wh: number; item: number; qty: number; refType: string; refId?: number; batch?: string | null; note?: string; reversalOf?: number }
export function stockIn(db: Db, m: Mv & { unitCost: number }): void {
  if (m.qty <= 0) throw new AppError('BAD_QTY', 'Quantity must be positive');
  const c = one<{ qty: number; avg_cost: number }>(db, 'SELECT qty, avg_cost FROM stock_cost WHERE warehouse_id=? AND item_id=?', m.wh, m.item);
  const q0 = c?.qty ?? 0, a0 = c?.avg_cost ?? 0, q1 = r3(q0 + m.qty);
  const avg = q1 > 0 ? (q0 * a0 + m.qty * m.unitCost) / q1 : m.unitCost;
  run(db, 'INSERT INTO stock_cost(warehouse_id,item_id,qty,avg_cost) VALUES (?,?,?,?) ON CONFLICT(warehouse_id,item_id) DO UPDATE SET qty=excluded.qty, avg_cost=excluded.avg_cost', m.wh, m.item, q1, avg);
  run(db, 'INSERT INTO stock_transactions(txn_date,warehouse_id,item_id,qty_in,unit_cost,ref_type,ref_id,batch_no,note,reversal_of) VALUES (?,?,?,?,?,?,?,?,?,?)', m.date, m.wh, m.item, m.qty, m.unitCost, m.refType, m.refId ?? null, m.batch ?? null, m.note ?? null, m.reversalOf ?? null);
}
/** Issues stock at the current moving-average cost. Returns the unit cost used. */
export function stockOut(db: Db, m: Mv): number {
  if (m.qty <= 0) throw new AppError('BAD_QTY', 'Quantity must be positive');
  const c = one<{ qty: number; avg_cost: number }>(db, 'SELECT qty, avg_cost FROM stock_cost WHERE warehouse_id=? AND item_id=?', m.wh, m.item);
  const have = stockQty(db, m.wh, m.item);
  if (have + 0.0005 < m.qty) { const n = one<{ name: string }>(db, 'SELECT name FROM items WHERE id=?', m.item)?.name; throw new AppError('INSUFFICIENT_STOCK', `Insufficient stock for ${n}: have ${have}, need ${m.qty}`); }
  const avg = c?.avg_cost ?? 0;
  run(db, 'INSERT INTO stock_transactions(txn_date,warehouse_id,item_id,qty_out,unit_cost,ref_type,ref_id,batch_no,note,reversal_of) VALUES (?,?,?,?,?,?,?,?,?,?)', m.date, m.wh, m.item, m.qty, avg, m.refType, m.refId ?? null, m.batch ?? null, m.note ?? null, m.reversalOf ?? null);
  run(db, 'UPDATE stock_cost SET qty = ? WHERE warehouse_id=? AND item_id=?', r3((c?.qty ?? 0) - m.qty), m.wh, m.item);
  return avg;
}
export const money = (n: number) => Math.round(n);
